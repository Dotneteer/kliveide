/*
 * The serial lines (`dev/research/rc2014/README.md` §7; plan §3.3): the model's chip - the 68B50, the SIO/2 or one or
 * two 16C550s - the terminal at the other end, and /INT.
 *
 *   Z80 -> chip -> line -> the terminal (`vt-terminal.c`), and a copy for the IDE's Serial Terminal document
 *   host (`rc2014SerialRxWrite`) and the terminal's answers -> line -> chip -> Z80
 *
 * The SIO's port B, or the second 16C550, has no terminal here: only the host is at its end (`rc2014BSerial*`). The CPU's clock is the serial clock
 * (RP §3; port B's with the jumper JP1, §7.2), so a character lasts a whole number of T-states: 640 at /64 and 8N1. The
 * terminal follows the speed the program sets, and always obeys RTS. *Paced*, it also waits while the chip's receiver is
 * full; off, as on the board, the chip loses what comes too early (plan §3.3).
 */

/* The terminal is the machine's screen. Half a blink is half a second */
static uint8_t rc2014RxQueue(uint8_t value);
#define VT_EXPORT_PREFIX rc2014
#define VT_REPLY(byte) ((void)rc2014RxQueue(byte))
#define VT_FRAME() rc2014Frames
#define VT_BLINK_FRAMES 25u
#include "../../../common/wasm/vt-terminal.c"

static uint32_t aciaCharacterTacts(void);
static inline uint8_t aciaRtsHigh(void);
static inline uint8_t aciaReceiverFull(void);
static uint32_t sioLineTacts(uint32_t ch);
static inline uint8_t sioRtsHigh(uint32_t ch);
static inline uint8_t sioReceiverFull(uint32_t ch);

static uint32_t uartBitTacts(uint32_t chip);
static inline uint8_t uartRtsHigh(uint32_t chip);
static inline uint8_t uartReceiverFull(uint32_t chip);

static inline uint8_t rc2014HasSio(void) { return rc2014SerialModule == RC2014_SERIAL_SIO; }
static inline uint8_t rc2014HasUart(void) { return rc2014SerialModule >= RC2014_SERIAL_UART; }
static inline uint8_t rc2014HasPortB(void) { return rc2014HasSio() || rc2014SerialModule == RC2014_SERIAL_UART2; }

/* A line as its chip has it: RTS asks the terminal to stop, the receiver has no room, a character's T-states */
static uint8_t rc2014LineHeld(uint32_t port) {
  if (rc2014HasUart()) return uartRtsHigh(port);
  return rc2014HasSio() ? sioRtsHigh(port) : aciaRtsHigh();
}
static uint8_t rc2014LineFull(uint32_t port) {
  if (rc2014HasUart()) return uartReceiverFull(port);
  return rc2014HasSio() ? sioReceiverFull(port) : aciaReceiverFull();
}
/* A character of the terminal always has 8 data bits and a stop bit */
static uint32_t rc2014LineTacts(uint32_t port) {
  if (rc2014HasUart()) return 10u * uartBitTacts(port);
  return rc2014HasSio() ? sioLineTacts(port) : aciaCharacterTacts();
}

/* --- The terminal's line: the 68B50, port A of the SIO, or the first 16C550 */
#define SERIAL_HOST_PREFIX rc2014
#define SERIAL_HOST_RX_HELD() rc2014LineHeld(0u)
#define SERIAL_HOST_RX_FULL() rc2014LineFull(0u)
#define SERIAL_HOST_BYTE_TACTS() rc2014LineTacts(0u)
#define SERIAL_HOST_MS_TACTS() (rc2014Clock / 1000u * rc2014ClockMultiplier)
#include "../../../common/wasm/serial-host.h"

/* --- Port B of the SIO, or the second 16C550 */
#undef SERIAL_HOST_PREFIX
#undef SERIAL_HOST_RX_HELD
#undef SERIAL_HOST_RX_FULL
#undef SERIAL_HOST_BYTE_TACTS
#define SERIAL_HOST_PREFIX rc2014B
#define SERIAL_HOST_RX_HELD() (!rc2014HasPortB() || rc2014LineHeld(1u))
#define SERIAL_HOST_RX_FULL() rc2014LineFull(1u)
#define SERIAL_HOST_BYTE_TACTS() rc2014LineTacts(1u)
#include "../../../common/wasm/serial-host.h"

