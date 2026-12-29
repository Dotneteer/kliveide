/*
 * A Commodore core's exports under neutral names. The cores share the 6502, drive 8, the Datasette and the debugger
 * (`common/wasm/`, `drive8-host.h`), each exporting them under its own prefix: the C64's `c64DiskInsert` is another
 * machine's `<prefix>DiskInsert`. The TypeScript side they share (`CbmMachineBase.ts`, `CbmDisks.ts`, `CbmTape.ts`,
 * the drive's debug state) reads them here without the prefix: `diskInsert`.
 */

/** The exports the shared code calls, without the prefix; a machine's loader requires its core to have them */
export const cbmCoreExportNames = [
  // --- The machine
  "init",
  "reset",
  "peek",
  "executeHostFrame",
  "executeInstruction",
  "finishInstruction",
  "getFrameCompleted",
  "getFrameCycles",
  "getFrames",
  "getRasterLine",
  "getRasterCycle",
  "setAudioSampleRate",
  "getAudioSampleCount",
  // --- The CPUs, by index: 0 the machine's (the default), 1 drive 8's
  "getCpuPc",
  "setCpuPc",
  "getCpuA",
  "setCpuA",
  "getCpuX",
  "setCpuX",
  "getCpuY",
  "setCpuY",
  "getCpuS",
  "setCpuS",
  "getCpuP",
  "setCpuP",
  "getCpuKind",
  "getCpuOpStart",
  "getCpuCycles",
  "getCpuJammed",
  "getCpuAtFetch",
  "getCpuIrqLine",
  "getCpuNmiLine",
  "getCpuPortDdr",
  "getCpuPortData",
  "getStepOutAddress",
  "getInterruptDepth",
  "getCallDepth",
  "getCallFrame",
  // --- The debugger
  "setCapture",
  "getAccessLogCount",
  "executeUntilStop",
  "getDebugOpStart",
  "setDebugTarget",
  "getStopCpu",
  "getPositionExact",
  // --- Drive 8, its disk and its sounds
  "driveRomPtr",
  "setDrive8",
  "drivePeek",
  "getDriveCycles",
  "getDriveVia2PortB",
  "getDriveField",
  "getViaField",
  "setDriveSound",
  "diskTrackPtr",
  "diskSetTrackBits",
  "diskInsert",
  "diskEject",
  "diskChange",
  "diskSetWriteProtected",
  "diskFlush",
  "diskGetTrackBits",
  "diskIsDirty",
  "diskClearDirty",
  "diskIsInserted",
  // --- The Datasette
  "tapeDataPtr",
  "tapeGetCapacity",
  "tapeInsert",
  "tapeRewind",
  "tapeRecord",
  "tapeEject",
  "tapeGetMode",
  "tapeGetMotor",
  "tapeGetCycles",
  "tapeGetEnded",
  "tapeRecordingPtr",
  "tapeGetRecordingLength",
  "tapeGetRecordingRevision"
] as const;

export type CbmCoreExportName = (typeof cbmCoreExportNames)[number];

export type CbmCore = { readonly memory: WebAssembly.Memory } & {
  readonly [Name in CbmCoreExportName]: (...args: number[]) => number;
};

/** An export every Commodore core has: what stands before it in its name is the core's prefix */
const PREFIX_PROBE = "DiskInsert";

const views = new WeakMap<object, CbmCore>();

/**
 * The neutral view of a core's exports, made once per exports object. A reverse-debugging timeline replaces a
 * runtime's exports with its journaling wrapper, so ask with the runtime's current exports at each use: the wrapper
 * gets a view of its own, whose calls go through the journal.
 * @throws when the exports are not a Commodore core's
 */
export function cbmCoreOf(exports: object): CbmCore {
  const known = views.get(exports);
  if (known) return known;
  const source = exports as Record<string, unknown>;
  const prefix = Object.keys(source)
    .find((name) => name.endsWith(PREFIX_PROBE))
    ?.slice(0, -PREFIX_PROBE.length);
  if (!prefix) throw new Error("The exports are not a Commodore core's: no disk drive exports.");
  const view: Record<string, unknown> = { memory: source.memory };
  for (const name of cbmCoreExportNames) {
    view[name] = source[`${prefix}${name[0].toUpperCase()}${name.slice(1)}`];
  }
  views.set(exports, view as CbmCore);
  return view as CbmCore;
}
