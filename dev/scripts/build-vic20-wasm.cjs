/*
 * Builds the VIC-20 WASM core (`dev/plans/commodore/VIC20.md`): one translation unit,
 * `src/emu/machines/commodore/vic20/wasm/vic20/vic20.c`, into
 * `src/emu/machines/commodore/vic20/wasm/dist/vic20.wasm`.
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
const { drive8HostExports, drive8HostVolatileSymbols, DRIVE8_HOST_SOURCES } = require("./drive8-host-exports.cjs");
const { tapeExports, TAPE_VOLATILE_SYMBOLS } = require("./cbm-tape-exports.cjs");
const {
  discardWasmOutput,
  layoutMapArgs,
  layoutMapPath,
  publishWasmOutput,
  stagingWasmOutput,
  stampWasmLayout
} = require("./wasm-layout.cjs");

const root = REPO_ROOT;
const coreDirectory = resolve(root, "src/emu/machines/commodore/vic20/wasm/vic20");
const source = resolve(coreDirectory, "vic20.c");
const sharedSources = [
  resolve(root, "src/emu/machines/commodore/common/wasm/via6522.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/iec.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/drive1541.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/gcr-disk.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/drive-sound.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/sid-decimator.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/cbm-tape.c"),
  resolve(root, "src/emu/machines/commodore/common/wasm/cbm-tape-exports.c"),
  resolve(root, "src/emu/machines/common/wasm/audio-channels.c"),
  ...DRIVE8_HOST_SOURCES.map((name) => resolve(root, "src/emu/machines/commodore/common/wasm", name)),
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
const output = resolve(root, "src/emu/machines/commodore/vic20/wasm/dist/vic20.wasm");
/* The scripts a build depends on besides the C sources: the export list and the volatile list live here */
const buildScripts = [
  __filename,
  resolve(__dirname, "wasm-layout.cjs"),
  resolve(__dirname, "m6502-cpu-exports.cjs"),
  resolve(__dirname, "z80-cpu-exports.cjs"),
  resolve(__dirname, "z80-condition-exports.cjs"),
  resolve(__dirname, "z80-profile-exports.cjs"),
  resolve(__dirname, "drive8-host-exports.cjs"),
  resolve(__dirname, "cbm-tape-exports.cjs"),
  resolve(__dirname, "zx-audio-channel-exports.cjs")
];

/**
 * Statics a Klive state file leaves out (`dev/ai/wasm-core-debug.md` T9, T9a), as the C64's list: debugging state, the
 * history and the profile, and the host's settings. A restore keeps the live core's bytes there.
 */
const VIC20_VOLATILE_SYMBOLS = [
  ...Z80_CONDITION_VOLATILE_SYMBOLS,
  ...debugLoopVolatileSymbols("vic20"),
  ...m6502AccessLogVolatileSymbols("vic20AccessLog", "vic20Capture"),
  ...drive8HostVolatileSymbols("vic20"),
  ...M6502_HISTORY_VOLATILE_SYMBOLS,
  ...Z80_PROFILE_VOLATILE_SYMBOLS,
  "vic20ProfileAck",
  ...TAPE_VOLATILE_SYMBOLS,
  "vic20FrameCompleted",
  // --- The audio mixer's gains and taps, and the sound's output (`vic20-audio.c`); the generators are machine state
  ...KLIVE_AUDIO_CHANNEL_VOLATILE_SYMBOLS,
  "vic20Output",
  "vic20OutputHeard",
  "vic20LowpassStep",
  "vic20HighpassStep",
  "vic20LevelFor",
  "vic20TapLevel",
  "vic20TapSum",
  "vic20TapCycles",
  "vic20AudioHeardSamples",
  "vic20AudioSamples",
  "vic20AudioSampleCount",
  "vic20AudioSampleRate",
  "vic20AudioOverflows",
  "vic20AudioSampleLength",
  "vic20AudioNextSample",
  "vic20AudioCycleInFrame",
  "vic20AudioNewFrame",
  "sidFirTable",
  "sidFirSlope",
  "sidFirHalf",
  "sidFirClockHz",
  "sidFirRate"
];

const EXPORTS = [
  "memory",
  "vic20RamPtr",
  "vic20BasicPtr",
  "vic20KernalPtr",
  "vic20ChargenPtr",
  "vic20ColorRamPtr",
  "vic20PixelsPtr",
  ...drive8HostExports("vic20"),
  ...tapeExports("vic20"),
  "vic20CartRomPtr",
  "vic20CartInsert",
  "vic20GetCartBlocks",
  "vic20GetScreenWidth",
  "vic20GetScreenHeight",
  "vic20GetFrameCycles",
  "vic20GetFrameCompleted",
  "vic20GetFrames",
  "vic20GetRasterLine",
  "vic20GetRasterCycle",
  "vic20GetVicRegister",
  "vic20GetVicField",
  "vic20GetMachineViaField",
  "vic20GetRamBlocks",
  "vic20GetMap",
  "vic20GetCpuHz",
  "vic20Init",
  "vic20Reset",
  "vic20ExecuteFrame",
  "vic20ExecuteHostFrame",
  "vic20Run",
  "vic20ExecuteInstruction",
  "vic20FinishInstruction",
  "vic20SetDebugCart",
  "vic20GetDebugExit",
  "vic20RunUntilExit",
  "vic20SetKey",
  "vic20ReleaseAllKeys",
  "vic20SetRestore",
  "vic20SetLightPen",
  "vic20SetLightPenAt",
  "vic20SetJoystick",
  "vic20SetPot",
  "vic20GetPotReads",
  "vic20SetAudioSampleRate",
  "vic20AudioSamplesPtr",
  "vic20AudioRawSamplesPtr",
  "vic20AudioSetChannelGain",
  "vic20AudioGetChannelGain",
  "vic20AudioSetTapsEnabled",
  "vic20AudioTapsPtr",
  "vic20GetAudioChannelCount",
  "vic20GetAudioSampleCapacity",
  "vic20GetAudioSampleCount",
  "vic20GetAudioSampleRate",
  "vic20GetAudioOverflows",
  "vic20GetVoiceRing",
  "vic20SetDriveSound",
  "vic20GetDriveSound",
  "vic20Peek",
  "vic20SetCapture",
  ...m6502CpuExports("vic20", { accessLog: true }),
  ...debugLoopExports("vic20"),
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

function buildVic20Wasm({ compiler = process.env.VIC20_WASM_CC || "clang", outputPath = output, force = false, run = spawnSync } = {}) {
  if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
  mkdirSync(dirname(outputPath), { recursive: true });
  const release = acquireWasmBuildLock(`${outputPath}.lock`, "vic20.wasm");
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
    if (result.status !== 0) throw new Error(`The VIC-20 core failed to compile (${result.status}).`);
    // --- The memory layout a Klive state file depends on (dev/scripts/wasm-layout.cjs)
    let layout;
    try {
      layout = stampWasmLayout(compiledOutput, layoutMap, VIC20_VOLATILE_SYMBOLS);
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

module.exports = { buildVic20Wasm, VIC20_VOLATILE_SYMBOLS, EXPORTS, output, source, sources };

if (require.main === module) {
  console.log(`Built ${buildVic20Wasm({ force: true }).output}`);
}
