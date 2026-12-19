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
const TEC1G_VOLATILE_SYMBOLS = [
  // --- The IDE's breakpoint conditions and the per-instruction access log they read: debugging
  // --- state, not machine state, so a restore never brings back old breakpoints
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("tec1g"),
  ...Z80_ACCESS_LOG_VOLATILE_SYMBOLS,
  // --- The rest of the IDE's bus record, and whether it is being recorded: a fast frame records it only
  // --- near its end, a debug run always (`dev/ai/wasm-core-debug.md`), so it is no state
  "tec1gOpStartAddress",
  "tec1gCaptureBusEvents",
  // --- The execution-history ring (EXECUTION_HISTORY_ALL_CORES_PLAN)
  ...Z80_HISTORY_VOLATILE_SYMBOLS,
  // --- The access profile: flags, counters and time (CODE_COVERAGE_AND_HEAT_MAP_PLAN T4, T7)
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  // --- The I/O log (`src/emu/z80/wasm/z80-io-log.c`): the run's port accesses, no machine state
  ...Z80_IO_LOG_VOLATILE_SYMBOLS,
  "tec1gIoLogPc",
  // --- The audio mixer's gains, taps and heard mix (`dev/plans/AUDIO_MIXER_PLAN.md` §3.1): a gain
  // --- may change before a Step Back, so they are no machine state
  ...KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  "spkHeardSamples",
  // --- The front panel's latch view (`indicators.c`): the host asks for it and reads it at once; the
  // --- machine never reads it, so it is no state
  "indLatchView",
  // --- The LCD's visible cells (`tec1g-lcd.c`): the host asks for them and reads them at once
  "tec1gLcdView"
];

/*
 * Builds the TEC-1G full-machine WASM core (`dev/plans/TEC1G_PLAN.md` §5.2), the TEC-1's build for the 1G.
 *
 * The same shape as the Z88 build: plain clang for wasm32 (no Emscripten), one translation unit, a
 * fixed linear memory, and an explicit export allow-list. Builds of the production artifact are
 * serialized with a lock file, because vitest workers build it in parallel.
 */

const root = REPO_ROOT;
const source = resolve(root, "src/emu/machines/tec1g/wasm/tec1g/tec1g.c");
const wasmDistDirectory = resolve(root, "src/emu/machines/tec1g/wasm/dist");
const productionOutput = resolve(wasmDistDirectory, "tec1g.wasm");
const output = productionOutput;
const buildLockPath = resolve(wasmDistDirectory, ".tec1g.wasm.lock");
const packagedResourceDirectory = "wasm/tec1g";
const packagedArtifactRelative = `${packagedResourceDirectory}/tec1g.wasm`;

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
  "tec1gExecuteFrame",
  "tec1gExecuteInstruction",
  ...cpuExports("tec1g", { accessLog: true, lastPort: true }),
  // --- The debugger's in-core loop (`z80-debug-loop.c`)
  ...debugLoopExports("tec1g"),
  "tec1gGetBaseClockFrequency",
  "tec1gGetClockMultiplier",
  "tec1gGetCpuOpCode",
  "tec1gGetFrameCompleted",
  "tec1gGetFrameTacts",
  "tec1gGetFrames",
  "tec1gGetIndicatorCount",
  "tec1gGetKeyDebounceTacts",
  "tec1gGetMemoryCapacity",
  "tec1gGetOpStartAddress",
  "tec1gGetRomCapacity",
  "tec1gGetTacts",
  "tec1gGetTactsInCurrentFrame",
  "tec1gGetTactsInFrame",
  "tec1gHardReset",
  "tec1gIndicatorBufferPtr",
  "tec1gIndicatorLatchPtr",
  "tec1gMemoryPtr",
  "tec1gReadMemory",
  "tec1gReadPort",
  "tec1gReset",
  "tec1gResetLine",
  "tec1gSetAudioSampleRate",
  "tec1gAudioSamplesPtr",
  ...zxAudioChannelExports("tec1g"),
  "tec1gGetAudioSampleCapacity",
  "tec1gGetAudioSampleCount",
  "tec1gGetAudioSampleRate",
  "tec1gGetAudioOverflows",
  "tec1gGetSpeakerLevel",
  "tec1gGetSpeakerEdges",
  "tec1gSetKeyStatus",
  "tec1gRefreshIndicatorLatchView",
  "tec1gRomPtr",
  "tec1gSetTacts",
  "tec1gSetTargetClockMultiplier",
  "tec1gWriteMemory",
  "tec1gWritePort",
  // --- The TEC-1G's own: the board, the switches, the clock, the latches, Fn, the NMI record, the decoder
  "tec1gSetBoard",
  "tec1gSetRomSwitches",
  "tec1gSetConfig",
  "tec1gGetChipSize",
  "tec1gGetRomA14",
  "tec1gGetRomA15",
  "tec1gGetPendingRomA14",
  "tec1gGetPendingRomA15",
  "tec1gGetNmiSource",
  "tec1gGetConfig",
  "tec1gGetU9",
  "tec1gU9Ptr",
  "tec1gGetReadOffset",
  "tec1gGetSystemLatch",
  "tec1gSetClockFrequency",
  "tec1gSetFn",
  "tec1gDecodeDevice",
  "tec1gGetDigitLatch",
  "tec1gGetSegmentLatch",
  "tec1gGetLastDigitWriteFrame",
  "tec1gGetLastDigitWriteTact",
  "tec1gGetLastSegmentWriteFrame",
  "tec1gGetLastSegmentWriteTact",
  "tec1gGetLastLatchWriteFrame",
  "tec1gGetLastLatchWriteTact",
  "tec1gGetNmiCount",
  "tec1gGetLastNmiFrame",
  "tec1gGetLastNmiTact",
  "tec1gGetLastNmiPc",
  "tec1gGetKeyDa",
  // --- The LCD (`tec1g-lcd.c`)
  "tec1gLcdRefresh",
  "tec1gLcdViewPtr",
  "tec1gLcdCgramPtr",
  "tec1gLcdDdramPtr",
  "tec1gLcdGetCursorCell",
  "tec1gLcdGetAc",
  "tec1gLcdGetShift",
  "tec1gLcdGetEntryMode",
  "tec1gLcdGetWritesWhileBusy",
  "tec1gLcdGetBusyTacts",
  // --- The matrix keyboard and joystick (`tec1g-matrix.c`)
  "tec1gSetMatrixKey",
  "tec1gSetJoystickBits",
  "tec1gGetMatrixRow",
  "tec1gGetJoystickBits",
  // --- The serial line (`tec1g-serial.c`)
  "tec1gSerialSetBaud",
  "tec1gSerialGetBaud",
  "tec1gSerialTxRead",
  "tec1gSerialTxFramingErrors",
  "tec1gSerialRxWrite",
  "tec1gSerialRxPending",
  "tec1gSerialRxClear",
  "tec1gSerialGetLines",
  "tec1gSerialSetLoopback",
  "tec1gSetCards",
  "tec1gGetCards",
  "tec1gRtcPoke",
  "tec1gRtcPeek",
  "tec1gSetSdCardInfo",
  "tec1gGetSdHostCommand",
  "tec1gGetSdHostSector",
  "tec1gGetSdWriteBufferPtr",
  "tec1gGetSdWriteBufferLength",
  "tec1gClearSdHostCommand",
  "tec1gSetSdReadResponse",
  "tec1gSetSdWriteResponse",
  "tec1gSerialGetLoopback",
  "tec1gPeekSystemInput",
  "tec1gPeekKeys"
];

