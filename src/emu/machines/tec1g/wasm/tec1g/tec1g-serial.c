/*
 * The TEC-1G's FTDI link (`dev/research/tec-1g/README.md` §10; plan §3.7, D14): no UART, the shared bit-banged line
 * (`../../../common/wasm/trainer/bitbang-serial.c`) with TX on port 01h bit 6 and RX on port 03h bit 7, idle 1. The
 * baud is a terminal setting (4800 by default, MON3's); the decoder counts real T-states, so a slow clock garbles, as
 * FD L177 says.
 *
 * Every decoded TX byte and every RX byte the line starts sending is an event row in the I/O log (G4,
 * `Z80_IO_LOG_EVENT_SERIAL`): the port is 01h (TX) or 03h (RX, a read), the value the byte; a TX framing error sets
 * `Z80_IO_LOG_EVENT_SERIAL_ERROR`.
 */

#define TEC1G_SERIAL_TX_PORT 0x01u
#define TEC1G_SERIAL_RX_PORT 0x03u

#define BBS_NOW() tec1gMonoTacts
#define BBS_CLOCK_HZ() (tec1gClockFrequency * tec1gClockMultiplier)
#define BBS_ON_TX_BYTE(b, err)                                                                                         \
  z80IoLogRecord(TEC1G_SERIAL_TX_PORT, (b), (uint8_t)(Z80_IO_LOG_EVENT_SERIAL | ((err) ? Z80_IO_LOG_EVENT_SERIAL_ERROR : 0u)), \
                 0xffu)
#define BBS_ON_RX_BYTE(b) z80IoLogRecord(TEC1G_SERIAL_RX_PORT, (b), (uint8_t)(Z80_IO_LOG_EVENT_SERIAL | Z80_IO_LOG_READ), 0xffu)
#include "../../../common/wasm/trainer/bitbang-serial.c"

/*
 * A loopback plug on the FTDI header (TX wired to RX), as DIAGs' FTDI Loopback Test asks for (DM L2360-2388, DR
 * L189-191): RX follows TX and the host's queue is not heard. A host setting, journaled.
 */
static uint8_t tec1gSerialLoopback;

static inline uint8_t tec1gSerialRxLevel(void) { return tec1gSerialLoopback ? bbsTxLevel : bbsRxLevel(); }
static inline void tec1gSerialTxChanged(uint8_t level) { bbsTxWrite(level); }

void tec1gSerialSetLoopback(uint32_t on) { tec1gSerialLoopback = on ? 1u : 0u; }
uint32_t tec1gSerialGetLoopback(void) { return tec1gSerialLoopback; }

/* The host's side: the baud, the bytes decoded from TX, and bytes to send on RX */
void tec1gSerialSetBaud(uint32_t baud) { bbsBaud = baud ? baud : 4800u; }
uint32_t tec1gSerialGetBaud(void) { return bbsBaud; }
/* The next byte decoded from TX (bit 8 a framing error), or FFFFFFFFh when there is none */
uint32_t tec1gSerialTxRead(void) {
  bbsTxAdvance(tec1gMonoTacts);
  if (bbsTxHead == bbsTxTail) return 0xffffffffu;
  const uint16_t entry = bbsTxRing[bbsTxTail & (BBS_TX_CAPACITY - 1u)];
  bbsTxTail++;
  return entry;
}
uint32_t tec1gSerialTxFramingErrors(void) { return bbsTxFramingErrors; }
/* The lines for the Ports panel: bit 0 TX as last written, bit 1 RX now (without moving the schedule) */
uint32_t tec1gSerialGetLines(void) {
  const uint32_t rx = tec1gSerialLoopback ? bbsTxLevel : bbsRxPeekLevel();
  return (uint32_t)bbsTxLevel | (rx << 1);
}

/* Port 03h as the CPU would read it now, with no side effect on the serial line (the Ports panel) */
uint32_t tec1gPeekSystemInput(void) {
  uint8_t value = tec1gConfig;
  if (tec1gSystemLatch & TEC1G_LATCH_EXPAND) value |= 0x08u;
  if (tec1gCart) value |= 0x10u;
  if (tec1gGInput) value |= 0x20u;
  if (!kpdDa) value |= 0x40u;
  if (tec1gSerialLoopback ? bbsTxLevel : bbsRxPeekLevel()) value |= 0x80u;
  return value;
}

/* Port 00h as the CPU would read it now (the Ports panel) */
uint32_t tec1gPeekKeys(void) { return tec1gReadKeys(); }
/* Queues a byte to send on RX; 0 when the queue is full */
uint32_t tec1gSerialRxWrite(uint32_t value) {
  if (bbsRxHead - bbsRxTail >= BBS_RX_CAPACITY) return 0u;
  bbsRxRing[bbsRxHead & (BBS_RX_CAPACITY - 1u)] = (uint8_t)value;
  bbsRxHead++;
  return 1u;
}
/* Bytes still to send on RX, the one on the line included */
uint32_t tec1gSerialRxPending(void) { return (bbsRxHead - bbsRxTail) + (bbsRxBusy ? 1u : 0u); }
/* Forgets every byte not yet sent */
void tec1gSerialRxClear(void) {
  bbsRxHead = bbsRxTail = 0u;
  bbsRxBusy = 0u;
}
