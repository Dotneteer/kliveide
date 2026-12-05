/*
 * The exports of `src/emu/m6502/wasm/m6502-cpu-exports.c` - a 6502-family CPU's registers and debugger
 * state under a core's prefix - and its volatile symbols (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md`
 * §2): the 6502 twin of `z80-cpu-exports.cjs`.
 */

/** Registers the debugger reads and the register editor writes: `<prefix>GetCpu<Name>` and `SetCpu<Name>` */
const M6502_CPU_REGISTERS = ["A", "X", "Y", "S", "P", "Pc"];

/**
 * The CPU exports of one core
 * @param {string} prefix The core's export prefix
 * @param {object} [options]
 * @param {boolean} [options.accessLog] The per-instruction data-access log
 */
function m6502CpuExports(prefix, { accessLog = false } = {}) {
  const names = [];
  for (const register of M6502_CPU_REGISTERS) names.push(`GetCpu${register}`, `SetCpu${register}`);
  names.push(
    "GetCpuKind",
    "GetCpuOpStart",
    "GetCpuCycles",
    "GetCpuJammed",
    "GetCpuAtFetch",
    "GetCpuIrqLine",
    "GetCpuNmiLine",
    "GetCpuPortDdr",
    "GetCpuPortData",
    "GetStepOutAddress",
    "GetInterruptDepth",
    "GetCallDepth",
    "GetCallFrame"
  );
  if (accessLog) names.push("GetAccessLogPtr", "GetAccessLogCount", "GetAccessLogOverflows");
  return names.map((name) => `${prefix}${name}`);
}

/**
 * A core's access log and capture flag: debugging state, written by debug runs only, so a restore keeps
 * the live core's bytes (`dev/ai/wasm-core-debug.md` T9)
 * @param {string} accessLogSymbol The core's `M6502AccessLog` static
 * @param {string} captureSymbol The core's capture flag
 */
function m6502AccessLogVolatileSymbols(accessLogSymbol, captureSymbol) {
  return [accessLogSymbol, captureSymbol];
}

/**
 * The execution-history recorder's exports (`src/emu/m6502/wasm/m6502-history.c`): the Z80 recorder's
 * names with the `m6502` prefix, so the TypeScript reader maps one onto the other
 */
const M6502_HISTORY_EXPORTS = [
  "m6502HistoryGetHeaderOffset",
  "m6502HistorySetEnabled",
  "m6502HistoryClear",
  "m6502HistoryCheckStop",
  // --- Positions and the stop target (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D3, D4; C64 Phase 7f)
  "m6502HistorySetTarget",
  "m6502HistoryClearTarget",
  "m6502HistoryGetSub",
  "m6502HistoryGetPhase",
  "m6502HistorySetPosition",
  "m6502HistoryRewind",
  "m6502HistorySetVerify"
];

/** The ring and its header: debugging state, never in a state file (trap T9) */
const M6502_HISTORY_VOLATILE_SYMBOLS = ["m6502HistoryRing", "m6502HistoryHeader"];

module.exports = {
  M6502_CPU_REGISTERS,
  M6502_HISTORY_EXPORTS,
  M6502_HISTORY_VOLATILE_SYMBOLS,
  m6502CpuExports,
  m6502AccessLogVolatileSymbols
};
