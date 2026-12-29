import type { MachineMenuItem } from "@common/machines/info-types";

import { englishLabel } from "@common/i18n/labels";
import { getModelConfig } from "@common/machines/machine-registry";
import { SETTING_EMU_JOYSTICK_BINDINGS } from "@common/settings/setting-const";
import { englishSide, JOYSTICK_SOURCES, normalizeJoystickBindings, type JoystickSide } from "@common/settings/joystick-bindings";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { getSettingValue, setSettingValue } from "@main/settings-utils";
import { incMenuVersionAction, setMachineConfigAction } from "@state/actions";

/* What the Commodore machines' input menus (`c64-menus.ts`, `vic20-menus.ts`) share */

/** The submenu choosing what drives a host joystick side, in the bindings every machine's joysticks share */
export function joystickSourceMenu(idPrefix: string, side: JoystickSide, label: string): MachineMenuItem {
  const bindings = normalizeJoystickBindings(getSettingValue(SETTING_EMU_JOYSTICK_BINDINGS));
  return {
    id: `${idPrefix}_joy_${side}_source`,
    label,
    submenu: JOYSTICK_SOURCES.map((option) => ({
      id: `${idPrefix}_joy_${side}_source_${option.value}`,
      label: option.label,
      type: "radio",
      checked: bindings[side].source === option.value,
      click: async () => {
        setSettingValue(SETTING_EMU_JOYSTICK_BINDINGS, { ...bindings, [side]: { ...bindings[side], source: option.value } });
        // --- The log stays English (D9)
        await logEmuEvent(`${englishSide(side)}: ${englishLabel(option).toLowerCase()}`);
      }
    }))
  };
}

/**
 * Sets one configuration key (undefined: the default, not stored), applies it in the running machine with a custom
 * command and saves it with the project
 */
export async function setConfigLive(key: string, value: unknown, command: string, event: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (!emulatorState?.machineId) return;
  const config = { ...(emulatorState.config ?? getModelConfig(emulatorState.machineId, emulatorState.modelId) ?? {}) };
  if (value === undefined) delete config[key];
  else config[key] = value;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", command);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English (D9)
  await logEmuEvent(event);
}
