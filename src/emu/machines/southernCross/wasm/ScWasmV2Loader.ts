/*
 * Loads the Southern Cross WASM core (`dist/sc.wasm`, built by `dev/scripts/build-sc-wasm.cjs`):
 * compiles it once per artifact name, instantiates it without imports, checks every export the
 * machine needs, and creates the typed views over the core's buffers. The shape follows
 * `Ht1080zWasmV2Loader.ts`. See `dev/plans/SOUTHERN_CROSS_PLAN.md` §5.3.
 */

import { WASM_CORE_CONDITION_PLAN_WORDS } from "@emu/machines/wasmDebugLoopLayout";
import { CONDITION_CORE_EXPORTS, type ConditionCoreExports } from "@emu/machines/conditionStore";
import { Z80_HISTORY_CORE_EXPORTS, type Z80HistoryCoreExports } from "@emu/machines/history/WasmHistoryReader";
import { WASM_ACCESS_LOG_CAPACITY } from "@emu/machines/wasmAccessLog";

export const SC_WASM_V2_ARTIFACT_NAME = "sc.wasm";

export type ScWasmV2ExportFunction = (...args: number[]) => number;

export type ScWasmV2Exports = WebAssembly.Exports &
  ConditionCoreExports &
  Z80HistoryCoreExports & {
    memory: WebAssembly.Memory;
  } & {
    [Name in Exclude<
      (typeof scWasmV2RequiredExports)[number],
      "memory" | (typeof CONDITION_CORE_EXPORTS)[number] | (typeof Z80_HISTORY_CORE_EXPORTS)[number]
    >]: ScWasmV2ExportFunction;
  };

export type ScWasmV2Instance = {
  readonly exports: ScWasmV2Exports;
};

export type ScWasmV2LoaderOptions = {
  readonly artifactName?: string;
  readonly readArtifact?: () => Promise<BufferSource>;
  readonly compile?: (bytes: BufferSource) => Promise<WebAssembly.Module>;
  readonly instantiate?: (module: WebAssembly.Module) => Promise<ScWasmV2Instance>;
};

export type ScWasmV2Views = {
  readonly memoryBuffer: ArrayBuffer;
  /** The 64K the CPU addresses: the ROM at $0000-$1FFF, the RAM at $2000-$3FFF, the rest unused */
  readonly memory: Uint8Array;
  /** The ROM upload area, $0000-$1FFF of `memory` */
  readonly rom: Uint8Array;
  /** The light model's output, one brightness byte (0-255) per light (`indicators.c`) */
  readonly indicatorBuffer: Uint8Array;
  /** The latch view: 255 for each light the latches light now (`scRefreshIndicatorLatchView`) */
  readonly indicatorLatch: Uint8Array;
  /** The frame's audio samples, the mixer's heard mix: left and right doubles per sample (`sc-audio.c`) */
  readonly audioSamples: Float64Array;
  /** The shared core's per-instruction data-access log */
  readonly accessLog: Uint32Array;
  /** The debugger's breakpoint flags, one word per address (`DebugSupport.breakpointFlags`) */
  readonly breakpointFlags: Uint16Array;
  /** The debugger's condition plan (`z80-debug-loop.c`, `WASM_CORE_CONDITION_PLAN_WORDS` words) */
  readonly condPlan: Uint32Array;
};

export type ScWasmV2Runtime = ScWasmV2Views & {
  readonly artifactName: string;
  readonly module: WebAssembly.Module;
  readonly instance: ScWasmV2Instance;
  readonly exports: ScWasmV2Exports;
};

