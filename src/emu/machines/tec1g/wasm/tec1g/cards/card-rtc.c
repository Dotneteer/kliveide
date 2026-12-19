/*
 * The GPIO RTC card (`dev/research/tec-1g/README.md` §13): a DS1302 timekeeper on port FCh.
 *
 * The board (GPIO/RTC schematic v1.3): OUT FCh clocks a 74HCT174 latch, cleared by RESET: bit 4 the DS1302's CE,
 * bit 5 /WE (low: a 74HCT125 drives the chip's I/O line with bit 7), bit 6 SCLK, bit 7 the data to the chip. IN FCh
 * enables a second 74HCT125 that puts the I/O line on D0; D1-D7 are not driven and read 1 (the bus pull-ups, RP §4.2).
 *
 * The chip (DS1302 datasheet, "Command byte" to "RAM burst mode", Table 3): a transfer starts when CE rises; the
 * command byte comes in LSB first on SCLK's rising edges (bit 7 must be 1, bit 6 RAM/clock, bits 1-5 the address,
 * bit 0 read); written data comes in on the next eight rising edges, read data goes out LSB first from the falling edge
 * after the command's last bit, and the chip lets go of I/O at each rising edge. Address 31 is the burst. The time
 * registers are read from a copy taken when CE rises and written when CE falls; a clock burst write needs all eight.
 * The write-protect bit (8Eh bit 7) blocks every other write. CE, SCLK and I/O have pulldowns: an undriven I/O reads 0.
 *
 * Time is the machine's: a second passes every (clock x multiplier) T-states of `tec1gMonoTacts`, so a state file or
 * a replay keeps it; the host sets the clock at power-on from the host's time (`tec1gRtcPoke`, journaled), as the Next
 * reads its RTC. The registers and the 31 bytes of RAM are the battery's: a RESET or a hard reset keeps them.
 */

#define RTC_REG_SECONDS 0u
#define RTC_REG_MINUTES 1u
#define RTC_REG_HOURS 2u
#define RTC_REG_DATE 3u
#define RTC_REG_MONTH 4u
#define RTC_REG_DAY 5u
#define RTC_REG_YEAR 6u
#define RTC_REG_CONTROL 7u
#define RTC_REG_TRICKLE 8u
#define RTC_CLOCK_REGS 9u
#define RTC_RAM_SIZE 31u

/* The board's latch */
static uint8_t rtcLatch;
/* The chip: the time and control registers, the RAM, the read copy, the pending time writes */
static uint8_t rtcRegs[RTC_CLOCK_REGS] = {0u, 0u, 0u, 1u, 1u, 1u, 0u, 0u, 0x5cu};
static uint8_t rtcRam[RTC_RAM_SIZE];
static uint8_t rtcReadCopy[8];
static uint8_t rtcPending[8];
static uint8_t rtcPendingMask;
/* The time base: T-states into the current second, and the counter value last accounted for */
static uint32_t rtcTactsInSecond;
static uint32_t rtcLastTacts;
/* The transfer: phase 0 idle (CE low), 1 command, 2 write data, 3 read data, 4 ignoring */
static uint8_t rtcPhase;
static uint8_t rtcShift;
static uint8_t rtcBitCount;
static uint8_t rtcCommand;
static uint8_t rtcAddress;
static uint8_t rtcOutByte;
static uint8_t rtcOutDriving;
static uint8_t rtcOutBit;

static uint8_t rtcBcdIncrement(uint8_t bcd) {
  uint8_t low = (uint8_t)((bcd & 0x0fu) + 1u);
  if (low > 9u) return (uint8_t)(((bcd >> 4) + 1u) << 4);
  return (uint8_t)((bcd & 0xf0u) | low);
}

static uint8_t rtcBcdToBin(uint8_t bcd) { return (uint8_t)((bcd >> 4) * 10u + (bcd & 0x0fu)); }

