/*
 * A 16C550 serial chip, two of them (`dev/plans/RC2014_PLAN.md` §9 (h)): the RC2014 Zed II has one, the Zed Pro II two.
 * Klive's own code, written from the TL16C550C datasheet as the research pack `dev/research/rc2014/README.md` §7.3 records
 * it (RP; the section numbers here are the datasheet's).
 *
 * - **Registers**: 0 data (with LCR bit 7 the divisor's low byte), 1 IER (its high byte), 2 IIR and FCR, 3 LCR, 4 MCR, 5 LSR,
 *   6 MSR, 7 scratch. A master reset clears IER, FCR, LCR and MCR and leaves the divisor, the scratch register and the data (T. 7-2).
 * - **FIFOs** of 16 characters each way, off after a reset: then one register each, as in a 16450. A full FIFO loses the new
 *   character; without one the new character takes the old one's place (7.7.8).
 * - **Interrupts**, the most urgent first: line status, data at the trigger level, data that waited four characters' time,
 *   transmitter empty, modem status (T. 7-5).
 * - **Autoflow** (MCR bits 5 and 1): RTS goes high at the trigger level, and low when the FIFO is empty; at level 14 it goes high
 *   when the FIFO is full, and low when there is room (7.2).
 *
 * The line's far end is a terminal of 8 data bits and no parity, as for the 68B50 (`mc6850.c`): a chip set to another format
 * reads and sends what the wire then carries. Three things are Klive's own choices: the terminal does not check stop bits, a break
 * shows nothing on it, and the delay of the transmitter's first interrupt by a character's time (7.7.3) is left out.
 *
 * ASSUMED: the divisor is 1 at power-on (the datasheet leaves it open), and 0 counts as 1.
 *
 * The including core defines, before including this file:
 *   UART_CLOCK_TACTS()        T-states of the CPU per clock of XIN
 *   UART_SEND(chip, byte)     a character reached the terminal
 *   UART_INT(active)          the interrupt outputs changed, or may have: 1 when either asks
 *   UART_LINE_READY(chip)     the receiver or RTS may let the terminal send again
 *   UART_RX_ABORT(chip)       a reset met a character on the line
 *   UART_MODEM_PINS           CTS, DSR, RI and DCD as MSR bits 4-7 has them on this board
 */

#ifndef UART_SEND
#error "Define UART_CLOCK_TACTS, UART_SEND, UART_INT, UART_LINE_READY, UART_RX_ABORT and UART_MODEM_PINS before including uart16550.c"
#endif

#define UART_COUNT 2u
#define UART_FIFO 16u

#define UART_LSR_DR 0x01u
#define UART_LSR_OE 0x02u
#define UART_LSR_PE 0x04u
#define UART_LSR_FE 0x08u
#define UART_LSR_THRE 0x20u
#define UART_LSR_TEMT 0x40u
#define UART_LSR_ERROR 0x80u
#define UART_MCR_RTS 0x02u
#define UART_MCR_LOOP 0x10u
#define UART_MCR_AFE 0x20u

typedef struct Uart {
  uint8_t ier, fcr, lcr, mcr, scr, dll, dlm;
  /* OE, and the errors of the oldest character until LSR is read */
  uint8_t lineErrors;
  uint8_t modemPins, modemDeltas;
  uint8_t rxCount, txCount;
  uint8_t rxLast;
  uint8_t txShift, txBusy;
  uint8_t threPending, timeoutPending;
  uint8_t autoHeld;
  uint8_t rxData[UART_FIFO], rxErrors[UART_FIFO], txData[UART_FIFO];
  uint32_t txLeft;
  /* T-states until a character that waits is reported; 0 is no wait */
  uint32_t timeoutLeft;
} Uart;
static Uart uarts[UART_COUNT];

static uint8_t uartReceive(uint32_t chip, uint8_t line);

static inline uint8_t uartFifoOn(const Uart *u) { return u->fcr & 1u; }
static inline uint32_t uartCapacity(const Uart *u) { return uartFifoOn(u) ? UART_FIFO : 1u; }
static inline uint32_t uartTrigger(const Uart *u) {
  static const uint8_t level[4] = {1u, 4u, 8u, 14u};
  return uartFifoOn(u) ? level[u->fcr >> 6] : 1u;
}