/** Every export the machine needs; the build's allow-list (`build-sc-wasm.cjs`) must contain all of them */
export const scWasmV2RequiredExports = [
  "memory",
  // --- The I/O log (`src/emu/z80/wasm/z80-io-log.c`)
  "z80IoLogSetEnabled",
  "z80IoLogGetEnabled",
  "z80IoLogClear",
  "z80IoLogGetCount",
  "z80IoLogGetCapacity",
  "z80IoLogGetRingOffset",
  "scBreakpointFlagsPtr",
  "scCondPlanPtr",
  "scExecuteFrame",
  "scExecuteInstruction",
  "scExecuteUntilStop",
  "scGetAccessLogCount",
  "scGetAccessLogPtr",
  "scGetBaseClockFrequency",
  "scGetClockMultiplier",
  "scGetCpuAf",
  "scGetCpuAfAlt",
  "scGetCpuBc",
  "scGetCpuBcAlt",
  "scGetCpuDe",
  "scGetCpuDeAlt",
  "scGetCpuHalted",
  "scGetCpuHl",
  "scGetCpuHlAlt",
  "scGetCpuIff1",
  "scGetCpuIff2",
  "scGetCpuInterruptMode",
  "scGetCpuIr",
  "scGetCpuIx",
  "scGetCpuIy",
  "scGetCpuOpCode",
  "scGetCpuPc",
  "scGetCpuPrefix",
  "scGetCpuSp",
  "scGetCpuWz",
  "scGetDebugOpStart",
  "scGetFrameCompleted",
  "scGetFrameTacts",
  "scGetFrames",
  "scGetIndicatorCount",
  "scGetInterruptDepth",
  "scGetLastPortAddress",
  "scGetLastPortIsWrite",
  "scGetLastPortValue",
  "scGetLastScanWriteFrame",
  "scGetLastScanWriteTact",
  "scGetLastSegmentWriteFrame",
  "scGetLastSegmentWriteTact",
  "scGetMemoryCapacity",
  "scGetOpStartAddress",
  "scGetRomCapacity",
  "scGetScanLatch",
  "scGetSegmentLatch",
  "scGetStepOutAddress",
  "scGetTacts",
  "scGetTactsInCurrentFrame",
  "scGetTactsInFrame",
  "scHardReset",
  "scIndicatorBufferPtr",
  "scIndicatorLatchPtr",
  "scMemoryPtr",
  "scReadMemory",
  "scReadPort",
  "scReset",
  "scResetLine",
  "scSetSlowClock",
  "scGetSlowClock",
  "scSetAudioSampleRate",
  "scAudioSamplesPtr",
  "scAudioSetChannelGain",
  "scAudioGetChannelGain",
  "scAudioSetTapsEnabled",
  "scAudioTapsPtr",
  "scGetAudioChannelCount",
  "scGetAudioSampleCapacity",
  "scGetAudioSampleCount",
  "scGetSpeakerLevel",
  "scGetSpeakerEdges",
  "scSetKeyStatus",
  "scGetKeyDebounceTacts",
  "scRefreshIndicatorLatchView",
  "scRomPtr",
  "scSetCpuAf",
  "scSetCpuAfAlt",
  "scSetCpuBc",
  "scSetCpuBcAlt",
  "scSetCpuDe",
  "scSetCpuDeAlt",
  "scSetCpuHl",
  "scSetCpuHlAlt",
  "scSetCpuIff1",
  "scSetCpuIff2",
  "scSetCpuInterruptMode",
  "scSetCpuIr",
  "scSetCpuIx",
  "scSetCpuIy",
  "scSetCpuPc",
  "scSetCpuSp",
  "scSetCpuWz",
  "scSetTacts",
  "scSetTargetClockMultiplier",
  "scWriteMemory",
  "scWritePort",
  // --- Last: the breakpoint condition evaluator, identical in every Z80 core
  ...CONDITION_CORE_EXPORTS,
  // --- The execution-history recorder, identical in every core that records history
  ...Z80_HISTORY_CORE_EXPORTS
] as const;

let cachedModule: WebAssembly.Module | undefined;
let cachedArtifactName: string | undefined;

/** Forgets the compiled module, so the next load reads and compiles the artifact again */
export function resetScWasmV2ModuleCache(): void {
  cachedModule = undefined;
  cachedArtifactName = undefined;
}

/** Loads the core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadScWasmV2(options: ScWasmV2LoaderOptions = {}): Promise<ScWasmV2Runtime> {
  const artifactName = options.artifactName ?? SC_WASM_V2_ARTIFACT_NAME;
  const module = await getCompiledModule(artifactName, options);
  const instantiate = options.instantiate ?? defaultInstantiate;
  const instance = await instantiate(module);
  const wasmExports = instance.exports;
  validateScWasmV2Exports(wasmExports, artifactName);
  return {
    artifactName,
    module,
    instance,
    exports: wasmExports,
    ...createScWasmV2Views(wasmExports, artifactName)
  };
}

/** Throws when an export the machine needs is missing */
export function validateScWasmV2Exports(
  exports: Partial<ScWasmV2Exports>,
  artifactName = SC_WASM_V2_ARTIFACT_NAME
): void {
  for (const exportName of scWasmV2RequiredExports) {
    if (exportName === "memory") {
      if (!(exports.memory instanceof WebAssembly.Memory)) {
        throw new Error(`Southern Cross WASM artifact '${artifactName}' is missing WebAssembly memory.`);
      }
      continue;
    }
    if (typeof exports[exportName] !== "function") {
      throw new Error(`Southern Cross WASM artifact '${artifactName}' is missing export '${exportName}'.`);
    }
  }
}

