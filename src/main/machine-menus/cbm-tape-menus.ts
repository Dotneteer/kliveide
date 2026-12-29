import path from "path";
import { c64ModelRefusal } from "@emu/machines/commodore/c64/c64Profiles";

import type { BrowserWindow } from "electron";
import { app, dialog } from "electron";

import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { decodeCbmTapeStatus } from "@common/commodore/tapeStatus";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { MEDIA_TAPE } from "@common/structs/project-const";
import { MI_VIC20 } from "@common/machines/constants";
import { SETTING_EMU_FAST_LOAD } from "@common/settings/setting-const";
import { t } from "@common/i18n/i18n";
import { createBooleanSettingsMenu } from "@main/menus/menu-utils";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { appSettings } from "@main/settings-utils";
import { incMenuVersionAction, setMediaAction } from "@state/actions";
import { setSelectedTapeFile } from "./zx-specrum-menus";

const TAPE_FILE_FOLDER = "tapeFileFolder";

/*
 * A Commodore machine's Datasette (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16; `VIC20.md` step 9i): a `.tap` goes in the deck with
 * PLAY held (type `LOAD`, or Load and Run); Rewind puts it back to its start; Record holds RECORD & PLAY on a blank
 * tape, and a SAVE is handed over as a new `.tap` (in the project's save folder); Eject releases the keys. Fast load
 * runs the machine faster while the tape moves.
 */

export const c64TapeMenuRenderer: MachineMenuRenderer = (windowInfo, _machine, model) =>
  // --- A model without the port has no such menu (8c)
  c64ModelRefusal(model?.modelId, "datasette") ? [] : datasetteItems("c64", windowInfo.emuWindow);

export const vic20TapeMenuRenderer: MachineMenuRenderer = (windowInfo) => datasetteItems("vic20", windowInfo.emuWindow);

/** @param idPrefix The Record item's id is `<idPrefix>_record_tape` */
function datasetteItems(idPrefix: string, emuWindow: BrowserWindow): MachineMenuItem[] {
  const state = mainStore.getState();
  const hasTape = !!state.media?.[MEDIA_TAPE];
  const recording = decodeCbmTapeStatus(state.emulatorState?.tapeStatus ?? 0).recording;
  const items: MachineMenuItem[] = [
    {
      id: "select_tape_file",
      label: t("menu.tape.insert"),
      click: async () => {
        await insertCbmTapeFile(emuWindow);
      }
    },
    {
      id: "load_tape_program",
      label: t("menu.tape.loadAndRun"),
      enabled: hasTape,
      click: async () => {
        await getEmuApi().startTapeLoad(false);
      }
    },
    {
      id: "rewind_tape",
      label: t("menu.tape.rewind"),
      enabled: hasTape,
      click: async () => {
        await getEmuApi().issueMachineCommand("rewind");
      }
    },
    {
      id: `${idPrefix}_record_tape`,
      label: t("menu.c64.recordTape"),
      click: async () => {
        await recordCbmTape();
      }
    },
    {
      id: "eject_tape",
      label: t("menu.tape.eject"),
      enabled: hasTape || recording,
      click: async () => {
        await ejectCbmTape(true);
      }
    },
    { type: "separator" },
    createBooleanSettingsMenu(SETTING_EMU_FAST_LOAD, { label: t("menu.tape.fastLoad") }) as any
  ];
  return items;
}

/** Machine › Tape › Insert, the strip's insert: a `.tap` into the deck */
export async function insertCbmTapeFile(window: BrowserWindow): Promise<void> {
  const lastFile = mainStore.getState().media?.[MEDIA_TAPE];
  const defaultPath =
    appSettings?.folders?.[TAPE_FILE_FOLDER] || (lastFile ? path.dirname(lastFile) : app.getPath("home"));
  const result = await dialog.showOpenDialog(window, {
    title: t("messages.tape.select"),
    defaultPath,
    filters: [
      {
        name: t(mainStore.getState().emulatorState?.machineId === MI_VIC20 ? "common.filter.vic20Tapes" : "common.filter.c64Tapes"),
        extensions: ["tap"]
      },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || result.filePaths.length < 1) return;
  await setSelectedTapeFile(result.filePaths[0]);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
}

/** RECORD & PLAY on a blank tape: a tape in the deck comes out first */
export async function recordCbmTape(): Promise<void> {
  if (mainStore.getState().media?.[MEDIA_TAPE]) {
    mainStore.dispatch(setMediaAction(MEDIA_TAPE, ""));
    await getEmuApi().setTapeFile("", new Uint8Array(0));
    await saveKliveProject();
  }
  await getEmuApi().issueMachineCommand("custom", "tapeRecord");
  mainStore.dispatch(incMenuVersionAction());
  // --- The log stays English (D9)
  await logEmuEvent("Datasette: RECORD & PLAY held on a blank tape");
}

/** Machine › Tape › Eject, the strip's eject: the tape out, the keys released (a recording is handed over) */
export async function ejectCbmTape(confirm: boolean): Promise<void> {
  if (confirm && mainStore.getState().media?.[MEDIA_TAPE]) {
    const result = await dialog.showMessageBox({
      type: "question",
      buttons: [t("common.button.yes"), t("common.button.no")],
      title: t("messages.tape.ejectTitle"),
      message: t("messages.tape.ejectConfirm")
    });
    if (result.response !== 0) return;
  }
  mainStore.dispatch(setMediaAction(MEDIA_TAPE, ""));
  await getEmuApi().setTapeFile("", new Uint8Array(0));
  await getEmuApi().issueMachineCommand("custom", "tapeEject");
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent("Tape file ejected.");
}
