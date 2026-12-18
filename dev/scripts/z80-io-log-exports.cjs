/*
 * The I/O log's exports and statics, the same in every core that logs ports
 * (`src/emu/z80/wasm/z80-io-log.c`, `dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6). A core's build script adds
 * both lists; `src/common/ioLog/ioLog.ts` reads the ring through these exports on every core.
 */

const Z80_IO_LOG_EXPORTS = [
  "z80IoLogSetEnabled",
  "z80IoLogGetEnabled",
  "z80IoLogClear",
  "z80IoLogGetCount",
  "z80IoLogGetCapacity",
  "z80IoLogGetRingOffset"
];

/** The log describes the run, not machine state: a state file and a keyframe leave it out */
const Z80_IO_LOG_VOLATILE_SYMBOLS = ["z80IoLogRing", "z80IoLogCount", "z80IoLogEnabled"];

module.exports = { Z80_IO_LOG_EXPORTS, Z80_IO_LOG_VOLATILE_SYMBOLS };
