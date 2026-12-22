import { CONDITION_CORE_EXPORTS } from "@emu/machines/conditionStore";
import { WASM_CORE_CONDITION_PLAN_WORDS } from "@emu/machines/wasmDebugLoopLayout";
import { Z80_PROFILE_CORE_EXPORTS } from "@emu/machines/profile/WasmProfileReader";

/*
 * Loads the C64 WASM core (`dist/c64.wasm`, built by `dev/scripts/build-c64-wasm.cjs`): compiles it once,
 * instantiates it without imports, checks every export the machine needs and creates the typed views over
 * the core's buffers. The shape follows `SamWasmV2Loader.ts`.
 */

export const C64_WASM_ARTIFACT_NAME = "c64.wasm";

/** The largest frame buffer: 65 cycles × 8 pixels × 312 lines (`vic2.c`, `VIC2_MAX_*`) */
const C64_MAX_PIXELS = 65 * 8 * 312;

/** Every export the machine needs; the build's allow-list (`build-c64-wasm.cjs`) contains all of them */
export const c64WasmRequiredExports = [
  "memory",
  "c64RamPtr",
  "c64BasicPtr",
  "c64KernalPtr",
  "c64DriveRomPtr",
  "c64SetDrive8",
  "c64GetDrive8",
  "c64GetDriveVia2PortB",
  "c64DiskTrackPtr",
  "c64DiskSetTrackBits",
  "c64DiskInsert",
  "c64DiskEject",
  "c64DiskChange",
  "c64DiskSetWriteProtected",
  "c64DiskFlush",
  "c64DiskGetTrackBits",
  "c64DiskIsDirty",
  "c64DiskClearDirty",
  "c64DiskIsInserted",
  "c64GetDrivePc",
  "c64GetDriveCycles",
  "c64DrivePeek",
  "c64DriveRamPtr",
  "c64ChargenPtr",
  "c64ColorRamPtr",
  "c64PixelsPtr",
  "c64GetScreenWidth",
  "c64GetScreenHeight",
  "c64GetFrameCycles",
  "c64GetRasterLine",
  "c64GetRasterCycle",
  // --- The drive-8 debugger (step 7g)
  "c64SetDebugTarget",
  "c64GetDebugTarget",
  "c64GetStopCpu",
  "c64DriveBreakpointFlagsPtr",
  "c64GetPositionExact",
  "c64GetFrameCompleted",
  "c64GetFrames",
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
  // --- The Datasette (`c64-tape.c`, step 7m)
  "c64TapeDataPtr",
  "c64TapeGetCapacity",
  "c64TapeInsert",
  "c64TapeRewind",
  "c64TapeRecord",
  "c64TapeEject",
  "c64TapeGetMode",
  "c64TapeGetMotor",
  "c64TapeGetCycles",
  "c64TapeGetEnded",
  "c64TapeRecordingPtr",
  "c64TapeGetRecordingLength",
  "c64TapeGetRecordingRevision",
  // --- The cartridge port (`c64-cart.c`, step 7n)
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
  "c64CartIsDirty",
  "c64CartGetWrites",
  "c64CartClearDirty",
  "c64GetDriveSound",
  "c64Init",
  "c64Reset",
  "c64ExecuteFrame",
  "c64ExecuteHostFrame",
  "c64ExecuteInstruction",
  "c64FinishInstruction",
  "c64SetKey",
  "c64SetJoystick",
  "c64SetPotDevice",
  "c64SetPot",
  "c64GetPotReads",
  "c64SetSidModel",
  "c64SetCiaModel",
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
  "c64SetRestore",
  "c64ReleaseAllKeys",
  "c64Peek",
  "c64GetCpuPc",
  "c64SetCpuPc",
  "c64GetCpuA",
  "c64SetCpuA",
  "c64GetCpuX",
  "c64SetCpuX",
  "c64GetCpuY",
  "c64SetCpuY",
  "c64GetCpuS",
  "c64SetCpuS",
  "c64GetCpuP",
  "c64SetCpuP",
  "c64GetCpuKind",
  "c64GetCpuOpStart",
  "c64GetCpuCycles",
  "c64GetCpuJammed",
  "c64GetCpuIrqLine",
  "c64GetCpuNmiLine",
  "c64GetCpuPortDdr",
  "c64GetCpuPortData",
  "c64GetReadMap",
  "c64GetStepOutAddress",
  "c64GetInterruptDepth",
  "c64GetCallDepth",
  "c64GetCallFrame",
  "c64GetCpuAtFetch",
  // --- The debugger (COMMODORE_PLAN.md Phase 7a): the shared in-core loop, the access log, the conditions
  "c64SetCapture",
  "c64GetAccessLogPtr",
  "c64GetAccessLogCount",
  "c64GetAccessLogOverflows",
  "c64BreakpointFlagsPtr",
  "c64ExecuteUntilStop",
  "c64GetDebugOpStart",
  "c64CondPlanPtr",
  ...CONDITION_CORE_EXPORTS,
  // --- The execution history (`m6502-history.c`) and the access profile (`z80-profile.c`): Phase 7f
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

export type C64WasmExports = { memory: WebAssembly.Memory } & {
  [Name in Exclude<(typeof c64WasmRequiredExports)[number], "memory">]: (...args: number[]) => number;
};

export type C64WasmLoaderOptions = {
  readonly readArtifact?: () => Promise<BufferSource>;
};

export type C64WasmRuntime = {
  readonly exports: C64WasmExports;
  /** The compiled module: its `klive.layout` stamp is what a Klive state file must match */
  readonly module: WebAssembly.Module;
  /** The 64K of RAM */
  readonly ram: Uint8Array;
  readonly basic: Uint8Array;
  readonly kernal: Uint8Array;
  readonly chargen: Uint8Array;
  readonly colorRam: Uint8Array;
  /** The frame buffer: one colour index per pixel, `c64GetScreenWidth` × `c64GetScreenHeight` */
  readonly pixels: Uint8Array;
  /** The current frame's samples the host plays, [left, right] pairs (`c64-audio.c`) */
  readonly audioSamples: Float64Array;
  /** The whole linear memory (the condition store's view, `conditionStoreOf`) */
  readonly memory: Uint8Array;
  /** The in-core debug loop's stop table (`z80-debug-loop.c`) */
  readonly breakpointFlags: Uint16Array;
  /** The core's condition plan (`wasmDebugLoopLayout.ts`) */
  readonly condPlan: Uint32Array;
  /** The last instruction's data accesses (`m6502.h`, `M6502AccessLog`) */
  readonly accessLog: Uint32Array;
  /** Drive 8's stop table (CPU 1, step 7g): what the core stops the drive at */
  readonly driveBreakpointFlags: Uint16Array;
  /** Drive 8's last instruction's data accesses */
  readonly driveAccessLog: Uint32Array;
};

let cachedModule: WebAssembly.Module | undefined;

/** Loads the core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadC64Wasm(options: C64WasmLoaderOptions = {}): Promise<C64WasmRuntime> {
  if (!cachedModule) {
    const bytes = await (options.readArtifact ?? defaultReadArtifact)();
    cachedModule = await WebAssembly.compile(bytes);
  }
  const instance = await WebAssembly.instantiate(cachedModule, {});
  const exports = instance.exports as unknown as C64WasmExports;
  for (const name of c64WasmRequiredExports) {
    const value = (exports as unknown as Record<string, unknown>)[name];
    const ok = name === "memory" ? value instanceof WebAssembly.Memory : typeof value === "function";
    if (!ok) throw new Error(`The C64 WASM artifact is missing export '${name}'.`);
  }
  const buffer = exports.memory.buffer;
  return {
    exports,
    module: cachedModule,
    ram: new Uint8Array(buffer, exports.c64RamPtr(), 0x10000),
    basic: new Uint8Array(buffer, exports.c64BasicPtr(), 0x2000),
    kernal: new Uint8Array(buffer, exports.c64KernalPtr(), 0x2000),
    chargen: new Uint8Array(buffer, exports.c64ChargenPtr(), 0x1000),
    colorRam: new Uint8Array(buffer, exports.c64ColorRamPtr(), 0x400),
    pixels: new Uint8Array(buffer, exports.c64PixelsPtr(), C64_MAX_PIXELS),
    audioSamples: new Float64Array(buffer, exports.c64AudioSamplesPtr(), exports.c64GetAudioSampleCapacity() * 2),
    memory: new Uint8Array(buffer),
    breakpointFlags: new Uint16Array(buffer, exports.c64BreakpointFlagsPtr(), 0x10000),
    condPlan: new Uint32Array(buffer, exports.c64CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS),
    accessLog: new Uint32Array(buffer, exports.c64GetAccessLogPtr(0), 16),
    driveBreakpointFlags: new Uint16Array(buffer, exports.c64DriveBreakpointFlagsPtr(), 0x10000),
    driveAccessLog: new Uint32Array(buffer, exports.c64GetAccessLogPtr(1), 16)
  };
}

async function defaultReadArtifact(): Promise<ArrayBuffer> {
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  const url = new URL(`./dist/${C64_WASM_ARTIFACT_NAME}`, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Cannot load the C64 WASM artifact from ${url.toString()} (${response.status} ${response.statusText}).`);
  }
  return response.arrayBuffer();
}
