/*
 * The Klive state items of the File menu
 * (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.9, D19): save and load a state file, and the
 * in-memory quick save/restore slot.
 */
import path from "path";
import { app, dialog, type BrowserWindow } from "electron";

import type { AppState } from "@state/AppState";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import {
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_SCORPION,
  MI_Z88,
  MI_ZX80,
  MI_ZX81,
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_C64,
  MI_VIC20,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014,
  MI_ZXNEXT
} from "@common/machines/constants";
import {
  machineStateLoadCommandText,
  machineStateSaveCommandText
} from "@common/machineState/machineStateTypes";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { mainStore } from "@main/main-store";
import { appSettings, saveAppSettings } from "@main/settings-utils";
import { logEmuEvent } from "@main/registeredMachines";
import { t } from "@common/i18n/i18n";

/** The settings key of the folder the last state file was saved to or loaded from */
const MACHINE_STATE_FOLDER = "machineStateFolder";

/** The quick save and restore shortcuts (D19); no other menu, Monaco or machine uses them */
export const QUICK_SAVE_ACCELERATOR = "CmdOrCtrl+Alt+S";
export const QUICK_RESTORE_ACCELERATOR = "CmdOrCtrl+Alt+L";

/** The machines that can save their state */
const STATE_MACHINES = [
  MI_SPECTRUM_48,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_TIMEX,
  MI_SCORPION,
  MI_ZXNEXT,
  MI_Z88,
  MI_ZX80,
  MI_ZX81,
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_C64,
  MI_VIC20,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014
];

/** Can the emulator's machine save its state now (a state machine, running or paused)? */
export function canSaveMachineState(state: AppState = mainStore.getState()): boolean {
  const machineId = state?.emulatorState?.machineId;
  const execState = state?.emulatorState?.machineState;
  return (
    !!machineId &&
    STATE_MACHINES.includes(machineId) &&
    (execState === MachineControllerState.Running || execState === MachineControllerState.Paused)
  );
}

/** Can the quick-saved state be restored? */
export function canQuickRestoreMachineState(state: AppState = mainStore.getState()): boolean {
  return !!state?.emulatorState?.quickStateAvailable;
}

/** A default state file name: the project's (or the machine's) name and the time */
export function defaultStateFileName(state: AppState, now = new Date()): string {
  const folder = state?.project?.folderPath;
  const base = folder ? path.basename(folder) : (state?.emulatorState?.machineId ?? "machine");
  const pad = (n: number) => `${n}`.padStart(2, "0");
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${base}-${stamp}.kls`;
}

/** Shows a failed command's message */
async function showError(window: BrowserWindow, message: string): Promise<void> {
  await dialog.showMessageBox(window, { type: "error", title: t("messages.state.title"), message });
}

/**
 * Asks for a file and saves the machine's state into it through the IDE's `state-save` command.
 * The machine menus and File -> Save Machine State... share it.
 */
export async function saveMachineStateAs(browserWindow: BrowserWindow): Promise<void> {
  const folder = appSettings?.folders?.[MACHINE_STATE_FOLDER] || app.getPath("home");
  const result = await dialog.showSaveDialog(browserWindow, {
    title: t("messages.state.saveTitle"),
    defaultPath: path.join(folder, defaultStateFileName(mainStore.getState())),
    filters: [{ name: t("common.filter.machineState"), extensions: ["kls"] }],
    properties: ["showOverwriteConfirmation", "createDirectory"]
  });
  if (result.canceled || !result.filePath) return;
  let filename = result.filePath;
  if (!/\.kls$/i.test(filename)) filename += ".kls";
  appSettings.folders ??= {};
  appSettings.folders[MACHINE_STATE_FOLDER] = path.dirname(filename);
  saveAppSettings();

  // --- The dialog has already confirmed any overwrite
  const done = await getIdeApi().executeCommand(machineStateSaveCommandText(filename, true));
  if (!done?.success) {
    await showError(browserWindow, done?.finalMessage ?? t("messages.couldNotSave", { file: filename }));
  }
}

/**
 * Loads a state file through the IDE's `state-load` command, stopping at its PC. A changed Next SD
 * card is asked about first. File › Open File… and a dropped `.kls` come here too.
 */
export async function loadMachineStateFile(browserWindow: BrowserWindow, filename: string): Promise<void> {
  let done = await getIdeApi().executeCommand(machineStateLoadCommandText(filename, "debug"));
  // --- A state that needs `-y` says why in the command's `value` (`StateLoadConfirmation`)
  const reason = (done?.value as { needsConfirmation?: unknown } | undefined)?.needsConfirmation;
  if (!done?.success && typeof reason === "string") {
    const answer = await dialog.showMessageBox(browserWindow, {
      type: "warning",
      title: t("messages.state.title"),
      message: reason,
      detail: t("messages.state.loadAnyway"),
      buttons: [t("common.button.load"), t("common.button.cancel")],
      defaultId: 1,
      cancelId: 1
    });
    if (answer.response !== 0) return;
    done = await getIdeApi().executeCommand(`${machineStateLoadCommandText(filename, "debug")} -y`);
  }
  if (!done?.success) {
    await showError(browserWindow, done?.finalMessage ?? t("messages.couldNotLoad", { file: filename }));
  }
}

/** Saves the machine into its quick slot */
export async function quickSaveState(browserWindow: BrowserWindow): Promise<void> {
  try {
    const result = await getEmuApi().quickSaveMachineState();
    await logEmuEvent(
      `Quick state saved (${result.machineName}, PC $${result.pc.toString(16).toUpperCase().padStart(4, "0")})`,
      "cyan"
    );
  } catch (err) {
    await showError(browserWindow, (err as Error).message.replace(/^(Error: )+/, ""));
  }
}

/** Restores the machine from its quick slot */
export async function quickRestoreState(browserWindow: BrowserWindow): Promise<void> {
  try {
    await getEmuApi().quickRestoreMachineState();
  } catch (err) {
    await showError(browserWindow, (err as Error).message.replace(/^(Error: )+/, ""));
  }
}
