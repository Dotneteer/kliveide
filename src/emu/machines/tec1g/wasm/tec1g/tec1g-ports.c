/*
 * The TEC-1G I/O ports (`dev/research/tec-1g/README.md` §5; plan §2.3, §3.3, D8).
 *
 * Two 74HCT138s decode A0-A7 with /IORQ and /M1 (RP §5.1); A8-A15 are never decoded:
 *   U10  A3-A6 all 0 (a diode OR), A7 ignored      ports 00-07, mirrored at 80-87
 *   U12  A3-A7 all 1 (U11A)                        ports F8-FF
 * Ports 08-7F and 88-F7 select nothing. Neither decoder takes /RD or /WR, so an IN from a latch port clocks the
 * pull-ups' FFh into that latch, and an OUT to an input port is lost (RP §5.2, DERIVED, Q6) - as on the TEC-1.
 *
 * `tec1gDecodePort` returns a device, not a port number (G3): the I/O log records the device, so FFh (the system
 * latch) and "no device" (IO_LOG_NO_DEVICE, FFh) never meet. The numbers are `src/common/tec1g/portMap.ts`'s.
 */

#define TEC1G_DEV_KEYS 0u
#define TEC1G_DEV_DIGITS 1u
#define TEC1G_DEV_SEGS 2u
#define TEC1G_DEV_SIMP 3u
#define TEC1G_DEV_LCD_INST 4u
#define TEC1G_DEV_EXP05 5u
#define TEC1G_DEV_EXP06 6u
#define TEC1G_DEV_GLCD_INST 7u
#define TEC1G_DEV_LCD_DATA 8u
#define TEC1G_DEV_GLCD_DATA 9u
/* F8h-FDh: the connector selects, devices 10-15 */
#define TEC1G_DEV_SEL_F8 10u
#define TEC1G_DEV_MATRIX 16u
#define TEC1G_DEV_SYSLATCH 17u
#define TEC1G_DEV_NONE 0xffu

/* The display latches (U16, U17); RESET clears them with the system latch (RP §5.2) */
static uint8_t tec1gDigitLatch;
static uint8_t tec1gSegmentLatch;
/* Fn, the keypad's shift key: held or not (on D5 through D7, not on the encoder; RP §5.2) */
static uint8_t tec1gFnDown;
/* When each latch was last strobed, for the I/O panel */
static uint32_t tec1gLastDigitWriteFrame;
static uint32_t tec1gLastDigitWriteTact;
static uint32_t tec1gLastSegmentWriteFrame;
static uint32_t tec1gLastSegmentWriteTact;
static uint32_t tec1gLastLatchWriteFrame;
static uint32_t tec1gLastLatchWriteTact;

static inline uint8_t tec1gDecodePort(uint16_t address) {
  const uint8_t a = (uint8_t)address;
  if ((a & 0x78u) == 0u) {
    const uint8_t low = a & 0x07u;
    if (low == 4u) return (a & 0x80u) ? TEC1G_DEV_LCD_DATA : TEC1G_DEV_LCD_INST;
    if (low == 7u) return (a & 0x80u) ? TEC1G_DEV_GLCD_DATA : TEC1G_DEV_GLCD_INST;
    return low;
  }
  if ((a & 0xf8u) == 0xf8u) {
    const uint8_t low = a & 0x07u;
    if (low == 6u) return TEC1G_DEV_MATRIX;
    if (low == 7u) return TEC1G_DEV_SYSLATCH;
    return (uint8_t)(TEC1G_DEV_SEL_F8 + low);
  }
  return TEC1G_DEV_NONE;
}

/* Port 00h: the encoder's code on D0-D4, Fn on D5 (0 while held), D6-D7 the pull-ups (RP §5.2) */
static inline uint8_t tec1gReadKeys(void) {
  uint8_t value = (uint8_t)(0xe0u | (kpdCode & 0x1fu));
  if (tec1gFnDown) value &= (uint8_t)~0x20u;
  return value;
}

/* Port 03h (U18): CONFIG K P E, EXPAND read back, CART, G.INPUT, /KDA, serial RX (RP §5.2) */
static inline uint8_t tec1gReadSystemInput(void) {
  uint8_t value = tec1gConfig;
  if (tec1gSystemLatch & TEC1G_LATCH_EXPAND) value |= 0x08u;
  if (tec1gCart) value |= 0x10u;
  if (tec1gGInput) value |= 0x20u;
  if (!kpdDa) value |= 0x40u;
  if (tec1gSerialRxLevel()) value |= 0x80u;
  return value;
}

static void tec1gResetPorts(void) {
  tec1gDigitLatch = 0u;
  tec1gSegmentLatch = 0u;
  tec1gLastDigitWriteFrame = 0u;
  tec1gLastDigitWriteTact = 0u;
  tec1gLastSegmentWriteFrame = 0u;
  tec1gLastSegmentWriteTact = 0u;
  tec1gLastLatchWriteFrame = 0u;
  tec1gLastLatchWriteTact = 0u;
}

static void tec1gStrobeDigits(uint8_t value) {
  const uint8_t changed = (uint8_t)(tec1gDigitLatch ^ value);
  tec1gDigitLatch = value;
  tec1gLastDigitWriteFrame = tec1gFrames;
  tec1gLastDigitWriteTact = tec1gFrameTacts;
  tec1gDisplayUpdate();
  tec1gSpeakerUpdate(value);
  if (changed & 0x40u) tec1gSerialTxChanged((value & 0x40u) ? 1u : 0u);
}

