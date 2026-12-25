/*
 * A Dallas DS1302 clock chip with its battery (`dev/plans/RC2014_PLAN.md` §9 (h)): the RC2014's real-time clock module.
 * Klive's own code, written from the DS1302 datasheet as the research pack `dev/research/rc2014/README.md` §13 records it (RP).
 *
 * Three wires: CE, SCLK and one data line both ways. With CE high, eight rising edges take a command byte, bit 0 first: bit 7 is 1,
 * bit 6 the RAM (or the clock), bits 5-1 the address, bit 0 a read. Then come data bytes: written at the rising edge, read after the
 * falling one. Address 31 is a burst: the clock's first eight registers, or the 31 bytes of RAM, one after the other.
 *
 * - The time a program reads is the time at CE's rising edge; the time it writes is set when CE falls. A burst write to the
 *   clock counts only with all eight registers.
 * - The time runs in steps of a frame. Writing the seconds starts a second anew.
 * - ASSUMED: write protection is off when the battery comes in, and the addresses with no register read 0.
 *
 * The host gives the time (`Ds1302SetTime`); the battery keeps the RAM, so the host stores it (`Ds1302RamPtr`).
 *
 * The including core defines DS1302_EXPORT_PREFIX, and calls `ds1302Lines` when a line changes, `ds1302Elapse` as time passes.
 */

#ifndef DS1302_EXPORT_PREFIX
#error "Define DS1302_EXPORT_PREFIX before including ds1302.c"
#endif
#define DS1302_JOIN2(a, b) a##b
#define DS1302_JOIN(a, b) DS1302_JOIN2(a, b)
#define DS1302_EXPORT(name) DS1302_JOIN(DS1302_EXPORT_PREFIX, name)

#define DS1302_RAM_SIZE 31u
enum { DS_SECONDS, DS_MINUTES, DS_HOURS, DS_DATE, DS_MONTH, DS_DAY, DS_YEAR, DS_CONTROL, DS_TRICKLE, DS_REGISTERS };

/* The registers as a program reads them, in BCD; a copy taken at CE's rise, and what waits for CE's fall */
static uint8_t dsRegisters[DS_REGISTERS];
static uint8_t dsShown[DS_REGISTERS];
static uint8_t dsWritten[DS_REGISTERS];
static uint32_t dsWrittenMask;
static uint8_t dsRam[DS1302_RAM_SIZE];
static uint32_t dsMilliseconds;
/* The lines, and the transfer: bits seen since CE rose, up to the end of the command; then the byte and its bit */
static uint8_t dsCe, dsClock;
static uint8_t dsCommand, dsBits, dsByte, dsAt;
static uint8_t dsDrives, dsOut;

static inline uint32_t dsFromBcd(uint8_t v) { return (v >> 4) * 10u + (v & 0x0fu); }
static inline uint8_t dsToBcd(uint32_t v) { return (uint8_t)(((v / 10u) << 4) | (v % 10u)); }

static uint32_t dsDaysInMonth(uint32_t month, uint32_t year) {
  static const uint8_t days[12] = {31u, 28u, 31u, 30u, 31u, 30u, 31u, 31u, 30u, 31u, 30u, 31u};
  if (month == 2u && year % 4u == 0u) return 29u;
  return month >= 1u && month <= 12u ? days[month - 1u] : 31u;
}

/* The next hour; 1 at midnight. With bit 7 the hours go 12, 1 ... 11, and bit 5 is PM */
static uint8_t dsNextHour(void) {
  const uint8_t value = dsRegisters[DS_HOURS];
  if (!(value & 0x80u)) {
    const uint32_t hour = dsFromBcd(value & 0x3fu) + 1u;
    dsRegisters[DS_HOURS] = hour >= 24u ? 0u : dsToBcd(hour);
    return hour >= 24u;
  }
  const uint32_t hour = dsFromBcd(value & 0x1fu) + 1u;
  uint8_t pm = value & 0x20u;
  if (hour == 12u) pm ^= 0x20u;
  dsRegisters[DS_HOURS] = (uint8_t)(0x80u | pm | dsToBcd(hour > 12u ? 1u : hour));
  return hour == 12u && !pm;
}

