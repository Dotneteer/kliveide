/*
 * Loads a trainer board's WASM core (the Southern Cross's `sc.wasm`, the TEC-1's `tec1.wasm`;
 * `dev/plans/TEC1_PLAN.md` §4): compiles it once per artifact name, instantiates it without imports,
 * checks every export the machine needs, and creates the typed views over the core's buffers.
 *
 * Every trainer core exports the same functions under its own prefix (`scGetCpuAf`, `tec1GetCpuAf`). The
 * runtime carries the raw exports, and `core`: the same functions with the prefix taken off, which is
 * what the shared machine base (`TrainerWasmMachine.ts`) calls.
 *
 * Reading the artifact stays in the machine's own loader: Vite resolves `new URL("./dist/...",
 * import.meta.url)` relative to the file that writes it.
 */

import { WASM_CORE_CONDITION_PLAN_WORDS } from "@emu/machines/wasmDebugLoopLayout";
import { CONDITION_CORE_EXPORTS, type ConditionCoreExports } from "@emu/machines/conditionStore";
import { Z80_HISTORY_CORE_EXPORTS, type Z80HistoryCoreExports } from "@emu/machines/history/WasmHistoryReader";
import { WASM_ACCESS_LOG_CAPACITY } from "@emu/machines/wasmAccessLog";

export type TrainerExportFunction = (...args: number[]) => number;

/** The exports every trainer core has, without its prefix */
export const TRAINER_CORE_FUNCTIONS = [
  "BreakpointFlagsPtr",
  "CondPlanPtr",
  "ExecuteFrame",
  "ExecuteInstruction",
  "ExecuteUntilStop",
  "GetAccessLogCount",
  "GetAccessLogPtr",
  "GetBaseClockFrequency",
  "GetClockMultiplier",
  "GetCpuAf",
  "GetCpuAfAlt",
  "GetCpuBc",
  "GetCpuBcAlt",
  "GetCpuDe",
  "GetCpuDeAlt",
  "GetCpuHalted",
  "GetCpuHl",
  "GetCpuHlAlt",
  "GetCpuIff1",
  "GetCpuIff2",
  "GetCpuInterruptMode",
  "GetCpuIr",
  "GetCpuIx",
  "GetCpuIy",
  "GetCpuOpCode",
  "GetCpuPc",
  "GetCpuPrefix",
  "GetCpuSp",
  "GetCpuWz",
  "GetDebugOpStart",
  "GetFrameCompleted",
  "GetFrameTacts",
  "GetFrames",
  "GetIndicatorCount",
  "GetInterruptDepth",
  "GetLastPortAddress",
  "GetLastPortIsWrite",
  "GetLastPortValue",
  "GetMemoryCapacity",
  "GetOpStartAddress",
  "GetRomCapacity",
  "GetStepOutAddress",
  "GetTacts",
  "GetTactsInCurrentFrame",
  "GetTactsInFrame",
  "HardReset",
  "IndicatorBufferPtr",
  "IndicatorLatchPtr",
  "MemoryPtr",
  "ReadMemory",
  "ReadPort",
  "Reset",
  "ResetLine",
  "SetAudioSampleRate",
  "AudioSamplesPtr",
  "AudioSetChannelGain",
  "AudioGetChannelGain",
  "AudioSetTapsEnabled",
  "AudioTapsPtr",
  "GetAudioChannelCount",
  "GetAudioSampleCapacity",
  "GetAudioSampleCount",
  "GetSpeakerLevel",
  "GetSpeakerEdges",
  "SetKeyStatus",
  "GetKeyDebounceTacts",
  "RefreshIndicatorLatchView",
  "RomPtr",
  "SetCpuAf",
  "SetCpuAfAlt",
  "SetCpuBc",
  "SetCpuBcAlt",
  "SetCpuDe",
  "SetCpuDeAlt",
  "SetCpuHl",
  "SetCpuHlAlt",
  "SetCpuIff1",
  "SetCpuIff2",
  "SetCpuInterruptMode",
  "SetCpuIr",
  "SetCpuIx",
  "SetCpuIy",
  "SetCpuPc",
  "SetCpuSp",
  "SetCpuWz",
  "SetTacts",
  "SetTargetClockMultiplier",
  "WriteMemory",
  "WritePort"
] as const;

/** The unprefixed exports shared by every Z80 core with the I/O log */
export const TRAINER_SHARED_EXPORTS = [
  "z80IoLogSetEnabled",
  "z80IoLogGetEnabled",
  "z80IoLogClear",
  "z80IoLogGetCount",
  "z80IoLogGetCapacity",
  "z80IoLogGetRingOffset"
] as const;

/** A trainer core's functions without the prefix, plus its own (`extra`) */
export type TrainerCore<Extra extends string = never> = {
  readonly [Name in (typeof TRAINER_CORE_FUNCTIONS)[number] | Extra]: TrainerExportFunction;
};

