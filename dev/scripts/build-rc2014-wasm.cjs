const { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } = require("node:fs");
const { dirname, relative, resolve, sep } = require("node:path");
const { spawnSync } = require("node:child_process");

const { acquireWasmBuildLock, waitForWasmBuildLock } = require("./wasm-build-lock.cjs");
const { cpuExports, debugLoopExports, debugLoopVolatileSymbols, Z80_ACCESS_LOG_VOLATILE_SYMBOLS } = require("./z80-cpu-exports.cjs");
const { Z80_CONDITION_EXPORTS, Z80_CONDITION_VOLATILE_SYMBOLS } = require("./z80-condition-exports.cjs");
const { Z80_HISTORY_EXPORTS, Z80_HISTORY_VOLATILE_SYMBOLS } = require("./z80-history-exports.cjs");
const { Z80_PROFILE_EXPORTS, Z80_PROFILE_VOLATILE_SYMBOLS } = require("./z80-profile-exports.cjs");
const { Z80_IO_LOG_EXPORTS, Z80_IO_LOG_VOLATILE_SYMBOLS } = require("./z80-io-log-exports.cjs");
const {
  KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  zxAudioChannelExports
} = require("./zx-audio-channel-exports.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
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
const RC2014_VOLATILE_SYMBOLS = [
  // --- The IDE's breakpoint conditions and the per-instruction access log they read: debugging
  // --- state, not machine state, so a restore never brings back old breakpoints
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("rc2014"),
  ...Z80_ACCESS_LOG_VOLATILE_SYMBOLS,
  // --- The rest of the IDE's bus record, and whether it is being recorded: a fast frame records it only
  // --- near its end, a debug run always (`dev/ai/wasm-core-debug.md`), so it is no state
  "rc2014OpStartAddress",
  "rc2014CaptureBusEvents",
  // --- The execution-history ring (EXECUTION_HISTORY_ALL_CORES_PLAN)
  ...Z80_HISTORY_VOLATILE_SYMBOLS,
  // --- The access profile: flags, counters and time (CODE_COVERAGE_AND_HEAT_MAP_PLAN T4, T7)
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  // --- The I/O log (`src/emu/z80/wasm/z80-io-log.c`): the run's port accesses, no machine state
  ...Z80_IO_LOG_VOLATILE_SYMBOLS,
  "rc2014IoLogPc",
  // --- The lights' latch view (`indicators.c`): the host asks for it and reads it at once; the
  // --- machine never reads it, so it is no state
  "indLatchView",
  // --- The audio mixer's gains and taps, and what the host plays with them: a gain is a host setting
  ...KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  "sp128PsgHeardRoutedOutput",
  "sp128PsgHeardAccumulatedOutput",
  "rc2014AudioSamples",
  "rc2014AudioInLeft",
  "rc2014AudioInRight",
  "rc2014AudioOutLeft",
  "rc2014AudioOutRight",
  // --- The terminal's picture, drawn when the host asks, and its colours, a host setting (`vt-terminal.c`)
  "vtPixels",
  "vtColourNormal",
  "vtColourBold",
  "vtColourPaper"
];

/*
 * Builds the RC2014 full-machine WASM core.
 *
 * The same shape as the other cores' builds: plain clang for wasm32 (no Emscripten), one translation unit, a
 * fixed linear memory, and an explicit export allow-list. Builds of the production artifact are
 * serialized with a lock file, because vitest workers build it in parallel.
 */

const root = REPO_ROOT;
const source = resolve(root, "src/emu/machines/rc2014/wasm/rc2014/rc2014.c");
const wasmDistDirectory = resolve(root, "src/emu/machines/rc2014/wasm/dist");
const productionOutput = resolve(wasmDistDirectory, "rc2014.wasm");
const output = productionOutput;
const buildLockPath = resolve(wasmDistDirectory, ".rc2014.wasm.lock");
const packagedResourceDirectory = "wasm/rc2014";
const packagedArtifactRelative = `${packagedResourceDirectory}/rc2014.wasm`;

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
  "rc2014ExecuteFrame",
  "rc2014ExecuteInstruction",
  ...cpuExports("rc2014", { accessLog: true, lastPort: true }),
  // --- The debugger's in-core loop (`z80-debug-loop.c`)
  ...debugLoopExports("rc2014"),
  "rc2014GetBaseClockFrequency",
  "rc2014GetClockMultiplier",
  "rc2014GetCpuOpCode",
  "rc2014GetFrameCompleted",
  "rc2014GetFrameTacts",
  "rc2014GetFrames",
  "rc2014GetIndicatorCount",
  "rc2014GetMemoryCapacity",
  "rc2014GetOpStartAddress",
  "rc2014GetTacts",
  "rc2014GetTactsInCurrentFrame",
  "rc2014GetTactsInFrame",
  "rc2014HardReset",
  "rc2014IndicatorBufferPtr",
  "rc2014IndicatorLatchPtr",
  "rc2014MemoryPtr",
  "rc2014ReadMemory",
  "rc2014ReadPort",
  "rc2014Reset",
  "rc2014ResetLine",
  "rc2014RefreshIndicatorLatchView",
  "rc2014SetTacts",
  "rc2014SetTargetClockMultiplier",
  "rc2014WriteMemory",
  "rc2014WritePort",
  // --- The RC2014's own: the modules, the ROM chip and its jumpers, the 68B50, the serial line
  "rc2014Configure",
  "rc2014DecodePort",
  "rc2014GetRomCapacity",
  "rc2014SetRomBank",
  "rc2014GetRomBank",
  "rc2014GetRomPages",
  "rc2014GetPage",
  "rc2014GetWindowPage",
  "rc2014SetClock",
  "rc2014AciaGetControl",
  "rc2014AciaGetStatus",
  "rc2014AciaGetRtsHigh",
  "rc2014DigitalGetLeds",
  "rc2014DigitalSetButtons",
  "rc2014DigitalGetButtons",
  // --- The SIO, and its port B, which only the Serial Terminal document reads
  "rc2014SioGetRegister",
  "rc2014BSerialGetBaud",
  "rc2014BSerialSetPaced",
  "rc2014BSerialRxWrite",
  "rc2014BSerialRxClear",
  "rc2014BSerialRxPending",
  "rc2014BSerialGetRxLost",
  "rc2014BSerialTxRead",
  "rc2014SerialGetBaud",
  "rc2014SerialSetPaced",
  "rc2014SerialRxWrite",
  "rc2014SerialRxClear",
  "rc2014SerialRxPending",
  "rc2014SerialGetRxLost",
  "rc2014SerialTxRead",
  // --- The Compact Flash card (`cf-ide.c`)
  "rc2014CfSetCard",
  "rc2014CfGetSectors",
  "rc2014CfGetProtected",
  "rc2014CfGetHostRequest",
  "rc2014CfGetHostSector",
  "rc2014CfBufferPtr",
  "rc2014CfHostAnswer",
  "rc2014CfGetRegister",
  // --- The 16C550s, the Zed's flash chip, the clock module and the sound module
  "rc2014UartGetRegister",
  "rc2014FlashGetChanged",
  "rc2014FlashSetUnchanged",
  "rc2014Ds1302SetTime",
  "rc2014Ds1302GetRegister",
  "rc2014Ds1302RamPtr",
  "rc2014SetAudioSampleRate",
  "rc2014AudioSamplesPtr",
  "rc2014GetAudioSampleCapacity",
  "rc2014GetAudioSampleCount",
  "rc2014GetAudioOverflows",
  "rc2014GetPsgRegisterIndex",
  "rc2014GetPsgRegisterValue",
  ...zxAudioChannelExports("rc2014"),
  // --- The terminal (`vt-terminal.c`)
  "rc2014TerminalConfigure",
  "rc2014TerminalSetColours",
  "rc2014TerminalRender",
  "rc2014TerminalPixelsPtr",
  "rc2014TerminalGlyphPtr",
  "rc2014TerminalAttrPtr",
  "rc2014TerminalGetRows",
  "rc2014TerminalGetCursor",
  "rc2014TerminalGetModes",
  "rc2014TerminalGetBells",
  "rc2014TerminalGetUnknown"
];