static void dsNextSecond(void) {
  uint32_t v = dsFromBcd(dsRegisters[DS_SECONDS] & 0x7fu) + 1u;
  dsRegisters[DS_SECONDS] = v >= 60u ? 0u : dsToBcd(v);
  if (v < 60u) return;
  v = dsFromBcd(dsRegisters[DS_MINUTES] & 0x7fu) + 1u;
  dsRegisters[DS_MINUTES] = v >= 60u ? 0u : dsToBcd(v);
  if (v < 60u || !dsNextHour()) return;
  const uint32_t day = dsRegisters[DS_DAY] & 7u;
  dsRegisters[DS_DAY] = (uint8_t)(day >= 7u ? 1u : day + 1u);
  const uint32_t month = dsFromBcd(dsRegisters[DS_MONTH] & 0x1fu);
  const uint32_t year = dsFromBcd(dsRegisters[DS_YEAR]);
  v = dsFromBcd(dsRegisters[DS_DATE] & 0x3fu) + 1u;
  if (v <= dsDaysInMonth(month, year)) {
    dsRegisters[DS_DATE] = dsToBcd(v);
    return;
  }
  dsRegisters[DS_DATE] = 1u;
  dsRegisters[DS_MONTH] = month >= 12u ? 1u : dsToBcd(month + 1u);
  if (month >= 12u) dsRegisters[DS_YEAR] = dsToBcd((year + 1u) % 100u);
}

/* Time passes, unless the program stopped the oscillator (bit 7 of the seconds) */
static void ds1302Elapse(uint32_t milliseconds) {
  if (dsRegisters[DS_SECONDS] & 0x80u) return;
  dsMilliseconds += milliseconds;
  while (dsMilliseconds >= 1000u) {
    dsMilliseconds -= 1000u;
    dsNextSecond();
  }
}

static inline uint8_t dsIsRam(void) { return dsCommand & 0x40u; }
static inline uint8_t dsIsBurst(void) { return (dsCommand & 0x3eu) == 0x3eu; }
static inline uint8_t dsAddress(void) { return dsIsBurst() ? dsAt : (dsCommand >> 1) & 0x1fu; }
static inline uint8_t dsProtected(void) { return dsRegisters[DS_CONTROL] & 0x80u; }

static uint8_t dsReadByte(void) {
  const uint8_t at = dsAddress();
  if (dsIsRam()) return at < DS1302_RAM_SIZE ? dsRam[at] : 0u;
  return at < DS_REGISTERS ? dsShown[at] : 0u;
}

static void dsWriteByte(uint8_t value) {
  const uint8_t at = dsAddress();
  if (dsIsRam()) {
    if (at < DS1302_RAM_SIZE && !dsProtected()) dsRam[at] = value;
  } else if (at < DS_REGISTERS && !(dsIsBurst() && at > DS_CONTROL)) {
    dsWritten[at] = value;
    dsWrittenMask |= 1u << at;
  }
}

/* CE falls: the registers written are set */
static void dsCommit(void) {
  const uint32_t mask = dsWrittenMask;
  dsWrittenMask = 0u;
  if (!mask || (dsIsBurst() && mask != 0xffu)) return;
  if (dsProtected()) {
    /* --- Only the protection itself can be written */
    if (!dsIsBurst() && (mask & (1u << DS_CONTROL))) dsRegisters[DS_CONTROL] = dsWritten[DS_CONTROL] & 0x80u;
    return;
  }
  static const uint8_t bits[DS_REGISTERS] = {0xffu, 0x7fu, 0xbfu, 0x3fu, 0x1fu, 0x07u, 0xffu, 0x80u, 0xffu};
  for (uint32_t i = 0u; i < DS_REGISTERS; i++) {
    if (mask & (1u << i)) dsRegisters[i] = dsWritten[i] & bits[i];
  }
  if (mask & (1u << DS_SECONDS)) dsMilliseconds = 0u;
}