export type TrainerWasmExports = WebAssembly.Exports &
  ConditionCoreExports &
  Z80HistoryCoreExports & {
    memory: WebAssembly.Memory;
  } & { readonly [Name in (typeof TRAINER_SHARED_EXPORTS)[number]]: TrainerExportFunction } & Record<
    string,
    unknown
  >;

export type TrainerWasmInstance = {
  readonly exports: WebAssembly.Exports;
};

export type TrainerWasmLoaderOptions = {
  readonly artifactName?: string;
  readonly readArtifact?: () => Promise<BufferSource>;
  readonly compile?: (bytes: BufferSource) => Promise<WebAssembly.Module>;
  readonly instantiate?: (module: WebAssembly.Module) => Promise<TrainerWasmInstance>;
};

export type TrainerWasmViews = {
  readonly memoryBuffer: ArrayBuffer;
  /** The 64K the CPU addresses (the core's memory map decides what is ROM, RAM or nothing) */
  readonly memory: Uint8Array;
  /** The ROM upload area */
  readonly rom: Uint8Array;
  /** The light model's output, one brightness byte (0-255) per light (`indicators.c`) */
  readonly indicatorBuffer: Uint8Array;
  /** The latch view: 255 for each light the latches light now (`RefreshIndicatorLatchView`) */
  readonly indicatorLatch: Uint8Array;
  /** The frame's audio samples, the mixer's heard mix: left and right doubles per sample (`speaker-audio.c`) */
  readonly audioSamples: Float64Array;
  /** The shared core's per-instruction data-access log */
  readonly accessLog: Uint32Array;
  /** The debugger's breakpoint flags, one word per address (`DebugSupport.breakpointFlags`) */
  readonly breakpointFlags: Uint16Array;
  /** The debugger's condition plan (`z80-debug-loop.c`, `WASM_CORE_CONDITION_PLAN_WORDS` words) */
  readonly condPlan: Uint32Array;
};

export type TrainerWasmRuntime<Extra extends string = never> = TrainerWasmViews & {
  readonly artifactName: string;
  readonly module: WebAssembly.Module;
  readonly instance: TrainerWasmInstance;
  readonly exports: TrainerWasmExports;
  /** The core's functions without the prefix */
  readonly core: TrainerCore<Extra>;
};

/** What a machine's loader tells the shared one */
export type TrainerWasmSpec = {
  /** The machine's name in messages ("Southern Cross") */
  readonly machineName: string;
  /** The core's export prefix (`sc`) */
  readonly prefix: string;
  readonly defaultArtifactName: string;
  /** The core's own exports beyond the shared ones, without the prefix */
  readonly extraFunctions: readonly string[];
  /** Reads the artifact (the machine's loader, for Vite's URL resolution) */
  readonly readArtifact: (artifactName: string) => Promise<BufferSource>;
};

/** Every export a trainer core must have, with its prefix */
export function trainerRequiredExports(spec: Pick<TrainerWasmSpec, "prefix" | "extraFunctions">): string[] {
  return [
    "memory",
    ...TRAINER_SHARED_EXPORTS,
    ...[...TRAINER_CORE_FUNCTIONS, ...spec.extraFunctions].map((name) => `${spec.prefix}${name}`),
    ...CONDITION_CORE_EXPORTS,
    ...Z80_HISTORY_CORE_EXPORTS
  ];
}

const compiledModules = new Map<string, WebAssembly.Module>();

/** Forgets the compiled modules of a core, so the next load reads and compiles the artifact again */
export function resetTrainerModuleCache(prefix: string): void {
  for (const key of [...compiledModules.keys()]) {
    if (key.startsWith(`${prefix}:`)) compiledModules.delete(key);
  }
}

/** Loads a core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadTrainerWasm<Extra extends string = never>(
  spec: TrainerWasmSpec,
  options: TrainerWasmLoaderOptions = {}
): Promise<TrainerWasmRuntime<Extra>> {
  const artifactName = options.artifactName ?? spec.defaultArtifactName;
  const key = `${spec.prefix}:${artifactName}`;
  let module = compiledModules.get(key);
  if (module == null) {
    const readArtifact = options.readArtifact ?? (() => spec.readArtifact(artifactName));
    const compile = options.compile ?? WebAssembly.compile;
    module = await compile(await readArtifact());
    compiledModules.set(key, module);
  }
  const instantiate =
    options.instantiate ??
    (async (m: WebAssembly.Module) => ({ exports: (await WebAssembly.instantiate(m, {})).exports }));
  const instance = await instantiate(module);
  const exports = instance.exports as TrainerWasmExports;
  validateTrainerExports(spec, exports, artifactName);
  const runtime = { artifactName, module, instance, exports } as TrainerWasmRuntime<Extra>;
  const core = trainerCoreOf<Extra>(spec, () => runtime.exports);
  return Object.assign(runtime, { core }, createTrainerViews(spec, core, exports.memory.buffer, artifactName));
}

/** Throws when an export the machine needs is missing */
export function validateTrainerExports(
  spec: Pick<TrainerWasmSpec, "machineName" | "prefix" | "extraFunctions">,
  exports: Partial<Record<string, unknown>>,
  artifactName: string
): void {
  for (const exportName of trainerRequiredExports(spec)) {
    if (exportName === "memory") {
      if (!(exports.memory instanceof WebAssembly.Memory)) {
        throw new Error(`${spec.machineName} WASM artifact '${artifactName}' is missing WebAssembly memory.`);
      }
      continue;
    }
    if (typeof exports[exportName] !== "function") {
      throw new Error(`${spec.machineName} WASM artifact '${artifactName}' is missing export '${exportName}'.`);
    }
  }
}

