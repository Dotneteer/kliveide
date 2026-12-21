/*
 * Builds the Commodore 64 WASM core (`dev/plans/commodore/C64.md`): one translation unit,
 * `src/emu/machines/commodore/c64/wasm/c64/c64.c`, into `src/emu/machines/commodore/c64/wasm/dist/c64.wasm`.
 *
 * Plain clang for wasm32 (no Emscripten), a fixed linear memory and an explicit export allow-list, as the
 * other cores. Rebuilt only when a source is newer than the artifact; builds are serialized with a lock
 * file, because vitest workers ask for it in parallel.
 */
const { existsSync, mkdirSync, readdirSync, statSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { acquireWasmBuildLock } = require("./wasm-build-lock.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const {
  m6502CpuExports,
  m6502AccessLogVolatileSymbols,
  M6502_HISTORY_EXPORTS,
  M6502_HISTORY_VOLATILE_SYMBOLS
} = require("./m6502-cpu-exports.cjs");
const { Z80_PROFILE_EXPORTS, Z80_PROFILE_VOLATILE_SYMBOLS } = require("./z80-profile-exports.cjs");
const { debugLoopExports, debugLoopVolatileSymbols } = require("./z80-cpu-exports.cjs");
const { Z80_CONDITION_EXPORTS, Z80_CONDITION_VOLATILE_SYMBOLS } = require("./z80-condition-exports.cjs");
const { KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS } = require("./zx-audio-channel-exports.cjs");
const {
  discardWasmOutput,
  layoutMapArgs,
  layoutMapPath,
  publishWasmOutput,
  stagingWasmOutput,
  stampWasmLayout
} = require("./wasm-layout.cjs");

const root = REPO_ROOT;
const coreDirectory = resolve(root, "src/emu/machines/commodore/c64/wasm/c64");
const source = resolve(coreDirectory, "c64.c");
const sharedSources = [
  resolve(root, "src/emu/machines/commodore/common/wasm/cia6526.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/sid.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/sid-analog.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/sid-decimator.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/via6522.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/iec.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/drive1541.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/gcr-disk.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/drive-sound.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/cbm-tape.c"),
  resolve(root, "src/emu/m6502/wasm/m6502.h"),
  resolve(root, "src/emu/m6502/wasm/m6502.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-ops.gen.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-cpu-exports.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-condition.h"),
  resolve(root, "src/emu/m6502/wasm/m6502-history.h"),
  resolve(root, "src/emu/m6502/wasm/m6502-history.c"),
  resolve(root, "src/emu/z80/wasm/z80-profile.h"),
  resolve(root, "src/emu/z80/wasm/z80-profile.c"),
  resolve(root, "src/emu/z80/wasm/z80-debug-loop.c"),
  resolve(root, "src/emu/z80/wasm/z80-condition.c")
];
const output = resolve(root, "src/emu/machines/commodore/c64/wasm/dist/c64.wasm");
/* The scripts a build depends on besides the C sources: the export list and the volatile list live here */
const buildScripts = [
  __filename,
  resolve(__dirname, "wasm-layout.cjs"),
  resolve(__dirname, "m6502-cpu-exports.cjs"),
  resolve(__dirname, "z80-cpu-exports.cjs"),
  resolve(__dirname, "z80-condition-exports.cjs"),
  resolve(__dirname, "z80-profile-exports.cjs"),
  resolve(__dirname, "zx-audio-channel-exports.cjs")
];

/**
 * Statics a Klive state file leaves out (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` trap 10,
 * `dev/ai/wasm-core-debug.md` T9, T9a): debugging state, and the whole sound output. The sound path reads the
 * digital SID and writes only its own statics; host settings shape it (the sample rate, the filter's quality and
 * bias, the mixer's gains), so a setting changed between saving and loading, or between recording and a Step Back,
 * must not read as a different machine. A restore keeps the live core's bytes there.
 */
const C64_VOLATILE_SYMBOLS = [
  // --- The IDE's breakpoint conditions, the debug loop's flags and plan, the access log and its capture flag
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("c64"),
  ...m6502AccessLogVolatileSymbols("c64AccessLog", "c64Capture"),
  // --- The debugger's two CPUs (step 7g): drive 8's breakpoints and bus record, the target, the run's state. Not
  // --- `c64SyncHeld` (machine state: whether the CPU waits at its opcode fetch)
  "c64DriveAccessLog",
  "c64DriveBreakpointFlags",
  "c64DebugTarget",
  "c64RunMask",
  "c64RunAccessMask",
  "c64DriveWatch",
  "c64DriveHalt",
  "c64DriveLogShown",
  "c64OtherStop",
  "c64StopCpu",
  // --- The execution history and the access profile (Phase 7f): they describe the present's run, and the
  // --- profile's acknowledge flag with them; the frame-completed flag is a run's result, reset by every run
  ...M6502_HISTORY_VOLATILE_SYMBOLS,
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  "c64ProfileAck",
  // --- Drive 8's coverage (ROM_ANNOTATIONS.md Phase 5): a tool's observation, not machine state
  "c64DriveCoverageOn",
  "c64DriveCoverage",
  "c64FrameCompleted",
  // --- The audio mixer's gains and taps (`common/wasm/audio-channels.c`)
  ...KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  // --- The sound output (`c64-audio.c`): the buffers, the host rate's timing, the analog path and the decimators
  "c64AudioSamples",
  "c64AudioHeardSamples",
  "c64AudioSampleCount",
  "c64AudioSampleRate",
  "c64AudioOverflows",
  "c64AudioSampleLength",
  "c64AudioNextSample",
  "c64AudioCycleInFrame",
  "c64AudioNewFrame",
  "c64AudioTapAccumulated",
  "c64AudioAccumulatedCycles",
  "c64AudioDirectSum",
  "c64AudioFilterSum",
  "c64AudioHeardDirectSum",
  "c64AudioHeardFilterSum",
  "c64AudioStep",
  "c64AudioHeld",
  "c64AudioHeardHeld",
  "c64SidAnalog",
  "c64SidAnalogHeard",
  "c64SidDecimator",
  "c64SidDecimatorHeard",
  // --- The buffers of a batch of owed SID cycles
  "c64SidChunk",
  // --- Drive 8's motor and head sounds (`drive-sound.c`, step 7k)
  "c64DriveSound",
  // --- The Datasette's tape and recording (`cbm-tape.c`, step 7m): the host's medium, like the file behind a
  // --- disk; the deck's mode, position and pulse are machine state
  "cbmTapeData",
  "cbmTapeRecording",
  // --- The cartridge's ROM (`c64-cart.c`, step 7n): the host's medium; the type, the lines and the registers are
  // --- machine state
  "c64CartRomL",
  "c64CartRomH",
  // --- The decimator's FIR, made for the host rate (`sid-decimator.c`)
  "sidFirTable",
  "sidFirSlope",
  "sidFirHalf",
  "sidFirClockHz",
  "sidFirRate",
  // --- The analog SID's tables and settings (`sid-analog.c`): the quality and the bias are host settings
  "sid8580Damping",
  "sidDacs",
  "sidDacsReady",
  "sidNlSummerGain",
  "sidNlMixerGain",
  "sidFilterBias",
  "sidFilterAccurate",
  "sidAnalogClockHz"
];

const EXPORTS = [
  "memory",
  "c64RamPtr",
  "c64BasicPtr",
  "c64KernalPtr",
  "c64DriveRomPtr",
  "c64SetDrive8",
  "c64GetDrive8",
  "c64GetDrivePc",
  "c64SetDriveCoverage",
  "c64DriveCoveragePtr",
  // --- The drive-8 debugger (step 7g)
  "c64SetDebugTarget",
  "c64GetDebugTarget",
  "c64GetStopCpu",
  "c64DriveBreakpointFlagsPtr",
  "c64GetPositionExact",
  "c64GetDriveCycles",
  "c64DrivePeek",
  "c64DriveRamPtr",
  "c64GetDriveHalfTrack",
  "c64GetDriveVia2PortB",
  "c64DiskTrackPtr",
  "c64DiskTrackBytes",
  "c64DiskSetTrackBits",
  "c64DiskInsert",
  "c64DiskEject",
  "c64DiskFlush",
  "c64DiskGetTrackBits",
  "c64DiskIsDirty",
  "c64DiskIsInserted",
  "c64DiskChange",
  "c64DiskClearDirty",
  "c64DiskChangeCycles",
  "c64DiskSetWriteProtected",
  "c64ChargenPtr",
  "c64ColorRamPtr",
  "c64PixelsPtr",
  "c64GetScreenWidth",
  "c64GetScreenHeight",
  "c64GetFrameCycles",
  "c64GetFrameCompleted",
  "c64GetFrames",
  "c64GetRasterLine",
  "c64GetRasterCycle",
  "c64GetVicBank",
  "c64GetReadMap",
  "c64GetSpriteDma",
  "c64GetSpriteDisplay",
  "c64GetSpriteMc",
  "c64GetSpriteMcbase",
  "c64GetSpriteExpFlop",
  "c64GetVicMatrix",
  "c64GetVicChip",
  "c64GetCycleX",
  "c64GetXWrap",
  "c64GetVicOldLuma",
  "c64GetVicRegister",
  "c64GetVicVc",
  "c64GetVicVcBase",
  "c64GetVicRc",
  "c64GetVicVmli",
  "c64GetVicRasterCompare",
  "c64GetSpritePointer",
  "c64GetVicFlags",
  "c64GetCiaField",
  "c64GetSidField",
  "c64GetViaField",
  "c64GetDriveField",
  "c64SetDriveSound",
  "c64GetDriveSound",
  "c64TapeDataPtr",
  "c64TapeGetCapacity",
  "c64TapeInsert",
  "c64TapeRewind",
  "c64TapeRecord",
  "c64TapeEject",
  "c64TapeGetMode",
  "c64TapeGetMotor",
  "c64TapeGetCycles",
  "c64TapeGetPosition",
  "c64TapeGetEnded",
  "c64TapeRecordingPtr",
  "c64TapeGetRecordingCapacity",
  "c64TapeGetRecordingLength",
  "c64TapeGetRecordingRevision",
  "c64CartRomLPtr",
  "c64CartRomHPtr",
  "c64CartGetRomLBanks",
  "c64CartGetRomHBanks",
  "c64CartInsert",
  "c64CartRemove",
  "c64CartGetType",
  "c64CartGetBank",
  "c64CartGetControl",
  "c64CartGetLines",
  "c64GetCpuHz",
  "c64SetLightPen",
  "c64SetCiaModel",
  "c64SetGlueLogic",
  "c64SetVicStage",
  "c64GetVicStage",
  "c64SetDebugCart",
  "c64GetDebugExit",
  "c64RunUntilExit",
  "c64Init",
  "c64Reset",
  "c64ExecuteFrame",
  "c64ExecuteHostFrame",
  "c64Run",
  "c64ExecuteInstruction",
  "c64FinishInstruction",
  "c64SetRestore",
  "c64SetKey",
  "c64SetJoystick",
  "c64SetPotDevice",
  "c64SetPot",
  "c64GetPotReads",
  "c64SetSidModel",
  "c64GetSidModel",
  "c64SetSidTiming",
  "c64SetAudioSampleRate",
  "c64AudioSamplesPtr",
  "c64AudioRawSamplesPtr",
  "c64AudioSetChannelGain",
  "c64AudioGetChannelGain",
  "c64AudioSetTapsEnabled",
  "c64AudioTapsPtr",
  "c64GetAudioChannelCount",
  "c64GetAudioSampleCapacity",
  "c64GetAudioSampleCount",
  "c64GetAudioSampleRate",
  "c64GetAudioOverflows",
  "c64GetSidDac",
  "c64SetSidFilterBias",
  "c64SetSidFilterQuality",
  "c64GetSidFilterQuality",
  "c64GetSidFilterBias",
  "c64ReleaseAllKeys",
  "c64Peek",
  "c64SetCapture",
  ...m6502CpuExports("c64", { accessLog: true }),
  ...debugLoopExports("c64"),
  ...Z80_CONDITION_EXPORTS,
  ...M6502_HISTORY_EXPORTS,
  ...Z80_PROFILE_EXPORTS
];

function sources() {
  const own = readdirSync(coreDirectory)
    .filter((name) => name.endsWith(".c"))
    .map((name) => resolve(coreDirectory, name));
  return [...own, ...sharedSources];
}

function isCurrent(outputPath) {
  if (!existsSync(outputPath)) return false;
  const built = statSync(outputPath).mtimeMs;
  return [...sources(), ...buildScripts].every((file) => statSync(file).mtimeMs <= built);
}

function buildC64Wasm({ compiler = process.env.C64_WASM_CC || "clang", outputPath = output, force = false, run = spawnSync } = {}) {
  if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
  mkdirSync(dirname(outputPath), { recursive: true });
  const release = acquireWasmBuildLock(`${outputPath}.lock`, "c64.wasm");
  try {
    if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
    // --- Compiled and stamped beside the output, then renamed into place: a parallel reader sees a whole module
    const compiledOutput = stagingWasmOutput(outputPath, run === spawnSync);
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
      ...EXPORTS.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      compiledOutput
    ];
    const layoutMap = layoutMapPath(outputPath);
    const result = run(compiler, [...args, ...layoutMapArgs(layoutMap)], { cwd: root, stdio: "inherit" });
    if (result.error || result.status !== 0) discardWasmOutput(compiledOutput, outputPath);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`The C64 core failed to compile (${result.status}).`);
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    let layout;
    try {
      layout = stampWasmLayout(compiledOutput, layoutMap, C64_VOLATILE_SYMBOLS);
    } catch (err) {
      discardWasmOutput(compiledOutput, outputPath);
      throw err;
    }
    publishWasmOutput(compiledOutput, outputPath);
    return { output: outputPath, built: true, args, layout };
  } finally {
    release();
  }
}

module.exports = { buildC64Wasm, C64_VOLATILE_SYMBOLS, EXPORTS, output, source, sources };

if (require.main === module) {
  console.log(`Built ${buildC64Wasm({ force: true }).output}`);
}
