/*
 * The TEC-1 I/O ports (`dev/research/tec-1/README.md` §5, §6; plan §2.3, §3.4).
 *
 * The second 74LS138 decodes A0-A2 (and A3 from the 1B Rev.1 on) with /IORQ. A8-A15 are not decoded, so `OUT
 * (C),A` reaches the port in C at any B; ports repeat every 8 (or 16). /RD and /WR are not decoder inputs, so a
 * read strobes a latch exactly as a write does:
 *
 *   0  IN   the 74C923's code on D0-D4; D5 Shift, low while held (1B on; a 47k pull-up otherwise); D6 undriven,
 *           or /DA through the JMON 4k7 resistor (low while a key is held); D7 undriven
 *   1  OUT  the digit latch: bits 0-5 the digits (bit 0 the rightmost), bit 6 nothing, bit 7 the speaker
 *   2  OUT  the segment latch: bit 0 a, 1 f, 2 g, 3 b, 4 dp, 5 c, 6 e, 7 d
 *   3-7     nothing on the bare board
 *
 * An IN from 1 or 2 clocks the open bus into the latch and itself reads the open bus (Q5). RESET clears
 * neither latch: the 8212s' CLR is tied to +5V (TE10 p66; RP §5).
 *
 * The open bus: FFh (Q1), except D6 where the resistor drives it: low while the encoder's DA is high
 * (RP §6, TN-KBD note 3: the weak drive shows on every read of an undriven D6).
 */

#define TEC1_OPEN_BUS 0xffu

/* The two latches */
static uint8_t tec1DigitLatch;
static uint8_t tec1SegmentLatch;
/* The Shift key (not on the encoder): held or not */
static uint8_t tec1ShiftDown;
/* When each latch was last strobed: the frame and the T-state in it, for the I/O panel */
static uint32_t tec1LastDigitWriteFrame;
static uint32_t tec1LastDigitWriteTact;
static uint32_t tec1LastSegmentWriteFrame;
static uint32_t tec1LastSegmentWriteTact;

/* What a read sees where nothing drives the bus */
static inline uint8_t tec1OpenBus(void) {
  return tec1ResistorFitted && kpdDa ? (uint8_t)(TEC1_OPEN_BUS & ~0x40u) : TEC1_OPEN_BUS;
}

/* Port 0 as the CPU reads it: the encoder's code, Shift, and the open bus above */
static inline uint8_t tec1ReadKeys(void) {
  uint8_t value = (uint8_t)((tec1OpenBus() & 0xe0u) | (kpdCode & 0x1fu));
  if (tec1ShiftFitted && tec1ShiftDown) value &= (uint8_t)~0x20u;
  return value;
}

static void tec1ResetPorts(uint8_t powerOn) {
  if (powerOn) {
    tec1DigitLatch = 0u;
    tec1SegmentLatch = 0u;
    tec1ShiftDown = 0u;
  }
  tec1LastDigitWriteFrame = 0u;
  tec1LastDigitWriteTact = 0u;
  tec1LastSegmentWriteFrame = 0u;
  tec1LastSegmentWriteTact = 0u;
}

/* The decoded port: 0-7, or 0-15 from the 1B Rev.1 on */
static inline uint8_t tec1DecodePort(uint16_t address) { return (uint8_t)(address & tec1PortMask); }

static void tec1StrobeDigits(uint8_t value) {
  tec1DigitLatch = value;
  tec1LastDigitWriteFrame = tec1Frames;
  tec1LastDigitWriteTact = tec1FrameTacts;
  tec1OnLatchesChanged();
  tec1OnDigitLatchWritten();
}

static void tec1StrobeSegments(uint8_t value) {
  tec1SegmentLatch = value;
  tec1LastSegmentWriteFrame = tec1Frames;
  tec1LastSegmentWriteTact = tec1FrameTacts;
  tec1OnLatchesChanged();
}

static uint8_t tec1CpuReadPortDecoded(uint16_t address) {
  switch (tec1DecodePort(address)) {
    case 0u:
      return tec1ReadKeys();
    case 1u:
      tec1StrobeDigits(tec1OpenBus());
      return tec1OpenBus();
    case 2u:
      tec1StrobeSegments(tec1OpenBus());
      return tec1OpenBus();
    default:
      return tec1OpenBus();
  }
}

static uint8_t tec1CpuReadPort(uint16_t address) {
  uint8_t value = tec1CpuReadPortDecoded(address);
  z80IoLogRecord(address, value, Z80_IO_LOG_READ, tec1DecodePort(address));
  return value;
}

static void tec1CpuWritePort(uint16_t address, uint8_t value) {
  z80IoLogRecord(address, value, 0u, tec1DecodePort(address));
  switch (tec1DecodePort(address)) {
    case 1u:
      tec1StrobeDigits(value);
      break;
    case 2u:
      tec1StrobeSegments(value);
      break;
    default:
      /* Port 0 enables the encoder's outputs against the CPU and stores nothing; 3-15 reach nothing */
      break;
  }
}

/* The IDE's port access: a read here has no side effects (it strobes no latch) */
uint32_t tec1ReadPort(uint32_t address) {
  return tec1DecodePort((uint16_t)address) == 0u ? tec1ReadKeys() : tec1OpenBus();
}
void tec1WritePort(uint32_t address, uint32_t value) { tec1CpuWritePort((uint16_t)address, (uint8_t)value); }

/* Shift (1B on): held or released. It is not on the encoder and raises no NMI (RP §6) */
void tec1SetShift(uint32_t down) { tec1ShiftDown = down ? 1u : 0u; }

uint32_t tec1GetDigitLatch(void) { return tec1DigitLatch; }
uint32_t tec1GetSegmentLatch(void) { return tec1SegmentLatch; }
uint32_t tec1GetLastDigitWriteFrame(void) { return tec1LastDigitWriteFrame; }
uint32_t tec1GetLastDigitWriteTact(void) { return tec1LastDigitWriteTact; }
uint32_t tec1GetLastSegmentWriteFrame(void) { return tec1LastSegmentWriteFrame; }
uint32_t tec1GetLastSegmentWriteTact(void) { return tec1LastSegmentWriteTact; }