static void rc2014SerialSend(uint8_t value) {
  rc2014TxHostPut(value);
  vtReceive(value);
}

/* A character that a reset of the chip cut off is lost; a paced line sends it again */
static void rc2014SerialAbort(void) {
  if (!rc2014RxBusy) return;
  rc2014RxBusy = 0u;
  if (rc2014RxPaced) rc2014RxHostTail--;
  else rc2014RxLost++;
}
static void rc2014BSerialAbort(void) {
  if (!rc2014BRxBusy) return;
  rc2014BRxBusy = 0u;
  if (rc2014BRxPaced) rc2014BRxHostTail--;
  else rc2014BRxLost++;
}

/* The chip's IRQ is /INT; nothing else pulls it. The 68B50 has no vector: during the acknowledge the bus floats */
#define ACIA_CLOCK_SCALE() rc2014ClockMultiplier
#define ACIA_SEND(byte) rc2014SerialSend(byte)
#define ACIA_IRQ(active) (cpu.sigInt = (active))
#define ACIA_LINE_READY() rc2014RxStart()
#define ACIA_RX_ABORT() rc2014SerialAbort()
#include "../../../common/wasm/mc6850.c"

#define SIO_CLOCK_SCALE() rc2014ClockMultiplier
#define SIO_SEND(ch, byte) ((ch) ? rc2014BTxHostPut(byte) : rc2014SerialSend(byte))
#define SIO_INT(active) (cpu.sigInt = (active))
#define SIO_LINE_READY(ch) ((ch) ? rc2014BRxStart() : rc2014RxStart())
#define SIO_RX_ABORT(ch) ((ch) ? rc2014BSerialAbort() : rc2014SerialAbort())
#include "../../../common/wasm/z80-sio.c"

/* The CPU's clock, divided by four, is XIN. CTS, DSR and DCD are asserted and RI is off (RP §7.3) */
#define UART_CLOCK_TACTS() (4u * rc2014ClockMultiplier)
#define UART_SEND(chip, byte) ((chip) ? rc2014BTxHostPut(byte) : rc2014SerialSend(byte))
#define UART_INT(active) (cpu.sigInt = (active))
#define UART_LINE_READY(chip) ((chip) ? rc2014BRxStart() : rc2014RxStart())
#define UART_RX_ABORT(chip) ((chip) ? rc2014BSerialAbort() : rc2014SerialAbort())
#define UART_MODEM_PINS 0xb0u
#include "../../../common/wasm/uart16550.c"

/* What an interrupt acknowledge finds on the bus. ASSUMED: FFh when no chip answers it (RP Q4) */
static uint8_t rc2014InterruptVector(void) { return rc2014HasSio() ? sioAcknowledge() : 0xffu; }
/* `RETI` is ED 4D; the other returns of its group are not seen by the SIO */
static void rc2014AfterReturn(uint8_t opCode) {
  if (opCode == 0x4du && rc2014HasSio()) sioReturn();
}
static inline uint8_t rc2014SerialIrq(void) {
  if (rc2014HasUart()) return uartIrqActive();
  return rc2014HasSio() ? sioIntActive() : aciaIrqActive();
}
static uint8_t rc2014LineReceive(uint32_t port, uint8_t value) {
  if (rc2014HasUart()) return uartReceive(port, value);
  return rc2014HasSio() ? sioReceive(port, value) : aciaReceive(value);
}

static inline uint8_t rc2014SerialBusy(void) {
  return aciaTransmitting() | sioTransmitting(0u) | sioTransmitting(1u) | uartBusy(0u) | uartBusy(1u) | rc2014RxBusy |
         rc2014BRxBusy;
}

/* The lines move on by `tacts`, both ways */
static void RC2014_NOINLINE rc2014SerialAdvance(uint32_t tacts) {
  uint32_t left = tacts;
  if (rc2014HasUart()) {
    uartAdvance(0u, tacts);
    uartAdvance(1u, tacts);
  } else if (rc2014HasSio()) {
    sioTransmitAdvance(0u, tacts);
    sioTransmitAdvance(1u, tacts);
  } else {
    aciaTransmitAdvance(tacts);
  }
  while (rc2014RxBusy) {
    if (left < rc2014RxLeft) {
      rc2014RxLeft -= left;
      break;
    }
    left -= rc2014RxLeft;
    rc2014RxBusy = 0u;
    if (!rc2014LineReceive(0u, rc2014RxByte)) rc2014RxLost++;
    rc2014RxStart();
  }
  while (rc2014BRxBusy) {
    if (tacts < rc2014BRxLeft) {
      rc2014BRxLeft -= tacts;
      break;
    }
    tacts -= rc2014BRxLeft;
    rc2014BRxBusy = 0u;
    if (!rc2014LineReceive(1u, rc2014BRxByte)) rc2014BRxLost++;
    rc2014BRxStart();
  }
  /* --- An answer of the terminal goes out on an idle line */
  rc2014RxStart();
}

