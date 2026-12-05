import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import {
  MI_C64,
  MC_C64_PAL_BLEND,
  MC_C64_PORT1_DEVICE,
  MC_C64_PORT2_DEVICE,
  MC_C64_SID_FILTER,
  MC_C64_SID_FILTER_BIAS,
  MC_C64_SWAP_PORTS
} from "@common/machines/constants";
import { c64SidFilterBias, C64_SID_FILTER_BIASES, c64SidFilterLinear } from "@emu/machines/commodore/c64/c64SidSettings";
import { C64_PORT_DEVICES, c64PortDevice, type C64PortDevice } from "@emu/machines/commodore/c64/c64PortDevices";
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
 * The palette stage's PAL delay line (`MC_C64_PAL_BLEND`, `dev/plans/commodore/C64.md` §4), which averages each pixel's
 * colour with the line above it as a PAL television does: a row on the Machine page of Settings (`c64PalBlend`).
 * Switching it restarts the machine with the new configuration, as the Enterprise's palette switch does.
 */
export async function setC64PalBlend(on: boolean): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_C64 || (emulatorState.config?.[MC_C64_PAL_BLEND] === true) === on) return;
  await setC64Config(MC_C64_PAL_BLEND, on ? true : undefined, on ? "PAL delay line on" : "PAL delay line off");
}

/**
 * The C64's sound choices, after the levels in Machine › Sound: the SID's filter. It was in a "Commodore 64" submenu
 * with the PAL delay line until the Machine menu outgrew its thirteen items (IDE_INTEGRATION.md step 7q).
 */
export const c64SoundRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  return [{ type: "separator" }, sidFilterMenu(effective)];
};

/**
 * The SID's filter (`dev/plans/commodore/SID_STAGE_B.md` B4): the 6581's non-linear model or stage A's linear
 * filter, and the 6581 curve's bias in five steps; both live, without a restart, saved with the configuration.
 */
function sidFilterMenu(config: Record<string, unknown> | undefined): MachineMenuItem {
  const linear = c64SidFilterLinear(config?.[MC_C64_SID_FILTER]);
  const bias = c64SidFilterBias(config?.[MC_C64_SID_FILTER_BIAS]);
  return {
    id: "c64_sid_filter",
    label: t("menu.c64.sidFilter"),
    submenu: [
      ...([false, true] as const).map((isLinear) => ({
        id: `c64_sid_filter_${isLinear ? "linear" : "accurate"}`,
        label: t(isLinear ? "menu.c64.sidFilter.linear" : "menu.c64.sidFilter.accurate"),
        type: "radio" as const,
        checked: linear === isLinear,
        click: async () => {
          await setC64SidConfig(MC_C64_SID_FILTER, isLinear ? "linear" : undefined, `sidFilter:${isLinear ? "linear" : "accurate"}`,
            isLinear ? "SID filter: linear" : "SID filter: accurate");
        }
      })),
      { type: "separator" as const },
      {
        id: "c64_sid_filter_bias",
        label: t("menu.c64.sidFilterBias"),
        submenu: C64_SID_FILTER_BIASES.map((step) => ({
          id: `c64_sid_filter_bias_${step.value}`,
          label: t(step.label),
          type: "radio" as const,
          checked: bias === step.value,
          click: async () => {
            await setC64SidConfig(MC_C64_SID_FILTER_BIAS, step.value || undefined, `sidFilterBias:${step.value}`,
              `SID filter bias: ${step.value}`);
          }
        }))
      }
    ]
  };
}

/** Sets one SID configuration key (undefined: the default), applies it live and saves it */
async function setC64SidConfig(key: string, value: unknown, command: string, event: string): Promise<void> {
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
 * restart, and is saved with the machine's configuration. Each port also chooses its device: a joystick, paddles
 * or a 1351 mouse (both driven by the captured host mouse), or nothing.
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
        ...([1, 2] as const).map((port) => deviceMenu(port, effective)),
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

const PORT_DEVICE_KEYS = [MC_C64_PORT1_DEVICE, MC_C64_PORT2_DEVICE] as const;

/** The device menu of control port `port`: what is plugged in, applied live and saved */
function deviceMenu(port: 1 | 2, config: Record<string, unknown> | undefined): MachineMenuItem {
  const current = c64PortDevice(config?.[PORT_DEVICE_KEYS[port - 1]]);
  return {
    id: `c64_port${port}_device`,
    label: t("menu.c64.portDevice", { port }),
    submenu: C64_PORT_DEVICES.map((device) => ({
      id: `c64_port${port}_device_${device}`,
      label: t(DEVICE_LABELS[device]),
      type: "radio",
      checked: current === device,
      click: async () => {
        await plugC64Device(port, device);
      }
    }))
  };
}

const DEVICE_LABELS = {
  joystick: "menu.c64.device.joystick",
  paddles: "menu.c64.device.paddles",
  mouse: "menu.c64.device.mouse",
  none: "menu.c64.device.none"
} as const;

/** Plugs a device into a control port of the running machine and saves it in its configuration */
async function plugC64Device(port: 1 | 2, device: C64PortDevice): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (!emulatorState?.machineId) return;
  const config = { ...(emulatorState.config ?? getModelConfig(emulatorState.machineId, emulatorState.modelId) ?? {}) };
  if (device === "joystick") delete config[PORT_DEVICE_KEYS[port - 1]];
  else config[PORT_DEVICE_KEYS[port - 1]] = device;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `portDevice:${port}:${device}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English (D9)
  await logEmuEvent(`Control port ${port}: ${device === "mouse" ? "1351 mouse" : device}`);
}