/**
 * The core's prefixed functions under their unprefixed names. Each name reads through `exportsOf()` at
 * every call: reverse debugging replaces the runtime's `exports` with a journaling wrapper
 * (`reverse/JournalingExports.ts`), and the machine's calls must go through it.
 */
export function trainerCoreOf<Extra extends string = never>(
  spec: Pick<TrainerWasmSpec, "prefix" | "extraFunctions">,
  exportsOf: () => Record<string, unknown>
): TrainerCore<Extra> {
  const core: Record<string, TrainerExportFunction> = {};
  for (const name of [...TRAINER_CORE_FUNCTIONS, ...spec.extraFunctions]) {
    const exportName = `${spec.prefix}${name}`;
    Object.defineProperty(core, name, { enumerable: true, get: () => exportsOf()[exportName] });
  }
  return core as TrainerCore<Extra>;
}

/** Creates the typed views over the core's buffers, checking that each lies inside linear memory */
export function createTrainerViews(
  spec: Pick<TrainerWasmSpec, "machineName">,
  core: TrainerCore<string>,
  memoryBuffer: ArrayBuffer,
  artifactName: string
): TrainerWasmViews {
  const memorySize = core.GetMemoryCapacity();
  const romSize = core.GetRomCapacity();
  const check = (name: string, offset: number, byteLength: number) => {
    if (!Number.isInteger(offset) || offset < 0 || offset + byteLength > memoryBuffer.byteLength) {
      throw new Error(
        `${spec.machineName} WASM artifact '${artifactName}' exposes ${name} outside WASM memory: offset ${offset}, length ${byteLength}, memory ${memoryBuffer.byteLength}.`
      );
    }
  };
  check("memory", core.MemoryPtr(), memorySize);
  check("rom", core.RomPtr(), romSize);
  const lights = core.GetIndicatorCount();
  check("indicatorBuffer", core.IndicatorBufferPtr(), lights);
  check("indicatorLatch", core.IndicatorLatchPtr(), lights);
  const audioDoubles = core.GetAudioSampleCapacity() * 2;
  check("audioSamples", core.AudioSamplesPtr(), audioDoubles * 8);
  check("accessLog", core.GetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY * 4);
  check("breakpointFlags", core.BreakpointFlagsPtr(), 0x1_0000 * 2);
  check("condPlan", core.CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS * 4);
  return {
    memoryBuffer,
    memory: new Uint8Array(memoryBuffer, core.MemoryPtr(), memorySize),
    rom: new Uint8Array(memoryBuffer, core.RomPtr(), romSize),
    indicatorBuffer: new Uint8Array(memoryBuffer, core.IndicatorBufferPtr(), lights),
    indicatorLatch: new Uint8Array(memoryBuffer, core.IndicatorLatchPtr(), lights),
    audioSamples: new Float64Array(memoryBuffer, core.AudioSamplesPtr(), audioDoubles),
    accessLog: new Uint32Array(memoryBuffer, core.GetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY),
    breakpointFlags: new Uint16Array(memoryBuffer, core.BreakpointFlagsPtr(), 0x1_0000),
    condPlan: new Uint32Array(memoryBuffer, core.CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS)
  };
}

/** Fetches `./dist/<artifact>` relative to the given URL, with the trainer cores' error messages */
export async function fetchTrainerArtifact(machineName: string, artifactUrl: URL): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(artifactUrl);
  } catch (err) {
    throw new Error(
      `Cannot load ${machineName} WASM artifact from ${artifactUrl.toString()}: ` +
        `${err instanceof Error ? err.message : String(err)}. The packaged app may be missing its compiled WASM binaries.`
    );
  }
  if (!response.ok) {
    throw new Error(
      `Cannot load ${machineName} WASM artifact from ${artifactUrl.toString()} (${response.status} ${response.statusText}).`
    );
  }
  return response.arrayBuffer();
}