/* What asks for an interrupt, as IIR says it: 1 is nothing */
static uint8_t uartCause(const Uart *u) {
  if ((u->ier & 4u) && u->lineErrors) return 0x06u;
  if ((u->ier & 1u) && u->rxCount >= uartTrigger(u)) return 0x04u;
  if ((u->ier & 1u) && u->timeoutPending) return 0x0cu;
  if ((u->ier & 2u) && u->threPending) return 0x02u;
  if ((u->ier & 8u) && u->modemDeltas) return 0x00u;
  return 0x01u;
}
static inline uint8_t uartIrqActive(void) { return uartCause(&uarts[0]) != 1u || uartCause(&uarts[1]) != 1u; }
static inline void uartUpdateIrq(void) { UART_INT(uartIrqActive()); }

static inline uint8_t uartRtsHigh(uint32_t chip) {
  const Uart *u = &uarts[chip];
  return (u->mcr & UART_MCR_LOOP) || !(u->mcr & UART_MCR_RTS) || u->autoHeld ? 1u : 0u;
}
static inline uint8_t uartReceiverFull(uint32_t chip) { return uarts[chip].rxCount >= uartCapacity(&uarts[chip]); }
static inline uint8_t uartBusy(uint32_t chip) { return uarts[chip].txBusy || uarts[chip].timeoutLeft; }

static uint32_t uartBitTacts(uint32_t chip) {
  const uint32_t divisor = uarts[chip].dll | ((uint32_t)uarts[chip].dlm << 8);
  return 16u * (divisor ? divisor : 1u) * UART_CLOCK_TACTS();
}
/* Twice a character's bits: five data bits may have one and a half stop bits (T. 7-6) */
static uint32_t uartHalfBits(const Uart *u) {
  const uint32_t data = 5u + (u->lcr & 3u);
  const uint32_t stop = !(u->lcr & 4u) ? 2u : data == 5u ? 3u : 4u;
  return 2u * (1u + data + ((u->lcr >> 3) & 1u)) + stop;
}
static uint32_t uartCharacterTacts(uint32_t chip) { return uartHalfBits(&uarts[chip]) * (uartBitTacts(chip) / 2u); }

static uint8_t uartParityBit(const Uart *u, uint8_t value) {
  if (u->lcr & 0x20u) return (u->lcr & 0x10u) ? 0u : 1u;
  value ^= value >> 4;
  value ^= value >> 2;
  value ^= value >> 1;
  return (uint8_t)((value ^ ((u->lcr >> 4) & 1u) ^ 1u) & 1u);
}
/* What an 8-bit terminal reads of a character sent now: after the data bits the parity bit, then the line's idle 1s */
static uint8_t uartOnTheWire(const Uart *u, uint8_t value) {
  const uint32_t bits = 5u + (u->lcr & 3u);
  if (bits == 8u) return value;
  const uint8_t mask = (uint8_t)((1u << bits) - 1u);
  uint8_t line = (uint8_t)((value & mask) | ~mask);
  if ((u->lcr & 8u) && !uartParityBit(u, value & mask)) line &= (uint8_t)~(1u << bits);
  return line;
}

/* RTS by itself follows the FIFO */
static void uartAutoflow(uint32_t chip) {
  Uart *u = &uarts[chip];
  const uint32_t trigger = uartTrigger(u);
  if ((u->mcr & (UART_MCR_AFE | UART_MCR_RTS)) != (UART_MCR_AFE | UART_MCR_RTS)) u->autoHeld = 0u;
  else if (trigger == 14u) u->autoHeld = u->rxCount >= UART_FIFO;
  else if (u->rxCount >= trigger) u->autoHeld = 1u;
  else if (!u->rxCount) u->autoHeld = 0u;
}

/* The oldest character's errors show in LSR when it becomes the oldest (7.7.8) */
static inline void uartRevealErrors(Uart *u) {
  if (u->rxCount) u->lineErrors |= u->rxErrors[0];
}
static void uartRestartTimeout(uint32_t chip) {
  Uart *u = &uarts[chip];
  u->timeoutPending = 0u;
  u->timeoutLeft = uartFifoOn(u) && u->rxCount ? 4u * uartCharacterTacts(chip) : 0u;
}

