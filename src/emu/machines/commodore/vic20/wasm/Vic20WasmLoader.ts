import { CONDITION_CORE_EXPORTS } from "@emu/machines/conditionStore";
import { WASM_CORE_CONDITION_PLAN_WORDS } from "@emu/machines/wasmDebugLoopLayout";
import { Z80_PROFILE_CORE_EXPORTS } from "@emu/machines/profile/WasmProfileReader";

/*
 * Loads the VIC-20 WASM core (`dist/vic20.wasm`, built by `dev/scripts/build-vic20-wasm.cjs`): compiles it once,
 * instantiates it without imports, checks every export the machine needs and creates the typed views over
 * the core's buffers, as `C64WasmLoader.ts` does.
 */

export const VIC20_WASM_ARTIFACT_NAME = "vic20.wasm";

/** The largest frame buffer: 71 cycles × 4 dots × 312 lines (`vic6561.c`, `VIC6561_MAX_*`) */
const VIC20_MAX_PIXELS = 71 * 4 * 312;

/** Every export the machine needs; the build's allow-list (`build-vic20-wasm.cjs`) contains all of them */
export const vic20WasmRequiredExports = [
  "memory",
  "vic20RamPtr",
  "vic20BasicPtr",
  "vic20KernalPtr",
  "vic20ChargenPtr",
  "vic20ColorRamPtr",
  "vic20PixelsPtr",
  "vic20GetScreenWidth",
  "vic20GetScreenHeight",
  "vic20GetRamBlocks",
  "vic20GetMap",
  "vic20GetVicRegister",
  "vic20GetVicField",
  "vic20GetMachineViaField",
  "vic20GetCpuHz",
  "vic20SetKey",
  "vic20ReleaseAllKeys",
  "vic20SetRestore",
  "vic20SetLightPen",
  "vic20SetLightPenAt",
  "vic20SetJoystick",
  "vic20SetPot",
  "vic20GetPotReads",
  "vic20CartRomPtr",
  "vic20CartInsert",
  "vic20GetCartBlocks",
  "vic20GetAccessLogPtr",
  "vic20GetAccessLogOverflows",
  "vic20BreakpointFlagsPtr",
  "vic20DriveBreakpointFlagsPtr",
  "vic20CondPlanPtr",
  "vic20GetDebugTarget",
  // --- What the Commodores share (`cbmCore.ts`)
  "vic20Init",
  "vic20Reset",
  "vic20Peek",
  "vic20ExecuteHostFrame",
  "vic20ExecuteInstruction",
  "vic20FinishInstruction",
  "vic20GetFrameCompleted",
  "vic20GetFrameCycles",
  "vic20GetFrames",
  "vic20GetRasterLine",
  "vic20GetRasterCycle",
  "vic20GetCpuPc",
  "vic20SetCpuPc",
  "vic20GetCpuA",
  "vic20SetCpuA",
  "vic20GetCpuX",
  "vic20SetCpuX",
  "vic20GetCpuY",
  "vic20SetCpuY",
  "vic20GetCpuS",
  "vic20SetCpuS",
  "vic20GetCpuP",
  "vic20SetCpuP",
  "vic20GetCpuKind",
  "vic20GetCpuOpStart",
  "vic20GetCpuCycles",
  "vic20GetCpuJammed",
  "vic20GetCpuAtFetch",
  "vic20GetCpuIrqLine",
  "vic20GetCpuNmiLine",
  "vic20GetCpuPortDdr",
  "vic20GetCpuPortData",
  "vic20GetStepOutAddress",
  "vic20GetInterruptDepth",
  "vic20GetCallDepth",
  "vic20GetCallFrame",
  "vic20SetCapture",
  "vic20GetAccessLogCount",
  "vic20ExecuteUntilStop",
  "vic20GetDebugOpStart",
  "vic20SetDebugTarget",
  "vic20GetStopCpu",
  "vic20GetPositionExact",
  "vic20DriveRomPtr",
  "vic20SetDrive8",
  "vic20DrivePeek",
  "vic20GetDriveCycles",
  "vic20GetDriveVia2PortB",
  "vic20GetDriveField",
  "vic20GetViaField",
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
  "vic20DiskTrackPtr",
  "vic20DiskSetTrackBits",
  "vic20DiskInsert",
  "vic20DiskEject",
  "vic20DiskChange",
  "vic20DiskSetWriteProtected",
  "vic20DiskFlush",
  "vic20DiskGetTrackBits",
  "vic20DiskIsDirty",
  "vic20DiskClearDirty",
  "vic20DiskIsInserted",
  "vic20TapeDataPtr",
  "vic20TapeGetCapacity",
  "vic20TapeInsert",
  "vic20TapeRewind",
  "vic20TapeRecord",
  "vic20TapeEject",
  "vic20TapeGetMode",
  "vic20TapeGetMotor",
  "vic20TapeGetCycles",
  "vic20TapeGetEnded",
  "vic20TapeRecordingPtr",
  "vic20TapeGetRecordingLength",
  "vic20TapeGetRecordingRevision",
  // --- The conditions, the execution history (`m6502-history.c`) and the access profile (`z80-profile.c`)
  ...CONDITION_CORE_EXPORTS,
  "m6502HistoryGetHeaderOffset",
  "m6502HistorySetEnabled",
  "m6502HistoryClear",
  "m6502HistoryCheckStop",
  "m6502HistorySetTarget",
  "m6502HistoryClearTarget",
  "m6502HistoryGetSub",
  "m6502HistoryGetPhase",
  "m6502HistorySetPosition",
  "m6502HistoryRewind",
  "m6502HistorySetVerify",
  ...Z80_PROFILE_CORE_EXPORTS
] as const;

