/*
 * The board's optional modules (`dev/research/z80-mbc2/README.md` §11): the clock (a DS3231) and the 16-pin port expander
 * (an MCP23017). The printer adapter on the expander's pins comes with milestone (g).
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

/* RESET: IOS turns on the pull-ups of GPA0 and GPA2 only (RP §11); the rest is the chip's own reset state */
static void mbc2ResetGpio(void) {
  for (uint32_t i = 0u; i < 2u; i++) {
    mbc2GpioLatch[i] = 0u;
    mbc2GpioDirection[i] = 0xffu;
    mbc2GpioPullUp[i] = 0u;
  }
  if (mbc2GpioPresent) mbc2GpioPullUp[0] = 0x05u;
}

/* A port's pins: an output shows its latch; an input what drives it, else its pull-up, else low (a floating pin) */
static uint8_t mbc2GpioPins(uint32_t port) {
  const uint8_t inputs = mbc2GpioDirection[port];
  const uint8_t outside = (uint8_t)((mbc2GpioLevel[port] & mbc2GpioDriven[port]) | (mbc2GpioPullUp[port] & ~mbc2GpioDriven[port]));
  return (uint8_t)((mbc2GpioLatch[port] & ~inputs) | (outside & inputs));
}

/* The write operations 03h-08h, in pairs: latch, direction, pull-up. Without the module they do nothing */
static void mbc2GpioWrite(uint8_t operation, uint8_t value) {
  if (!mbc2GpioPresent) return;
  const uint32_t index = operation - 0x03u;
  uint8_t *registers = index < 2u ? mbc2GpioLatch : index < 4u ? mbc2GpioDirection : mbc2GpioPullUp;
  registers[index & 1u] = value;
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