/* Days in the month; leap years every fourth year of 2000-2099 (the datasheet's leap-year compensation "up to 2100") */
static uint8_t rtcDaysInMonth(uint8_t month, uint8_t year) {
  static const uint8_t days[12] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  if (month < 1u || month > 12u) return 31u;
  if (month == 2u && (year % 4u) == 0u) return 29u;
  return days[month - 1u];
}

/* One second of the clock chain: seconds, minutes, hours (12- or 24-hour), date, day of week, month, year */
static void rtcTickSecond(void) {
  uint8_t s = (uint8_t)(rtcRegs[RTC_REG_SECONDS] & 0x7fu);
  s = rtcBcdIncrement(s);
  if (s < 0x60u) { rtcRegs[RTC_REG_SECONDS] = s; return; }
  rtcRegs[RTC_REG_SECONDS] = 0u;
  uint8_t m = rtcBcdIncrement(rtcRegs[RTC_REG_MINUTES] & 0x7fu);
  if (m < 0x60u) { rtcRegs[RTC_REG_MINUTES] = m; return; }
  rtcRegs[RTC_REG_MINUTES] = 0u;
  uint8_t h = rtcRegs[RTC_REG_HOURS];
  uint8_t newDay = 0u;
  if (h & 0x80u) {
    /* 12-hour: 12 -> 1 keeps AM/PM; 11 -> 12 toggles it, and 11 PM -> 12 AM is midnight */
    uint8_t pm = (uint8_t)(h & 0x20u);
    uint8_t hour = (uint8_t)(h & 0x1fu);
    if (hour == 0x12u) hour = 0x01u;
    else {
      hour = rtcBcdIncrement(hour);
      if (hour == 0x12u) {
        if (pm) newDay = 1u;
        pm ^= 0x20u;
      }
    }
    rtcRegs[RTC_REG_HOURS] = (uint8_t)(0x80u | pm | hour);
  } else {
    uint8_t hour = rtcBcdIncrement((uint8_t)(h & 0x3fu));
    if (hour >= 0x24u) { hour = 0u; newDay = 1u; }
    rtcRegs[RTC_REG_HOURS] = hour;
  }
  if (!newDay) return;
  uint8_t dow = (uint8_t)(rtcRegs[RTC_REG_DAY] & 0x07u);
  rtcRegs[RTC_REG_DAY] = dow >= 7u ? 1u : (uint8_t)(dow + 1u);
  uint8_t year = rtcBcdToBin(rtcRegs[RTC_REG_YEAR]);
  uint8_t month = rtcBcdToBin((uint8_t)(rtcRegs[RTC_REG_MONTH] & 0x1fu));
  uint8_t date = rtcBcdIncrement((uint8_t)(rtcRegs[RTC_REG_DATE] & 0x3fu));
  if (rtcBcdToBin(date) <= rtcDaysInMonth(month, year)) { rtcRegs[RTC_REG_DATE] = date; return; }
  rtcRegs[RTC_REG_DATE] = 1u;
  uint8_t nextMonth = rtcBcdIncrement((uint8_t)(rtcRegs[RTC_REG_MONTH] & 0x1fu));
  if (nextMonth <= 0x12u) { rtcRegs[RTC_REG_MONTH] = nextMonth; return; }
  rtcRegs[RTC_REG_MONTH] = 1u;
  rtcRegs[RTC_REG_YEAR] = rtcRegs[RTC_REG_YEAR] >= 0x99u ? 0u : rtcBcdIncrement(rtcRegs[RTC_REG_YEAR]);
}

/* Brings the clock up to the machine's time; the CH flag (seconds bit 7) stops the oscillator */
static void rtcAdvance(void) {
  const uint32_t now = tec1gMonoTacts;
  const uint32_t elapsed = now - rtcLastTacts;
  rtcLastTacts = now;
  if (rtcRegs[RTC_REG_SECONDS] & 0x80u) return;
  const uint32_t second = tec1gClockFrequency * tec1gClockMultiplier;
  if (second == 0u) return;
  rtcTactsInSecond += elapsed;
  while (rtcTactsInSecond >= second) {
    rtcTactsInSecond -= second;
    rtcTickSecond();
  }
}

