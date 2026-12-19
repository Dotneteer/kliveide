import fs from "fs";
import { dialog, type BrowserWindow } from "electron";

import { MachineControllerState } from "@common/abstractions/MachineControllerState";
import { MachineMenuRenderer } from "@common/machines/info-types";
import { getEmuApi } from "@common/messaging/MainToEmuMessenger";
import { incMenuVersionAction } from "@common/state/actions";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { getModelConfig } from "@common/machines/machine-registry";
import { MC_SCREEN_SIZE, MI_Z88 } from "@common/machines/constants";
import { setMachineType } from "@main/registeredMachines";
import { t } from "@common/i18n/i18n";

/** The LCD sizes a Z88 can have; the value is the machine configuration's `MC_SCREEN_SIZE` */
export const Z88_LCD_SIZES: { label: string; value: string }[] = [
  { label: "640 x 64", value: "640x64" },
  { label: "640 x 200", value: "640x200" },
  { label: "640 x 256", value: "640x256" },
  { label: "640 x 320", value: "640x320" },
  { label: "640 x 480", value: "640x480" }
];

/** Whether the emulator runs a Z88 with a session to lose: running, pausing or paused */
function z88IsLive(machineId: string | undefined, state: MachineControllerState | undefined): boolean {
  return (
    machineId === MI_Z88 &&
    (state === MachineControllerState.Running ||
      state === MachineControllerState.Pausing ||
      state === MachineControllerState.Paused)
  );
}

/**
 * Changes the Z88's LCD size (Settings › Machine › LCD resolution). The emulator changes the live
 * machine's LCD and hard-resets it, keeping the ROM and the cards in their slots with their contents
 * (`applyZ88LcdSize`). Only when no Z88 is live is the machine rebuilt - from the current
 * configuration, so the ROM and the cards stay; the registered model's own config object is never
 * changed. Does nothing when the size is already in force.
 *
 * A running or paused Z88 loses its RAM - what OZ is doing and the files there - so the change asks
 * first (issue #1765), as F8 and F9 do; after No nothing changes and the Settings row, which reads
 * the size from the store, keeps showing the old one. A Z88 not started yet or stopped has nothing to
 * lose, so it changes without asking.
 * @param lcd The new `MC_SCREEN_SIZE` value, e.g. "640x200"
 * @param window The window the confirmation belongs to
 */
export async function setZ88Lcd(lcd: string, window?: BrowserWindow): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if ((emulatorState?.config ?? {})[MC_SCREEN_SIZE] === lcd) return;
  if (z88IsLive(emulatorState?.machineId, emulatorState?.machineState) && !(await confirmZ88Reset(window, "lcd"))) {
    return;
  }
  if (!(await getEmuApi().setZ88LcdSize(lcd))) {
    const machineId = emulatorState?.machineId;
    const modelId = emulatorState?.modelId;
    const config = { ...(emulatorState?.config ?? getModelConfig(machineId, modelId)), [MC_SCREEN_SIZE]: lcd };
    await setMachineType(machineId, modelId, config);
  }
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
}

/**
 * What resets the Z88: F8 restarts OZ keeping RAM, F9 clears RAM too, and so does a new LCD size
 */
export type Z88ResetKind = "soft" | "hard" | "lcd";

/** The confirmation's title and question for each reset */
const Z88_RESET_TEXTS = {
  soft: { title: "messages.z88.softResetTitle", message: "messages.z88.softResetConfirm" },
  hard: { title: "messages.z88.hardResetTitle", message: "messages.z88.hardResetConfirm" },
  lcd: { title: "messages.z88.lcdChangeTitle", message: "messages.z88.lcdChangeConfirm" }
} as const;

/**
 * Asks before a Z88 reset (issue #1765): F8 and F9 are easy to press by mistake, and a soft reset
 * closes the applications in OZ while a hard reset - and a new LCD size, which hard-resets the
 * machine - loses every file in RAM. No is the default, so Enter or Esc leaves the machine alone.
 * @param window The window the dialog belongs to (the emulator's); without one the dialog is free
 * @param kind Which reset is about to be carried out
 * @returns true when the user answered Yes
 */
export async function confirmZ88Reset(window: BrowserWindow | undefined, kind: Z88ResetKind): Promise<boolean> {
  const options = {
    type: "question" as const,
    buttons: [t("common.button.yes"), t("common.button.no")],
    defaultId: 1,
    cancelId: 1,
    title: t(Z88_RESET_TEXTS[kind].title),
    message: t(Z88_RESET_TEXTS[kind].message)
  };
  const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
  return response === 0;
}

/**
 * Renders reset-related menus
 */
export const z88ResetRenderer: MachineMenuRenderer = (windowInfo) => {
  const emuWindow: BrowserWindow | undefined = windowInfo?.emuWindow;
  const execState = mainStore.getState()?.emulatorState?.machineState;
  return [
    { type: "separator" },
    {
      id: "z88_reset",
      label: t("menu.z88.softReset"),
      accelerator: "F8",
      click: async () => {
        if (!(await confirmZ88Reset(emuWindow, "soft"))) return;
        await getEmuApi().issueMachineCommand("reset");
      }
    },
    {
      id: "z88_hard_reset",
      label: t("menu.z88.hardReset"),
      accelerator: "F9",
      click: async () => {
        if (!(await confirmZ88Reset(emuWindow, "hard"))) return;
        await getEmuApi().issueMachineCommand("restart");
      }
    },
    { type: "separator" },
    {
      id: "z88_press_both_shifts",
      label: t("menu.z88.pressBothShifts"),
      accelerator: "F6",
      enabled: execState === MachineControllerState.Running,
      click: async () => {
        await getEmuApi().issueMachineCommand("custom", "press_shifts");
      }
    },
    {
      id: "z88_battery_low",
      label: t("menu.z88.batteryLow"),
      enabled: execState === MachineControllerState.Running,
      click: async () => {
        await getEmuApi().issueMachineCommand("custom", "battery_low");
      }
    }
  ];
};

/**
 * Checks if specified file is a vlid OZ Application Card
 * @param filename File to check
 * @returns File contents or error message
 */
export async function checkZ88SlotFile(
  filename: string,
  expectedSize?: number
): Promise<string | Uint8Array> {
  try {
    const contents = Uint8Array.from(fs.readFileSync(filename));

    // --- Check contents length
    if (expectedSize && expectedSize !== contents.length) {
      return `Invalid card file length: ${contents.length}. The card file length should be ${expectedSize} bytes.`;
    }

    // --- Done: valid ROM
    return contents;
  } catch (err) {
    // --- This error is intentionally ignored
    return (
      `Error processing card file ${filename}. ` +
      "Please check if you have the appropriate access rights " +
      "to read the files contents and the file is a valid ROM file."
    );
  }
}
