/*
 * The host's half of a machine's serial line (`dev/plans/RC2014_PLAN.md` G1), shared by the machines whose screen is a
 * terminal: the Z80-MBC2 and the RC2014. The machine keeps its own half - IOS's buffers there, the 68B50 here - and
 * the time a character takes on the line.
 *
 *   machine -> line -> `TxHostPut` -> a ring the IDE reads (`<prefix>SerialTxRead`)
 *   IDE (`<prefix>SerialRxWrite`), the terminal's answers (`RxQueue`) -> the queue -> line (`RxStart`) -> machine
 *
 * This file is the state and the line; `serial-host.c`, included after the machine's half, is the host's exports. They
 * are two files because a core's statics lie in the order of their first use, and a state file is an image of them.
 *
 * The including core defines, before including this file:
 *   SERIAL_HOST_PREFIX         the core's prefix: every name here starts with it
 *   SERIAL_HOST_RX_HELD()      true while the machine's half asks the line to wait: nothing starts then
 *   SERIAL_HOST_RX_FULL()      true while the machine's receiver is full: a paced line waits then
 *   SERIAL_HOST_BYTE_TACTS()   a character's length in T-states
 *   SERIAL_HOST_MS_TACTS()     a millisecond in T-states
 * and moves `RxLeft` on with the CPU's clock. When it runs out, the character is `RxByte`, and the core clears `RxBusy`.
 */

#ifndef SERIAL_HOST_PREFIX
#error "Define SERIAL_HOST_PREFIX before including serial-host.h"
#endif

#define SERIAL_HOST_JOIN2(a, b) a##b
#define SERIAL_HOST_JOIN(a, b) SERIAL_HOST_JOIN2(a, b)
#define SERIAL_HOST(name) SERIAL_HOST_JOIN(SERIAL_HOST_PREFIX, name)

#define SERIAL_HOST_TX_SIZE 4096u
#define SERIAL_HOST_RX_SIZE 65536u
/* The host writes at a frame's start, but nobody types in step with the board's clock (`SerialRxWrite`) */
#define SERIAL_HOST_GAP_MS 20u

/* --- What the machine sent and the host has not read yet */
static uint8_t SERIAL_HOST(TxHost)[SERIAL_HOST_TX_SIZE];
static uint32_t SERIAL_HOST(TxHostHead);
static uint32_t SERIAL_HOST(TxHostTail);

/* --- The character on the line to the machine and its time left */
static uint8_t SERIAL_HOST(RxBusy);
static uint8_t SERIAL_HOST(RxByte);
static uint32_t SERIAL_HOST(RxLeft);
/* --- What waits to be sent to the machine */
static uint8_t SERIAL_HOST(RxHost)[SERIAL_HOST_RX_SIZE];
static uint32_t SERIAL_HOST(RxHostHead);
static uint32_t SERIAL_HOST(RxHostTail);
/* Paced: the line waits while the receiver is full. Off, as on the board: the machine loses the character */
static uint8_t SERIAL_HOST(RxPaced) = 1u;
static uint16_t SERIAL_HOST(RxGap);
/* Characters the receiver could not take, counted by the core */
static uint32_t SERIAL_HOST(RxLost);

/* A byte joins what waits to be sent to the machine; 0 when the queue is full */
static uint8_t SERIAL_HOST(RxQueue)(uint8_t value) {
  if (SERIAL_HOST(RxHostHead) - SERIAL_HOST(RxHostTail) >= SERIAL_HOST_RX_SIZE) return 0u;
  SERIAL_HOST(RxHost)[SERIAL_HOST(RxHostHead)++ & (SERIAL_HOST_RX_SIZE - 1u)] = value;
  return 1u;
}

/* The next byte from the host starts on an idle line, if there is one and it may */
static void SERIAL_HOST(RxStart)(void) {
  if (SERIAL_HOST(RxBusy) || SERIAL_HOST(RxHostHead) == SERIAL_HOST(RxHostTail)) return;
  if (SERIAL_HOST_RX_HELD() || (SERIAL_HOST(RxPaced) && SERIAL_HOST_RX_FULL())) return;
  SERIAL_HOST(RxByte) = SERIAL_HOST(RxHost)[SERIAL_HOST(RxHostTail)++ & (SERIAL_HOST_RX_SIZE - 1u)];
  SERIAL_HOST(RxLeft) = SERIAL_HOST_BYTE_TACTS();
  SERIAL_HOST(RxBusy) = 1u;
}

/* A byte reached the host. Its ring drops the oldest one when nobody reads it */
static inline void SERIAL_HOST(TxHostPut)(uint8_t value) {
  if (SERIAL_HOST(TxHostHead) - SERIAL_HOST(TxHostTail) >= SERIAL_HOST_TX_SIZE) SERIAL_HOST(TxHostTail)++;
  SERIAL_HOST(TxHost)[SERIAL_HOST(TxHostHead)++ & (SERIAL_HOST_TX_SIZE - 1u)] = value;
}

/* RESET drops what has not been sent; what the machine sent stays readable until the power goes */
static void SERIAL_HOST(SerialHostReset)(uint8_t powerOn) {
  SERIAL_HOST(RxBusy) = 0u;
  SERIAL_HOST(RxLeft) = 0u;
  SERIAL_HOST(RxHostHead) = SERIAL_HOST(RxHostTail) = 0u;
  SERIAL_HOST(RxLost) = 0u;
  if (powerOn) SERIAL_HOST(TxHostHead) = SERIAL_HOST(TxHostTail) = 0u;
}
