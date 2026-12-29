import path from "path";
import fs from "fs";

import type { BrowserWindow } from "electron";
import { app, dialog } from "electron";

import type { MachineMenuRenderer } from "@common/machines/info-types";

import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { appSettings } from "@main/settings-utils";
import { incMenuVersionAction, setMediaAction } from "@state/actions";

import { runAsCartridgeItem } from "./cbm-run-items";

/** The settings key of the folder the last VIC-20 cartridge was taken from */
const VIC20_CART_FOLDER = "vic20CartridgeFolder";

const cartridgeFile = () => mainStore.getState()?.media?.[MEDIA_VIC20_CARTRIDGE] as string | undefined;

/**
 * The cartridge in the VIC-20's expansion port (`dev/plans/commodore/VIC20.md` step 9i, D-9.4; the RAM expansion is in
 * Settings › Machine): a `.crt`, a raw ROM image or a `.prg` goes in; inserting or removing one power-cycles the machine.
 */
export const vic20CartridgeMenuRenderer: MachineMenuRenderer = (windowInfo) => {
  const cartFile = cartridgeFile();
  return [
    {
      id: "vic20_cart_insert",
      label: cartFile ? t("menu.c64.changeCartridge", { file: path.basename(cartFile) }) : t("menu.c64.insertCartridge"),
      click: async () => {
        await selectVic20CartridgeFile(windowInfo.emuWindow);
      }
    },
    {
      id: "vic20_cart_remove",
      label: t("menu.c64.removeCartridge"),
      enabled: !!cartFile,
      click: async () => {
        await ejectVic20Cartridge();
      }
    },
    { type: "separator" },
    runAsCartridgeItem("vic20")
  ];
};

/** Machine › Cartridge › Insert, the strip's insert: asks for a cartridge and puts it in */
export async function selectVic20CartridgeFile(window: BrowserWindow): Promise<void> {
  const current = cartridgeFile();
  const result = await dialog.showOpenDialog(window, {
    title: t("messages.vic20.insertCartridge"),
    defaultPath: appSettings?.folders?.[VIC20_CART_FOLDER] || (current ? path.dirname(current) : app.getPath("home")),
    filters: [
      {
        name: t("common.filter.vic20Cartridges"),
        extensions: ["crt", "prg", "bin", "rom", "20", "30", "40", "50", "60", "70", "a0", "b0"]
      },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || result.filePaths.length < 1) return;
  await setVic20CartridgeFile(result.filePaths[0]);
  await saveKliveProject();
}

/**
 * A cartridge file into the port; the machine power-cycles with it
 * @param remember Keep the file's folder for the next Insert dialog (not for the cartridge a Run built)
 * @returns why it was refused, or undefined
 */
export async function setVic20CartridgeFile(filename: string, showErrors = true, remember = true): Promise<string | undefined> {
  if (remember) {
    appSettings.folders ??= {};
    appSettings.folders[VIC20_CART_FOLDER] = path.dirname(filename);
  }
  try {
    const problem = await getEmuApi().setVic20CartridgeFile(filename, new Uint8Array(fs.readFileSync(filename)));
    if (problem) throw new Error(problem);
    mainStore.dispatch(setMediaAction(MEDIA_VIC20_CARTRIDGE, filename));
    mainStore.dispatch(incMenuVersionAction());
    // --- The log stays English (D9)
    await logEmuEvent(`Cartridge ${filename} inserted`);
    return undefined;
  } catch (err) {
    // --- The reason names the file already (a refusal's text, or the file system's error with its path)
    if (showErrors) dialog.showErrorBox(t("messages.vic20.cannotInsertCartridge"), (err as Error).message);
    return (err as Error).message;
  }
}

/** Machine › Cartridge › Remove, the strip's eject: the cartridge out, the machine power-cycled */
export async function ejectVic20Cartridge(): Promise<void> {
  mainStore.dispatch(setMediaAction(MEDIA_VIC20_CARTRIDGE, ""));
  await getEmuApi().ejectVic20Cartridge();
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent("Cartridge removed");
}
