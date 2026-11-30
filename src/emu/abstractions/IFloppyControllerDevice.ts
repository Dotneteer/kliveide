import type { FloppyLogEntry } from "@abstractions/FloppyLogEntry";
import type { IZ80Machine } from "@renderer/abstractions/IZ80Machine";
import type { IGenericDevice } from "./IGenericDevice";

/**
 * A machine's floppy controller, as the host and the IDE see it. The controller itself runs in the
 * machine's WASM core; this is what the TypeScript side calls (the TypeScript µPD765 emulation that
 * implemented the rest was removed on 2026-11-28).
 */
export interface IFloppyControllerDevice extends IGenericDevice<IZ80Machine> {
  // --- Resets the device
  reset(): void;

  // --- Gets the log entries (the NEC µPD765 panel)
  getLogEntries(): FloppyLogEntry[];

  // --- Publishes pending disk sector changes to the machine properties
  flushDiskChanges(): void;
}