/* RESET reaches the SIO and the 16C550, but not the 68B50, which has no pin for it (RP §3), nor the terminal */
static void rc2014SerialReset(void) {
  if (rc2014HasSio()) sioReset();
  if (rc2014HasUart()) uartReset();
  cpu.sigInt = rc2014SerialIrq();
}
/* The power comes on */
static void rc2014SerialPowerOn(void) {
  vtReset();
  aciaPowerOn();
  rc2014SerialHostReset(1u);
  rc2014BSerialHostReset(1u);
  sioPowerOn();
  uartPowerOn();
}

/* --- The host's side */
void rc2014SerialSetPaced(uint32_t paced) {
  rc2014RxPaced = paced ? 1u : 0u;
  rc2014RxStart();
}
void rc2014BSerialSetPaced(uint32_t paced) {
  rc2014BRxPaced = paced ? 1u : 0u;
  rc2014BRxStart();
}
/* A line's speed as the program set it, in bits a second */
static uint32_t rc2014BaudOf(uint32_t port) {
  const uint32_t bit = rc2014HasUart() ? uartBitTacts(port) : rc2014HasSio() ? sioBitTacts(port) : aciaBitTacts();
  return rc2014Clock * rc2014ClockMultiplier / bit;
}
uint32_t rc2014SerialGetBaud(void) { return rc2014BaudOf(0u); }
uint32_t rc2014BSerialGetBaud(void) { return rc2014BaudOf(1u); }
/* The chip's control and status registers, as it holds them: no read has a side effect */
uint32_t rc2014AciaGetControl(void) { return aciaControl; }
uint32_t rc2014AciaGetStatus(void) { return aciaReadStatus(); }
uint32_t rc2014AciaGetRtsHigh(void) { return aciaRtsHigh(); }
/* The SIO's registers, for the panel: 0-7 are the write registers (0 the pointer), 8-10 the read registers 0-2, 11 how many
   characters wait to be read, 12 the oldest of them, 13 RTS high, 14 the causes under service, 15 the synchronous modes chosen,
   16 whether the chip asks for an interrupt */
uint32_t rc2014SioGetRegister(uint32_t channel, uint32_t number) {
  const uint32_t ch = channel & 1u;
  if (number == 0u) return sioPointer[ch];
  if (number < 8u) return sioWr[ch][number];
  if (number < 11u) return sioPeekRegister(ch, number - 8u);
  switch (number) {
    case 11u:
      return sioRxCount[ch];
    case 12u:
      return sioRxCount[ch] ? sioRxData[ch][0] : sioRxLast[ch];
    case 13u:
      return sioRtsHigh(ch);
    case 14u:
      return sioUnderService;
    case 15u:
      return sioSyncWrites;
    default:
      return sioIntActive();
  }
}
/* A 16C550's registers, for the panel: 0-7 as the CPU would read them with LCR bit 7 off, 8 what FCR was set to, 9 the divisor,
   10 how many characters wait to be read, 11 how many to be sent, 12 RTS high, 13 whether either chip asks for an interrupt */
uint32_t rc2014UartGetRegister(uint32_t chip, uint32_t number) {
  const uint32_t ch = chip & 1u;
  const Uart *u = &uarts[ch];
  switch (number) {
    case 0u:
      return u->rxCount ? u->rxData[0] : u->rxLast;
    case 1u:
      return u->ier;
    case 8u:
      return u->fcr;
    case 9u:
      return u->dll | ((uint32_t)u->dlm << 8);
    case 10u:
      return u->rxCount;
    case 11u:
      return u->txCount + u->txBusy;
    case 12u:
      return uartRtsHigh(ch);
    case 13u:
      return uartIrqActive();
    default:
      return uartPeek(ch, number);
  }
}
#include "../../../common/wasm/serial-host.c"
#undef SERIAL_HOST_PREFIX
#define SERIAL_HOST_PREFIX rc2014
#include "../../../common/wasm/serial-host.c"
