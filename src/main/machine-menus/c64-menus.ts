import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { MC_C64_PAL_BLEND, MC_C64_SWAP_PORTS } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { englishLabel } from "@common/i18n/labels";
import { JOYSTICK_BINDINGS_DIALOG } from "@common/messaging/dialog-ids";
import { SETTING_EMU_JOYSTICK_BINDINGS } from "@common/settings/setting-const";
import {
  englishSide,
  JOYSTICK_SIDE_LABELS,
  JOYSTICK_SIDES,
  JOYSTICK_SOURCES,
  normalizeJoystickBindings,
  type JoystickSide
} from "@common/settings/joystick-bindings";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { getSettingValue, setSettingValue } from "@main/settings-utils";
import { incMenuVersionAction, setMachineConfigAction } from "@state/actions";

/**
 * The Commodore 64's hardware items (`dev/plans/commodore/C64.md` §4): the palette stage's PAL delay line
 * (`MC_C64_PAL_BLEND`), which averages each pixel's colour with the line above it as a PAL television does.
 * Switching it restarts the machine with the new configuration, as the Enterprise's palette switch does.
 */
export const c64HardwareRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const blend = effective?.[MC_C64_PAL_BLEND] === true;
  const items: MachineMenuItem[] = [
    { type: "separator" },
    {
      id: "c64_pal_blend",
      label: t("menu.c64.palBlend"),
      type: "checkbox",
      checked: blend,
      click: async () => {
        await setC64Config(MC_C64_PAL_BLEND, blend ? undefined : true, blend ? "PAL delay line off" : "PAL delay line on");
      }
    }
  ];
  return items;
};

/** Sets one configuration key (undefined: the default) and restarts the machine with it */
async function setC64Config(key: string, value: unknown, event: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  const modelId = emulatorState?.modelId;
  if (!machineId) return;
  const config = { ...(emulatorState?.config ?? getModelConfig(machineId, modelId) ?? {}) };
  if (value === undefined) delete config[key];
  else config[key] = value;
  await setMachineType(machineId, modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent(event);
}

/**
 * The control ports (`dev/plans/commodore/C64.md` §5): the host's joystick sides, driven by the joystick
 * bindings (the table every machine's joysticks share). The left side drives port 2, where most games read
 * the joystick, unless the ports are swapped (`MC_C64_SWAP_PORTS`); the swap applies at once, without a
 * restart, and is saved with the machine's configuration.
 */
export const c64InputMenuRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const swapped = effective?.[MC_C64_SWAP_PORTS] === true;
  const portOf = (side: JoystickSide) => ((side === "left") !== swapped ? 2 : 1);
  const bindings = normalizeJoystickBindings(getSettingValue(SETTING_EMU_JOYSTICK_BINDINGS));
  const sourceMenu = (side: JoystickSide): MachineMenuItem => ({
    id: `c64_joy_${side}_source`,
    label: t("menu.c64.portDrivenBy", { port: portOf(side), joystick: JOYSTICK_SIDE_LABELS[side] }),
    submenu: JOYSTICK_SOURCES.map((option) => ({
      id: `c64_joy_${side}_source_${option.value}`,
      label: option.label,
      type: "radio",
      checked: bindings[side].source === option.value,
      click: async () => {
        setSettingValue(SETTING_EMU_JOYSTICK_BINDINGS, { ...bindings, [side]: { ...bindings[side], source: option.value } });
        // --- The log stays English (D9)
        await logEmuEvent(`${englishSide(side)}: ${englishLabel(option).toLowerCase()}`);
      }
    }))
  });
  // --- Port 2 first: the one games read
  const sides = [...JOYSTICK_SIDES].sort((a, b) => portOf(b) - portOf(a));
  return [
    {
      id: "c64_control_ports",
      label: t("menu.c64.controlPorts"),
      submenu: [
        ...sides.map(sourceMenu),
        { type: "separator" },
        {
          id: "c64_swap_ports",
          label: t("menu.c64.swapPorts"),
          type: "checkbox",
          checked: swapped,
          click: async () => {
            await swapC64Ports(!swapped);
          }
        },
        { type: "separator" },
        {
          id: "c64_joy_bindings",
          label: t("menu.joystick.configureBindings"),
          click: async () => {
            await getEmuApi().displayDialog(JOYSTICK_BINDINGS_DIALOG);
          }
        }
      ]
    },
    { type: "separator" }
  ];
};

/** Swaps the control ports in the running machine and saves the choice in its configuration */
async function swapC64Ports(swap: boolean): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (!emulatorState?.machineId) return;
  const config = { ...(emulatorState.config ?? getModelConfig(emulatorState.machineId, emulatorState.modelId) ?? {}) };
  if (swap) config[MC_C64_SWAP_PORTS] = true;
  else delete config[MC_C64_SWAP_PORTS];
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `swapPorts:${swap ? 1 : 0}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent(swap ? "Control ports swapped: left joystick on port 1" : "Control ports: left joystick on port 2");
}