/*
 * The 1 MiB store (512K of ROM and 512K of RAM, what the largest memory module has), the terminal's picture of 1.2 MB, the
 * 4 MiB execution-history ring and the access profile's 1 MiB of flags and 3 MB of counters make it 12 MiB. Raise this
 * only with a recorded reason.
 */
const RC2014_WASM_MEMORY_BYTES = 12 * 1024 * 1024;

function normalizeOptimization(optimization = process.env.RC2014_WASM_OPTIMIZATION || "speed") {
  if (optimizationProfiles[optimization] == null) {
    throw new Error(
      `Unknown RC2014 WASM optimization profile '${optimization}'. Expected one of: ${Object.keys(optimizationProfiles).join(", ")}.`
    );
  }
  return optimization;
}

function buildRc2014Wasm({
  compiler = process.env.RC2014_WASM_CC || "clang",
  optimization = process.env.RC2014_WASM_OPTIMIZATION || "speed",
  outputPath,
  run = spawnSync
} = {}) {
  const optimizationProfile = normalizeOptimization(optimization);
  const selectedOutput = outputPath ?? productionOutput;
  // --- A real build is staged and renamed into place (see `publishWasmOutput`)
  const compiledOutput = stagingWasmOutput(selectedOutput, run === spawnSync);
  const releaseBuildLock =
    selectedOutput === productionOutput && run === spawnSync
      ? acquireWasmBuildLock(buildLockPath, "RC2014")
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
      `-Wl,--initial-memory=${RC2014_WASM_MEMORY_BYTES}`,
      `-Wl,--max-memory=${RC2014_WASM_MEMORY_BYTES}`,
      ...productionExports.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      compiledOutput
    ];
    const layoutMap = layoutMapPath(selectedOutput);
    const result = run(compiler, [...args, ...layoutMapArgs(layoutMap)], { cwd: root, stdio: "inherit" });
    if (result.error || result.status !== 0) discardWasmOutput(compiledOutput, selectedOutput);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`RC2014 WASM compilation failed (${result.status}).`);
    if (!existsSync(compiledOutput) || statSync(compiledOutput).size === 0) {
      throw new Error(
        `RC2014 WASM compilation reported success (compiler: '${compiler}'), but '${selectedOutput}' is missing or empty. ` +
          `The build must not continue - packaging this app would ship a broken emulator.`
      );
    }
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    const layout = stampWasmLayout(compiledOutput, layoutMap, RC2014_VOLATILE_SYMBOLS);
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
function waitForRc2014WasmBuildLock(timeoutMs) {
  waitForWasmBuildLock(buildLockPath, "RC2014", timeoutMs);
}

if (require.main === module) buildRc2014Wasm();

function toPosixRelative(from, to) {
  return relative(from, to).split(sep).join("/");
}

module.exports = {
  RC2014_VOLATILE_SYMBOLS,
  buildRc2014Wasm,
  buildLockPath,
  output,
  productionOutput,
  packagedArtifactRelative,
  packagedResourceDirectory,
  productionExports,
  source,
  waitForRc2014WasmBuildLock,
  wasmDistDirectory,
  RC2014_WASM_MEMORY_BYTES,
  outputRelative: toPosixRelative(root, output),
  productionOutputRelative: toPosixRelative(root, productionOutput),
  wasmDistDirectoryRelative: toPosixRelative(root, wasmDistDirectory)
};