/* The lines are now so; `data` is what the program drives, if it does */
static void ds1302Lines(uint8_t ce, uint8_t clock, uint8_t data) {
  if (!ce) {
    if (dsCe) dsCommit();
    dsCe = 0u;
    dsClock = clock;
    dsDrives = 0u;
    return;
  }
  if (!dsCe) {
    dsCe = 1u;
    dsClock = clock;
    dsCommand = dsBits = dsByte = dsAt = 0u;
    dsWrittenMask = 0u;
    for (uint32_t i = 0u; i < DS_REGISTERS; i++) dsShown[i] = dsRegisters[i];
    return;
  }
  if (clock == dsClock) return;
  dsClock = clock;
  const uint8_t commandDone = dsBits >= 8u;
  const uint8_t reads = commandDone && (dsCommand & 0x81u) == 0x81u;
  if (clock) {
    dsDrives = 0u;
    if (!commandDone) {
      dsCommand |= (uint8_t)((data ? 1u : 0u) << dsBits++);
      return;
    }
    if (reads || !(dsCommand & 0x80u)) return;
    /* --- After the byte of a single write more clocks do nothing */
    if (!dsIsBurst() && dsAt) return;
    dsByte |= (uint8_t)((data ? 1u : 0u) << (dsBits - 8u));
    if (++dsBits < 16u) return;
    dsWriteByte(dsByte);
    dsBits = 8u;
    dsByte = 0u;
    dsAt++;
    return;
  }
  if (!reads) return;
  dsOut = (dsReadByte() >> (dsBits - 8u)) & 1u;
  dsDrives = 1u;
  if (++dsBits == 16u) {
    dsBits = 8u;
    dsAt++;
  }
}

/* The data line: the chip's bit, or 0, which its own resistor to ground makes of a line nobody drives */
static inline uint8_t ds1302Data(void) { return dsDrives ? dsOut : 0u; }

/* The clock at a time of the host's, in seconds since 2000-01-01, running, in 24 hours; day 1 is Sunday */
void DS1302_EXPORT(Ds1302SetTime)(uint32_t seconds) {
  uint32_t days = seconds / 86400u;
  dsRegisters[DS_SECONDS] = dsToBcd(seconds % 60u);
  dsRegisters[DS_MINUTES] = dsToBcd(seconds / 60u % 60u);
  dsRegisters[DS_HOURS] = dsToBcd(seconds / 3600u % 24u);
  /* --- 2000-01-01 was a Saturday */
  dsRegisters[DS_DAY] = (uint8_t)((days + 6u) % 7u + 1u);
  uint32_t year = 0u;
  while (days >= (year % 4u ? 365u : 366u)) days -= year++ % 4u ? 365u : 366u;
  uint32_t month = 1u;
  while (days >= dsDaysInMonth(month, year)) days -= dsDaysInMonth(month++, year);
  dsRegisters[DS_DATE] = dsToBcd(days + 1u);
  dsRegisters[DS_MONTH] = dsToBcd(month);
  dsRegisters[DS_YEAR] = dsToBcd(year % 100u);
  dsRegisters[DS_CONTROL] = 0u;
  dsRegisters[DS_TRICKLE] = 0u;
  dsMilliseconds = 0u;
}
/* Registers 0-8, as a program reads them */
uint32_t DS1302_EXPORT(Ds1302GetRegister)(uint32_t number) { return number < DS_REGISTERS ? dsRegisters[number] : 0u; }
/* The 31 bytes that the battery keeps */
uint32_t DS1302_EXPORT(Ds1302RamPtr)(void) { return (uint32_t)(uintptr_t)dsRam; }
