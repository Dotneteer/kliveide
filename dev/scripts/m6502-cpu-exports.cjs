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

module.exports = { M6502_CPU_REGISTERS, m6502CpuExports, m6502AccessLogVolatileSymbols };
