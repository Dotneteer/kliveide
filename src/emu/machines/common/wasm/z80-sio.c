/*
 * A Zilog Z80 SIO, asynchronous modes only (`dev/plans/RC2014_PLAN.md` §3.3, D6), shared by any machine with one: the
 * RC2014 Pro and Zed Pro. Klive's own code, written from the Z80 Family User's Manual as the research pack
 * `dev/research/rc2014/README.md` §7.2 records it (RP; its page numbers are the manual's).
 *
 * - **Two channels**, A = 0 and B = 1. Each has a control and a data port. The control port's WR0 points at the register of
 *   the next control access; after that access the pointer is 0 again.
 * - **Receive**: three characters deep. A fourth replaces the third, which is then marked as overrun. Overrun and parity stay
 *   until the error reset command; framing goes with its character.
 * - **Transmit**: one buffer before the shift register.
 * - **Interrupts**: in priority order A receive, A transmit, B receive, B transmit. The acknowledge puts the cause under
 *   service, which blocks it and all below it until `RETI` or the command 7. The vector is WR2, or with "status affects
 *   vector" the cause in its bits 3-1. External/status interrupts never happen: CTS and DCD are grounded, and the terminal
 *   sends no break.
 *
 * The line's far end is a terminal of 8 data bits, no parity and one stop bit. A channel set to another format reads and
 * sends what the wire then carries. Two things are Klive's own choices: the terminal leaves the line idle until the chip
 * has its whole character, and a break shows nothing on it.
 *
 * The synchronous modes (WR4 bits 3-2 = 00) are left out: such a channel neither sends nor receives, and choosing one is
 * counted (`sioSyncWrites`). WR6 and WR7, the sync characters, are kept and unused, and so are WR0's CRC commands.
 *
 * ASSUMED: RR3-RR7 and channel A's RR2 read 00h (RP Q11); the bits of a short character above its data read 1, and so does its
 * parity bit's place; on an idle line a character moves to the shift register after one bit time; an error left in RR1
 * raises no interrupt once the receive buffer is empty.
 *
 * The including core defines, before including this file:
 *   SIO_CLOCK_SCALE()    T-states of the CPU per serial clock (1 when both run on one clock; the IDE's multiplier)
 *   SIO_SEND(ch, byte)   a character reached the terminal of a channel
 *   SIO_INT(active)      the INT output changed, or may have: 1 is low, asking
 *   SIO_LINE_READY(ch)   the receiver or RTS may let the terminal send again
 *   SIO_RX_ABORT(ch)     a reset met a character on the line
 * and calls `sioAcknowledge` at the CPU's interrupt acknowledge and `sioReturn` at `RETI`.
 *
 * Every name here is `sio*`: one core includes one chip.
 */

#ifndef SIO_SEND
#error "Define SIO_CLOCK_SCALE, SIO_SEND, SIO_INT, SIO_LINE_READY and SIO_RX_ABORT before including z80-sio.c"
#endif

/* RR0 */
#define SIO_RX_AVAILABLE 0x01u
#define SIO_INT_PENDING 0x02u
#define SIO_TX_EMPTY 0x04u
#define SIO_DCD 0x08u
#define SIO_CTS 0x20u
#define SIO_UNDERRUN 0x40u
/* RR1 */
#define SIO_ALL_SENT 0x01u
#define SIO_PARITY 0x10u
#define SIO_OVERRUN 0x20u
#define SIO_FRAMING 0x40u

#define SIO_FIFO 3u

enum { SIO_TX_IDLE, SIO_TX_LOADING, SIO_TX_SHIFTING };

/* The write registers; [0] is the pointer to the next one */
static uint8_t sioWr[2][8];
static uint8_t sioPointer[2];
/* The receive buffer, the oldest character first, and the errors each came with */
static uint8_t sioRxData[2][SIO_FIFO];
static uint8_t sioRxErrors[2][SIO_FIFO];
static uint8_t sioRxCount[2];
/* The character last read: an empty buffer reads it again */
static uint8_t sioRxLast[2];
/* Parity and overrun until the error reset command */
static uint8_t sioLatched[2];
/* "Interrupt on the first character": the next one interrupts; and it did */
static uint8_t sioRxArmed[2];
static uint8_t sioRxFirst[2];
static uint8_t sioTxData[2];
static uint8_t sioTxShift[2];
static uint8_t sioTxFull[2];
static uint8_t sioTxPhase[2];
static uint8_t sioTxPending[2];
static uint32_t sioTxLeft[2];
/* The causes under service, a bit each, by `sioCauses`' numbers */
static uint8_t sioUnderService;
static uint32_t sioSyncWrites;

static inline uint8_t sioAsync(uint32_t ch) { return (sioWr[ch][4] & 0x0cu) != 0u; }

