/*
 * The Southern Cross I/O ports (`dev/research/southern-cross/README.md` §5; plan §2, §3.4).
 *
 * IC3, a 74HC138, decodes A0-A2 and is enabled by A7 = 1, A6 = 0 and /IORQ (and /M1 high on board 3.3,
 * which only matters for interrupt acknowledges, and this board has no interrupt source). A3-A5 and
 * A8-A15 are not decoded: every port appears 8 times in 80h-BFh, at any upper byte. /RD and /WR are not
 * decoder inputs either, so a read strobes a port exactly as a write does:
 *
 *   80h-83h  IO0-IO3: strobes to the CN1 connector, nothing on the board
 *   84h      IC1 74HC273, the segment latch: bit 0..7 = a, b, c, d, e, f, g, dp. Reset does not clear it.
 *   85h      IC4 74HC273, the scan latch: bits 0-5 the digit cathodes (bit 5 the leftmost digit),
 *            bit 6 serial TX, bit 7 the speaker. /RESET clears it.
 *   86h      IC8 74HC244 (read): bits 0-4 the 74C923's key code, bit 5 DA, bit 6 a 100K pull-up,
 *            bit 7 serial RX. A write drives the bus against the buffer and stores nothing.
 *   87h      IO7: the single-stepper add-on's strobe, nothing on the board
 *
 * An IN from 84h or 85h clocks the open bus into the latch (the latches take CLK from the decoder
 * alone) and itself reads the open bus. Every other port reads the open bus.
 */

/* The two latches */
static uint8_t scSegmentLatch;
static uint8_t scScanLatch;
/* The T-state (machine time) of the last strobe of 84h and 85h, for the I/O panel */
static uint32_t scLastSegmentWriteFrame;
static uint32_t scLastSegmentWriteTact;
static uint32_t scLastScanWriteFrame;
static uint32_t scLastScanWriteTact;

static void scResetPorts(uint8_t powerOn) {
  /* /RESET clears IC4 only; IC1's /CLR is tied high (R33 p2) */
  scScanLatch = 0u;
  if (powerOn) scSegmentLatch = 0u;
  scLastSegmentWriteFrame = 0u;
  scLastSegmentWriteTact = 0u;
  scLastScanWriteFrame = 0u;
  scLastScanWriteTact = 0u;
}

/* The decoded device of a port: 0-7 for 80h-87h and their mirrors, -1 for no device */
static inline int32_t scDecodePort(uint16_t address) {
  return ((uint8_t)address & 0xc0u) == 0x80u ? (int32_t)(address & 7u) : -1;
}

static void scStrobeSegments(uint8_t value) {
  scSegmentLatch = value;
  scLastSegmentWriteFrame = scFrames;
  scLastSegmentWriteTact = scFrameTacts;
  scOnLatchesChanged();
}

static void scStrobeScan(uint8_t value) {
  scScanLatch = value;
  scLastScanWriteFrame = scFrames;
  scLastScanWriteTact = scFrameTacts;
  scOnLatchesChanged();
  scOnScanLatchWritten();
}

static uint8_t scCpuReadPortDecoded(uint16_t address) {
  switch (scDecodePort(address)) {
    case 4:
      scStrobeSegments(SC_OPEN_BUS);
      return SC_OPEN_BUS;
    case 5:
      scStrobeScan(SC_OPEN_BUS);
      return SC_OPEN_BUS;
    case 6:
      return scReadKeyBuffer();
    default:
      return SC_OPEN_BUS;
  }
}

static uint8_t scCpuReadPort(uint16_t address) {
  uint8_t value = scCpuReadPortDecoded(address);
  z80IoLogRecord(address, value, Z80_IO_LOG_READ, (uint8_t)scDecodePort(address));
  return value;
}

static void scCpuWritePort(uint16_t address, uint8_t value) {
  z80IoLogRecord(address, value, 0u, (uint8_t)scDecodePort(address));
  switch (scDecodePort(address)) {
    case 4:
      scStrobeSegments(value);
      break;
    case 5:
      scStrobeScan(value);
      break;
    default:
      /* IO0-IO3 and IO7 strobe nothing on the board; a write to 86h stores nothing */
      break;
  }
}

/* The IDE's port access: a read here has no side effects (it does not strobe a latch) */
uint32_t scReadPort(uint32_t address) {
  switch (scDecodePort((uint16_t)address)) {
    case 6:
      return scReadKeyBuffer();
    default:
      return SC_OPEN_BUS;
  }
}
void scWritePort(uint32_t address, uint32_t value) { scCpuWritePort((uint16_t)address, (uint8_t)value); }

uint32_t scGetSegmentLatch(void) { return scSegmentLatch; }
uint32_t scGetScanLatch(void) { return scScanLatch; }
uint32_t scGetLastSegmentWriteFrame(void) { return scLastSegmentWriteFrame; }
uint32_t scGetLastSegmentWriteTact(void) { return scLastSegmentWriteTact; }
uint32_t scGetLastScanWriteFrame(void) { return scLastScanWriteFrame; }
uint32_t scGetLastScanWriteTact(void) { return scLastScanWriteTact; }