static uint8_t uartStore(uint32_t chip, uint8_t line) {
  Uart *u = &uarts[chip];
  const uint32_t bits = 5u + (u->lcr & 3u);
  const uint8_t value = (uint8_t)(line & ((1u << bits) - 1u));
  /* --- After the data bits come the terminal's own next bits, then its stop bit */
  const uint32_t wire = line | 0xff00u;
  uint8_t errors = 0u;
  uint32_t next = bits;
  if (u->lcr & 8u) {
    if (((wire >> next) & 1u) != uartParityBit(u, value)) errors |= UART_LSR_PE;
    next++;
  }
  if (!((wire >> next) & 1u)) errors |= UART_LSR_FE;
  uint8_t kept = 1u;
  if (u->rxCount >= uartCapacity(u)) {
    kept = 0u;
    u->lineErrors |= UART_LSR_OE;
    if (!uartFifoOn(u)) {
      u->rxData[0] = value;
      u->rxErrors[0] = errors;
      uartRevealErrors(u);
    }
  } else {
    u->rxData[u->rxCount] = value;
    u->rxErrors[u->rxCount++] = errors;
    if (u->rxCount == 1u) uartRevealErrors(u);
  }
  uartRestartTimeout(chip);
  uartAutoflow(chip);
  uartUpdateIrq();
  return kept;
}
/* A character of the terminal has arrived in full; 0 when one is lost. A chip in its test loop does not hear the line */
static uint8_t uartReceive(uint32_t chip, uint8_t line) {
  return (uarts[chip].mcr & UART_MCR_LOOP) ? 0u : uartStore(chip, line);
}

/* The next character goes to the shift register, if it is idle */
static void uartLoadShift(uint32_t chip) {
  Uart *u = &uarts[chip];
  if (u->txBusy || !u->txCount) return;
  u->txShift = u->txData[0];
  u->txCount--;
  for (uint32_t i = 0u; i < u->txCount; i++) u->txData[i] = u->txData[i + 1u];
  u->txBusy = 1u;
  u->txLeft = uartCharacterTacts(chip);
  if (!u->txCount) u->threPending = 1u;
}

static void uartAdvance(uint32_t chip, uint32_t tacts) {
  Uart *u = &uarts[chip];
  uint32_t left = tacts;
  while (u->txBusy) {
    if (left < u->txLeft) {
      u->txLeft -= left;
      break;
    }
    left -= u->txLeft;
    u->txBusy = 0u;
    const uint8_t wire = uartOnTheWire(u, u->txShift);
    if (u->mcr & UART_MCR_LOOP) (void)uartStore(chip, wire);
    else if (!(u->lcr & 0x40u)) UART_SEND(chip, wire);
    uartLoadShift(chip);
    uartUpdateIrq();
  }
  if (u->timeoutLeft) {
    if (tacts < u->timeoutLeft) {
      u->timeoutLeft -= tacts;
    } else {
      u->timeoutLeft = 0u;
      u->timeoutPending = 1u;
      uartUpdateIrq();
    }
  }
}

/* The modem inputs: the board's pins, or in the test loop the chip's own outputs (7.7.9) */
static void uartUpdateModem(Uart *u) {
  const uint8_t m = u->mcr;
  const uint8_t pins = (m & UART_MCR_LOOP) ? (uint8_t)(((m & 2u) << 3) | ((m & 1u) << 5) | ((m & 4u) << 4) | ((m & 8u) << 4)) : UART_MODEM_PINS;
  const uint8_t changed = pins ^ u->modemPins;
  /* --- RI counts only when it goes away */
  u->modemDeltas |= (uint8_t)(((changed & 0xb0u) >> 4) | ((changed & u->modemPins & 0x40u) >> 4));
  u->modemPins = pins;
}

static uint8_t uartLineStatus(const Uart *u) {
  uint8_t value = (uint8_t)(u->lineErrors | (u->rxCount ? UART_LSR_DR : 0u));
  if (!u->txCount) value |= u->txBusy ? UART_LSR_THRE : (UART_LSR_THRE | UART_LSR_TEMT);
  if (uartFifoOn(u)) {
    for (uint32_t i = 0u; i < u->rxCount; i++) {
      if (u->rxErrors[i]) value |= UART_LSR_ERROR;
    }
  }
  return value;
}

/* A register as the CPU would read it, without what the read does */
static uint8_t uartPeek(uint32_t chip, uint32_t number) {
  const Uart *u = &uarts[chip];
  const uint8_t divisor = u->lcr & 0x80u;
  switch (number & 7u) {
    case 0u:
      return divisor ? u->dll : u->rxCount ? u->rxData[0] : u->rxLast;
    case 1u:
      return divisor ? u->dlm : u->ier;
    case 2u:
      return (uint8_t)(uartCause(u) | (uartFifoOn(u) ? 0xc0u : 0u));
    case 3u:
      return u->lcr;
    case 4u:
      return u->mcr;
    case 5u:
      return uartLineStatus(u);
    case 6u:
      return u->modemPins | u->modemDeltas;
    default:
      return u->scr;
  }
}