static inline uint8_t sioErrors(uint32_t ch) {
  return (uint8_t)(sioLatched[ch] | (sioRxCount[ch] ? sioRxErrors[ch][0] : 0u));
}
/* The character at the head came with an error that counts as a special condition. Parity does in one mode only */
static inline uint8_t sioSpecial(uint32_t ch) {
  if (!sioRxCount[ch]) return 0u;
  const uint8_t mode = (sioWr[ch][1] >> 3) & 3u;
  return sioErrors(ch) & (mode == 2u ? SIO_PARITY | SIO_OVERRUN | SIO_FRAMING : SIO_OVERRUN | SIO_FRAMING);
}
static inline uint8_t sioRxAsks(uint32_t ch) {
  const uint8_t mode = (sioWr[ch][1] >> 3) & 3u;
  if (mode == 0u || !sioRxCount[ch]) return 0u;
  return mode == 1u ? sioRxFirst[ch] || sioSpecial(ch) : 1u;
}

/* The causes that ask, a bit each: 0 A receive, 1 A transmit, 2 B receive, 3 B transmit. The lowest bit comes first */
static uint8_t sioCauses(void) {
  uint8_t causes = 0u;
  for (uint32_t ch = 0u; ch < 2u; ch++) {
    if (sioRxAsks(ch)) causes |= (uint8_t)(1u << (ch * 2u));
    if (sioTxPending[ch]) causes |= (uint8_t)(2u << (ch * 2u));
  }
  return causes;
}
static inline uint8_t sioLowestBit(uint8_t bits) { return (uint8_t)(bits & (0u - bits)); }

/* The cause the chip asks an interrupt for: the first one, unless it or one before it is under service */
static uint8_t sioAsksFor(void) {
  const uint8_t first = sioLowestBit(sioCauses());
  const uint8_t served = sioLowestBit(sioUnderService);
  return first && (!served || first < served) ? first : 0u;
}
static inline uint8_t sioIntActive(void) { return sioAsksFor() ? 1u : 0u; }

/* What channel B's RR2 reads, and the acknowledge puts on the bus */
static uint8_t sioVector(void) {
  uint8_t status = 3u;
  if (!(sioWr[1][1] & 0x04u)) return sioWr[1][2];
  switch (sioLowestBit(sioCauses())) {
    case 1u:
      status = sioSpecial(0u) ? 7u : 6u;
      break;
    case 2u:
      status = 4u;
      break;
    case 4u:
      status = sioSpecial(1u) ? 3u : 2u;
      break;
    case 8u:
      status = 0u;
      break;
    default:
      break;
  }
  return (uint8_t)((sioWr[1][2] & 0xf1u) | (status << 1));
}

/* The CPU acknowledges an interrupt: the vector, or FFh when this chip did not ask */
static uint8_t sioAcknowledge(void) {
  const uint8_t cause = sioAsksFor();
  if (!cause) return 0xffu;
  const uint8_t vector = sioVector();
  sioUnderService |= cause;
  SIO_INT(sioIntActive());
  return vector;
}
/* `RETI`, or the command 7: the first cause under service is done */
static void sioReturn(void) {
  sioUnderService &= (uint8_t)(sioUnderService - 1u);
  SIO_INT(sioIntActive());
}

static inline uint8_t sioTransmitting(uint32_t ch) { return sioTxPhase[ch] != SIO_TX_IDLE ? 1u : 0u; }
/* RTS high asks the terminal to stop. A program that raises it does so once the transmitter is empty (RP §7.2) */
static inline uint8_t sioRtsHigh(uint32_t ch) { return !(sioWr[ch][5] & 0x02u) && !sioTransmitting(ch) ? 1u : 0u; }
/* The receiver takes no character without losing one, or takes none at all */
static inline uint8_t sioReceiverOff(uint32_t ch) { return !(sioWr[ch][3] & 0x01u) || !sioAsync(ch) ? 1u : 0u; }
static inline uint8_t sioReceiverFull(uint32_t ch) { return sioReceiverOff(ch) || sioRxCount[ch] >= SIO_FIFO ? 1u : 0u; }

static uint32_t sioBitTacts(uint32_t ch) {
  static const uint8_t multiplier[4] = {1u, 16u, 32u, 64u};
  return multiplier[sioWr[ch][4] >> 6] * SIO_CLOCK_SCALE();
}
/* Data bits of WR3 (receive) and WR5 (transmit): 5, 7, 6, 8 */
static inline uint32_t sioDataBits(uint8_t code) { return 5u + ((code & 1u) << 1) + ((code >> 1) & 1u); }
/* A character's length for data bits, with its start, parity and stop bits. Stop bits come in halves: 1, 1.5, 2 */
static uint32_t sioCharacterTactsOf(uint32_t ch, uint32_t dataBits) {
  const uint8_t format = sioWr[ch][4];
  const uint32_t halves = 2u * (1u + dataBits + (format & 1u)) + 1u + ((format >> 2) & 3u);
  return halves * sioBitTacts(ch) / 2u;
}
/* A character of the terminal: always 8 data bits and a stop bit */
static uint32_t sioLineTacts(uint32_t ch) { return 10u * sioBitTacts(ch); }

