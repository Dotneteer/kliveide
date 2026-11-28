/*
 * Builds the bare 6502 machine - `test/harness/m6502/m6502-bare.c`, 64K of RAM and the shared 6502
 * core - as `src/emu/m6502/wasm/dist/m6502-bare.wasm` (`dev/plans/commodore/CPU_6502_CORE.md` §3).
 *
 * Test-only: the CPU's own tests and `npm run benchmark:m6502` run it; nothing ships it. Rebuilt only
 * when a source is newer than the artifact, since every test file asks for it.
 */
const { existsSync, mkdirSync, statSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { acquireWasmBuildLock } = require("./wasm-build-lock.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const { m6502CpuExports, M6502_HISTORY_EXPORTS } = require("./m6502-cpu-exports.cjs");
const { debugLoopExports } = require("./z80-cpu-exports.cjs");
const { Z80_CONDITION_EXPORTS } = require("./z80-condition-exports.cjs");
const { Z80_PROFILE_EXPORTS } = require("./z80-profile-exports.cjs");

const root = REPO_ROOT;
const source = resolve(root, "test/harness/m6502/m6502-bare.c");
const sources = [
  source,
  resolve(root, "src/emu/m6502/wasm/m6502.h"),
  resolve(root, "src/emu/m6502/wasm/m6502.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-ops.gen.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-cpu-exports.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-condition.h"),
  resolve(root, "src/emu/m6502/wasm/m6502-history.h"),
  resolve(root, "src/emu/m6502/wasm/m6502-history.c"),
  resolve(root, "src/emu/z80/wasm/z80-debug-loop.c"),
  resolve(root, "src/emu/z80/wasm/z80-condition.c"),
  resolve(root, "src/emu/z80/wasm/z80-profile.h"),
  resolve(root, "src/emu/z80/wasm/z80-profile.c")
];
const output = resolve(root, "src/emu/m6502/wasm/dist/m6502-bare.wasm");

const EXPORTS = [
  "m6502BareMemory",
  "m6502BareLogAddress",
  "m6502BareLogData",
  "m6502BareLogFlags",
  "m6502BareLogCount",
  "m6502BareLogCapacity",
  "m6502BareInit",
  "m6502BareReset",
  "m6502BareSetLog",
  "m6502BareSetState",
  "m6502BareGetPc",
  "m6502BareGetA",
  "m6502BareGetX",
  "m6502BareGetY",
  "m6502BareGetS",
  "m6502BareGetP",
  "m6502BareGetJammed",
  "m6502BareGetSync",
  "m6502BareGetOpStart",
  "m6502BareGetAddr",
  "m6502BareGetRw",
  "m6502BareGetCycles",
  "m6502BareGetPortDdr",
  "m6502BareGetPortData",
  "m6502BareSetIrq",
  "m6502BareSetNmi",
  "m6502BareSetRdy",
  "m6502BareSetSo",
  "m6502BareSetPortIn",
  "m6502BareSetMagic",
  "m6502BareRun",
  "m6502BareRunToTrap",
  "m6502BareSetCapture",
  "m6502BareGetFrameCompleted",
  "m6502BareExecuteInstruction",
  ...m6502CpuExports("m6502Bare", { accessLog: true }),
  ...debugLoopExports("m6502Bare"),
  ...Z80_CONDITION_EXPORTS,
  ...M6502_HISTORY_EXPORTS,
  ...Z80_PROFILE_EXPORTS
];

function isCurrent(outputPath) {
  if (!existsSync(outputPath)) return false;
  const built = statSync(outputPath).mtimeMs;
  return sources.every((file) => statSync(file).mtimeMs <= built);
}

function buildM6502BareWasm({
  compiler = process.env.M6502_WASM_CC || "clang",
  outputPath = output,
  force = false,
  run = spawnSync
} = {}) {
  if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
  mkdirSync(dirname(outputPath), { recursive: true });
  const release = acquireWasmBuildLock(`${outputPath}.lock`, "m6502-bare.wasm");
  try {
    if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
    const args = [
      "--target=wasm32",
      "-std=c11",
      "-O3",
      "-ffreestanding",
      "-fno-builtin",
      "-nostdlib",
      "-Wall",
      "-Wl,--no-entry",
      "-Wl,--export-memory",
      "-Wl,--strip-all",
      ...EXPORTS.map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      outputPath
    ];
    const result = run(compiler, args, { cwd: root, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`The bare 6502 machine failed to compile (${result.status}).`);
    return { output: outputPath, built: true, args };
  } finally {
    release();
  }
}

module.exports = { buildM6502BareWasm, EXPORTS, output, source, sources };

if (require.main === module) {
  const result = buildM6502BareWasm({ force: true });
  console.log(`Built ${result.output}`);
}
