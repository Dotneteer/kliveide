import path from "path";
import fs from "fs";

import type { BrowserWindow } from "electron";
import { app, dialog } from "electron";

import type { MachineMenuRenderer } from "@common/machines/info-types";

import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { appSettings } from "@main/settings-utils";
import { incMenuVersionAction, setMediaAction } from "@state/actions";

/** The settings key of the folder the last C64 cartridge was taken from */
const C64_CART_FOLDER = "c64CartridgeFolder";

/**
 * The C64's expansion port (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.17): a `.crt` file, or a raw
 * 8K/16K binary, goes in; inserting or removing one power-cycles the machine, as on a real C64.
 */
export const c64CartridgeMenuRenderer: MachineMenuRenderer = (windowInfo) => {
  const cartFile = mainStore.getState()?.media?.[MEDIA_C64_CARTRIDGE] as string | undefined;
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

/** A cartridge file into the port; the machine power-cycles with it. Returns why it was refused, or undefined */
export async function setC64CartridgeFile(filename: string, showErrors = true): Promise<string | undefined> {
  appSettings.folders ??= {};
  appSettings.folders[C64_CART_FOLDER] = path.dirname(filename);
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

/** Machine › Cartridge › Remove, the strip's eject: the port empty, the machine power-cycled */
export async function ejectC64Cartridge(): Promise<void> {
  mainStore.dispatch(setMediaAction(MEDIA_C64_CARTRIDGE, ""));
  await getEmuApi().ejectC64Cartridge();
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent("Cartridge removed");
}