static uint8_t rtcWriteProtected(void) { return (uint8_t)(rtcRegs[RTC_REG_CONTROL] & 0x80u); }

/* A clock register as read: the read copy for the time, the registers themselves for control and trickle */
static uint8_t rtcReadClock(uint8_t address) {
  if (address < 7u) return rtcReadCopy[address];
  if (address < RTC_CLOCK_REGS) return rtcRegs[address];
  return 0u; /* no storage at 9-30 (datasheet "Burst mode"); Klive reads 00h */
}

static void rtcStoreByte(uint8_t value) {
  const uint8_t ram = (uint8_t)(rtcCommand & 0x40u);
  if (ram) {
    if (rtcAddress < RTC_RAM_SIZE && !rtcWriteProtected()) rtcRam[rtcAddress] = value;
    return;
  }
  if (rtcAddress == RTC_REG_CONTROL) {
    rtcRegs[RTC_REG_CONTROL] = (uint8_t)(value & 0x80u);
    return;
  }
  if (rtcWriteProtected()) return;
  if (rtcAddress == RTC_REG_TRICKLE) rtcRegs[RTC_REG_TRICKLE] = value;
  else if (rtcAddress < 7u) {
    rtcPending[rtcAddress] = value;
    rtcPendingMask |= (uint8_t)(1u << rtcAddress);
  }
}

/* The byte a read sends next: the register at the address */
static void rtcLoadOutByte(void) {
  rtcOutByte = (rtcCommand & 0x40u) ? (rtcAddress < RTC_RAM_SIZE ? rtcRam[rtcAddress] : 0u) : rtcReadClock(rtcAddress);
  rtcOutBit = 0u;
}

/* The command byte is in: decide the transfer */
static void rtcCommandDone(void) {
  rtcCommand = rtcShift;
  rtcBitCount = 0u;
  rtcShift = 0u;
  if (!(rtcCommand & 0x80u)) {
    rtcPhase = 4u;
    return;
  }
  rtcAddress = (uint8_t)((rtcCommand >> 1) & 0x1fu);
  if (rtcAddress == 31u) rtcAddress = 0u; /* the burst starts at address 0 */
  if (rtcCommand & 0x01u) {
    rtcPhase = 3u;
    rtcLoadOutByte();
  } else {
    rtcPhase = 2u;
  }
}

static uint8_t rtcIsBurst(void) { return (uint8_t)(((rtcCommand >> 1) & 0x1fu) == 31u); }

/* The I/O line as both ends drive it: the chip's bit during a read, the board's bit 7 with /WE low, else the pulldown */
static uint8_t rtcIoLevel(void) {
  if (rtcOutDriving) return (uint8_t)((rtcOutByte >> rtcOutBit) & 1u);
  if (!(rtcLatch & 0x20u)) return (uint8_t)((rtcLatch >> 7) & 1u);
  return 0u;
}

static void rtcCeRise(void) {
  rtcAdvance();
  for (uint32_t i = 0u; i < 7u; i++) rtcReadCopy[i] = rtcRegs[i];
  rtcPhase = 1u;
  rtcShift = 0u;
  rtcBitCount = 0u;
  rtcPendingMask = 0u;
  rtcOutDriving = 0u;
}

static void rtcCeFall(void) {
  rtcOutDriving = 0u;
  rtcPhase = 0u;
  if (!rtcPendingMask) return;
  /* A clock burst write is transferred only when all eight registers came in (the eighth is the control) */
  if (rtcIsBurst() && !(rtcCommand & 0x40u) && (rtcPendingMask & 0x7fu) != 0x7fu) {
    rtcPendingMask = 0u;
    return;
  }
  rtcAdvance();
  for (uint32_t i = 0u; i < 7u; i++) {
    if (rtcPendingMask & (1u << i)) rtcRegs[i] = rtcPending[i];
  }
  /* Writing the seconds resets the countdown chain */
  if (rtcPendingMask & 1u) rtcTactsInSecond = 0u;
  rtcPendingMask = 0u;
}

