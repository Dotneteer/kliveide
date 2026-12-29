import type { MachineMenuRenderer } from "@common/machines/info-types";

import { MC_VIC20_PORT_DEVICE, MC_VIC20_RAM } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { JOYSTICK_BINDINGS_DIALOG } from "@common/messaging/dialog-ids";
import { VIC20_PORT_DEVICES, vic20PortDevice } from "@emu/machines/commodore/vic20/vic20PortDevices";
import { VIC20_RAM_PRESETS, vic20RamBlocks } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { incMenuVersionAction } from "@state/actions";

import { joystickSourceMenu, setConfigLive } from "./cbm-input-items";

const PRESET_LABELS = {
  none: "menu.vic20.ram.none",
  "3k": "menu.vic20.ram.3k",
  "8k": "menu.vic20.ram.8k",
  "16k": "menu.vic20.ram.16k",
  "24k": "menu.vic20.ram.24k",
  all: "menu.vic20.ram.all"
} as const;

/**
 * Machine › RAM Expansion (`dev/plans/commodore/VIC20.md`, D-9.2): the memory in the expansion port, one of the presets.
 * BASIC's start and the screen's place follow it, so a change restarts the machine with the new configuration. A
 * configuration with another combination of blocks (a project's) runs, with no preset checked.
 */
export const vic20RamMenuRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const fitted = vic20RamBlocks(effective?.[MC_VIC20_RAM]);
  return [
    {
      id: "vic20_ram",
      label: t("menu.vic20.ram"),
      submenu: VIC20_RAM_PRESETS.map(({ id, blocks }) => ({
        id: `vic20_ram_${id}`,
        label: t(PRESET_LABELS[id]),
        type: "radio" as const,
        checked: fitted === blocks,
        click: async () => {
          if (fitted !== blocks) await setVic20Ram(blocks, id);
        }
      }))
    }
  ];
};

/** Fits the RAM blocks (none: the default, not stored) and restarts the machine */
async function setVic20Ram(blocks: number, id: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  const modelId = emulatorState?.modelId;
  if (!machineId) return;
  const config = { ...(emulatorState?.config ?? getModelConfig(machineId, modelId) ?? {}) };
  if (blocks) config[MC_VIC20_RAM] = blocks;
  else delete config[MC_VIC20_RAM];
  await setMachineType(machineId, modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English (D9)
  await logEmuEvent(`RAM expansion: ${id}`);
}

const DEVICE_LABELS = {
  joystick: "menu.c64.device.joystick",
  paddles: "menu.c64.device.paddles",
  lightpen: "menu.vic20.device.lightPen",
  none: "menu.c64.device.none"
} as const;

/**
 * Machine › Input › Control Port (`dev/plans/commodore/VIC20.md`, step 9g): what is plugged into the VIC-20's one port, live
 * and saved with the configuration, and what plays its joystick: the host's left one. The captured mouse turns the
 * paddles; the light pen is where the host's pointer is on the screen.
 */
export const vic20InputMenuRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const current = vic20PortDevice(effective?.[MC_VIC20_PORT_DEVICE]);
  return [
    {
      id: "vic20_control_port",
      label: t("menu.vic20.controlPort"),
      submenu: [
        ...VIC20_PORT_DEVICES.map((device) => ({
          id: `vic20_port_device_${device}`,
          label: t(DEVICE_LABELS[device]),
          type: "radio" as const,
          checked: current === device,
          click: async () => {
            await setConfigLive(MC_VIC20_PORT_DEVICE, device === "joystick" ? undefined : device, `portDevice:${device}`,
              `Control port: ${device === "lightpen" ? "light pen" : device}`);
          }
        })),
        { type: "separator" },
        joystickSourceMenu("vic20", "left", t("menu.vic20.joystickDrivenBy")),
        {
          id: "vic20_joy_bindings",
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
