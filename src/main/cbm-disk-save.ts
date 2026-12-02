import fs from "fs";
import path from "path";

import type { BrowserWindow } from "electron";
import { dialog } from "electron";

import { g64AsD64, isG64 } from "@emu/machines/commodore/G64File";
import { MEDIA_DISK_A } from "@common/structs/project-const";
import { t } from "@common/i18n/i18n";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "@main/main-store";
import { logEmuEvent } from "@main/registeredMachines";

/*
 * Writing a Commodore disk back to its file (`dev/plans/commodore/DRIVE_1541.md` §6, step 6f). The C64 publishes the
 * disk in drive 8 as its whole new image (`CbmDisks.ts`): a D64 while it is one (error bytes kept, step 6g2), else a
 * G64. A `.g64` file takes either; a `.d64` file takes a D64, and a G64 whose sectors all decode as one (a blank
 * disk, which goes in as a G64, once the DOS has formatted it). Otherwise the `.d64` file is left as it was: the G64
 * is held here, and the user is asked to save it as a G64 or discard it before the disk leaves the drive
 * (`settleCbmDisk`). A later D64 of the same disk (the DOS finished what it was writing) replaces the held image and
 * is written. A `.p64` or `.nib` file (step 6g4) is only read: a written disk is always held and offered as a G64.
 */

/** The G64 images a `.d64` file could not take, by the file's path */
const heldImages = new Map<string, Uint8Array>();

/** The disk files Klive reads but does not write */
const READ_ONLY = [".p64", ".nib"];

/** Whether the file name is a Commodore disk image Klive writes back (or holds, for a read-only format) */
export function isCbmDiskFile(file: string): boolean {
  const extension = path.extname(file).toLowerCase();
  return extension === ".d64" || extension === ".g64" || READ_ONLY.includes(extension);
}

/** Writes beside the file and renames over it, so a failed write leaves the old disk intact */
function writeImage(file: string, image: Uint8Array): void {
  const temporary = `${file}.klive-tmp`;
  fs.writeFileSync(temporary, image);
  fs.renameSync(temporary, file);
}

/** The disk's new image into its file, or held when a `.d64` file cannot take it */
export function saveCbmDiskImage(file: string, image: Uint8Array): "saved" | "held" {
  if (READ_ONLY.includes(path.extname(file).toLowerCase())) {
    heldImages.set(file, image);
    return "held";
  }
  if (path.extname(file).toLowerCase() === ".d64" && isG64(image)) {
    const d64 = g64AsD64(image);
    if (!d64) {
      heldImages.set(file, image);
      return "held";
    }
    image = d64;
  }
  heldImages.delete(file);
  writeImage(file, image);
  return "saved";
}

/** Whether a G64 image is held for this file */
export function hasHeldCbmImage(file: string): boolean {
  return heldImages.has(file);
}

/**
 * Before the disk in drive 8 leaves (eject, another disk): its unpublished writes are saved, and a held G64 is saved
 * as a `.g64` or discarded, as the user chooses
 * @returns false when the user cancels (the disk stays)
 */
export async function settleCbmDisk(window: BrowserWindow | undefined): Promise<boolean> {
  const file = diskFileInDrive8();
  if (!file || !isCbmDiskFile(file)) return true;
  try {
    const image = await getEmuApi().takeCbmDiskImage();
    if (image) saveCbmDiskImage(file, image);
  } catch {
    // --- No machine to ask: nothing more was written
  }
  const held = heldImages.get(file);
  if (!held) return true;
  const extension = path.extname(file).toLowerCase();
  const readOnly = READ_ONLY.includes(extension) ? extension.slice(1) : undefined;
  const options = {
    type: "warning" as const,
    buttons: [t("messages.cbmDisk.saveAsG64"), t("messages.cbmDisk.discard"), t("common.button.cancel")],
    defaultId: 0,
    cancelId: 2,
    ...(readOnly
      ? {
          title: t("messages.cbmDisk.readOnlyTitle"),
          message: t("messages.cbmDisk.readOnlyMessage", { file: path.basename(file), format: readOnly.toUpperCase() })
        }
      : {
          title: t("messages.cbmDisk.notD64Title"),
          message: t("messages.cbmDisk.notD64Message", { file: path.basename(file) })
        })
  };
  const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
  if (response === 2) return false;
  if (response === 1) {
    heldImages.delete(file);
    await logEmuEvent(`Changes to the disk in drive 8 discarded (${file})`);
    return true;
  }
  const saveOptions = {
    title: t("messages.cbmDisk.saveAsG64Title"),
    defaultPath: file.replace(/\.(d64|p64|nib)$/i, ".g64"),
    filters: [{ name: t("common.filter.g64Disks"), extensions: ["g64"] }]
  };
  const result = window ? await dialog.showSaveDialog(window, saveOptions) : await dialog.showSaveDialog(saveOptions);
  if (result.canceled || !result.filePath) return false;
  writeImage(result.filePath, held);
  heldImages.delete(file);
  await logEmuEvent(`Disk in drive 8 saved as ${result.filePath}`);
  return true;
}

function diskFileInDrive8(): string | undefined {
  const media = mainStore.getState()?.media?.[MEDIA_DISK_A];
  return typeof media === "object" && media && typeof media.diskFile === "string" ? media.diskFile : undefined;
}
