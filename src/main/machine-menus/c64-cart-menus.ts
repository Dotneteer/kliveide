import path from "path";
import fs from "fs";

import type { BrowserWindow } from "electron";
import { app, dialog } from "electron";

import type { MachineMenuRenderer } from "@common/machines/info-types";

import { updateCrt, type CartBankChanges } from "@emu/machines/commodore/CrtFile";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { appSettings } from "@main/settings-utils";
import {
  C64_RUN_AS_CARTRIDGE_SETTING,
  C64_RUN_FROM_DISK_SETTING,
  c64RunsAsCartridge
} from "@common/commodore/programFiles";
import { applyProjectSettingAction, incMenuVersionAction, setMediaAction } from "@state/actions";

/** The settings key of the folder the last C64 cartridge was taken from */
const C64_CART_FOLDER = "c64CartridgeFolder";

/**
 * The C64's expansion port (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.17): a `.crt` file, or a raw
 * 8K/16K binary, goes in; inserting or removing one power-cycles the machine, as on a real C64.
 */
export const c64CartridgeMenuRenderer: MachineMenuRenderer = (windowInfo) => {
  const cartFile = mainStore.getState()?.media?.[MEDIA_C64_CARTRIDGE] as string | undefined;
  const asCartridge = c64RunsAsCartridge(mainStore.getState()?.projectSettings);
  return [
    {
      id: "c64_cart_insert",
      label: cartFile
        ? t("menu.c64.changeCartridge", { file: path.basename(cartFile) })
        : t("menu.c64.insertCartridge"),
      click: async () => {
        await selectC64CartridgeFile(windowInfo.emuWindow);
      }
    },
    {
      id: "c64_cart_remove",
      label: t("menu.c64.removeCartridge"),
      enabled: !!cartFile,
      click: async () => {
        await ejectC64Cartridge();
      }
    },
    { type: "separator" },
    // --- Run and Debug start the build from the expansion port; saved with the project
    {
      id: "c64_run_as_cartridge",
      type: "checkbox",
      checked: asCartridge,
      enabled: !!mainStore.getState()?.project?.isKliveProject,
      label: t("menu.c64.runAsCartridge"),
      click: async () => {
        mainStore.dispatch(applyProjectSettingAction(C64_RUN_AS_CARTRIDGE_SETTING, asCartridge ? undefined : true));
        // --- A build runs one way: from the cartridge or from the disk
        if (!asCartridge) mainStore.dispatch(applyProjectSettingAction(C64_RUN_FROM_DISK_SETTING, undefined));
        mainStore.dispatch(incMenuVersionAction());
        await saveKliveProject();
        // --- The log stays English (D9)
        await logEmuEvent(`Run as cartridge turned ${asCartridge ? "off" : "on"}`);
      }
    }
  ];
};

/** Machine › Cartridge › Insert, the strip's insert: asks for a cartridge and puts it in */
export async function selectC64CartridgeFile(window: BrowserWindow): Promise<void> {
  const current = mainStore.getState()?.media?.[MEDIA_C64_CARTRIDGE] as string | undefined;
  const result = await dialog.showOpenDialog(window, {
    title: t("messages.c64.insertCartridge"),
    defaultPath: appSettings?.folders?.[C64_CART_FOLDER] || (current ? path.dirname(current) : app.getPath("home")),
    filters: [
      { name: t("common.filter.c64Cartridges"), extensions: ["crt", "bin", "rom"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || result.filePaths.length < 1) return;
  await setC64CartridgeFile(result.filePaths[0]);
  await saveKliveProject();
}

/**
 * A cartridge file into the port; the machine power-cycles with it
 * @param remember Keep the file's folder for the next Insert dialog (not for the cartridge a Run built)
 * @returns why it was refused, or undefined
 */
export async function setC64CartridgeFile(
  filename: string,
  showErrors = true,
  remember = true
): Promise<string | undefined> {
  if (remember) {
    appSettings.folders ??= {};
    appSettings.folders[C64_CART_FOLDER] = path.dirname(filename);
  }
  // --- First: the file may be the very cartridge that is in
  await settleC64Cartridge();
  try {
    const contents = fs.readFileSync(filename);
    const problem = await getEmuApi().setC64CartridgeFile(filename, new Uint8Array(contents));
    if (problem) throw new Error(problem);
    mainStore.dispatch(setMediaAction(MEDIA_C64_CARTRIDGE, filename));
    mainStore.dispatch(incMenuVersionAction());
    // --- The log stays English (D9)
    await logEmuEvent(`Cartridge ${filename} inserted`);
    return undefined;
  } catch (err) {
    if (showErrors) {
      // --- The reason names the file already (a refusal's text, or the file system's error with its path)
      dialog.showErrorBox(t("messages.c64.cannotInsertCartridge"), (err as Error).message);
    }
    return (err as Error).message;
  }
}

/**
 * Writes the banks a program wrote to an EasyFlash into the `.crt` file of the cartridge in the port: beside the file,
 * then renamed over it, so a failed write leaves the old cartridge intact
 */
export function saveC64CartridgeChanges(changes: CartBankChanges): void {
  const file = mainStore.getState()?.media?.[MEDIA_C64_CARTRIDGE];
  if (typeof file !== "string" || !file) return;
  const updated = updateCrt(new Uint8Array(fs.readFileSync(file)), changes);
  if (!updated) throw new Error(`${file} is not an EasyFlash cartridge`);
  const temporary = `${file}.klive-tmp`;
  fs.writeFileSync(temporary, updated);
  fs.renameSync(temporary, file);
}

/** Before the cartridge leaves the port: what the program wrote since the last save goes to its file */
async function settleC64Cartridge(): Promise<void> {
  if (!mainStore.getState()?.media?.[MEDIA_C64_CARTRIDGE]) return;
  let changes: CartBankChanges | undefined;
  try {
    changes = await getEmuApi().takeC64CartridgeChanges();
  } catch {
    // --- No machine to ask: nothing more was written
  }
  if (!changes) return;
  try {
    saveC64CartridgeChanges(changes);
  } catch (err) {
    await logEmuEvent(`Saving the cartridge failed: ${(err as Error).message}`, "red");
  }
}

/** Machine › Cartridge › Remove, the strip's eject: the port empty, the machine power-cycled */
export async function ejectC64Cartridge(): Promise<void> {
  await settleC64Cartridge();
  mainStore.dispatch(setMediaAction(MEDIA_C64_CARTRIDGE, ""));
  await getEmuApi().ejectC64Cartridge();
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent("Cartridge removed");
}
