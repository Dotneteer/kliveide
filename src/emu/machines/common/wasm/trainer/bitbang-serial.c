/*
 * A bit-banged serial line (`dev/plans/TEC1G_PLAN.md` §3.7, D14), shared by the trainer boards whose software drives
 * a port bit as TX and polls one as RX, with no UART: the TEC-1G's FTDI link now, the Southern Cross's later.
 *
 * - **TX decoder**: the core reports every write of the TX bit (`bbsTxWrite`). From idle (1), a falling edge starts a
 *   frame; the decoder samples the line at the centre of each bit at the configured baud, at the CPU clock now: the
 *   start bit (must still be 0, else a glitch and back to idle), 8 data bits LSB first, and one stop bit (a 0 there is
 *   a framing error). Because it counts real T-states, MON3's 4802 baud reads as 4800 and a slow clock garbles,
 *   as on the board (RP §10).
 * - **RX generator**: the host queues bytes (`bbsRxQueue`); each goes out as start, 8 data LSB first and two stop bits
 *   (8-N-2, MON3's framing, RP §10), back to back while the queue has more, idle 1 otherwise. The level at an
 *   instant is computed from the schedule when the CPU reads the RX bit (`bbsRxLevel`): no per-instruction work.
 *
 * Time is the including core's free-running T-state counter (`BBS_NOW()`), compared wrap-safe.
 *
 * The including core defines, before including this file:
 *   BBS_NOW()                   a free-running 32-bit T-state counter
 *   BBS_CLOCK_HZ()              the CPU clock now, in Hz, times the IDE's multiplier
 *   BBS_ON_TX_BYTE(b, err)      a byte decoded from TX (err: a framing error)
 *   BBS_ON_RX_BYTE(b)           a byte starts going out on RX
 *
 * Every name here is `bbs*`: one core includes one serial line. Line state is machine state; the host's two queues
 * are too, so a state file keeps a transfer in flight.
 */

#ifndef BBS_NOW
#error "Define BBS_NOW before including bitbang-serial.c"
#endif

#define BBS_TX_CAPACITY 1024u
#define BBS_RX_CAPACITY 8192u
/* Bits per RX frame: start, 8 data, 2 stop */
#define BBS_RX_FRAME_BITS 11u

static uint32_t bbsBaud = 4800u;

/* --- TX: the line as last written, and the frame being decoded */
static uint8_t bbsTxLevel = 1u;
static uint8_t bbsTxBusy;
static uint32_t bbsTxStart;
/* The next bit to sample: 0 start, 1-8 data, 9 stop */
static uint8_t bbsTxBit;
static uint8_t bbsTxByte;
/* Decoded bytes for the host: value in bits 0-7, bit 8 a framing error */
static uint16_t bbsTxRing[BBS_TX_CAPACITY];
static uint32_t bbsTxHead;
static uint32_t bbsTxTail;
static uint32_t bbsTxFramingErrors;

/* --- RX: the host's bytes and the frame on the line */
static uint8_t bbsRxRing[BBS_RX_CAPACITY];
static uint32_t bbsRxHead;
static uint32_t bbsRxTail;
static uint8_t bbsRxBusy;
static uint32_t bbsRxStart;
static uint8_t bbsRxByte;

/* One bit's length in T-states, as a 16.16 fixed-point value, so 833.3 T stays exact over a frame */
static uint64_t bbsBitTacts16(void) {
  uint32_t baud = bbsBaud ? bbsBaud : 1u;
  return ((uint64_t)BBS_CLOCK_HZ() << 16) / baud;
}

/* The T-state offset of bit `n`'s centre (n + 1/2 bits) or start (n bits) from a frame's start */
static uint32_t bbsBitCentre(uint32_t n) { return (uint32_t)((bbsBitTacts16() * (2u * n + 1u)) >> 17); }
static uint32_t bbsBitStart(uint32_t n) { return (uint32_t)((bbsBitTacts16() * n) >> 16); }

static void bbsTxPush(uint16_t entry) {
  if (bbsTxHead - bbsTxTail >= BBS_TX_CAPACITY) bbsTxTail++;
  bbsTxRing[bbsTxHead & (BBS_TX_CAPACITY - 1u)] = entry;
  bbsTxHead++;
}

