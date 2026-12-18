import fs from "fs";

import { MachineControllerState } from "@common/abstractions/MachineControllerState";
import { MachineMenuRenderer } from "@common/machines/info-types";
import { getEmuApi } from "@common/messaging/MainToEmuMessenger";
import { incMenuVersionAction } from "@common/state/actions";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { getModelConfig } from "@common/machines/machine-registry";
import { MC_SCREEN_SIZE } from "@common/machines/constants";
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

/**
 * Changes the Z88's LCD size (Settings › Machine › LCD resolution). The emulator changes the live
 * machine's LCD and hard-resets it, keeping the ROM and the cards in their slots with their contents
 * (`applyZ88LcdSize`). Only when no Z88 is live is the machine rebuilt - from the current
 * configuration, so the ROM and the cards stay; the registered model's own config object is never
 * changed. Does nothing when the size is already in force.
 */
export async function setZ88Lcd(lcd: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if ((emulatorState?.config ?? {})[MC_SCREEN_SIZE] === lcd) return;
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
 * Renders reset-related menus
 */
export const z88ResetRenderer: MachineMenuRenderer = () => {
  const execState = mainStore.getState()?.emulatorState?.machineState;
  return [
    { type: "separator" },
    {
      id: "z88_reset",
      label: t("menu.z88.softReset"),
      accelerator: "F8",
      click: async () => {
        await getEmuApi().issueMachineCommand("reset");
      }
    },
    {
      id: "z88_hard_reset",
      label: t("menu.z88.hardReset"),
      accelerator: "F9",
      click: async () => {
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
