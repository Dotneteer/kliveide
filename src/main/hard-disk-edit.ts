import path from "path";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import type { DiskEdit } from "@common/diskfs/edit";
import { mainStore } from "./main-store";
import { withSdCardAccess } from "./sd-card-access";
import { MI_RC2014 } from "@common/machines/constants";
import { FmError } from "@common/fileManager/fmTypes";
import { isMachineStopped } from "./disk-image-edit";
import { activeSdCard2File, activeSdCardFile, activeSdCardSlot, invalidateSdCardHandler, rc2014CfFile } from "./machine-menus/zx-next-menus";
import { copyHostFolderToHardDisk, editHardDisk } from "./hard-disk-images";

/*
 * Edits to a hard-disk image the running machine may be using as its SD card
 * (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, D4 for hard disks). The card is read on demand, a
 * sector at a time, so there is nothing to re-insert: the edit takes the card's lock, so no machine
 * read or write runs beside it, pauses a running machine (its operating system may cache what it
 * read), writes, and drops the emulator's open handle to the card so the next read sees the change.
 *
 * An RC2014's Compact Flash card is changed only while the machine is stopped: CP/M keeps in memory which blocks are free, so
 * after an edit under it the next file it wrote would land on the new one.
 */

/** Is this image the machine's SD card? */
export function isActiveSdCard (filePath: string): boolean {
  const media = mainStore.getState().media ?? {};
  const card = media[activeSdCardSlot()] ? activeSdCardFile() : undefined;
  // --- A KS3's second card (`MEDIA_SD_CARD_2`) is the machine's too
  const card2 = activeSdCard2File();
  return [card, card2].some((file) => !!file && path.resolve(file) === path.resolve(filePath)) || isRc2014Card(filePath);
}

function isRc2014Card (filePath: string): boolean {
  const card = mainStore.getState().emulatorState?.machineId === MI_RC2014 ? rc2014CfFile() : undefined;
  return !!card && path.resolve(card) === path.resolve(filePath);
}

/** Runs `op` on an image, under the SD card's lock and with a running machine paused when it is the machine's card */
export async function aroundSdCard<T> (filePath: string, op: () => T): Promise<T> {
  if (!isActiveSdCard(filePath)) return op();
  if (isRc2014Card(filePath) && !isMachineStopped()) {
    const name = path.basename(filePath);
    throw new FmError("machineRunning", `${name} is the card of the running machine: stop the machine first.`, { name });
  }
  const emulator = mainStore.getState().emulatorState;
  const running = emulator?.machineState === MachineControllerState.Running;
  if (running) await getEmuApi().issueMachineCommand("pause");
  try {
    return await withSdCardAccess(() => {
      invalidateSdCardHandler();
      return op();
    });
  } finally {
    if (running) await getEmuApi().issueMachineCommand(emulator?.isDebugging ? "debug" : "start");
  }
}

export function editHardDiskSafely (filePath: string, edit: DiskEdit, partition?: number): Promise<void> {
  return aroundSdCard(filePath, () => editHardDisk(filePath, edit, partition));
}

export function copyFolderToHardDiskSafely (filePath: string, hostFolder: string, targetDir?: string, partition?: number): Promise<number> {
  return aroundSdCard(filePath, () => copyHostFolderToHardDisk(filePath, hostFolder, targetDir, partition));
}
