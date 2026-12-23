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
const MBC2_VOLATILE_SYMBOLS = [
  // --- The IDE's breakpoint conditions and the per-instruction access log they read: debugging
  // --- state, not machine state, so a restore never brings back old breakpoints
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("mbc2"),
  ...Z80_ACCESS_LOG_VOLATILE_SYMBOLS,
  // --- The rest of the IDE's bus record, and whether it is being recorded: a fast frame records it only
  // --- near its end, a debug run always (`dev/ai/wasm-core-debug.md`), so it is no state
  "mbc2OpStartAddress",
  "mbc2CaptureBusEvents",
  // --- The execution-history ring (EXECUTION_HISTORY_ALL_CORES_PLAN)
  ...Z80_HISTORY_VOLATILE_SYMBOLS,
  // --- The access profile: flags, counters and time (CODE_COVERAGE_AND_HEAT_MAP_PLAN T4, T7)
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  // --- The I/O log (`src/emu/z80/wasm/z80-io-log.c`): the run's port accesses, no machine state
  ...Z80_IO_LOG_VOLATILE_SYMBOLS,
  "mbc2IoLogPc",
  "mbc2IoLogEachByte",
  // --- The lights' latch view (`indicators.c`): the host asks for it and reads it at once; the
  // --- machine never reads it, so it is no state
  "indLatchView",
  // --- The terminal's picture, drawn when the host asks, and its colours, a host setting (`vt-terminal.c`)
  "vtPixels",
  "vtColourNormal",
  "vtColourBold",
  "vtColourPaper"
];

/*
 * Builds the Z80-MBC2 full-machine WASM core.
 *
 * The same shape as the other cores' builds: plain clang for wasm32 (no Emscripten), one translation unit, a
 * fixed linear memory, and an explicit export allow-list. Builds of the production artifact are
 * serialized with a lock file, because vitest workers build it in parallel.
 */

const root = REPO_ROOT;
const source = resolve(root, "src/emu/machines/mbc2/wasm/mbc2/mbc2.c");
const wasmDistDirectory = resolve(root, "src/emu/machines/mbc2/wasm/dist");
const productionOutput = resolve(wasmDistDirectory, "mbc2.wasm");
const output = productionOutput;
const buildLockPath = resolve(wasmDistDirectory, ".mbc2.wasm.lock");
const packagedResourceDirectory = "wasm/mbc2";
const packagedArtifactRelative = `${packagedResourceDirectory}/mbc2.wasm`;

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
  "mbc2ExecuteFrame",
  "mbc2ExecuteInstruction",
  ...cpuExports("mbc2", { accessLog: true, lastPort: true }),
  // --- The debugger's in-core loop (`z80-debug-loop.c`)
  ...debugLoopExports("mbc2"),
  "mbc2GetBaseClockFrequency",
  "mbc2GetClockMultiplier",
  "mbc2GetCpuOpCode",
  "mbc2GetFrameCompleted",
  "mbc2GetFrameTacts",
  "mbc2GetFrames",
  "mbc2GetIndicatorCount",
  "mbc2GetMemoryCapacity",
  "mbc2GetOpStartAddress",
  "mbc2GetTacts",
  "mbc2GetTactsInCurrentFrame",
  "mbc2GetTactsInFrame",
  "mbc2HardReset",
  "mbc2IndicatorBufferPtr",
  "mbc2IndicatorLatchPtr",
  "mbc2MemoryPtr",
  "mbc2ReadMemory",
  "mbc2ReadPort",
  "mbc2Reset",
  "mbc2ResetLine",
  "mbc2RefreshIndicatorLatchView",
  "mbc2SetTacts",
  "mbc2SetTargetClockMultiplier",
  "mbc2WriteMemory",
  "mbc2WritePort",
  // --- The Z80-MBC2's own: the clock, IOS, the serial line, the boot
  "mbc2IoLogSetEachByte",
  "mbc2SetClockFrequency",
  "mbc2GetOsBank",
  "mbc2GetOpcode",
  "mbc2GetByteCount",
  "mbc2GetUserLed",
  "mbc2GetSysFlags",
  "mbc2SetUserKey",
  "mbc2SetAutoExec",
  "mbc2SerialSetBaud",
  "mbc2SerialGetBaud",
  "mbc2SerialSetPaced",
  "mbc2SerialSetRxBuffer",
  "mbc2SerialRxWrite",
  "mbc2SerialRxClear",
  "mbc2SerialRxPending",
  "mbc2SerialGetRxCount",
  "mbc2SerialGetRxLost",
  "mbc2SerialGetTxFree",
  "mbc2SerialTxRead",
  "mbc2BootImagePtr",
  "mbc2BootMapPtr",
  "mbc2GetBootImageCapacity",
  "mbc2GetBootMapCapacity",
  "mbc2SetBootProgram",
  "mbc2SetCpmProgram",
  "mbc2GetCpmProgram",
  "mbc2GetCpuHeld",
  "mbc2SetBootMode",
  "mbc2GetBootMode",
  "mbc2SetDiskSet",
  "mbc2GetDiskSet",
  "mbc2GetAutoExec",
  "mbc2GetKeptClock",
  "mbc2GetKeptBaud",
  "mbc2GetBootProgramPresent",
  "mbc2WantBootMenu",
  "mbc2GetBootState",
  // --- The SD card (`mbc2-disk.c`)
  "mbc2GetHostRequest",
  "mbc2GetHostFile",
  "mbc2GetHostSector",
  "mbc2SectorBufferPtr",
  "mbc2HostAnswer",
  "mbc2CardChanged",
  "mbc2GetCardMounted",
  "mbc2GetDiskFile",
  "mbc2GetDiskFileSize",
  "mbc2GetDiskState",
  // --- The interrupts, the clock and the port expander
  "mbc2GetIrqState",
  "mbc2GetTickPeriod",
  "mbc2SetRtc",
  "mbc2GetRtc",
  "mbc2SetGpioPresent",
  "mbc2SetGpioInputs",
  "mbc2GetGpioPins",
  "mbc2GetGpioDirection",
  "mbc2GetGpioDriven",
  "mbc2SetPrinterPresent",
  "mbc2GetPrinterMode",
  "mbc2GetPrinterPending",
  "mbc2GetPrinterByte",
  "mbc2SetPrinterTaken",
  // --- The terminal (`vt-terminal.c`)
  "mbc2TerminalConfigure",
  "mbc2TerminalSetColours",
  "mbc2TerminalRender",
  "mbc2TerminalPixelsPtr",
  "mbc2TerminalGlyphPtr",
  "mbc2TerminalAttrPtr",
  "mbc2TerminalGetRows",
  "mbc2TerminalGetCursor",
  "mbc2TerminalGetModes",
  "mbc2TerminalGetBells",
  "mbc2TerminalGetUnknown"
];

