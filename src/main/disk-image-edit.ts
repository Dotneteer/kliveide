import fs from "fs";
import { broadcastToIdeRenderers } from "./floating-windows-host";
import path from "path";

import { FmError } from "@common/fileManager/fmTypes";
import { MI_MBC2 } from "@common/machines/constants";
import { MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_MBC2_SD_FOLDER, MEDIA_MICRODRIVES } from "@common/structs/project-const";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "./main-store";

/*
 * Editing a disk image file from the IDE (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, D4/D5).
 *
 * An edit is two calls around the renderer's own change of the bytes:
 *
 * 1. `beginDiskImageEdit` - when the image is in one of the machine's drives (or Microdrives) and the machine runs,
 *    it is paused first. Pausing publishes the machine's pending disk writes, and the emulator sends
 *    them to the main process before it answers the pause (one message channel, in order), so the
 *    file read next already holds them: the edit starts from the disk as the machine left it.
 * 2. `commitDiskImageEdit` - the new bytes go to a file beside the image, renamed over it, so a
 *    failed write leaves the old disk; the first edit of an image in a session keeps a `.bak` of it.
 *    Every open document showing the image reloads. A mounted disk (or Microdrive cartridge) is inserted again (the core reloads it, the head where it was) and a machine the
 *    edit paused runs on.
 *
 * The Z80-MBC2's disks are files in its SD card's folder, and CP/M keeps what it read of a disk's directory in memory:
 * pausing would not make an edit safe. So they are edited only while the machine is stopped, as an SD card is.
 */

/** Images already backed up in this session */
const backedUp = new Set<string>();

export type DiskImageEditStart = {
  contents: Uint8Array;
  /** The drive the image is in (0: A, 1: B), if any */
  drive?: number;
  /** The Microdrive the cartridge is in (0: 1, 1: 2), if any */
  microdrive?: number;
  /** The machine was running and the edit paused it */
  resume?: boolean;
  /** It was running under the debugger */
  debug?: boolean;
};

/** The drive holding the image, if it is in one */
export function mountedDrive (filePath: string): number | undefined {
  return driveHolding(filePath, [MEDIA_DISK_A, MEDIA_DISK_B]);
}

/** The Microdrive holding the cartridge, if it is in one (`dev/plans/MICRODRIVE_PLAN.md`) */
export function mountedMicrodrive (filePath: string): number | undefined {
  return driveHolding(filePath, MEDIA_MICRODRIVES);
}

function driveHolding (filePath: string, ids: readonly string[]): number | undefined {
  const media = mainStore.getState().media ?? {};
  const wanted = path.resolve(filePath);
  for (let drive = 0; drive < ids.length; drive++) {
    const file = media[ids[drive]]?.diskFile;
    if (typeof file === "string" && path.resolve(file) === wanted) return drive;
  }
  return undefined;
}

/** Is the machine stopped (or never started)? */
export function isMachineStopped (): boolean {
  const state = mainStore.getState().emulatorState?.machineState;
  return state === undefined || state === MachineControllerState.Stopped || state === MachineControllerState.None;
}

/** @throws FmError when the image is on the card of a Z80-MBC2 that has started */
function refuseCardInUse (filePath: string): void {
  const state = mainStore.getState();
  const card = state.media?.[MEDIA_MBC2_SD_FOLDER];
  if (state.emulatorState?.machineId !== MI_MBC2 || typeof card !== "string" || isMachineStopped()) return;
  if (realPath(path.dirname(path.resolve(filePath))) !== realPath(card)) return;
  const name = path.basename(filePath);
  throw new FmError("machineRunning", `${name} is on the SD card of the running machine: stop the machine first.`, { name });
}

function realPath (p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

export async function beginDiskImageEdit (filePath: string): Promise<DiskImageEditStart> {
  refuseCardInUse(filePath);
  const drive = mountedDrive(filePath);
  const microdrive = mountedMicrodrive(filePath);
  let resume = false;
  let debug = false;
  if (drive !== undefined || microdrive !== undefined) {
    const emulator = mainStore.getState().emulatorState;
    if (emulator?.machineState === MachineControllerState.Running) {
      debug = !!emulator.isDebugging;
      await getEmuApi().issueMachineCommand("pause");
      resume = true;
    }
  }
  return { contents: new Uint8Array(fs.readFileSync(filePath)), drive, microdrive, resume, debug };
}

export async function commitDiskImageEdit (
  filePath: string,
  contents: Uint8Array,
  start: Pick<DiskImageEditStart, "drive" | "microdrive" | "resume" | "debug"> = {}
): Promise<void> {
  // --- The machine may have started since the edit began
  refuseCardInUse(filePath);
  try {
    writeDiskImageSafely(filePath, contents);
    if (start.drive !== undefined) {
      await getEmuApi().setDiskFile(start.drive, filePath, contents);
    }
    if (start.microdrive !== undefined) {
      await getEmuApi().setMicrodriveFile(start.microdrive, filePath, contents);
    }
    // --- Every open view of the image reloads, whoever made the edit: a `disk add` from the command
    // --- prompt left an open Disk Explorer showing the old files
    void broadcastToIdeRenderers((api) => api.diskImageChanged(filePath));
  } finally {
    if (start.resume) {
      await getEmuApi().issueMachineCommand(start.debug ? "debug" : "start");
    }
  }
}

/** An edit that will not be committed (it failed or was abandoned): a paused machine runs on */
export async function cancelDiskImageEdit (start: Pick<DiskImageEditStart, "resume" | "debug"> = {}): Promise<void> {
  if (start.resume) {
    await getEmuApi().issueMachineCommand(start.debug ? "debug" : "start");
  }
}

/** Writes an image beside the file and renames it over; the session's first write keeps a `.bak` */
export function writeDiskImageSafely (filePath: string, contents: Uint8Array): void {
  const resolved = path.resolve(filePath);
  if (!backedUp.has(resolved) && fs.existsSync(resolved)) {
    fs.copyFileSync(resolved, `${resolved}.bak`);
    backedUp.add(resolved);
  }
  const temporary = `${resolved}.klive-tmp`;
  fs.writeFileSync(temporary, contents);
  fs.renameSync(temporary, resolved);
}

/** Forgets the session's backups (tests) */
export function resetDiskImageBackups (): void {
  backedUp.clear();
}