static uint8_t sioParityOf(uint32_t ch, uint32_t value) {
  uint32_t p = value;
  p ^= p >> 4;
  p ^= p >> 2;
  p ^= p >> 1;
  /* --- WR4 bit 1: even parity */
  return (uint8_t)((p ^ ((sioWr[ch][4] >> 1) & 1u) ^ 1u) & 1u);
}

/* A character of the terminal has arrived in full; 0 when one is lost */
static uint8_t sioReceive(uint32_t ch, uint8_t line) {
  uint8_t taken = 1u;
  if (sioReceiverOff(ch)) return 0u;
  /* --- The wire after the start bit: 8 data bits, then the stop bit and the idle line */
  const uint32_t wire = line | 0xffffff00u;
  const uint32_t bits = sioDataBits(sioWr[ch][3] >> 6);
  const uint32_t mask = (1u << bits) - 1u;
  const uint32_t parity = sioWr[ch][4] & 1u;
  uint8_t errors = 0u;
  if (parity && ((wire >> bits) & 1u) != sioParityOf(ch, wire & mask)) errors |= SIO_PARITY;
  if (!((wire >> (bits + parity)) & 1u)) errors |= SIO_FRAMING;
  if (sioRxCount[ch] == SIO_FIFO) {
    errors |= SIO_OVERRUN;
    taken = 0u;
  } else {
    sioRxCount[ch]++;
  }
  sioRxData[ch][sioRxCount[ch] - 1u] = (uint8_t)((wire & mask) | ~mask);
  sioRxErrors[ch][sioRxCount[ch] - 1u] = errors;
  if (sioRxArmed[ch]) {
    sioRxArmed[ch] = 0u;
    sioRxFirst[ch] = 1u;
  }
  SIO_INT(sioIntActive());
  return taken;
}

/* What the terminal reads of a character sent now */
static uint8_t sioOnTheWire(uint32_t ch, uint8_t value) {
  const uint32_t bits = sioDataBits((sioWr[ch][5] >> 5) & 3u);
  const uint32_t mask = (1u << bits) - 1u;
  uint32_t wire = value & mask;
  if (!(sioWr[ch][4] & 1u) || sioParityOf(ch, wire)) wire |= 1u << bits;
  return (uint8_t)(wire | (0xffffffffu << (bits + 1u)));
}

/* The transmitter moves on by `tacts`. What a step has left over goes to the next character, so a stream keeps its rate */
static void sioTransmitAdvance(uint32_t ch, uint32_t tacts) {
  while (sioTxPhase[ch] != SIO_TX_IDLE) {
    if (tacts < sioTxLeft[ch]) {
      sioTxLeft[ch] -= tacts;
      return;
    }
    tacts -= sioTxLeft[ch];
    if (sioTxPhase[ch] == SIO_TX_SHIFTING) {
      /* --- During a break the line is low, whatever is shifted out */
      if (!(sioWr[ch][5] & 0x10u)) SIO_SEND(ch, sioOnTheWire(ch, sioTxShift[ch]));
    }
    if (!sioTxFull[ch] || !(sioWr[ch][5] & 0x08u) || !sioAsync(ch)) {
      sioTxPhase[ch] = SIO_TX_IDLE;
      /* --- RTS may rise now */
      SIO_LINE_READY(ch);
      return;
    }
    sioTxShift[ch] = sioTxData[ch];
    sioTxFull[ch] = 0u;
    sioTxPhase[ch] = SIO_TX_SHIFTING;
    sioTxLeft[ch] = sioCharacterTactsOf(ch, sioDataBits((sioWr[ch][5] >> 5) & 3u));
    /* --- The buffer became empty: the one moment a transmit interrupt comes from */
    if (sioWr[ch][1] & 0x02u) sioTxPending[ch] = 1u;
    SIO_INT(sioIntActive());
  }
}
/* A character waits, the transmitter is on, and nothing is on the line */
static void sioTransmitStart(uint32_t ch) {
  if (sioTxPhase[ch] != SIO_TX_IDLE || !sioTxFull[ch] || !(sioWr[ch][5] & 0x08u) || !sioAsync(ch)) return;
  sioTxPhase[ch] = SIO_TX_LOADING;
  sioTxLeft[ch] = sioBitTacts(ch);
}

