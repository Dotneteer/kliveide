import fs from "fs";
import { c64ModelRefusal } from "@emu/machines/commodore/c64/c64Profiles";
import path from "path";

import type { BrowserWindow } from "electron";
import { app, dialog } from "electron";

import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { blankDisk } from "@emu/machines/commodore/D64File";
import { gcrToG64 } from "@emu/machines/commodore/G64File";
import { MEDIA_DISK_A } from "@common/structs/project-const";
import { MC_C64_DRIVE_SOUND } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { appSettings } from "@main/settings-utils";
import { settleCbmDisk } from "@main/cbm-disk-save";
import { applyProjectSettingAction, incMenuVersionAction, setMachineConfigAction, setMediaAction } from "@state/actions";
import { C64_RUN_AS_CARTRIDGE_SETTING, C64_RUN_FROM_DISK_SETTING, c64RunsFromDisk } from "@common/commodore/programFiles";

/*
 * The C64's drive 8 (`dev/plans/commodore/DRIVE_1541.md` step 6f): insert a D64 or G64, a blank disk, load and run
 * the disk, eject, write protect. The disk is the media store's disk A, as on the other machines; the C64 machine
 * plays the sensor's disk-change sequence when it changes (`CbmDisks.ts`). A disk goes in writable. Before a disk
 * leaves, its writes are saved and a disk a D64 cannot hold is saved as a G64 or discarded (`cbm-disk-save.ts`).
 */

const CBM_DISK_FOLDER = "cbmDiskFileFolder";
const DRIVE = "8";

type DriveState = { diskFile?: string; writeProtected?: boolean };

function driveState(): DriveState {
  const media = mainStore.getState()?.media?.[MEDIA_DISK_A];
  return typeof media === "object" && media ? media : {};
}

export const c64DiskMenuRenderer: MachineMenuRenderer = (windowInfo, _machine, model) => {
  // --- A model without the port has no such menu (8c)
  if (c64ModelRefusal(model?.modelId, "iec")) return [];
  const emuWindow = windowInfo.emuWindow;
  const state = driveState();
  const hasDisk = !!state.diskFile;
  const items: MachineMenuItem[] = [
    { type: "separator" },
    {
      id: "c64_insert_disk_8",
      label: hasDisk ? t("menu.disk.change", { drive: DRIVE }) : t("menu.disk.insert", { drive: DRIVE }),
      click: async () => {
        await insertC64DiskFile(emuWindow);
      }
    },
    {
      id: "c64_insert_blank_disk_8",
      label: t("menu.c64.insertBlankDisk"),
      click: async () => {
        await insertC64BlankDisk(emuWindow);
      }
    },
    {
      id: "c64_load_run_disk_8",
      label: t("menu.c64.loadAndRunDisk"),
      enabled: hasDisk,
      click: async () => {
        await getEmuApi().issueMachineCommand("custom", "loadAndRunDisk");
        await logEmuEvent(`LOAD"*",8,1 and RUN typed`);
      }
    },
    { type: "separator" }
  ];
  if (hasDisk) {
    items.push({
      id: "c64_eject_disk_8",
      label: t("menu.disk.eject", { drive: DRIVE }),
      click: async () => {
        await ejectC64Disk(emuWindow);
      }
    });
  }
  items.push({
    id: "c64_protect_disk_8",
    type: "checkbox",
    checked: !!state.writeProtected,
    enabled: hasDisk,
    label: t("menu.disk.writeProtect", { drive: DRIVE }),
    click: async () => {
      if (!hasDisk) return;
      const writeProtected = !state.writeProtected;
      mainStore.dispatch(setMediaAction(MEDIA_DISK_A, { ...state, writeProtected }));
      mainStore.dispatch(incMenuVersionAction());
      try {
        await getEmuApi().setDiskWriteProtection(0, writeProtected);
      } catch {
        // --- No machine yet: the flag is applied when one starts
      }
      await saveKliveProject();
      await logEmuEvent(`Write protection turned ${writeProtected ? "on" : "off"} for drive 8`);
    }
  });
  // --- The drive's motor and head sounds (step 7k): off by default, live, saved with the configuration
  const sound = mainStore.getState()?.emulatorState?.config?.[MC_C64_DRIVE_SOUND] === true;
  items.push({
    id: "c64_drive_sounds",
    type: "checkbox",
    checked: sound,
    label: t("menu.c64.driveSounds"),
    click: async () => {
      await setDriveSound(!sound);
    }
  });
  // --- Run from disk (step 7l): Run and Debug load the build from drive 8; saved with the project
  const project = mainStore.getState()?.project;
  const fromDisk = c64RunsFromDisk(mainStore.getState()?.projectSettings);
  items.push({
    id: "c64_run_from_disk",
    type: "checkbox",
    checked: fromDisk,
    enabled: !!project?.isKliveProject,
    label: t("menu.c64.runFromDisk"),
    click: async () => {
      mainStore.dispatch(applyProjectSettingAction(C64_RUN_FROM_DISK_SETTING, fromDisk ? undefined : true));
      // --- A build runs one way: from the disk or from the cartridge
      if (!fromDisk) mainStore.dispatch(applyProjectSettingAction(C64_RUN_AS_CARTRIDGE_SETTING, undefined));
      mainStore.dispatch(incMenuVersionAction());
      await saveKliveProject();
      // --- The log stays English (D9)
      await logEmuEvent(`Run from disk turned ${fromDisk ? "off" : "on"}`);
    }
  });
  return items;
};

