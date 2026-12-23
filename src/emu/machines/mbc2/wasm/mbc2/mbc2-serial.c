/*
 * The serial line between IOS and the terminal (`dev/research/z80-mbc2/README.md` §5.4; plan §3.4). IOS has a real
 * UART, so the line moves whole bytes: 8 data bits, no parity, one stop bit, 10 bit times each way.
 *
 *   Z80 -> SERIAL TX -> transmit buffer -> line -> the terminal (`vt-terminal.c`), and a copy for the IDE's Serial
 *                                                  Terminal document (`mbc2SerialTxRead`)
 *   host (`mbc2SerialRxWrite`) and the terminal's answers -> line -> receive buffer -> SERIAL RX -> Z80
 *
 * The line runs in real time: a byte's length in T-states follows the clock and the clock multiplier. The two countdowns
 * below move with the CPU's clock only, so nothing the IDE reads or asks can shift them.
 *
 * The buffers are the Arduino core's rings, which hold one byte less than their size: 63 free bytes to transmit
 * (ASSUMED until a board answers RP Q3), and 63 or 127 to receive (RP Q1).
 */

#define MBC2_TX_BUFFER 64u
#define MBC2_RX_BUFFER_MAX 128u
/* The host's sides of the line: what it has not read yet, what it has not sent yet */
#define MBC2_TX_HOST 4096u
#define MBC2_RX_HOST 65536u

static uint32_t mbc2Baud = 115200u;
static uint32_t mbc2TargetBaud = 115200u;

/* --- Transmit: IOS's buffer, the byte on the line and its time left */
static uint8_t mbc2TxBuffer[MBC2_TX_BUFFER];
static uint32_t mbc2TxHead;
static uint32_t mbc2TxTail;
static uint8_t mbc2TxBusy;
static uint8_t mbc2TxByte;
static uint32_t mbc2TxLeft;
static uint8_t mbc2TxHost[MBC2_TX_HOST];
static uint32_t mbc2TxHostHead;
static uint32_t mbc2TxHostTail;

/* --- Receive: IOS's buffer, the byte on the line and its time left */
static uint8_t mbc2RxBuffer[MBC2_RX_BUFFER_MAX];
static uint32_t mbc2RxHead;
static uint32_t mbc2RxTail;
static uint32_t mbc2RxBufferSize = MBC2_RX_BUFFER_MAX;
static uint8_t mbc2RxBusy;
static uint8_t mbc2RxByte;
static uint32_t mbc2RxLeft;
static uint8_t mbc2RxHost[MBC2_RX_HOST];
static uint32_t mbc2RxHostHead;
static uint32_t mbc2RxHostTail;
/* Paced: the line waits while IOS's buffer is full (D9). Off, as on the board: the byte is lost */
static uint8_t mbc2RxPaced = 1u;
static uint32_t mbc2RxLost;
/* The host writes at a frame's start, but nobody types in step with the board's clock (`mbc2SerialRxWrite`) */
#define MBC2_RX_GAP_MS 20u
static uint16_t mbc2RxGap;

/* A byte joins what waits to be sent to the machine; 0 when the queue is full */
static uint8_t mbc2RxQueue(uint8_t value) {
  if (mbc2RxHostHead - mbc2RxHostTail >= MBC2_RX_HOST) return 0u;
  mbc2RxHost[mbc2RxHostHead++ & (MBC2_RX_HOST - 1u)] = value;
  return 1u;
}

/* The terminal is the machine's screen (plan §3.1). Half a blink is half a second */
#define VT_EXPORT_PREFIX mbc2
#define VT_REPLY(byte) ((void)mbc2RxQueue(byte))
#define VT_FRAME() mbc2Frames
#define VT_BLINK_FRAMES 25u
#include "../../../common/wasm/vt-terminal.c"

static void mbc2CheckRxIrq(void);

static inline uint32_t mbc2TxCount(void) { return mbc2TxHead - mbc2TxTail; }
static inline uint32_t mbc2TxFree(void) { return MBC2_TX_BUFFER - 1u - mbc2TxCount(); }
static inline uint32_t mbc2RxCount(void) { return mbc2RxHead - mbc2RxTail; }
static inline uint8_t mbc2RxFull(void) { return mbc2RxCount() >= mbc2RxBufferSize - 1u; }
static inline uint8_t mbc2SerialBusy(void) { return mbc2TxBusy | mbc2RxBusy; }

/* One byte on the line, in T-states */
static uint32_t mbc2ByteTacts(void) {
  const uint64_t clock = (uint64_t)mbc2ClockFrequency * mbc2ClockMultiplier * 10u;
  return (uint32_t)((clock + mbc2Baud / 2u) / mbc2Baud);
}

/* The next byte from the host starts on an idle line, if there is one and it may */
static void mbc2RxStart(void) {
  if (mbc2RxBusy || mbc2RxHostHead == mbc2RxHostTail) return;
  if (mbc2RxPaced && mbc2RxFull()) return;
  mbc2RxByte = mbc2RxHost[mbc2RxHostTail++ & (MBC2_RX_HOST - 1u)];
  mbc2RxLeft = mbc2ByteTacts();
  mbc2RxBusy = 1u;
}