/** Creates the typed views over the core's buffers, checking that each lies inside linear memory */
export function createScWasmV2Views(exports: ScWasmV2Exports, artifactName = SC_WASM_V2_ARTIFACT_NAME): ScWasmV2Views {
  const memoryBuffer = exports.memory.buffer;
  const memorySize = exports.scGetMemoryCapacity();
  const romSize = exports.scGetRomCapacity();
  const check = (name: string, offset: number, byteLength: number) =>
    assertViewRange(artifactName, name, offset, byteLength, memoryBuffer);
  check("memory", exports.scMemoryPtr(), memorySize);
  check("rom", exports.scRomPtr(), romSize);
  const lights = exports.scGetIndicatorCount();
  check("indicatorBuffer", exports.scIndicatorBufferPtr(), lights);
  check("indicatorLatch", exports.scIndicatorLatchPtr(), lights);
  const audioDoubles = exports.scGetAudioSampleCapacity() * 2;
  check("audioSamples", exports.scAudioSamplesPtr(), audioDoubles * 8);
  check("accessLog", exports.scGetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY * 4);
  check("breakpointFlags", exports.scBreakpointFlagsPtr(), 0x1_0000 * 2);
  check("condPlan", exports.scCondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS * 4);
  return {
    memoryBuffer,
    memory: new Uint8Array(memoryBuffer, exports.scMemoryPtr(), memorySize),
    rom: new Uint8Array(memoryBuffer, exports.scRomPtr(), romSize),
    indicatorBuffer: new Uint8Array(memoryBuffer, exports.scIndicatorBufferPtr(), lights),
    indicatorLatch: new Uint8Array(memoryBuffer, exports.scIndicatorLatchPtr(), lights),
    audioSamples: new Float64Array(memoryBuffer, exports.scAudioSamplesPtr(), audioDoubles),
    accessLog: new Uint32Array(memoryBuffer, exports.scGetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY),
    breakpointFlags: new Uint16Array(memoryBuffer, exports.scBreakpointFlagsPtr(), 0x1_0000),
    condPlan: new Uint32Array(memoryBuffer, exports.scCondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS)
  };
}

async function getCompiledModule(artifactName: string, options: ScWasmV2LoaderOptions): Promise<WebAssembly.Module> {
  if (cachedModule != null && cachedArtifactName === artifactName) {
    return cachedModule;
  }
  const readArtifact = options.readArtifact ?? (() => defaultReadArtifact(artifactName));
  const compile = options.compile ?? WebAssembly.compile;
  const module = await compile(await readArtifact());
  cachedModule = module;
  cachedArtifactName = artifactName;
  return module;
}

async function defaultReadArtifact(artifactName: string): Promise<ArrayBuffer> {
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  const artifactUrl = new URL(`./dist/${artifactName}`, import.meta.url);
  let response: Response;
  try {
    response = await fetch(artifactUrl);
  } catch (err) {
    throw new Error(
      `Cannot load Southern Cross WASM artifact '${artifactName}' from ${artifactUrl.toString()}: ` +
        `${err instanceof Error ? err.message : String(err)}. The packaged app may be missing its compiled WASM binaries.`
    );
  }
  if (!response.ok) {
    throw new Error(
      `Cannot load Southern Cross WASM artifact from ${artifactUrl.toString()} (${response.status} ${response.statusText}).`
    );
  }
  return response.arrayBuffer();
}

async function defaultInstantiate(module: WebAssembly.Module): Promise<ScWasmV2Instance> {
  const instance = await WebAssembly.instantiate(module, {});
  return { exports: instance.exports as ScWasmV2Exports };
}

function assertViewRange(
  artifactName: string,
  name: string,
  offset: number,
  byteLength: number,
  memoryBuffer: ArrayBuffer
): void {
  if (!Number.isInteger(offset) || offset < 0 || offset + byteLength > memoryBuffer.byteLength) {
    throw new Error(
      `Southern Cross WASM artifact '${artifactName}' exposes ${name} outside WASM memory: offset ${offset}, length ${byteLength}, memory ${memoryBuffer.byteLength}.`
    );
  }
}