/* Samples every bit centre up to `now` at the line's level so far */
static void bbsTxAdvance(uint32_t now) {
  while (bbsTxBusy) {
    uint32_t at = bbsTxStart + bbsBitCentre(bbsTxBit);
    if ((int32_t)(now - at) < 0) return;
    if (bbsTxBit == 0u) {
      if (bbsTxLevel) {
        bbsTxBusy = 0u;
        return;
      }
    } else if (bbsTxBit <= 8u) {
      if (bbsTxLevel) bbsTxByte |= (uint8_t)(1u << (bbsTxBit - 1u));
    } else {
      const uint8_t error = bbsTxLevel ? 0u : 1u;
      if (error) bbsTxFramingErrors++;
      bbsTxPush((uint16_t)(bbsTxByte | (error << 8)));
      BBS_ON_TX_BYTE(bbsTxByte, error);
      bbsTxBusy = 0u;
      return;
    }
    bbsTxBit++;
  }
}

/* The CPU wrote the TX bit */
static void bbsTxWrite(uint8_t level) {
  const uint32_t now = BBS_NOW();
  bbsTxAdvance(now);
  level = level ? 1u : 0u;
  if (!bbsTxBusy && bbsTxLevel && !level) {
    bbsTxBusy = 1u;
    bbsTxStart = now;
    bbsTxBit = 0u;
    bbsTxByte = 0u;
  }
  bbsTxLevel = level;
}

/*
 * The board set the TX line without a CPU write, as a RESET that clears the latch driving it does: the line takes the
 * level, and a frame being decoded is dropped (a line held low is a break, not a byte)
 */
static void bbsTxForce(uint8_t level) {
  bbsTxBusy = 0u;
  bbsTxLevel = level ? 1u : 0u;
}

/* Starts the next queued byte at `at`, or goes idle */
static void bbsRxNext(uint32_t at) {
  if (bbsRxHead == bbsRxTail) {
    bbsRxBusy = 0u;
    return;
  }
  bbsRxByte = bbsRxRing[bbsRxTail & (BBS_RX_CAPACITY - 1u)];
  bbsRxTail++;
  bbsRxBusy = 1u;
  bbsRxStart = at;
  BBS_ON_RX_BYTE(bbsRxByte);
}

/* The RX line's level now, as the CPU reads it */
static uint8_t bbsRxLevel(void) {
  const uint32_t now = BBS_NOW();
  if (!bbsRxBusy) {
    if (bbsRxHead == bbsRxTail) return 1u;
    bbsRxNext(now);
  }
  for (;;) {
    const uint32_t elapsed = now - bbsRxStart;
    if (elapsed < bbsBitStart(BBS_RX_FRAME_BITS)) break;
    bbsRxNext(bbsRxStart + bbsBitStart(BBS_RX_FRAME_BITS));
    if (!bbsRxBusy) return 1u;
  }
  const uint32_t elapsed = now - bbsRxStart;
  uint32_t bit = 0u;
  while (bit + 1u < BBS_RX_FRAME_BITS && elapsed >= bbsBitStart(bit + 1u)) bit++;
  if (bit == 0u) return 0u;
  if (bit <= 8u) return (uint8_t)((bbsRxByte >> (bit - 1u)) & 1u);
  return 1u;
}

/* The RX level now without moving the schedule (a debugger's view): a queued byte that has not started reads idle */
static uint8_t bbsRxPeekLevel(void) {
  if (!bbsRxBusy) return 1u;
  const uint32_t elapsed = BBS_NOW() - bbsRxStart;
  if (elapsed >= bbsBitStart(BBS_RX_FRAME_BITS)) return 1u;
  uint32_t bit = 0u;
  while (bit + 1u < BBS_RX_FRAME_BITS && elapsed >= bbsBitStart(bit + 1u)) bit++;
  if (bit == 0u) return 0u;
  if (bit <= 8u) return (uint8_t)((bbsRxByte >> (bit - 1u)) & 1u);
  return 1u;
}

/* Power-on: the line idle, both queues empty; the baud stays (a host setting) */
static void bbsReset(void) {
  bbsTxLevel = 1u;
  bbsTxBusy = 0u;
  bbsTxHead = bbsTxTail = 0u;
  bbsTxFramingErrors = 0u;
  bbsRxHead = bbsRxTail = 0u;
  bbsRxBusy = 0u;
}
