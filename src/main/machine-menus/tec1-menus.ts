import path from "path";
import { app, dialog } from "electron";
import { promises as fs } from "fs";

import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import {
  MC_TEC1_CLOCK,
  MC_TEC1_EXP_RAM,
  MC_TEC1_JMON_FILE,
  MC_TEC1_MON_SELECT,
  MC_TEC1_MONITOR,
  MC_TEC1_UTIL_FILE,
  MI_TEC1
} from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { TEC1_MONITORS, tec1MonitorFor, type Tec1MonitorId } from "@common/tec1/monitors";
import { SETTING_EMU_TEC1_LATCH_VIEW } from "@common/settings/setting-const";
import { t } from "@common/i18n/i18n";
import { TEC1_CLOCK_1F, TEC1_CLOCK_CRYSTAL, TEC1_RC_CLOCKS } from "@emu/machines/tec1/tec1MachineInfo";
import { createBooleanSettingsMenu } from "@main/menus/menu-utils";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction } from "@state/actions";

/**
 * The TEC-1's hardware items (`dev/plans/TEC1_PLAN.md` D2, D5, D6, §3.2, §3.5, §3.7): the monitor (with the 2732's
 * MON SELECT switch, and the user's JMON and utilities ROM files), the expansion RAM, the clock, the front panel's
 * latch view and the I/O Log document. RESET is on the front panel, and the IDE's Reset presses it too.
 */
