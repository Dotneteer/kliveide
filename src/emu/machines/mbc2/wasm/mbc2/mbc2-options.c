/*
 * The board's optional modules (`dev/research/z80-mbc2/README.md` §11): the clock (a DS3231) and the 16-pin port expander
 * (an MCP23017), with a printer adapter on the expander's pins.
 */

/* --- The clock: milliseconds since 2000-01-01 00:00 local time. The host sets it; machine time moves it on, so a
 * --- replay reads the same times. A program cannot set it: no IOS operation does. */
static uint8_t mbc2RtcPresent;
static uint64_t mbc2RtcMs;
/* The seven bytes DATETIME gives, taken at its first read */
static uint8_t mbc2RtcLatch[7];
/* The module's temperature sensor has nothing to measure here: a room at 25 degrees C, Klive's choice */
#define MBC2_RTC_TEMPERATURE 25u

static inline void mbc2RtcEndFrame(void) { mbc2RtcMs += 1000u / MBC2_FRAMES_PER_SECOND; }

static void mbc2RtcTake(void) {
  static const uint8_t monthDays[12] = { 31u, 28u, 31u, 30u, 31u, 30u, 31u, 31u, 30u, 31u, 30u, 31u };
  const uint32_t seconds = (uint32_t)(mbc2RtcMs / 1000u);
  uint32_t days = seconds / 86400u;
  uint32_t year = 0u;
  /* --- 2000 is a leap year, and so is every fourth year to 2099 */
  for (;;) {
    const uint32_t length = (year & 3u) == 0u ? 366u : 365u;
    if (days < length) break;
    days -= length;
    year++;
  }
  uint32_t month = 0u;
  for (;;) {
    const uint32_t length = monthDays[month] + (month == 1u && (year & 3u) == 0u ? 1u : 0u);
    if (days < length) break;
    days -= length;
    month++;
  }
  mbc2RtcLatch[0] = (uint8_t)(seconds % 60u);
  mbc2RtcLatch[1] = (uint8_t)(seconds / 60u % 60u);
  mbc2RtcLatch[2] = (uint8_t)(seconds / 3600u % 24u);
  mbc2RtcLatch[3] = (uint8_t)(days + 1u);
  mbc2RtcLatch[4] = (uint8_t)(month + 1u);
  mbc2RtcLatch[5] = (uint8_t)(year % 100u);
  mbc2RtcLatch[6] = MBC2_RTC_TEMPERATURE;
}

/* Seconds since 2000-01-01 00:00, local time */
void mbc2SetRtc(uint32_t present, uint32_t seconds) {
  mbc2RtcPresent = present ? 1u : 0u;
  mbc2RtcMs = (uint64_t)seconds * 1000u;
}
uint32_t mbc2GetRtc(void) { return mbc2RtcPresent ? (uint32_t)(mbc2RtcMs / 1000u) : 0u; }

/* --- The expander: port A is index 0, port B index 1 */
static uint8_t mbc2GpioPresent;
static uint8_t mbc2GpioLatch[2];
static uint8_t mbc2GpioDirection[2] = { 0xffu, 0xffu };
static uint8_t mbc2GpioPullUp[2];
/* What the outside puts on the pins: the level of those it drives */
static uint8_t mbc2GpioDriven[2];
static uint8_t mbc2GpioLevel[2];

/* --- The printer adapter: a Centronics port on the expander's pins (RP §11.1). Port A is the control lines */
#define MBC2_SPP_STROBE 0x01u /* low: the byte on port B is valid */
#define MBC2_SPP_AUTOFD 0x02u /* low: the printer adds a line feed to a carriage return */
#define MBC2_SPP_INIT 0x04u   /* low: the printer resets */
#define MBC2_SPP_STATUS 0xf8u /* the printer's own lines: ACK, BUSY, PAPEREND, SELECT, ERROR */
/* On line, with paper, idle and without an error: what CP/M's list device waits for. Klive's printer always is */
#define MBC2_SPP_READY 0xc8u
static uint8_t mbc2PrinterPresent;
/* SETSPP was given: WRSPP and GETSPP work until RESET */
static uint8_t mbc2SppMode;
/* What SETSPP chose for AUTOFD: the bit high for no automatic line feed */
static uint8_t mbc2SppAutofd;
/* STROBE as the printer last saw it */
static uint8_t mbc2PrinterStrobe = 1u;
/* What was printed, for the host; the oldest byte goes when nobody takes it */
#define MBC2_PRINTER_RING 0x8000u
static uint8_t mbc2PrinterRing[MBC2_PRINTER_RING];
static uint32_t mbc2PrinterHead;
static uint32_t mbc2PrinterTail;

/* RESET: IOS turns on the pull-ups of GPA0 and GPA2 only (RP §11); the rest is the chip's own reset state */
static void mbc2ResetGpio(void) {
  for (uint32_t i = 0u; i < 2u; i++) {
    mbc2GpioLatch[i] = 0u;
    mbc2GpioDirection[i] = 0xffu;
    mbc2GpioPullUp[i] = 0u;
  }
  if (mbc2GpioPresent) mbc2GpioPullUp[0] = 0x05u;
  mbc2SppMode = 0u;
  mbc2PrinterStrobe = 1u;
}