function defaultFolder(): string {
  const last = driveState().diskFile;
  return appSettings?.folders?.[CBM_DISK_FOLDER] || (last ? path.dirname(last) : app.getPath("home"));
}

function rememberFolder(file: string): void {
  appSettings.folders ??= {};
  appSettings.folders[CBM_DISK_FOLDER] = path.dirname(file);
}

/** Puts a disk image's bytes (or a blank disk's) into drive 8 under the file's name, writable */
async function putDisk(file: string, contents: Uint8Array): Promise<void> {
  mainStore.dispatch(setMediaAction(MEDIA_DISK_A, { diskFile: file, writeProtected: false }));
  mainStore.dispatch(incMenuVersionAction());
  await getEmuApi().setDiskWriteProtection(0, false);
  await getEmuApi().setDiskFile(0, file, contents);
}

/** Asks for a D64, G64, P64 or NIB and puts it into drive 8 */
export async function insertC64DiskFile(window: BrowserWindow): Promise<void> {
  const result = await dialog.showOpenDialog(window, {
    title: t("messages.disk.select"),
    defaultPath: defaultFolder(),
    filters: [
      { name: t("common.filter.cbmDisks"), extensions: ["d64", "g64", "p64", "nib"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || result.filePaths.length < 1) return;
  const file = result.filePaths[0];
  let contents: Uint8Array;
  try {
    contents = new Uint8Array(fs.readFileSync(file));
  } catch (err) {
    dialog.showErrorBox(t("messages.disk.readErrorTitle"), t("messages.disk.readError", { file, error: (err as Error).message }));
    return;
  }
  if (!(await settleCbmDisk(window))) return;
  rememberFolder(file);
  await putDisk(file, contents);
  await saveKliveProject();
  await logEmuEvent(`Disk in drive 8 set to ${file}`);
}

/**
 * Puts a disk image file into drive 8 without asking for it (Run from disk, a dropped or opened disk; step 7l)
 * @returns why it could not go in, or undefined
 */
export async function insertC64DiskFromFile(window: BrowserWindow | undefined, file: string): Promise<string | undefined> {
  let contents: Uint8Array;
  try {
    contents = new Uint8Array(fs.readFileSync(file));
  } catch (err) {
    return t("messages.cbmDisk.readFailed", { file, error: (err as Error).message });
  }
  if (!(await settleCbmDisk(window))) return t("messages.cbmDisk.insertCancelled");
  await putDisk(file, contents);
  await saveKliveProject();
  await logEmuEvent(`Disk in drive 8 set to ${file}`);
  return undefined;
}

/**
 * A never-formatted disk in drive 8 (`blankDisk`), named first: nothing is written to the file until the disk is
 * formatted and decodes as a D64
 */
export async function insertC64BlankDisk(window: BrowserWindow): Promise<void> {
  const result = await dialog.showSaveDialog(window, {
    title: t("messages.cbmDisk.newBlankTitle"),
    defaultPath: path.join(defaultFolder(), "blank.d64"),
    filters: [{ name: t("common.filter.d64Disks"), extensions: ["d64"] }]
  });
  if (result.canceled || !result.filePath) return;
  if (!(await settleCbmDisk(window))) return;
  rememberFolder(result.filePath);
  await putDisk(result.filePath, gcrToG64(blankDisk()));
  await saveKliveProject();
  await logEmuEvent(`Blank disk in drive 8, to be saved as ${result.filePath}`);
}

/** Takes the disk out of drive 8, its writes saved first */
export async function ejectC64Disk(window: BrowserWindow): Promise<void> {
  if (!(await settleCbmDisk(window))) return;
  mainStore.dispatch(setMediaAction(MEDIA_DISK_A, {}));
  mainStore.dispatch(incMenuVersionAction());
  await getEmuApi().setDiskFile(0);
  await saveKliveProject();
  await logEmuEvent("Disk ejected from drive 8");
}

/** Turns drive 8's motor and head sounds on or off: the machine's configuration, applied live */
async function setDriveSound(on: boolean): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (!emulatorState?.machineId) return;
  const config = { ...(emulatorState.config ?? getModelConfig(emulatorState.machineId, emulatorState.modelId) ?? {}) };
  if (on) config[MC_C64_DRIVE_SOUND] = true;
  else delete config[MC_C64_DRIVE_SOUND];
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `driveSound:${on ? "on" : "off"}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English (D9)
  await logEmuEvent(`Drive sounds turned ${on ? "on" : "off"}`);
}
