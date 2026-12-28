/*
 * A Motorola MC6850 serial chip, the 68B50 "ACIA" (`dev/plans/RC2014_PLAN.md` §3.3), shared by any machine with one: the
 * RC2014 Classic II and Mini II. Klive's own code, written from the MC6850 datasheet as the research pack
 * `dev/research/rc2014/README.md` §7.1 records it (RP; its page numbers are the datasheet's).
 *
 * - **Control** (write, A0 = 0): bits 1-0 the divider (/1, /16, /64, 11 = master reset), 4-2 the word format, 6-5 RTS,
 *   the transmit interrupt and the break, 7 the receive interrupt. **Status** (read): RDRF, TDRE, DCD, CTS, FE, OVRN,
 *   PE, IRQ.
 * - **Master reset** clears the status, holds TDRE at 0 and leaves the other control bits alone. The chip has no reset
 *   pin, so nothing else resets it. After power-on it is held in reset, with IRQ and RTS high, until the program writes the
 *   control register. The datasheet asks for a master reset first (p5); the kits' factory BASIC writes 96h alone and runs on
 *   every board, so any write is taken as the end of it (RP §7.1).
 * - **Transmit**: one data register before the shift register. A write to a full one replaces what was there.
 * - **Receive**: with a character waiting, a new one is lost and the old one stays. The overrun shows once the last good
 *   character is read; RDRF stays set with it, and the next read clears both.
 *
 * The line's far end is a terminal of 8 data bits and no parity (RP §7.1; plan §3.3). A chip set to another format reads
 * and sends what the wire then carries: with 7 data bits the terminal's bit 7 lands in the parity bit, and the chip's
 * parity bit is the terminal's bit 7. Three things are Klive's own choices: the terminal does not check stop bits, it
 * leaves the line idle until the chip has its whole character, and a break shows nothing on it.
 *
 * ASSUMED: on an idle line TDRE falls for one whole bit time after a write; the datasheet says "within one bit time" (p7).
 *
 * The including core defines, before including this file:
 *   ACIA_CLOCK_SCALE()   T-states of the CPU per serial clock (1 when both run on one clock; the IDE's multiplier)
 *   ACIA_SEND(byte)      a character reached the terminal
 *   ACIA_IRQ(active)     the IRQ output changed, or may have: 1 is low, asking
 *   ACIA_LINE_READY()    the receiver or RTS may let the terminal send again
 *   ACIA_RX_ABORT()      a master reset met a character on the line
 * CTS and DCD are grounded on every board that includes it.
 *
 * Every name here is `acia*`: one core includes one chip.
 */

#ifndef ACIA_SEND
#error "Define ACIA_CLOCK_SCALE, ACIA_SEND, ACIA_IRQ, ACIA_LINE_READY and ACIA_RX_ABORT before including mc6850.c"
#endif

#define ACIA_RDRF 0x01u
#define ACIA_TDRE 0x02u
#define ACIA_FE 0x10u
#define ACIA_OVRN 0x20u
#define ACIA_PE 0x40u
#define ACIA_IRQ_BIT 0x80u

enum { ACIA_TX_IDLE, ACIA_TX_LOADING, ACIA_TX_SHIFTING };

static uint8_t aciaControl;
/* In master reset; and never set up since power-on, when RTS is high whatever the control register says */
static uint8_t aciaInReset = 1u;
static uint8_t aciaPoweredOn = 1u;
/* RDRF, TDRE, OVRN and PE as the status register has them; the IRQ bit is worked out */
static uint8_t aciaFlags;
static uint8_t aciaRxData;
/* A character was lost, and the good one before it is still unread */
static uint8_t aciaOverrunNext;
static uint8_t aciaTxData;
static uint8_t aciaTxShift;
static uint8_t aciaTxPhase;
static uint32_t aciaTxLeft;

static inline uint8_t aciaIrqActive(void) {
  if ((aciaControl & 0x80u) && (aciaFlags & (ACIA_RDRF | ACIA_OVRN))) return 1u;
  return (aciaControl & 0x60u) == 0x20u && (aciaFlags & ACIA_TDRE) ? 1u : 0u;
}

/* RTS high asks the terminal to stop */
static inline uint8_t aciaRtsHigh(void) { return aciaPoweredOn || (aciaControl & 0x60u) == 0x40u ? 1u : 0u; }
/* The receiver takes no character: one waits to be read, or the chip is in reset */
static inline uint8_t aciaReceiverFull(void) { return aciaInReset || (aciaFlags & ACIA_RDRF) ? 1u : 0u; }
static inline uint8_t aciaTransmitting(void) { return aciaTxPhase != ACIA_TX_IDLE ? 1u : 0u; }

static uint32_t aciaBitTacts(void) {
  static const uint8_t divider[4] = {1u, 16u, 64u, 64u};
  return divider[aciaControl & 3u] * ACIA_CLOCK_SCALE();
}

