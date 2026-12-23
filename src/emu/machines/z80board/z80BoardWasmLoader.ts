/*
 * Loads a Z80 board's WASM core (a trainer's `tec1.wasm`, the Z80-MBC2's `mbc2.wasm`): compiles it once per
 * artifact name, instantiates it without imports, checks every export the machine needs, and creates the typed views over the core's buffers.
 *
 * Every board core exports the same functions under its own prefix (`scGetCpuAf`, `tec1GetCpuAf`). The
 * runtime carries the raw exports, and `core`: the same functions with the prefix taken off, which is
 * what the shared machine base (`Z80BoardWasmMachine.ts`) calls.
 *
 * Reading the artifact stays in the machine's own loader: Vite resolves `new URL("./dist/...",
 * import.meta.url)` relative to the file that writes it.
 */

import { WASM_CORE_CONDITION_PLAN_WORDS } from "@emu/machines/wasmDebugLoopLayout";
import { CONDITION_CORE_EXPORTS, type ConditionCoreExports } from "@emu/machines/conditionStore";
import { Z80_HISTORY_CORE_EXPORTS, type Z80HistoryCoreExports } from "@emu/machines/history/WasmHistoryReader";
import { WASM_ACCESS_LOG_CAPACITY } from "@emu/machines/wasmAccessLog";

export type Z80BoardExportFunction = (...args: number[]) => number;