/*
 * The 128K store fits in 1 MiB with room for the stack; the 4 MiB execution-history ring
 * (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` D2, D3) and the access profile's 128 KB of flags and
 * 1.5 MB counter pool (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D5) make it 8 MiB, as the
 * TEC-1's. Raise this only with a recorded reason.
 */
const TEC1G_WASM_MEMORY_BYTES = 8 * 1024 * 1024;

function normalizeOptimization(optimization = process.env.TEC1G_WASM_OPTIMIZATION || "speed") {
  if (optimizationProfiles[optimization] == null) {
    throw new Error(
      `Unknown TEC-1G WASM optimization profile '${optimization}'. Expected one of: ${Object.keys(optimizationProfiles).join(", ")}.`
    );
  }
  return optimization;
}

function buildTec1gWasm({
  compiler = process.env.TEC1G_WASM_CC || "clang",
  optimization = process.env.TEC1G_WASM_OPTIMIZATION || "speed",
  outputPath,
  run = spawnSync
} = {}) {
  const optimizationProfile = normalizeOptimization(optimization);
  const selectedOutput = outputPath ?? productionOutput;
  // --- A real build is staged and renamed into place (see `publishWasmOutput`)
  const compiledOutput = stagingWasmOutput(selectedOutput, run === spawnSync);
  const releaseBuildLock =
    selectedOutput === productionOutput && run === spawnSync
      ? acquireWasmBuildLock(buildLockPath, "TEC-1G")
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
      `-Wl,--initial-memory=${TEC1G_WASM_MEMORY_BYTES}`,
      `-Wl,--max-memory=${TEC1G_WASM_MEMORY_BYTES}`,
      ...productionExports.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      compiledOutput
    ];
    const layoutMap = layoutMapPath(selectedOutput);
    const result = run(compiler, [...args, ...layoutMapArgs(layoutMap)], { cwd: root, stdio: "inherit" });
    if (result.error || result.status !== 0) discardWasmOutput(compiledOutput, selectedOutput);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`TEC-1G WASM compilation failed (${result.status}).`);
    if (!existsSync(compiledOutput) || statSync(compiledOutput).size === 0) {
      throw new Error(
        `TEC-1G WASM compilation reported success (compiler: '${compiler}'), but '${selectedOutput}' is missing or empty. ` +
          `The build must not continue - packaging this app would ship a broken emulator.`
      );
    }
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    const layout = stampWasmLayout(compiledOutput, layoutMap, TEC1G_VOLATILE_SYMBOLS);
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
function waitForTec1gWasmBuildLock(timeoutMs) {
  waitForWasmBuildLock(buildLockPath, "TEC-1G", timeoutMs);
}

if (require.main === module) buildTec1gWasm();

function toPosixRelative(from, to) {
  return relative(from, to).split(sep).join("/");
}

module.exports = {
  TEC1G_VOLATILE_SYMBOLS,
  buildTec1gWasm,
  buildLockPath,
  output,
  productionOutput,
  packagedArtifactRelative,
  packagedResourceDirectory,
  productionExports,
  source,
  waitForTec1gWasmBuildLock,
  wasmDistDirectory,
  TEC1G_WASM_MEMORY_BYTES,
  outputRelative: toPosixRelative(root, output),
  productionOutputRelative: toPosixRelative(root, productionOutput),
  wasmDistDirectoryRelative: toPosixRelative(root, wasmDistDirectory)
};