/* A port's pins: an output shows its latch; an input what drives it, else its pull-up, else low (a floating pin) */
static uint8_t mbc2GpioPins(uint32_t port) {
  const uint8_t inputs = mbc2GpioDirection[port];
  /* --- The printer holds its status lines; nothing else is connected with it */
  const uint8_t driven = mbc2PrinterPresent ? (port == 0u ? MBC2_SPP_STATUS : 0u) : mbc2GpioDriven[port];
  const uint8_t level = mbc2PrinterPresent ? MBC2_SPP_READY : mbc2GpioLevel[port];
  const uint8_t outside = (uint8_t)((level & driven) | (mbc2GpioPullUp[port] & ~driven));
  return (uint8_t)((mbc2GpioLatch[port] & ~inputs) | (outside & inputs));
}

static void mbc2PrinterPut(uint8_t value) {
  if (mbc2PrinterHead - mbc2PrinterTail >= MBC2_PRINTER_RING) mbc2PrinterTail++;
  mbc2PrinterRing[mbc2PrinterHead++ & (MBC2_PRINTER_RING - 1u)] = value;
}

/* The pins may have changed: a falling STROBE prints port B, whoever moved it - WRSPP or a program with the GPIO operations */
static void mbc2PrinterWatch(void) {
  if (!mbc2PrinterPresent) return;
  const uint8_t control = mbc2GpioPins(0u);
  const uint8_t strobe = control & MBC2_SPP_STROBE;
  if (mbc2PrinterStrobe && !strobe) {
    const uint8_t value = mbc2GpioPins(1u);
    mbc2PrinterPut(value);
    if (value == 0x0du && !(control & MBC2_SPP_AUTOFD)) mbc2PrinterPut(0x0au);
  }
  mbc2PrinterStrobe = strobe;
}

/* SETSPP: the expander's pins become the printer port until RESET; any value but 0 asks for the automatic line feed (RP §11.1) */
static void mbc2SppSetup(uint8_t value) {
  if (!mbc2GpioPresent) return;
  mbc2SppMode = 1u;
  mbc2SppAutofd = value ? 0u : MBC2_SPP_AUTOFD;
  mbc2GpioLatch[0] = (uint8_t)(MBC2_SPP_STROBE | MBC2_SPP_INIT | mbc2SppAutofd);
  mbc2GpioDirection[0] = MBC2_SPP_STATUS;
  mbc2GpioDirection[1] = 0u;
  mbc2GpioPullUp[0] = 0xffu;
  mbc2PrinterWatch();
  /* --- The INIT pulse that follows resets a printer that has nothing in its buffer: no trace of it */
}

/* WRSPP: the byte on port B and a STROBE pulse, without a look at BUSY */
static void mbc2SppWrite(uint8_t value) {
  if (!mbc2SppMode) return;
  const uint8_t control = (uint8_t)(0xfcu | mbc2SppAutofd);
  mbc2GpioLatch[1] = value;
  mbc2GpioLatch[0] = control;
  mbc2PrinterWatch();
  mbc2GpioLatch[0] = control | MBC2_SPP_STROBE;
  mbc2PrinterWatch();
}

/* GETSPP: the printer's lines over a 1 that says the port is on, or 00h */
static uint8_t mbc2SppStatus(void) {
  return mbc2SppMode ? (uint8_t)((mbc2GpioPins(0u) & MBC2_SPP_STATUS) | 1u) : 0u;
}

/* The write operations 03h-08h, in pairs: latch, direction, pull-up. Without the module they do nothing */
static void mbc2GpioWrite(uint8_t operation, uint8_t value) {
  if (!mbc2GpioPresent) return;
  const uint32_t index = operation - 0x03u;
  uint8_t *registers = index < 2u ? mbc2GpioLatch : index < 4u ? mbc2GpioDirection : mbc2GpioPullUp;
  registers[index & 1u] = value;
  mbc2PrinterWatch();
}

void mbc2SetGpioPresent(uint32_t present) {
  mbc2GpioPresent = present ? 1u : 0u;
  mbc2ResetGpio();
}
/* What drives a port from outside: a bit of `driven` is a pin with something on it, at the level in `level` */
void mbc2SetGpioInputs(uint32_t port, uint32_t driven, uint32_t level) {
  mbc2GpioDriven[port & 1u] = (uint8_t)driven;
  mbc2GpioLevel[port & 1u] = (uint8_t)level;
}
uint32_t mbc2GetGpioPins(uint32_t port) { return mbc2GpioPresent ? mbc2GpioPins(port & 1u) : 0u; }
uint32_t mbc2GetGpioDirection(uint32_t port) { return mbc2GpioDirection[port & 1u]; }
uint32_t mbc2GetGpioDriven(uint32_t port) { return mbc2GpioDriven[port & 1u]; }

/* The adapter needs the expander under it */
void mbc2SetPrinterPresent(uint32_t present) {
  mbc2PrinterPresent = present && mbc2GpioPresent ? 1u : 0u;
  mbc2PrinterHead = mbc2PrinterTail = 0u;
  mbc2ResetGpio();
}
uint32_t mbc2GetPrinterMode(void) { return mbc2SppMode; }
/* What was printed and not taken yet: the count, the byte `index` places from the oldest, and taking the oldest `count` */
uint32_t mbc2GetPrinterPending(void) { return mbc2PrinterHead - mbc2PrinterTail; }
uint32_t mbc2GetPrinterByte(uint32_t index) { return mbc2PrinterRing[(mbc2PrinterTail + index) & (MBC2_PRINTER_RING - 1u)]; }
void mbc2SetPrinterTaken(uint32_t count) {
  const uint32_t pending = mbc2PrinterHead - mbc2PrinterTail;
  mbc2PrinterTail += count < pending ? count : pending;
}