/** The exports every board core has, without its prefix (`trainerWasmLoader.ts` adds the trainers') */
export const Z80_BOARD_CORE_FUNCTIONS = [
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
  "RefreshIndicatorLatchView",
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
export const Z80_BOARD_SHARED_EXPORTS = [
  "z80IoLogSetEnabled",
  "z80IoLogGetEnabled",
  "z80IoLogClear",
  "z80IoLogGetCount",
  "z80IoLogGetCapacity",
  "z80IoLogGetRingOffset"
] as const;

/** A board core's functions without the prefix, plus its own (`extra`) */
export type Z80BoardCore<Extra extends string = never> = {
  readonly [Name in (typeof Z80_BOARD_CORE_FUNCTIONS)[number] | Extra]: Z80BoardExportFunction;
};

export type Z80BoardWasmExports = WebAssembly.Exports &
  ConditionCoreExports &
  Z80HistoryCoreExports & {
    memory: WebAssembly.Memory;
  } & { readonly [Name in (typeof Z80_BOARD_SHARED_EXPORTS)[number]]: Z80BoardExportFunction } & Record<
    string,
    unknown
  >;

export type Z80BoardWasmInstance = {
  readonly exports: WebAssembly.Exports;
};

export type Z80BoardWasmLoaderOptions = {
  readonly artifactName?: string;
  readonly readArtifact?: () => Promise<BufferSource>;
  readonly compile?: (bytes: BufferSource) => Promise<WebAssembly.Module>;
  readonly instantiate?: (module: WebAssembly.Module) => Promise<Z80BoardWasmInstance>;
};

export type Z80BoardWasmViews = {
  readonly memoryBuffer: ArrayBuffer;
  /** The 64K the CPU addresses (the core's memory map decides what is ROM, RAM or nothing) */
  readonly memory: Uint8Array;
  /** The light model's output, one brightness byte (0-255) per light (`indicators.c`) */
  readonly indicatorBuffer: Uint8Array;
  /** The latch view: 255 for each light the latches light now (`RefreshIndicatorLatchView`) */
  readonly indicatorLatch: Uint8Array;
  /** The shared core's per-instruction data-access log */
  readonly accessLog: Uint32Array;
  /** The debugger's breakpoint flags, one word per address (`DebugSupport.breakpointFlags`) */
  readonly breakpointFlags: Uint16Array;
  /** The debugger's condition plan (`z80-debug-loop.c`, `WASM_CORE_CONDITION_PLAN_WORDS` words) */
  readonly condPlan: Uint32Array;
};

export type Z80BoardWasmRuntime<Extra extends string = never> = Z80BoardWasmViews & {
  readonly artifactName: string;
  readonly module: WebAssembly.Module;
  readonly instance: Z80BoardWasmInstance;
  readonly exports: Z80BoardWasmExports;
  /** The core's functions without the prefix */
  readonly core: Z80BoardCore<Extra>;
};

/** What a machine's loader tells the shared one */
export type Z80BoardWasmSpec = {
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

/** Every export a board core must have, with its prefix */
export function z80BoardRequiredExports(spec: Pick<Z80BoardWasmSpec, "prefix" | "extraFunctions">): string[] {
  return [
    "memory",
    ...Z80_BOARD_SHARED_EXPORTS,
    ...[...Z80_BOARD_CORE_FUNCTIONS, ...spec.extraFunctions].map((name) => `${spec.prefix}${name}`),
    ...CONDITION_CORE_EXPORTS,
    ...Z80_HISTORY_CORE_EXPORTS
  ];
}

const compiledModules = new Map<string, WebAssembly.Module>();

/** Forgets the compiled modules of a core, so the next load reads and compiles the artifact again */
export function resetZ80BoardModuleCache(prefix: string): void {
  for (const key of [...compiledModules.keys()]) {
    if (key.startsWith(`${prefix}:`)) compiledModules.delete(key);
  }
}

/** Loads a core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadZ80BoardWasm<Extra extends string = never>(
  spec: Z80BoardWasmSpec,
  options: Z80BoardWasmLoaderOptions = {}
): Promise<Z80BoardWasmRuntime<Extra>> {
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
  const exports = instance.exports as Z80BoardWasmExports;
  validateZ80BoardExports(spec, exports, artifactName);
  const runtime = { artifactName, module, instance, exports } as Z80BoardWasmRuntime<Extra>;
  const core = z80BoardCoreOf<Extra>(spec, () => runtime.exports);
  return Object.assign(runtime, { core }, createZ80BoardViews(spec, core, exports.memory.buffer, artifactName));
}

/** Throws when an export the machine needs is missing */
export function validateZ80BoardExports(
  spec: Pick<Z80BoardWasmSpec, "machineName" | "prefix" | "extraFunctions">,
  exports: Partial<Record<string, unknown>>,
  artifactName: string
): void {
  for (const exportName of z80BoardRequiredExports(spec)) {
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
export function z80BoardCoreOf<Extra extends string = never>(
  spec: Pick<Z80BoardWasmSpec, "prefix" | "extraFunctions">,
  exportsOf: () => Record<string, unknown>
): Z80BoardCore<Extra> {
  const core: Record<string, Z80BoardExportFunction> = {};
  for (const name of [...Z80_BOARD_CORE_FUNCTIONS, ...spec.extraFunctions]) {
    const exportName = `${spec.prefix}${name}`;
    Object.defineProperty(core, name, { enumerable: true, get: () => exportsOf()[exportName] });
  }
  return core as Z80BoardCore<Extra>;
}

/** Throws unless a buffer lies inside linear memory */
export function viewChecker(
  spec: Pick<Z80BoardWasmSpec, "machineName">,
  memoryBuffer: ArrayBuffer,
  artifactName: string
): (name: string, offset: number, byteLength: number) => void {
  return (name: string, offset: number, byteLength: number) => {
    if (!Number.isInteger(offset) || offset < 0 || offset + byteLength > memoryBuffer.byteLength) {
      throw new Error(
        `${spec.machineName} WASM artifact '${artifactName}' exposes ${name} outside WASM memory: offset ${offset}, length ${byteLength}, memory ${memoryBuffer.byteLength}.`
      );
    }
  };
}

/** Creates the typed views over the core's buffers, checking that each lies inside linear memory */
export function createZ80BoardViews(
  spec: Pick<Z80BoardWasmSpec, "machineName">,
  core: Z80BoardCore<string>,
  memoryBuffer: ArrayBuffer,
  artifactName: string
): Z80BoardWasmViews {
  const memorySize = core.GetMemoryCapacity();
  const check = viewChecker(spec, memoryBuffer, artifactName);
  check("memory", core.MemoryPtr(), memorySize);
  const lights = core.GetIndicatorCount();
  check("indicatorBuffer", core.IndicatorBufferPtr(), lights);
  check("indicatorLatch", core.IndicatorLatchPtr(), lights);
  check("accessLog", core.GetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY * 4);
  check("breakpointFlags", core.BreakpointFlagsPtr(), 0x1_0000 * 2);
  check("condPlan", core.CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS * 4);
  return {
    memoryBuffer,
    memory: new Uint8Array(memoryBuffer, core.MemoryPtr(), memorySize),
    indicatorBuffer: new Uint8Array(memoryBuffer, core.IndicatorBufferPtr(), lights),
    indicatorLatch: new Uint8Array(memoryBuffer, core.IndicatorLatchPtr(), lights),
    accessLog: new Uint32Array(memoryBuffer, core.GetAccessLogPtr(), WASM_ACCESS_LOG_CAPACITY),
    breakpointFlags: new Uint16Array(memoryBuffer, core.BreakpointFlagsPtr(), 0x1_0000),
    condPlan: new Uint32Array(memoryBuffer, core.CondPlanPtr(), WASM_CORE_CONDITION_PLAN_WORDS)
  };
}

/** Fetches `./dist/<artifact>` relative to the given URL, with the board cores' error messages */
export async function fetchZ80BoardArtifact(machineName: string, artifactUrl: URL): Promise<ArrayBuffer> {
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