/* The bits of a character on the line, start and stop bits with it: 7E2 7O2 7E1 7O1 8N2 8N1 8E1 8O1 */
static uint32_t aciaCharacterBits(void) {
  static const uint8_t bits[8] = {11u, 11u, 10u, 10u, 11u, 10u, 11u, 11u};
  return bits[(aciaControl >> 2) & 7u];
}
static uint32_t aciaCharacterTacts(void) { return aciaCharacterBits() * aciaBitTacts(); }

static inline uint8_t aciaSevenBits(void) { return (aciaControl & 0x10u) == 0u; }
static inline uint8_t aciaHasParity(void) { return (aciaControl & 0x18u) != 0x10u; }
/* The parity bit of the data bits in `value` */
static uint8_t aciaParityOf(uint8_t value) {
  uint8_t p = value;
  p ^= p >> 4;
  p ^= p >> 2;
  p ^= p >> 1;
  return (p ^ (aciaControl >> 2)) & 1u;
}

/* What an 8-bit terminal reads of a character sent now */
static uint8_t aciaOnTheWire(uint8_t value) {
  if (!aciaSevenBits()) return value;
  value &= 0x7fu;
  return (uint8_t)(value | (aciaParityOf(value) << 7));
}

/* A character of the terminal has arrived in full; 0 when it is lost */
static uint8_t aciaReceive(uint8_t line) {
  if (aciaInReset) return 0u;
  if (aciaFlags & ACIA_RDRF) {
    if (!(aciaFlags & ACIA_OVRN)) aciaOverrunNext = 1u;
    return 0u;
  }
  aciaRxData = aciaSevenBits() ? line & 0x7fu : line;
  aciaFlags = (uint8_t)((aciaFlags & ~(ACIA_PE | ACIA_FE)) | ACIA_RDRF);
  /* --- After 7 data bits comes the terminal's bit 7, after 8 its stop bit */
  if (aciaHasParity() && (aciaSevenBits() ? line >> 7 : 1u) != aciaParityOf(aciaRxData)) aciaFlags |= ACIA_PE;
  ACIA_IRQ(aciaIrqActive());
  return 1u;
}

/* The transmitter moves on by `tacts`. What a step has left over goes to the next character, so a stream keeps its rate */
static void aciaTransmitAdvance(uint32_t tacts) {
  while (aciaTxPhase != ACIA_TX_IDLE) {
    if (tacts < aciaTxLeft) {
      aciaTxLeft -= tacts;
      return;
    }
    tacts -= aciaTxLeft;
    if (aciaTxPhase == ACIA_TX_SHIFTING) {
      /* --- During a break the line is low, whatever is shifted out */
      if ((aciaControl & 0x60u) != 0x60u) ACIA_SEND(aciaOnTheWire(aciaTxShift));
      if (aciaFlags & ACIA_TDRE) {
        aciaTxPhase = ACIA_TX_IDLE;
        return;
      }
    }
    aciaTxShift = aciaTxData;
    aciaTxPhase = ACIA_TX_SHIFTING;
    aciaTxLeft = aciaCharacterTacts();
    aciaFlags |= ACIA_TDRE;
    ACIA_IRQ(aciaIrqActive());
  }
}

static uint8_t aciaReadStatus(void) { return (uint8_t)(aciaFlags | (aciaIrqActive() ? ACIA_IRQ_BIT : 0u)); }

/* The CPU reads the data register. The register keeps its value */
static uint8_t aciaReadData(void) {
  if (aciaOverrunNext) {
    aciaOverrunNext = 0u;
    aciaFlags |= ACIA_OVRN;
  } else {
    aciaFlags &= (uint8_t)~(ACIA_RDRF | ACIA_OVRN);
  }
  ACIA_IRQ(aciaIrqActive());
  ACIA_LINE_READY();
  return aciaRxData;
}

static void aciaWriteData(uint8_t value) {
  if (aciaInReset) return;
  aciaTxData = value;
  aciaFlags &= (uint8_t)~ACIA_TDRE;
  if (aciaTxPhase == ACIA_TX_IDLE) {
    aciaTxPhase = ACIA_TX_LOADING;
    aciaTxLeft = aciaBitTacts();
  }
  ACIA_IRQ(aciaIrqActive());
}

static void aciaWriteControl(uint8_t value) {
  aciaControl = value;
  aciaPoweredOn = 0u;
  if ((value & 3u) == 3u) {
    aciaInReset = 1u;
    aciaFlags = 0u;
    aciaOverrunNext = 0u;
    aciaTxPhase = ACIA_TX_IDLE;
    aciaTxLeft = 0u;
    ACIA_RX_ABORT();
  } else if (aciaInReset) {
    aciaInReset = 0u;
    aciaFlags = ACIA_TDRE;
  }
  ACIA_IRQ(aciaIrqActive());
  ACIA_LINE_READY();
}

/* The power comes on: the chip waits for its first control byte */
static void aciaPowerOn(void) {
  aciaControl = 0u;
  aciaInReset = 1u;
  aciaPoweredOn = 1u;
  aciaFlags = 0u;
  aciaRxData = 0u;
  aciaOverrunNext = 0u;
  aciaTxData = 0u;
  aciaTxShift = 0u;
  aciaTxPhase = ACIA_TX_IDLE;
  aciaTxLeft = 0u;
}