export type Vic20WasmExports = { memory: WebAssembly.Memory } & {
  [Name in Exclude<(typeof vic20WasmRequiredExports)[number], "memory">]: (...args: number[]) => number;
};

export type Vic20WasmLoaderOptions = {
  readonly readArtifact?: () => Promise<BufferSource>;
};

export type Vic20WasmRuntime = {
  readonly exports: Vic20WasmExports;
  /** The compiled module: its `klive.layout` stamp is what a Klive state file must match */
  readonly module: WebAssembly.Module;
  /** The RAM by CPU address, 64K; only the fitted blocks are on the CPU's bus */
  readonly ram: Uint8Array;
  readonly basic: Uint8Array;
  readonly kernal: Uint8Array;
  readonly chargen: Uint8Array;
  readonly colorRam: Uint8Array;
  /** The cartridge's ROM: BLK1, 2, 3 and 5, 8K each */
  readonly cartRom: Uint8Array;
  /** The frame buffer: one colour index per dot, `vic20GetScreenWidth` × `vic20GetScreenHeight` */
  readonly pixels: Uint8Array;
  /** The current frame's samples the host plays, [left, right] pairs (`vic20-audio.c`) */
  readonly audioSamples: Float64Array;
  /** The linear memory (the audio mixer reads its taps there) */
  readonly memoryBuffer: ArrayBuffer;
  /** The whole linear memory (the condition store's view, `conditionStoreOf`) */
  readonly memory: Uint8Array;
  /** The in-core debug loop's stop table (`z80-debug-loop.c`) */
  readonly breakpointFlags: Uint16Array;
  /** The core's condition plan (`wasmDebugLoopLayout.ts`) */
  readonly condPlan: Uint32Array;
  /** The last instruction's data accesses (`m6502.h`, `M6502AccessLog`) */
  readonly accessLog: Uint32Array;
  /** Drive 8's stop table (CPU 1) and its last instruction's data accesses */
  readonly driveBreakpointFlags: Uint16Array;
  readonly driveAccessLog: Uint32Array;
};

let cachedModule: WebAssembly.Module | undefined;

/** Loads the core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadVic20Wasm(options: Vic20WasmLoaderOptions = {}): Promise<Vic20WasmRuntime> {
  if (!cachedModule) {
    const bytes = await (options.readArtifact ?? defaultReadArtifact)();
    cachedModule = await WebAssembly.compile(bytes);
  }
  const instance = await WebAssembly.instantiate(cachedModule, {});
  const exports = instance.exports as unknown as Vic20WasmExports;
  for (const name of vic20WasmRequiredExports) {
    const value = (exports as unknown as Record<string, unknown>)[name];
    const ok = name === "memory" ? value instanceof WebAssembly.Memory : typeof value === "function";
    if (!ok) throw new Error(`The VIC-20 WASM artifact is missing export '${name}'.`);
  }
  const buffer = exports.memory.buffer;
  return {
    exports,
    module: cachedModule,
    ram: new Uint8Array(buffer, exports.vic20RamPtr(), 0x10000),
    basic: new Uint8Array(buffer, exports.vic20BasicPtr(), 0x2000),
    kernal: new Uint8Array(buffer, exports.vic20KernalPtr(), 0x2000),
    chargen: new Uint8Array(buffer, exports.vic20ChargenPtr(), 0x1000),
    colorRam: new Uint8Array(buffer, exports.vic20ColorRamPtr(), 0x400),
    cartRom: new Uint8Array(buffer, exports.vic20CartRomPtr(), 0x8000),
    pixels: new Uint8Array(buffer, exports.vic20PixelsPtr(), VIC20_MAX_PIXELS),
    audioSamples: new Float64Array(buffer, exports.vic20AudioSamplesPtr(), exports.vic20GetAudioSampleCapacity() * 2),
    memoryBuffer: buffer,
    memory: new Uint8Array(buffer),
    breakpointFlags: new Uint16Array(buffer, exports.vic20BreakpointFlagsPtr(), 0x10000),
    condPlan: new Uint32Array(buffer, exports.vic20CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS),
    accessLog: new Uint32Array(buffer, exports.vic20GetAccessLogPtr(0), 16),
    driveBreakpointFlags: new Uint16Array(buffer, exports.vic20DriveBreakpointFlagsPtr(), 0x10000),
    driveAccessLog: new Uint32Array(buffer, exports.vic20GetAccessLogPtr(1), 16)
  };
}

async function defaultReadArtifact(): Promise<ArrayBuffer> {
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  const url = new URL(`./dist/${VIC20_WASM_ARTIFACT_NAME}`, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Cannot load the VIC-20 WASM artifact from ${url.toString()} (${response.status} ${response.statusText}).`);
  }
  return response.arrayBuffer();
}