static void tec1gStrobeSegments(uint8_t value) {
  tec1gSegmentLatch = value;
  tec1gLastSegmentWriteFrame = tec1gFrames;
  tec1gLastSegmentWriteTact = tec1gFrameTacts;
  tec1gDisplayUpdate();
}

static void tec1gStrobeSystemLatch(uint8_t value) {
  tec1gLastLatchWriteFrame = tec1gFrames;
  tec1gLastLatchWriteTact = tec1gFrameTacts;
  tec1gSetSystemLatch(value);
}

static uint8_t tec1gCpuReadPortDecoded(uint16_t address, uint8_t device) {
  switch (device) {
    case TEC1G_DEV_KEYS:
      return tec1gReadKeys();
    case TEC1G_DEV_DIGITS:
      tec1gStrobeDigits(TEC1G_OPEN_BUS);
      return TEC1G_OPEN_BUS;
    case TEC1G_DEV_SEGS:
      tec1gStrobeSegments(TEC1G_OPEN_BUS);
      return TEC1G_OPEN_BUS;
    case TEC1G_DEV_SIMP:
      return tec1gReadSystemInput();
    case TEC1G_DEV_LCD_INST:
      return tec1gLcdRead(0u);
    case TEC1G_DEV_LCD_DATA:
      return tec1gLcdRead(1u);
    case TEC1G_DEV_MATRIX:
      return tec1gMatrixRead((uint8_t)(address >> 8));
    case TEC1G_DEV_SYSLATCH:
      tec1gStrobeSystemLatch(TEC1G_OPEN_BUS);
      return TEC1G_OPEN_BUS;
    default: {
      uint8_t value = TEC1G_OPEN_BUS;
      if (tec1gCardsRead(address, device, &value)) return value;
      return TEC1G_OPEN_BUS;
    }
  }
}

static uint8_t tec1gCpuReadPort(uint16_t address) {
  const uint8_t device = tec1gDecodePort(address);
  const uint8_t value = tec1gCpuReadPortDecoded(address, device);
  z80IoLogRecord(address, value, Z80_IO_LOG_READ, device);
  return value;
}

static void tec1gCpuWritePort(uint16_t address, uint8_t value) {
  const uint8_t device = tec1gDecodePort(address);
  z80IoLogRecord(address, value, 0u, device);
  switch (device) {
    case TEC1G_DEV_DIGITS:
      tec1gStrobeDigits(value);
      break;
    case TEC1G_DEV_SEGS:
      tec1gStrobeSegments(value);
      break;
    case TEC1G_DEV_LCD_INST:
      tec1gLcdWrite(0u, value);
      break;
    case TEC1G_DEV_LCD_DATA:
      tec1gLcdWrite(1u, value);
      break;
    case TEC1G_DEV_SYSLATCH:
      tec1gStrobeSystemLatch(value);
      break;
    case TEC1G_DEV_KEYS:
    case TEC1G_DEV_SIMP:
    case TEC1G_DEV_MATRIX:
      /* An input buffer enabled against the CPU's own drive: nothing is stored (Q6) */
      break;
    default:
      tec1gCardsWrite(address, device, value);
      break;
  }
}

/* The IDE's port access: a read here has no side effects (it strobes no latch, moves no LCD counter) */
uint32_t tec1gReadPort(uint32_t address) {
  switch (tec1gDecodePort((uint16_t)address)) {
    case TEC1G_DEV_KEYS:
      return tec1gReadKeys();
    case TEC1G_DEV_SIMP:
      /* The peek: reading RX through the line would start the host's next queued byte */
      return tec1gPeekSystemInput();
    case TEC1G_DEV_LCD_INST:
      return tec1gLcdPeekStatus();
    case TEC1G_DEV_MATRIX:
      return tec1gMatrixRead((uint8_t)(address >> 8));
    default: {
      /* A card's read changes nothing (the test card's register, the RTC's I/O line) */
      uint8_t value = TEC1G_OPEN_BUS;
      if (tec1gCardsRead((uint16_t)address, tec1gDecodePort((uint16_t)address), &value)) return value;
      return TEC1G_OPEN_BUS;
    }
  }
}
void tec1gWritePort(uint32_t address, uint32_t value) { tec1gCpuWritePort((uint16_t)address, (uint8_t)value); }

/* Fn, the keypad's shift: held or released. It is not on the encoder and raises no NMI (RP §6.1) */
void tec1gSetFn(uint32_t down) { tec1gFnDown = down ? 1u : 0u; }

uint32_t tec1gDecodeDevice(uint32_t address) { return tec1gDecodePort((uint16_t)address); }
uint32_t tec1gGetDigitLatch(void) { return tec1gDigitLatch; }
uint32_t tec1gGetSegmentLatch(void) { return tec1gSegmentLatch; }
uint32_t tec1gGetLastDigitWriteFrame(void) { return tec1gLastDigitWriteFrame; }
uint32_t tec1gGetLastDigitWriteTact(void) { return tec1gLastDigitWriteTact; }
uint32_t tec1gGetLastSegmentWriteFrame(void) { return tec1gLastSegmentWriteFrame; }
uint32_t tec1gGetLastSegmentWriteTact(void) { return tec1gLastSegmentWriteTact; }
uint32_t tec1gGetLastLatchWriteFrame(void) { return tec1gLastLatchWriteFrame; }
uint32_t tec1gGetLastLatchWriteTact(void) { return tec1gLastLatchWriteTact; }