export const tec1HardwareRenderer: MachineMenuRenderer = (windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const modelId = model?.modelId ?? mainStore.getState()?.emulatorState?.modelId;
  const monitor = tec1MonitorFor(modelId ?? "tec1", effective?.[MC_TEC1_MONITOR] as string | undefined);
  const twoK = monitor.socket !== "8k";
  const emuWindow = windowInfo?.emuWindow;
  return [
    { type: "separator" },
    monitorMenu(modelId, monitor.id, !!effective?.[MC_TEC1_JMON_FILE], emuWindow),
    ...(monitor.id === "mon1b2"
      ? [
          {
            id: "tec1_mon_select",
            label: t("menu.tec1.monSelect"),
            type: "checkbox" as const,
            checked: effective?.[MC_TEC1_MON_SELECT] !== false,
            click: async () => {
              await setTec1MonSelect(effective?.[MC_TEC1_MON_SELECT] === false);
            }
          }
        ]
      : []),
    {
      id: "tec1_load_jmon",
      label: t("menu.tec1.loadJmon"),
      enabled: twoK,
      click: async () => {
        const file = await chooseTec1Rom(emuWindow);
        if (file) await setTec1Config({ [MC_TEC1_JMON_FILE]: file, [MC_TEC1_MONITOR]: "jmon" }, `JMON ROM: ${file}`);
      }
    },
    {
      id: "tec1_load_utilities",
      label: t("menu.tec1.loadUtilities"),
      enabled: twoK,
      click: async () => {
        const file = await chooseTec1Rom(emuWindow);
        if (file) await setTec1Config({ [MC_TEC1_UTIL_FILE]: file }, `Utilities ROM: ${file}`);
      }
    },
    ...(effective?.[MC_TEC1_UTIL_FILE] && twoK
      ? [
          {
            id: "tec1_remove_utilities",
            label: t("menu.tec1.removeUtilities"),
            click: async () => {
              await setTec1Config({ [MC_TEC1_UTIL_FILE]: undefined }, "Utilities ROM removed");
            }
          }
        ]
      : []),
    {
      id: "tec1_expansion_ram",
      label: t("menu.tec1.expansionRam"),
      type: "checkbox",
      enabled: twoK,
      checked: twoK && !!effective?.[MC_TEC1_EXP_RAM],
      click: async () => {
        const on = !effective?.[MC_TEC1_EXP_RAM];
        await setTec1Config({ [MC_TEC1_EXP_RAM]: on || undefined }, `Expansion RAM: ${on ? "on" : "off"}`);
      }
    },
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

/** The monitors a model's socket takes, in the menu's order */
export function tec1MonitorChoices(modelId: string | undefined): Tec1MonitorId[] {
  return TEC1_MONITORS.filter((m) => m.models.includes(modelId ?? "tec1")).map((m) => m.id);
}

/** Each monitor's menu label (named one by one, so the key check sees them) */
const MONITOR_LABEL: Record<Tec1MonitorId, () => string> = {
  mon1: () => t("menu.tec1.monitor.mon1"),
  mon1a: () => t("menu.tec1.monitor.mon1a"),
  mon1b: () => t("menu.tec1.monitor.mon1b"),
  mon2: () => t("menu.tec1.monitor.mon2"),
  mon1b2: () => t("menu.tec1.monitor.mon1b2"),
  scm18: () => t("menu.tec1.monitor.scm18"),
  jmon: () => t("menu.tec1.monitor.jmon")
};

function monitorMenu(
  modelId: string | undefined,
  current: Tec1MonitorId,
  hasJmon: boolean,
  emuWindow: Electron.BrowserWindow | undefined
): MachineMenuItem {
  return {
    id: "tec1_monitor",
    label: t("menu.tec1.monitor"),
    submenu: tec1MonitorChoices(modelId).map((id) => ({
      id: `tec1_monitor_${id}`,
      label: MONITOR_LABEL[id](),
      type: "radio" as const,
      checked: current === id,
      click: async () => {
        if (id === current) return;
        // --- JMON is the user's file (D2): without one, choosing JMON asks for it
        if (id === "jmon" && !hasJmon) {
          const file = await chooseTec1Rom(emuWindow);
          if (file) await setTec1Config({ [MC_TEC1_JMON_FILE]: file, [MC_TEC1_MONITOR]: "jmon" }, `JMON ROM: ${file}`);
          return;
        }
        await setTec1Config({ [MC_TEC1_MONITOR]: id }, `Monitor: ${id}`);
      }
    }))
  };
}

/** The sizes a user's TEC-1 ROM file may have: a 2716, or a 2732 whose lower half is used */
export function isTec1RomSize(size: number): boolean {
  return size === 0x800 || size === 0x1000;
}

/** Asks for a user's ROM file (JMON or the utilities); undefined when cancelled or the file is not a TEC-1 ROM */
async function chooseTec1Rom(emuWindow: Electron.BrowserWindow | undefined): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: t("messages.rom.select"),
    defaultPath: app.getPath("home"),
    filters: [
      { name: t("common.filter.romFiles"), extensions: ["bin", "rom"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  };
  const result = emuWindow ? await dialog.showOpenDialog(emuWindow, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length < 1) return undefined;
  const file = result.filePaths[0];
  const size = (await fs.stat(file)).size;
  if (!isTec1RomSize(size)) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.tec1.romSizeTitle"),
      message: t("messages.tec1.romSize", { file: path.basename(file), size: String(size) })
    });
    return undefined;
  }
  return file;
}

/** Sets configuration keys (undefined removes one) and restarts the machine with them, as a new ROM needs */
export async function setTec1Config(changes: Record<string, unknown>, event: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_TEC1) return;
  const config = { ...(emulatorState.config ?? getModelConfig(MI_TEC1, emulatorState.modelId) ?? {}) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete config[key];
    else config[key] = value;
  }
  await setMachineType(MI_TEC1, emulatorState.modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}

/** Flips the 2732's MON SELECT switch; as on the board, it takes effect at the next RESET (TE14 p9) */
export async function setTec1MonSelect(high: boolean): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_TEC1) return;
  const config = { ...(emulatorState.config ?? getModelConfig(MI_TEC1, emulatorState.modelId) ?? {}) };
  if (high) delete config[MC_TEC1_MON_SELECT];
  else config[MC_TEC1_MON_SELECT] = false;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", `monSelect:${high ? 1 : 0}`);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent(`MON SELECT: ${high ? "MON-1B" : "MON-2"} (at the next RESET)`);
}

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
