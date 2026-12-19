const { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } = require("node:fs");
const { dirname, relative, resolve, sep } = require("node:path");
const { spawnSync } = require("node:child_process");

const { acquireWasmBuildLock, waitForWasmBuildLock } = require("./wasm-build-lock.cjs");
const { cpuExports, debugLoopExports, debugLoopVolatileSymbols, Z80_ACCESS_LOG_VOLATILE_SYMBOLS } = require("./z80-cpu-exports.cjs");
const { Z80_CONDITION_EXPORTS, Z80_CONDITION_VOLATILE_SYMBOLS } = require("./z80-condition-exports.cjs");
const { Z80_HISTORY_EXPORTS, Z80_HISTORY_VOLATILE_SYMBOLS } = require("./z80-history-exports.cjs");
const { Z80_PROFILE_EXPORTS, Z80_PROFILE_VOLATILE_SYMBOLS } = require("./z80-profile-exports.cjs");
const { Z80_IO_LOG_EXPORTS, Z80_IO_LOG_VOLATILE_SYMBOLS } = require("./z80-io-log-exports.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const { KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS, zxAudioChannelExports } = require("./zx-audio-channel-exports.cjs");
const {
  discardWasmOutput,
  layoutMapArgs,
  layoutMapPath,
  publishWasmOutput,
  stagingWasmOutput,
  stampWasmLayout
} = require("./wasm-layout.cjs");

/**
 * Statics a Klive state file leaves out (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` trap 10):
 * debugging state and buffers the core rewrites before it reads them, so a restore keeps the live
 * core's bytes there.
 */
const TEC1_VOLATILE_SYMBOLS = [
  // --- The IDE's breakpoint conditions and the per-instruction access log they read: debugging
  // --- state, not machine state, so a restore never brings back old breakpoints
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("tec1"),
  ...Z80_ACCESS_LOG_VOLATILE_SYMBOLS,
  // --- The rest of the IDE's bus record, and whether it is being recorded: a fast frame records it only
  // --- near its end, a debug run always (`dev/ai/wasm-core-debug.md`), so it is no state
  "tec1OpStartAddress",
  "tec1CaptureBusEvents",
  // --- The execution-history ring (EXECUTION_HISTORY_ALL_CORES_PLAN)
  ...Z80_HISTORY_VOLATILE_SYMBOLS,
  // --- The access profile: flags, counters and time (CODE_COVERAGE_AND_HEAT_MAP_PLAN T4, T7)
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  // --- The I/O log (`src/emu/z80/wasm/z80-io-log.c`): the run's port accesses, no machine state
  ...Z80_IO_LOG_VOLATILE_SYMBOLS,
  "tec1IoLogPc",
  // --- The audio mixer's gains, taps and heard mix (`dev/plans/AUDIO_MIXER_PLAN.md` §3.1): a gain
  // --- may change before a Step Back, so they are no machine state
  ...KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  "spkHeardSamples",
  // --- The front panel's latch view (`indicators.c`): the host asks for it and reads it at once; the
  // --- machine never reads it, so it is no state
  "indLatchView"
];

/*
 * Builds the TEC-1 full-machine WASM core (`dev/plans/TEC1_PLAN.md` §5.2), the TEC-1's build for
 * another board.
 *
 * The same shape as the Z88 build: plain clang for wasm32 (no Emscripten), one translation unit, a
 * fixed linear memory, and an explicit export allow-list. Builds of the production artifact are
 * serialized with a lock file, because vitest workers build it in parallel.
 */

const root = REPO_ROOT;
const source = resolve(root, "src/emu/machines/tec1/wasm/tec1/tec1.c");
const wasmDistDirectory = resolve(root, "src/emu/machines/tec1/wasm/dist");
const productionOutput = resolve(wasmDistDirectory, "tec1.wasm");
const output = productionOutput;
const buildLockPath = resolve(wasmDistDirectory, ".tec1.wasm.lock");
const packagedResourceDirectory = "wasm/tec1";
const packagedArtifactRelative = `${packagedResourceDirectory}/tec1.wasm`;

const optimizationProfiles = {
  speed: ["-O3", "-Wl,--strip-all"],
  size: ["-Oz", "-Wl,--strip-all"],
  lto: ["-O3", "-flto"]
};

const productionExports = [
  // --- Breakpoint condition evaluator (`src/emu/z80/wasm/z80-condition.c`)
  ...Z80_CONDITION_EXPORTS,
  // --- Execution history recorder (`src/emu/z80/wasm/z80-history.c`)
  ...Z80_HISTORY_EXPORTS,
  // --- Access profile (`src/emu/z80/wasm/z80-profile.c`)
  ...Z80_PROFILE_EXPORTS,
  // --- I/O log (`src/emu/z80/wasm/z80-io-log.c`)
  ...Z80_IO_LOG_EXPORTS,
  "memory",
  "tec1ExecuteFrame",
  "tec1ExecuteInstruction",
  ...cpuExports("tec1", { accessLog: true, lastPort: true }),
  // --- The debugger's in-core loop (`z80-debug-loop.c`)
  ...debugLoopExports("tec1"),
  "tec1GetBaseClockFrequency",
  "tec1GetClockMultiplier",
  "tec1GetCpuOpCode",
  "tec1GetFrameCompleted",
  "tec1GetFrameTacts",
  "tec1GetFrames",
  "tec1GetIndicatorCount",
  "tec1GetKeyDebounceTacts",
  "tec1GetMemoryCapacity",
  "tec1GetOpStartAddress",
  "tec1GetRomCapacity",
  "tec1GetTacts",
  "tec1GetTactsInCurrentFrame",
  "tec1GetTactsInFrame",
  "tec1HardReset",
  "tec1IndicatorBufferPtr",
  "tec1IndicatorLatchPtr",
  "tec1MemoryPtr",
  "tec1ReadMemory",
  "tec1ReadPort",
  "tec1Reset",
  "tec1ResetLine",
  "tec1SetAudioSampleRate",
  "tec1AudioSamplesPtr",
  ...zxAudioChannelExports("tec1"),
  "tec1GetAudioSampleCapacity",
  "tec1GetAudioSampleCount",
  "tec1GetAudioSampleRate",
  "tec1GetAudioOverflows",
  "tec1GetSpeakerLevel",
  "tec1GetSpeakerEdges",
  "tec1SetKeyStatus",
  "tec1RefreshIndicatorLatchView",
  "tec1RomPtr",
  "tec1SetTacts",
  "tec1SetTargetClockMultiplier",
  "tec1WriteMemory",
  "tec1WritePort",
  // --- The TEC-1's own: the board, the clock, the latches, Shift, the NMI record
  "tec1SetBoard",
  "tec1GetModel",
  "tec1GetPortMask",
  "tec1SetMonSelect",
  "tec1GetMonSelect",
  "tec1SetClockFrequency",
  "tec1SetShift",
  "tec1GetDigitLatch",
  "tec1GetSegmentLatch",
  "tec1GetLastDigitWriteFrame",
  "tec1GetLastDigitWriteTact",
  "tec1GetLastSegmentWriteFrame",
  "tec1GetLastSegmentWriteTact",
  "tec1GetNmiCount",
  "tec1GetLastNmiFrame",
  "tec1GetLastNmiTact",
  "tec1GetLastNmiPc",
  "tec1GetKeyDa"
];

/*
 * The 64K memory fits in 1 MiB with room for the stack; the 4 MiB execution-history ring
 * (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` D2, D3) and the access profile's 64 KB of flags and
 * 1.5 MB counter pool (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D5) make it 8 MiB, as the
 * TEC-1's. Raise this only with a recorded reason.
 */
const TEC1_WASM_MEMORY_BYTES = 8 * 1024 * 1024;

function normalizeOptimization(optimization = process.env.TEC1_WASM_OPTIMIZATION || "speed") {
  if (optimizationProfiles[optimization] == null) {
    throw new Error(
      `Unknown TEC-1 WASM optimization profile '${optimization}'. Expected one of: ${Object.keys(optimizationProfiles).join(", ")}.`
    );
  }
  return optimization;
}

function buildTec1Wasm({
  compiler = process.env.TEC1_WASM_CC || "clang",
  optimization = process.env.TEC1_WASM_OPTIMIZATION || "speed",
  outputPath,
  run = spawnSync
} = {}) {
  const optimizationProfile = normalizeOptimization(optimization);
  const selectedOutput = outputPath ?? productionOutput;
  // --- A real build is staged and renamed into place (see `publishWasmOutput`)
  const compiledOutput = stagingWasmOutput(selectedOutput, run === spawnSync);
  const releaseBuildLock =
    selectedOutput === productionOutput && run === spawnSync
      ? acquireWasmBuildLock(buildLockPath, "TEC-1")
      : () => {};
  try {
    if (existsSync(wasmDistDirectory) && dirname(selectedOutput) === wasmDistDirectory) {
      for (const entry of readdirSync(wasmDistDirectory)) {
        const candidate = resolve(wasmDistDirectory, entry);
        if (entry.endsWith(".wasm") && candidate !== selectedOutput) {
          unlinkSync(candidate);
        }
      }
    }
    mkdirSync(dirname(selectedOutput), { recursive: true });
    const args = [
      "--target=wasm32",
      "-std=c11",
      ...optimizationProfiles[optimizationProfile],
      "-ffreestanding",
      "-fno-builtin",
      "-nostdlib",
      "-Wl,--no-entry",
      "-Wl,--export-memory",
      `-Wl,--initial-memory=${TEC1_WASM_MEMORY_BYTES}`,
      `-Wl,--max-memory=${TEC1_WASM_MEMORY_BYTES}`,
      ...productionExports.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      compiledOutput
    ];
    const layoutMap = layoutMapPath(selectedOutput);
    const result = run(compiler, [...args, ...layoutMapArgs(layoutMap)], { cwd: root, stdio: "inherit" });
    if (result.error || result.status !== 0) discardWasmOutput(compiledOutput, selectedOutput);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`TEC-1 WASM compilation failed (${result.status}).`);
    if (!existsSync(compiledOutput) || statSync(compiledOutput).size === 0) {
      throw new Error(
        `TEC-1 WASM compilation reported success (compiler: '${compiler}'), but '${selectedOutput}' is missing or empty. ` +
          `The build must not continue - packaging this app would ship a broken emulator.`
      );
    }
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    const layout = stampWasmLayout(compiledOutput, layoutMap, TEC1_VOLATILE_SYMBOLS);
    publishWasmOutput(compiledOutput, selectedOutput);
    return {
      layout,
      compiler,
      args,
      optimization: optimizationProfile,
      exports: productionExports,
      source,
      sources: [source],
      output: selectedOutput
    };
  } finally {
    releaseBuildLock();
  }
}

/** Waits until no build of the production artifact is in progress (for readers of the artifact). */
function waitForTec1WasmBuildLock(timeoutMs) {
  waitForWasmBuildLock(buildLockPath, "TEC-1", timeoutMs);
}

if (require.main === module) buildTec1Wasm();

function toPosixRelative(from, to) {
  return relative(from, to).split(sep).join("/");
}

module.exports = {
  TEC1_VOLATILE_SYMBOLS,
  buildTec1Wasm,
  buildLockPath,
  output,
  productionOutput,
  packagedArtifactRelative,
  packagedResourceDirectory,
  productionExports,
  source,
  waitForTec1WasmBuildLock,
  wasmDistDirectory,
  TEC1_WASM_MEMORY_BYTES,
  outputRelative: toPosixRelative(root, output),
  productionOutputRelative: toPosixRelative(root, productionOutput),
  wasmDistDirectoryRelative: toPosixRelative(root, wasmDistDirectory)
};
