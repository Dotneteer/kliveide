import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { MC_TEC1_CLOCK, MI_TEC1 } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { SETTING_EMU_TEC1_LATCH_VIEW } from "@common/settings/setting-const";
import { t } from "@common/i18n/i18n";
import { TEC1_CLOCK_1F, TEC1_CLOCK_CRYSTAL, TEC1_RC_CLOCKS } from "@emu/machines/tec1/tec1MachineInfo";
import { createBooleanSettingsMenu } from "@main/menus/menu-utils";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction } from "@state/actions";

/**
 * The TEC-1's hardware items (`dev/plans/TEC1_PLAN.md` D5, §3.2, §3.7): the clock, the front panel's latch view
 * and the I/O Log document. RESET is on the front panel, and the IDE's Reset presses it too.
 */
export const tec1HardwareRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const modelId = model?.modelId ?? mainStore.getState()?.emulatorState?.modelId;
  return [
    { type: "separator" },
    clockMenu(Number(effective?.[MC_TEC1_CLOCK]) || TEC1_CLOCK_CRYSTAL, modelId),
    createBooleanSettingsMenu(SETTING_EMU_TEC1_LATCH_VIEW, { label: t("menu.tec1.latchView") }) as any,
    { type: "separator" },
    {
      id: "tec1_io_log",
      label: t("menu.tec1.ioLog"),
      click: async () => {
        await getIdeApi().executeCommand("show-io-log");
      }
    }
  ];
};

/** The clocks a model offers: the speed control's steps and the crystal module; the TEC-1F also its 4 MHz (Q3) */
export function tec1ClockChoices(modelId: string | undefined): number[] {
  return [...TEC1_RC_CLOCKS, TEC1_CLOCK_CRYSTAL, ...(modelId === "tec1f" ? [TEC1_CLOCK_1F] : [])];
}

function clockLabel(hz: number): string {
  if (hz === TEC1_CLOCK_CRYSTAL) return t("menu.tec1.clock.crystal", { mhz: (hz / 1_000_000).toFixed(2) });
  if (hz === TEC1_CLOCK_1F) return t("menu.tec1.clock.fast", { mhz: String(hz / 1_000_000) });
  return t("menu.tec1.clock.rc", { khz: String(hz / 1000) });
}

function clockMenu(current: number, modelId: string | undefined): MachineMenuItem {
  return {
    id: "tec1_clock",
    label: t("menu.tec1.clock"),
    submenu: tec1ClockChoices(modelId).map((hz) => ({
      id: `tec1_clock_${hz}`,
      label: clockLabel(hz),
      type: "radio" as const,
      checked: current === hz,
      click: async () => {
        await setTec1Clock(hz);
      }
    }))
  };
}

/** Sets the clock live (at the next frame boundary) and saves it with the machine's configuration */
export async function setTec1Clock(hz: number): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_TEC1) return;
  const config = { ...(emulatorState.config ?? getModelConfig(MI_TEC1, emulatorState.modelId) ?? {}) };
  config[MC_TEC1_CLOCK] = hz;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `clock:${hz}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(`Clock: ${hz} Hz`);
}