/* A read register as it is now; no side effect */
static uint8_t sioPeekRegister(uint32_t ch, uint32_t number) {
  switch (number) {
    case 0u:
      return (uint8_t)((sioRxCount[ch] ? SIO_RX_AVAILABLE : 0u) | (ch == 0u && sioCauses() ? SIO_INT_PENDING : 0u) |
                       (sioTxFull[ch] ? 0u : SIO_TX_EMPTY) | SIO_DCD | SIO_CTS | SIO_UNDERRUN);
    case 1u:
      return (uint8_t)(sioErrors(ch) | (sioTxFull[ch] || sioTransmitting(ch) ? 0u : SIO_ALL_SENT));
    case 2u:
      return ch == 1u ? sioVector() : 0u;
    default:
      return 0u;
  }
}
static uint8_t sioReadControl(uint32_t ch) {
  const uint8_t value = sioPeekRegister(ch, sioPointer[ch]);
  sioPointer[ch] = 0u;
  return value;
}

static uint8_t sioReadData(uint32_t ch) {
  if (sioRxCount[ch]) {
    sioRxLast[ch] = sioRxData[ch][0];
    sioLatched[ch] |= sioRxErrors[ch][0] & (SIO_PARITY | SIO_OVERRUN);
    for (uint32_t i = 1u; i < SIO_FIFO; i++) {
      sioRxData[ch][i - 1u] = sioRxData[ch][i];
      sioRxErrors[ch][i - 1u] = sioRxErrors[ch][i];
    }
    sioRxCount[ch]--;
  }
  sioRxFirst[ch] = 0u;
  SIO_INT(sioIntActive());
  SIO_LINE_READY(ch);
  return sioRxLast[ch];
}

static void sioWriteData(uint32_t ch, uint8_t value) {
  sioTxData[ch] = value;
  sioTxFull[ch] = 1u;
  sioTxPending[ch] = 0u;
  sioTransmitStart(ch);
  SIO_INT(sioIntActive());
}

/* The command 3, or RESET for both: transmitter and receiver off, RTS high, no interrupts. The vector stays */
static void sioResetChannel(uint32_t ch) {
  for (uint32_t i = 0u; i < 8u; i++) {
    if (i != 2u) sioWr[ch][i] = 0u;
  }
  sioPointer[ch] = 0u;
  sioRxCount[ch] = 0u;
  sioLatched[ch] = 0u;
  sioRxArmed[ch] = 0u;
  sioRxFirst[ch] = 0u;
  sioTxFull[ch] = 0u;
  sioTxPhase[ch] = SIO_TX_IDLE;
  sioTxLeft[ch] = 0u;
  sioTxPending[ch] = 0u;
  /* --- Channel A's reset also resets the interrupt priority (E7-2) */
  if (ch == 0u) sioUnderService = 0u;
  SIO_RX_ABORT(ch);
}

static void sioCommand(uint32_t ch, uint8_t command) {
  switch (command) {
    case 3u:
      sioResetChannel(ch);
      break;
    case 4u:
      sioRxArmed[ch] = 1u;
      break;
    case 5u:
      sioTxPending[ch] = 0u;
      break;
    case 6u:
      sioLatched[ch] = 0u;
      /* --- The errors of the character at the head are what RR1 shows, so they go too */
      if (sioRxCount[ch]) sioRxErrors[ch][0] = 0u;
      break;
    case 7u:
      if (ch == 0u) sioReturn();
      break;
    default:
      /* --- 1 is a synchronous mode's, 2 resets the external interrupts, which never come */
      break;
  }
}

static void sioWriteControl(uint32_t ch, uint8_t value) {
  const uint32_t number = sioPointer[ch];
  if (number == 0u) {
    sioPointer[ch] = value & 7u;
    sioCommand(ch, (value >> 3) & 7u);
  } else {
    sioPointer[ch] = 0u;
    sioWr[ch][number] = value;
    if (number == 1u) {
      /* --- "The first character" is the next one from here */
      sioRxArmed[ch] = ((value >> 3) & 3u) == 1u ? 1u : 0u;
      if (!(value & 0x02u)) sioTxPending[ch] = 0u;
    }
    if (number == 3u && !(value & 1u)) SIO_RX_ABORT(ch);
    if (number == 4u && !sioAsync(ch)) sioSyncWrites++;
    sioTransmitStart(ch);
  }
  SIO_INT(sioIntActive());
  SIO_LINE_READY(ch);
}

/* /RESET, which this chip has a pin for */
static void sioReset(void) {
  sioResetChannel(0u);
  sioResetChannel(1u);
}
static void sioPowerOn(void) {
  sioWr[0][2] = sioWr[1][2] = 0u;
  sioRxLast[0] = sioRxLast[1] = 0u;
  sioSyncWrites = 0u;
  sioReset();
}