/*
 * The 128K store, the 64K boot image and the serial queues are under 1 MiB, the terminal's picture is 1.2 MB; the 4 MiB execution-history ring and the
 * access profile's 128 KB of flags and 3 MB of counters (all 16 of the store's 8K pages) make it 10 MiB. Raise this only
 * with a recorded reason.
 */
const MBC2_WASM_MEMORY_BYTES = 10 * 1024 * 1024;

function normalizeOptimization(optimization = process.env.MBC2_WASM_OPTIMIZATION || "speed") {
  if (optimizationProfiles[optimization] == null) {
    throw new Error(
      `Unknown Z80-MBC2 WASM optimization profile '${optimization}'. Expected one of: ${Object.keys(optimizationProfiles).join(", ")}.`
    );
  }
  return optimization;
}

function buildMbc2Wasm({
  compiler = process.env.MBC2_WASM_CC || "clang",
  optimization = process.env.MBC2_WASM_OPTIMIZATION || "speed",
  outputPath,
  run = spawnSync
} = {}) {
  const optimizationProfile = normalizeOptimization(optimization);
  const selectedOutput = outputPath ?? productionOutput;
  // --- A real build is staged and renamed into place (see `publishWasmOutput`)
  const compiledOutput = stagingWasmOutput(selectedOutput, run === spawnSync);
  const releaseBuildLock =
    selectedOutput === productionOutput && run === spawnSync
      ? acquireWasmBuildLock(buildLockPath, "Z80-MBC2")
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
      `-Wl,--initial-memory=${MBC2_WASM_MEMORY_BYTES}`,
      `-Wl,--max-memory=${MBC2_WASM_MEMORY_BYTES}`,
      ...productionExports.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      compiledOutput
    ];
    const layoutMap = layoutMapPath(selectedOutput);
    const result = run(compiler, [...args, ...layoutMapArgs(layoutMap)], { cwd: root, stdio: "inherit" });
    if (result.error || result.status !== 0) discardWasmOutput(compiledOutput, selectedOutput);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Z80-MBC2 WASM compilation failed (${result.status}).`);
    if (!existsSync(compiledOutput) || statSync(compiledOutput).size === 0) {
      throw new Error(
        `Z80-MBC2 WASM compilation reported success (compiler: '${compiler}'), but '${selectedOutput}' is missing or empty. ` +
          `The build must not continue - packaging this app would ship a broken emulator.`
      );
    }
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    const layout = stampWasmLayout(compiledOutput, layoutMap, MBC2_VOLATILE_SYMBOLS);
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
function waitForMbc2WasmBuildLock(timeoutMs) {
  waitForWasmBuildLock(buildLockPath, "Z80-MBC2", timeoutMs);
}

if (require.main === module) buildMbc2Wasm();

function toPosixRelative(from, to) {
  return relative(from, to).split(sep).join("/");
}

module.exports = {
  MBC2_VOLATILE_SYMBOLS,
  buildMbc2Wasm,
  buildLockPath,
  output,
  productionOutput,
  packagedArtifactRelative,
  packagedResourceDirectory,
  productionExports,
  source,
  waitForMbc2WasmBuildLock,
  wasmDistDirectory,
  MBC2_WASM_MEMORY_BYTES,
  outputRelative: toPosixRelative(root, output),
  productionOutputRelative: toPosixRelative(root, productionOutput),
  wasmDistDirectoryRelative: toPosixRelative(root, wasmDistDirectory)
};
