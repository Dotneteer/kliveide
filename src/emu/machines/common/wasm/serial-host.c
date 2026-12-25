/*
 * The host's exports of a machine's serial line, included after the machine's half of it; `serial-host.h` says what it
 * needs and why it is a file of its own.
 */

/* A byte for the machine; 0 when the queue is full */
uint32_t SERIAL_HOST(SerialRxWrite)(uint32_t value) {
  const uint8_t idle = !SERIAL_HOST(RxBusy);
  if (!SERIAL_HOST(RxQueue)((uint8_t)value)) return 0u;
  SERIAL_HOST(RxStart)();
  if (idle && SERIAL_HOST(RxBusy)) {
    /*
     * The first character on an idle line starts at some moment of the next 20 ms. Without this it always came at the
     * same moment of a frame, and the Z80-MBC2's Systick, started on a frame's edge, met it again and again. FUZIX's
     * interrupt handler has a window of about 40 us in which a second interrupt destroys its saved stack pointer: on
     * the board that is one key in thousands, here it was nearly every boot. The steps of 0.618 spread the moments
     * evenly and are part of the machine's state, so a replay repeats them.
     */
    SERIAL_HOST(RxGap) += 40503u;
    SERIAL_HOST(RxLeft) += (uint32_t)(((uint64_t)(SERIAL_HOST_MS_TACTS() * SERIAL_HOST_GAP_MS) * SERIAL_HOST(RxGap)) >> 16);
  }
  return 1u;
}
/* Drops what the host has not sent yet */
void SERIAL_HOST(SerialRxClear)(void) { SERIAL_HOST(RxHostTail) = SERIAL_HOST(RxHostHead); }
/* Bytes the host queued that have not reached the machine's receiver */
uint32_t SERIAL_HOST(SerialRxPending)(void) {
  return SERIAL_HOST(RxHostHead) - SERIAL_HOST(RxHostTail) + SERIAL_HOST(RxBusy);
}
/* Characters the receiver could not take */
uint32_t SERIAL_HOST(SerialGetRxLost)(void) { return SERIAL_HOST(RxLost); }
/* The next byte the terminal received, or FFFFFFFFh */
uint32_t SERIAL_HOST(SerialTxRead)(void) {
  if (SERIAL_HOST(TxHostHead) == SERIAL_HOST(TxHostTail)) return 0xffffffffu;
  return SERIAL_HOST(TxHost)[SERIAL_HOST(TxHostTail)++ & (SERIAL_HOST_TX_SIZE - 1u)];
}
