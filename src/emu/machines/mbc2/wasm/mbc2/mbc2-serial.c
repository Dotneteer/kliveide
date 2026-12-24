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

static uint32_t mbc2Baud = 115200u;
static uint32_t mbc2TargetBaud = 115200u;

/* --- Transmit: IOS's buffer, the byte on the line and its time left */
static uint8_t mbc2TxBuffer[MBC2_TX_BUFFER];
static uint32_t mbc2TxHead;
static uint32_t mbc2TxTail;
static uint8_t mbc2TxBusy;
static uint8_t mbc2TxByte;
static uint32_t mbc2TxLeft;

/* --- Receive: IOS's buffer */
static uint8_t mbc2RxBuffer[MBC2_RX_BUFFER_MAX];
static uint32_t mbc2RxHead;
static uint32_t mbc2RxTail;
static uint32_t mbc2RxBufferSize = MBC2_RX_BUFFER_MAX;

static uint32_t mbc2ByteTacts(void);
static inline uint32_t mbc2RxCount(void) { return mbc2RxHead - mbc2RxTail; }
static inline uint8_t mbc2RxFull(void) { return mbc2RxCount() >= mbc2RxBufferSize - 1u; }

/* The byte on the line to IOS, and the host's side of both directions. Paced: the line waits while IOS's buffer is full (D9) */
#define SERIAL_HOST_PREFIX mbc2
#define SERIAL_HOST_RX_HELD() 0u
#define SERIAL_HOST_RX_FULL() mbc2RxFull()
#define SERIAL_HOST_BYTE_TACTS() mbc2ByteTacts()
#define SERIAL_HOST_MS_TACTS() (mbc2ClockFrequency / 1000u * mbc2ClockMultiplier)
#include "../../../common/wasm/serial-host.h"

/* The terminal is the machine's screen (plan §3.1). Half a blink is half a second */
#define VT_EXPORT_PREFIX mbc2
#define VT_REPLY(byte) ((void)mbc2RxQueue(byte))
#define VT_FRAME() mbc2Frames
#define VT_BLINK_FRAMES 25u
#include "../../../common/wasm/vt-terminal.c"

static void mbc2CheckRxIrq(void);

static inline uint32_t mbc2TxCount(void) { return mbc2TxHead - mbc2TxTail; }
static inline uint32_t mbc2TxFree(void) { return MBC2_TX_BUFFER - 1u - mbc2TxCount(); }
static inline uint8_t mbc2SerialBusy(void) { return mbc2TxBusy | mbc2RxBusy; }

/* One byte on the line, in T-states */
static uint32_t mbc2ByteTacts(void) {
  const uint64_t clock = (uint64_t)mbc2ClockFrequency * mbc2ClockMultiplier * 10u;
  return (uint32_t)((clock + mbc2Baud / 2u) / mbc2Baud);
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
    mbc2TxHostPut(mbc2TxByte);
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
  mbc2SerialHostReset(powerOn);
}

/* --- The host's side. The speed takes effect at the next RESET, as IOS reads it from its EEPROM (RP §9) */
void mbc2SerialSetBaud(uint32_t baud) { mbc2TargetBaud = baud >= 300u ? baud : 300u; }
uint32_t mbc2SerialGetBaud(void) { return mbc2Baud; }
void mbc2SerialSetPaced(uint32_t paced) { mbc2RxPaced = paced ? 1u : 0u; }
/* 64 or 128 (RP Q1); at power-on, since it is part of the firmware */
void mbc2SerialSetRxBuffer(uint32_t size) { mbc2RxBufferSize = size == 64u ? 64u : MBC2_RX_BUFFER_MAX; }
#include "../../../common/wasm/serial-host.c"
uint32_t mbc2SerialGetRxCount(void) { return mbc2RxCount(); }
uint32_t mbc2SerialGetTxFree(void) { return mbc2TxFree(); }
