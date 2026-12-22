/*
 * The I/O log: a ring of the CPU's port accesses, for the
 * IDE's I/O Log document. A core opts in by defining `Z80_IO_LOG` and including this file after the
 * statics its macros use; a core that does not compiles exactly as before.
 *
 * The core defines:
 * - `Z80_IO_LOG_FRAME()` and `Z80_IO_LOG_FRAME_TACT()`: the frame number and the T-state in the frame;
 * - `Z80_IO_LOG_PC()`: the address of the instruction doing the access;
 * - optionally `Z80_IO_LOG_CAPACITY` (records, a power of two; 4096 by default).
 *
 * The core calls `z80IoLogRecord(port, value, flags, device)` from its port handlers. The call returns at
 * once while the log is off, so a fast frame does no logging work. `flags` bit 0 is a read; bit 1 marks an
 * event row rather than a port access (`Z80_IO_LOG_EVENT_NMI`: the CPU took an NMI; the port field is the
 * vector, 0066h, and the value is the core's choice, the TEC-1 its key code); bit 2 marks a serial byte event
 * (`Z80_IO_LOG_EVENT_SERIAL`: a byte decoded from a bit-banged TX line, or, with bit 0, one starting on RX; the port is
 * the line's, the value the byte), bit 3 a framing error on it; bit 4 marks a block event (`Z80_IO_LOG_EVENT_BLOCK`:
 * one row for a transfer of many bytes, a disk sector's; the port is the core's number of the block and the value the
 * disk, or, with bit 3, the port is the error that met the transfer); `device` is the core's own number for the decoded
 * device (0xFF: nothing answers the port).
 *
 * A record is 16 bytes, little-endian:
 *   0 frame (u32), 4 frame tact (u32), 8 PC (u16), 10 port (u16), 12 value (u8), 13 flags (u8),
 *   14 device (u8), 15 zero.
 *
 * The ring and its counters are volatile statics (`Z80_IO_LOG_VOLATILE_SYMBOLS` in
 * `dev/scripts/z80-io-log-exports.cjs`): neither a state file nor a keyframe carries them, and nothing is
 * recorded while the history recorder verifies a replay, so the log describes the run the user saw.
 */

#ifndef Z80_IO_LOG_FRAME
#error "Z80_IO_LOG_FRAME must be defined before including z80-io-log.c"
#endif
#ifndef Z80_IO_LOG_FRAME_TACT
#error "Z80_IO_LOG_FRAME_TACT must be defined before including z80-io-log.c"
#endif
#ifndef Z80_IO_LOG_PC
#error "Z80_IO_LOG_PC must be defined before including z80-io-log.c"
#endif
#ifndef Z80_IO_LOG_CAPACITY
#define Z80_IO_LOG_CAPACITY 4096u
#endif

#ifndef Z80_IO_LOG_MUTED
#ifdef Z80_HISTORY_H
#define Z80_IO_LOG_MUTED() (z80HistoryHeader.verifyState != 0u)
#else
#define Z80_IO_LOG_MUTED() 0
#endif
#endif

#define Z80_IO_LOG_RECORD_SIZE 16u
#define Z80_IO_LOG_READ 0x01u
#define Z80_IO_LOG_EVENT_NMI 0x02u
#define Z80_IO_LOG_EVENT_SERIAL 0x04u
#define Z80_IO_LOG_EVENT_SERIAL_ERROR 0x08u
#define Z80_IO_LOG_EVENT_BLOCK 0x10u

static uint8_t z80IoLogRing[Z80_IO_LOG_CAPACITY * Z80_IO_LOG_RECORD_SIZE];
/* Records written since the last clear; the ring keeps the newest Z80_IO_LOG_CAPACITY */
static uint32_t z80IoLogCount;
static uint32_t z80IoLogEnabled;

static void z80IoLogRecord(uint16_t port, uint8_t value, uint8_t flags, uint8_t device) {
  if (!z80IoLogEnabled || Z80_IO_LOG_MUTED()) return;
  uint8_t* r = &z80IoLogRing[(z80IoLogCount & (Z80_IO_LOG_CAPACITY - 1u)) * Z80_IO_LOG_RECORD_SIZE];
  uint32_t frame = (uint32_t)(Z80_IO_LOG_FRAME());
  uint32_t tact = (uint32_t)(Z80_IO_LOG_FRAME_TACT());
  uint16_t pc = (uint16_t)(Z80_IO_LOG_PC());
  r[0] = (uint8_t)frame;
  r[1] = (uint8_t)(frame >> 8);
  r[2] = (uint8_t)(frame >> 16);
  r[3] = (uint8_t)(frame >> 24);
  r[4] = (uint8_t)tact;
  r[5] = (uint8_t)(tact >> 8);
  r[6] = (uint8_t)(tact >> 16);
  r[7] = (uint8_t)(tact >> 24);
  r[8] = (uint8_t)pc;
  r[9] = (uint8_t)(pc >> 8);
  r[10] = (uint8_t)port;
  r[11] = (uint8_t)(port >> 8);
  r[12] = value;
  r[13] = flags;
  r[14] = device;
  r[15] = 0u;
  z80IoLogCount++;
}

void z80IoLogSetEnabled(uint32_t on) { z80IoLogEnabled = on ? 1u : 0u; }
uint32_t z80IoLogGetEnabled(void) { return z80IoLogEnabled; }
void z80IoLogClear(void) { z80IoLogCount = 0u; }
uint32_t z80IoLogGetCount(void) { return z80IoLogCount; }
uint32_t z80IoLogGetCapacity(void) { return Z80_IO_LOG_CAPACITY; }
uint32_t z80IoLogGetRingOffset(void) { return (uint32_t)(uintptr_t)z80IoLogRing; }