/* The line moves on by `tacts`. What a step has left over goes to the next byte, so a stream keeps its rate */
static void MBC2_NOINLINE mbc2SerialAdvance(uint32_t tacts) {
  uint32_t rest = tacts;
  while (mbc2TxBusy) {
    if (rest < mbc2TxLeft) {
      mbc2TxLeft -= rest;
      break;
    }
    rest -= mbc2TxLeft;
    /* --- The host's ring drops its oldest byte when nobody reads it */
    if (mbc2TxHostHead - mbc2TxHostTail >= MBC2_TX_HOST) mbc2TxHostTail++;
    mbc2TxHost[mbc2TxHostHead++ & (MBC2_TX_HOST - 1u)] = mbc2TxByte;
    vtReceive(mbc2TxByte);
    mbc2TxBusy = 0u;
    if (mbc2TxCount() == 0u) break;
    mbc2TxByte = mbc2TxBuffer[mbc2TxTail++ & (MBC2_TX_BUFFER - 1u)];
    mbc2TxLeft = mbc2ByteTacts();
    mbc2TxBusy = 1u;
  }
  rest = tacts;
  while (mbc2RxBusy) {
    if (rest < mbc2RxLeft) {
      mbc2RxLeft -= rest;
      break;
    }
    rest -= mbc2RxLeft;
    mbc2RxBusy = 0u;
    if (mbc2RxFull()) mbc2RxLost++;
    else mbc2RxBuffer[mbc2RxHead++ & (MBC2_RX_BUFFER_MAX - 1u)] = mbc2RxByte;
    mbc2CheckRxIrq();
    mbc2RxStart();
  }
  /* --- An answer of the terminal goes out on an idle line */
  mbc2RxStart();
}

/* SERIAL TX: the Z80 waits here while the buffer is full (RP §5.2, IOS L1884-1885) */
static void mbc2SerialTransmit(uint8_t value) {
  while (mbc2TxFree() == 0u) mbc2AdvanceTacts(mbc2TxLeft);
  if (mbc2TxBusy) {
    mbc2TxBuffer[mbc2TxHead++ & (MBC2_TX_BUFFER - 1u)] = value;
    return;
  }
  mbc2TxByte = value;
  mbc2TxLeft = mbc2ByteTacts();
  mbc2TxBusy = 1u;
}

/* SERIAL RX: the oldest received byte; the caller has checked that there is one */
static uint8_t mbc2SerialTake(void) {
  const uint8_t value = mbc2RxBuffer[mbc2RxTail++ & (MBC2_RX_BUFFER_MAX - 1u)];
  mbc2RxStart();
  return value;
}

/*
 * RESET resets IOS: both buffers and the line are empty, and characters waiting to be sent are dropped (RP §8.5). It
 * resets the terminal too, as the board does the uTerm (RP §8, step 1)
 */
static void mbc2ResetSerial(uint8_t powerOn) {
  vtReset();
  mbc2Baud = mbc2TargetBaud;
  mbc2TxHead = mbc2TxTail = 0u;
  mbc2TxBusy = 0u;
  mbc2TxLeft = 0u;
  mbc2RxHead = mbc2RxTail = 0u;
  mbc2RxBusy = 0u;
  mbc2RxLeft = 0u;
  mbc2RxHostHead = mbc2RxHostTail = 0u;
  mbc2RxLost = 0u;
  if (powerOn) mbc2TxHostHead = mbc2TxHostTail = 0u;
}

/* --- The host's side. The speed takes effect at the next RESET, as IOS reads it from its EEPROM (RP §9) */
void mbc2SerialSetBaud(uint32_t baud) { mbc2TargetBaud = baud >= 300u ? baud : 300u; }
uint32_t mbc2SerialGetBaud(void) { return mbc2Baud; }
void mbc2SerialSetPaced(uint32_t paced) { mbc2RxPaced = paced ? 1u : 0u; }
/* 64 or 128 (RP Q1); at power-on, since it is part of the firmware */
void mbc2SerialSetRxBuffer(uint32_t size) { mbc2RxBufferSize = size == 64u ? 64u : MBC2_RX_BUFFER_MAX; }
/* A byte for the machine; 0 when the queue is full */
uint32_t mbc2SerialRxWrite(uint32_t value) {
  const uint8_t idle = !mbc2RxBusy;
  if (!mbc2RxQueue((uint8_t)value)) return 0u;
  mbc2RxStart();
  if (idle && mbc2RxBusy) {
    /*
     * The first character on an idle line starts at some moment of the next 20 ms. Without this it always came at the
     * same moment of a frame, and a Systick that started on a frame's edge met it again and again. FUZIX's interrupt
     * handler has a window of about 40 us in which a second interrupt destroys its saved stack pointer: on the board
     * that is one key in thousands, here it was nearly every boot. The steps of 0.618 spread the moments evenly and are
     * part of the machine's state, so a replay repeats them.
     */
    mbc2RxGap += 40503u;
    mbc2RxLeft += (uint32_t)(((uint64_t)(mbc2ClockFrequency / 1000u * mbc2ClockMultiplier * MBC2_RX_GAP_MS) * mbc2RxGap) >> 16);
  }
  return 1u;
}
/* Drops what the host has not sent yet */
void mbc2SerialRxClear(void) { mbc2RxHostTail = mbc2RxHostHead; }
/* Bytes the host queued that have not reached IOS's buffer */
uint32_t mbc2SerialRxPending(void) { return mbc2RxHostHead - mbc2RxHostTail + mbc2RxBusy; }
uint32_t mbc2SerialGetRxCount(void) { return mbc2RxCount(); }
uint32_t mbc2SerialGetRxLost(void) { return mbc2RxLost; }
uint32_t mbc2SerialGetTxFree(void) { return mbc2TxFree(); }
/* The next byte the terminal received, or FFFFFFFFh */
uint32_t mbc2SerialTxRead(void) {
  if (mbc2TxHostHead == mbc2TxHostTail) return 0xffffffffu;
  return mbc2TxHost[mbc2TxHostTail++ & (MBC2_TX_HOST - 1u)];
}
