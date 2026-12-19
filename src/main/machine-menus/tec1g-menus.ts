import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { MC_TEC1G_SERIAL_BAUD, MI_TEC1G } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { SERIAL_BAUD_RATES, SERIAL_DEFAULT_BAUD } from "@common/serial/serialTypes";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction } from "@state/actions";

/**
 * The TEC-1G's hardware items (`dev/plans/TEC1G_PLAN.md` §5.6): the serial line (D14) and the I/O Log document.
 * Milestone (f) adds the clock, the ROM chips and switches, the jumpers and switches and the expansion socket.
 */
export const tec1gHardwareRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const baud = Number(effective?.[MC_TEC1G_SERIAL_BAUD]) || SERIAL_DEFAULT_BAUD;
  return [{ type: "separator" }, serialMenu(baud), { type: "separator" }, ioLogItem()];
};

function serialMenu(current: number): MachineMenuItem {
  return {
    id: "tec1g_serial",
    label: t("menu.tec1g.serial"),
    submenu: [
      {
        id: "tec1g_serial_terminal",
        label: t("menu.tec1g.serialTerminal"),
        click: async () => {
          await getIdeApi().executeCommand("show-serial-terminal");
        }
      },
      { type: "separator" },
      ...SERIAL_BAUD_RATES.map((baud) => ({
        id: `tec1g_serial_baud_${baud}`,
        label: t("menu.tec1g.serialBaud", { baud }),
        type: "radio" as const,
        checked: current === baud,
        click: async () => {
          await setTec1gSerialBaud(baud);
        }
      }))
    ]
  };
}

function ioLogItem(): MachineMenuItem {
  return {
    id: "tec1g_io_log",
    label: t("menu.tec1.ioLog"),
    click: async () => {
      await getIdeApi().executeCommand("show-io-log");
    }
  };
}

/** Sets the serial line's baud live and saves it with the machine's configuration */
export async function setTec1gSerialBaud(baud: number): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_TEC1G) return;
  const config = { ...(emulatorState.config ?? getModelConfig(MI_TEC1G, emulatorState.modelId) ?? {}) };
  config[MC_TEC1G_SERIAL_BAUD] = baud;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `baud:${baud}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(`Serial: ${baud} baud`);
}