static void rtcClockRise(void) {
  const uint8_t in = rtcIoLevel();
  rtcOutDriving = 0u; /* the chip lets go of I/O at each rising edge */
  switch (rtcPhase) {
    case 1u:
      rtcShift |= (uint8_t)(in << rtcBitCount);
      if (++rtcBitCount == 8u) rtcCommandDone();
      break;
    case 2u:
      rtcShift |= (uint8_t)(in << rtcBitCount);
      if (++rtcBitCount == 8u) {
        rtcStoreByte(rtcShift);
        rtcShift = 0u;
        rtcBitCount = 0u;
        if (rtcIsBurst()) rtcAddress++;
        else rtcPhase = 4u; /* additional clocks are ignored */
      }
      break;
    default:
      break;
  }
}

static void rtcClockFall(void) {
  if (rtcPhase != 3u) return;
  /* The first data bit goes out on the first falling edge after the command; then one bit per falling edge */
  if (rtcOutDriving || rtcBitCount > 0u) {
    if (++rtcOutBit == 8u) {
      if (rtcIsBurst()) rtcAddress++;
      rtcLoadOutByte();
    }
  }
  rtcBitCount = 1u;
  rtcOutDriving = 1u;
}

static void tec1gRtcCardReset(void) {
  /* RESET clears the board's latch: CE low ends any transfer; the chip keeps its time and RAM */
  if (rtcLatch & 0x10u) rtcCeFall();
  rtcLatch = 0u;
  rtcPhase = 0u;
  rtcOutDriving = 0u;
}

static uint8_t tec1gRtcCardRead(uint16_t address, uint8_t *value) {
  if ((address & 0xffu) != 0xfcu) return 0u;
  *value = (uint8_t)(0xfeu | rtcIoLevel());
  return 1u;
}

static void tec1gRtcCardWrite(uint16_t address, uint8_t value) {
  if ((address & 0xffu) != 0xfcu) return;
  const uint8_t old = rtcLatch;
  rtcLatch = value;
  const uint8_t ce = (uint8_t)(value & 0x10u), oldCe = (uint8_t)(old & 0x10u);
  const uint8_t clk = (uint8_t)(value & 0x40u), oldClk = (uint8_t)(old & 0x40u);
  if (ce && !oldCe) {
    rtcCeRise();
    return;
  }
  if (!ce) {
    if (oldCe) rtcCeFall();
    return;
  }
  if (clk && !oldClk) rtcClockRise();
  else if (!clk && oldClk) rtcClockFall();
}

/*
 * The host's access (`tec1gRtcPoke`/`tec1gRtcPeek`): addresses 0-8 the clock registers in Table 3's order (seconds to
 * trickle charge), 20h-3Eh the RAM. A poke is journaled host input; a peek has no side effects.
 */
void tec1gRtcPoke(uint32_t address, uint32_t value) {
  rtcAdvance();
  if (address < RTC_CLOCK_REGS) {
    rtcRegs[address] = (uint8_t)value;
    if (address == RTC_REG_SECONDS) rtcTactsInSecond = 0u;
  } else if (address >= 0x20u && address < 0x20u + RTC_RAM_SIZE) {
    rtcRam[address - 0x20u] = (uint8_t)value;
  }
}

uint32_t tec1gRtcPeek(uint32_t address) {
  if (address < RTC_CLOCK_REGS) {
    /* The time as it is now, without moving the time base: a peek must not change the run */
    const uint32_t savedLast = rtcLastTacts, savedIn = rtcTactsInSecond;
    uint8_t saved[RTC_CLOCK_REGS];
    for (uint32_t i = 0u; i < RTC_CLOCK_REGS; i++) saved[i] = rtcRegs[i];
    rtcAdvance();
    const uint8_t value = rtcRegs[address];
    for (uint32_t i = 0u; i < RTC_CLOCK_REGS; i++) rtcRegs[i] = saved[i];
    rtcLastTacts = savedLast;
    rtcTactsInSecond = savedIn;
    return value;
  }
  if (address >= 0x20u && address < 0x20u + RTC_RAM_SIZE) return rtcRam[address - 0x20u];
  return 0u;
}