static uint8_t uartRead(uint32_t chip, uint32_t number) {
  Uart *u = &uarts[chip];
  const uint8_t value = uartPeek(chip, number);
  switch (number & 7u) {
    case 0u:
      if ((u->lcr & 0x80u) || !u->rxCount) break;
      u->rxLast = value;
      u->rxCount--;
      for (uint32_t i = 0u; i < u->rxCount; i++) {
        u->rxData[i] = u->rxData[i + 1u];
        u->rxErrors[i] = u->rxErrors[i + 1u];
      }
      uartRevealErrors(u);
      uartRestartTimeout(chip);
      uartAutoflow(chip);
      uartUpdateIrq();
      UART_LINE_READY(chip);
      break;
    case 2u:
      if ((value & 0x0fu) == 0x02u) u->threPending = 0u;
      uartUpdateIrq();
      break;
    case 5u:
      u->lineErrors = 0u;
      if (u->rxCount) u->rxErrors[0] = 0u;
      uartUpdateIrq();
      break;
    case 6u:
      u->modemDeltas = 0u;
      uartUpdateIrq();
      break;
    default:
      break;
  }
  return value;
}

static void uartClearReceiver(Uart *u) {
  u->rxCount = 0u;
  u->timeoutLeft = 0u;
  u->timeoutPending = 0u;
}
static void uartClearTransmitter(Uart *u) {
  if (u->txCount) u->threPending = 1u;
  u->txCount = 0u;
}

static void uartWrite(uint32_t chip, uint32_t number, uint8_t value) {
  Uart *u = &uarts[chip];
  switch (number & 7u) {
    case 0u:
      if (u->lcr & 0x80u) {
        u->dll = value;
        break;
      }
      /* --- A full FIFO takes no more; a full register takes the new character */
      if (u->txCount >= uartCapacity(u)) {
        if (!uartFifoOn(u)) u->txData[0] = value;
      } else {
        u->txData[u->txCount++] = value;
      }
      u->threPending = 0u;
      uartLoadShift(chip);
      break;
    case 1u:
      if (u->lcr & 0x80u) {
        u->dlm = value;
        break;
      }
      if ((value & ~u->ier & 2u) && !u->txCount) u->threPending = 1u;
      u->ier = value & 0x0fu;
      break;
    case 2u:
      /* --- The other bits count only with bit 0; turning the FIFOs on or off empties them (7.7.2) */
      if ((value ^ u->fcr) & 1u) {
        uartClearReceiver(u);
        uartClearTransmitter(u);
      }
      if (value & 1u) {
        if (value & 2u) uartClearReceiver(u);
        if (value & 4u) uartClearTransmitter(u);
        u->fcr = value & 0xc9u;
      } else {
        u->fcr = 0u;
      }
      break;
    case 3u:
      u->lcr = value;
      break;
    case 4u:
      u->mcr = value & 0x3fu;
      uartUpdateModem(u);
      break;
    case 7u:
      u->scr = value;
      break;
    /* --- LSR and MSR are for reading; the datasheet leaves a write to the chip's makers */
    default:
      break;
  }
  uartAutoflow(chip);
  uartUpdateIrq();
  UART_LINE_READY(chip);
}

/* The MR pin */
static void uartReset(void) {
  for (uint32_t chip = 0u; chip < UART_COUNT; chip++) {
    Uart *u = &uarts[chip];
    UART_RX_ABORT(chip);
    u->ier = u->fcr = u->lcr = u->mcr = 0u;
    u->lineErrors = 0u;
    u->modemDeltas = 0u;
    u->modemPins = UART_MODEM_PINS;
    uartClearReceiver(u);
    u->txCount = 0u;
    u->txBusy = 0u;
    u->txLeft = 0u;
    u->threPending = 0u;
    u->autoHeld = 0u;
  }
  uartUpdateIrq();
}
static void uartPowerOn(void) {
  uartReset();
  for (uint32_t chip = 0u; chip < UART_COUNT; chip++) {
    Uart *u = &uarts[chip];
    u->scr = u->dlm = u->rxLast = u->txShift = 0u;
    u->dll = 1u;
    for (uint32_t i = 0u; i < UART_FIFO; i++) u->rxData[i] = u->rxErrors[i] = u->txData[i] = 0u;
  }
}
