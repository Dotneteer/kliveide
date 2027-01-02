import type { NextDistroDialogResult, NextDistroStatus } from "@common/zxnext/nextDistribution";
import type { DialogClosePort } from "@mvc/dialogs/DialogPorts";

/** The distribution half of the main process API, narrowed to what this dialog uses */
export type NextDistroServicePort = {
  start(modelId: string, folder: string, file?: string): Promise<void>;
  status(setId: string): Promise<NextDistroStatus>;
  cancel(setId: string): Promise<void>;
  /** Each resolves to undefined when the user closed the picker */
  pickFolder(current: string): Promise<string | undefined>;
  pickCopy(): Promise<string | undefined>;
  showLicense(): Promise<void>;
};

/** Everything outside the dialog its controller may touch: the seam the tests fake */
export type NextDistroPorts = {
  service: NextDistroServicePort;
  clipboard: { writeText(text: string): Promise<void> };
  clock: { now(): number; wait(ms: number): Promise<void> };
  close: DialogClosePort<NextDistroDialogResult>;
};

/** How often the dialog asks the main process how far the work is */
export const POLL_MS = 200;
