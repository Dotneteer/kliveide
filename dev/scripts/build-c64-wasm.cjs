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
const { m6502CpuExports } = require("./m6502-cpu-exports.cjs");
const { debugLoopExports } = require("./z80-cpu-exports.cjs");
const { Z80_CONDITION_EXPORTS } = require("./z80-condition-exports.cjs");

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
  resolve(root, "src/emu/m6502/wasm/m6502.h"),
  resolve(root, "src/emu/m6502/wasm/m6502.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-ops.gen.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-cpu-exports.c"),
  resolve(root, "src/emu/m6502/wasm/m6502-condition.h"),
  resolve(root, "src/emu/z80/wasm/z80-debug-loop.c"),
  resolve(root, "src/emu/z80/wasm/z80-condition.c")
];
const output = resolve(root, "src/emu/machines/commodore/c64/wasm/dist/c64.wasm");

const EXPORTS = [
  "memory",
  "c64RamPtr",
  "c64BasicPtr",
  "c64KernalPtr",
  "c64DriveRomPtr",
  "c64SetDrive8",
  "c64GetDrive8",
  "c64GetDrivePc",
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
  ...Z80_CONDITION_EXPORTS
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
  return sources().every((file) => statSync(file).mtimeMs <= built);
}

function buildC64Wasm({ compiler = process.env.C64_WASM_CC || "clang", outputPath = output, force = false, run = spawnSync } = {}) {
  if (!force && isCurrent(outputPath)) return { output: outputPath, built: false };
  mkdirSync(dirname(outputPath), { recursive: true });
  const release = acquireWasmBuildLock(`${outputPath}.lock`, "c64.wasm");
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
      ...EXPORTS.filter((name) => name !== "memory").map((name) => `-Wl,--export=${name}`),
      source,
      "-o",
      outputPath
    ];
    const result = run(compiler, args, { cwd: root, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`The C64 core failed to compile (${result.status}).`);
    return { output: outputPath, built: true, args };
  } finally {
    release();
  }
}

module.exports = { buildC64Wasm, EXPORTS, output, source, sources };

if (require.main === module) {
  console.log(`Built ${buildC64Wasm({ force: true }).output}`);
}
