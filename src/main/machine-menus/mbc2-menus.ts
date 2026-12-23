import { app, type BrowserWindow, dialog, shell } from "electron";
import path from "node:path";
import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import {
  MC_MBC2_AUTOEXEC,
  MC_MBC2_BACKSPACE,
  MC_MBC2_BAUD,
  MC_MBC2_BOOT,
  MC_MBC2_CLOCK,
  MC_MBC2_DISK_SET,
  MC_MBC2_FLOW,
  MC_MBC2_GPIO,
  MC_MBC2_PRINTER,
  MC_MBC2_RTC,
  MC_MBC2_RUN,
  MC_MBC2_SD_PROTECT,
  MC_MBC2_TERMINAL,
  MC_MBC2_TERMINAL_COLOR,
  MI_MBC2
} from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { diskSetOf, MBC2_BOOT_MODES, MBC2_DISK_SET_NAMES, type Mbc2BootMode } from "@common/mbc2/bootModes";
import {
  MBC2_BAUD_RATES,
  MBC2_CLOCK_HIGH,
  MBC2_CLOCK_LOW,
  MBC2_DEFAULT_BAUD,
  type Mbc2Terminal,
  type Mbc2TerminalColor
} from "@emu/machines/mbc2/mbc2MachineInfo";
import { MEDIA_MBC2_SD_FOLDER } from "@common/structs/project-const";
import { mainStore } from "@main/main-store";
import { Mbc2CardFolder } from "@main/mbc2-card";
import { appendMbc2Printed, mbc2PrinterPath } from "@main/mbc2-printer";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { appSettings, saveAppSettings } from "@main/settings-utils";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction, setMediaAction } from "@state/actions";

/**
 * The Z80-MBC2's hardware items (`dev/plans/Z80_MBC2_PLAN.md` §6): the boot, the clock, the terminal, the serial line and
 * the modules. The boot mode, the clock and the line speed are what IOS keeps in its EEPROM, so they take effect at the
 * next RESET; its own menu on the terminal changes them too (`MachineController.saveConfigChanges`). The SD card is a
 * host folder.
 */
export const mbc2HardwareRenderer: MachineMenuRenderer = (windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const clock = Number(effective?.[MC_MBC2_CLOCK]) === MBC2_CLOCK_HIGH ? MBC2_CLOCK_HIGH : MBC2_CLOCK_LOW;
  const baud = Number(effective?.[MC_MBC2_BAUD]) || MBC2_DEFAULT_BAUD;
  return [
    { type: "separator" },
    cardMenu(windowInfo?.emuWindow, effective?.[MC_MBC2_SD_PROTECT] === true),
    bootMenu(
      effective?.[MC_MBC2_BOOT] as Mbc2BootMode | undefined,
      diskSetOf(effective?.[MC_MBC2_DISK_SET]),
      !!effective?.[MC_MBC2_AUTOEXEC]
    ),
    runMenu(effective?.[MC_MBC2_RUN] === "cpm"),
    {
      id: "mbc2_clock",
      label: t("menu.mbc2.clock"),
      submenu: [MBC2_CLOCK_LOW, MBC2_CLOCK_HIGH].map((hz) => ({
        id: `mbc2_clock_${hz}`,
        label: t("menu.mbc2.clock.speed", { mhz: String(hz / 1_000_000) }),
        type: "radio" as const,
        checked: clock === hz,
        click: async () => {
          await setMbc2Live(MC_MBC2_CLOCK, hz, `clock:${hz}`, `Clock: ${hz} Hz from the next RESET`);
        }
      }))
    },
    terminalMenu(
      effective?.[MC_MBC2_TERMINAL] === "uterm" ? "uterm" : "vt100",
      (effective?.[MC_MBC2_TERMINAL_COLOR] as Mbc2TerminalColor | undefined) ?? "green",
      effective?.[MC_MBC2_BACKSPACE] === "del"
    ),
    {
      id: "mbc2_serial",
      label: t("menu.mbc2.serial"),
      submenu: [
        {
          id: "mbc2_serial_terminal",
          label: t("menu.mbc2.serialTerminal"),
          click: async () => {
            await getIdeApi().executeCommand("show-serial-terminal");
          }
        },
        { type: "separator" },
        flowItem(effective?.[MC_MBC2_FLOW] === "none"),
        { type: "separator" },
        { id: "mbc2_baud_title", label: t("menu.mbc2.baudTitle"), enabled: false },
        ...MBC2_BAUD_RATES.map((rate) => ({
          id: `mbc2_baud_${rate}`,
          label: t("menu.mbc2.baud", { baud: rate }),
          type: "radio" as const,
          checked: baud === rate,
          click: async () => {
            await setMbc2Live(MC_MBC2_BAUD, rate, `baud:${rate}`, `Serial: ${rate} baud from the next RESET`);
          }
        }))
      ]
    },
    modulesMenu(effective?.[MC_MBC2_RTC] !== false, effective?.[MC_MBC2_GPIO] === true, effective?.[MC_MBC2_PRINTER] === true)
  ];
};

/** The project's page, where its SD card image is */
const MBC2_PROJECT_PAGE = "https://github.com/SuperFabius/Z80-MBC2";
/** The folder dialog starts beside the card chosen last (`appSettings.folders`) */
const MBC2_CARD_FOLDER = "mbc2CardFolder";

function cardFolder(): string | undefined {
  return (mainStore.getState()?.media?.[MEDIA_MBC2_SD_FOLDER] as string | undefined) || undefined;
}

/** The card as the emulator process asks for it (`MainApi.mbc2Card...`) */
export function currentMbc2Card(): Mbc2CardFolder {
  return new Mbc2CardFolder(cardFolder(), currentConfig()?.[MC_MBC2_SD_PROTECT] === true);
}

async function setCardFolder(folder: string | undefined): Promise<void> {
  mainStore.dispatch(setMediaAction(MEDIA_MBC2_SD_FOLDER, folder));
  // --- A running board loses the old card's open file, so nothing it writes goes to the new one
  await getEmuApi().issueMachineCommand("custom", "card");
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  saveAppSettings();
  await logEmuEvent(folder ? `SD card: ${folder}` : "SD card ejected");
}

function cardMenu(emuWindow: BrowserWindow | undefined, writeProtected: boolean): MachineMenuItem {
  const folder = cardFolder();
  return {
    id: "mbc2_card",
    label: t("menu.mbc2.card"),
    submenu: [
      // --- A folder's name is no text of Klive's
      { id: "mbc2_card_now", label: folder ? path.basename(folder) : t("menu.mbc2.card.none"), enabled: false },
      { type: "separator" },
      {
        id: "mbc2_card_select",
        label: t("menu.mbc2.card.select"),
        click: async () => {
          const result = await dialog.showOpenDialog(emuWindow!, {
            title: t("messages.mbc2.selectCard"),
            defaultPath: folder ?? appSettings?.folders?.[MBC2_CARD_FOLDER] ?? app.getPath("home"),
            properties: ["openDirectory"]
          });
          if (result.canceled || result.filePaths.length < 1) return;
          appSettings.folders ??= {};
          appSettings.folders[MBC2_CARD_FOLDER] = result.filePaths[0];
          await setCardFolder(result.filePaths[0]);
        }
      },
      {
        id: "mbc2_card_open",
        label: t("menu.mbc2.card.open"),
        enabled: !!folder,
        click: async () => {
          await shell.openPath(folder!);
        }
      },
      {
        id: "mbc2_card_eject",
        label: t("menu.mbc2.card.eject"),
        enabled: !!folder,
        click: async () => {
          await setCardFolder(undefined);
        }
      },
      {
        id: "mbc2_card_protect",
        label: t("menu.mbc2.card.protect"),
        type: "checkbox",
        checked: writeProtected,
        click: async () => {
          await setMbc2Live(
            MC_MBC2_SD_PROTECT,
            !writeProtected,
            `protect:${writeProtected ? 0 : 1}`,
            `SD card write protection: ${writeProtected ? "off" : "on"}`
          );
        }
      },
      { type: "separator" },
      {
        id: "mbc2_card_page",
        label: t("menu.mbc2.card.page"),
        click: async () => {
          await shell.openExternal(MBC2_PROJECT_PAGE);
        }
      }
    ]
  };
}

const BOOT_LABEL: Record<Mbc2BootMode, () => string> = {
  basic: () => t("menu.mbc2.boot.basic"),
  forth: () => t("menu.mbc2.boot.forth"),
  os: () => t("menu.mbc2.boot.os"),
  autoboot: () => t("menu.mbc2.boot.autoboot"),
  iload: () => t("menu.mbc2.boot.iload")
};

function bootMenu(current: Mbc2BootMode | undefined, diskSet: number, autoExec: boolean): MachineMenuItem {
  return {
    id: "mbc2_boot",
    label: t("menu.mbc2.boot"),
    submenu: [
      {
        id: "mbc2_boot_menu",
        label: t("menu.mbc2.boot.menu"),
        click: async () => {
          await getEmuApi().issueMachineCommand("custom", "bootmenu");
        }
      },
      { type: "separator" },
      ...MBC2_BOOT_MODES.map((mode) => ({
        id: `mbc2_boot_${mode}`,
        label: BOOT_LABEL[mode](),
        type: "radio" as const,
        checked: current === mode,
        click: async () => {
          await setMbc2Live(MC_MBC2_BOOT, mode, `boot:${mode}`, `Boot mode: ${mode} from the next RESET`);
        }
      })),
      { type: "separator" },
      { id: "mbc2_disk_set_title", label: t("menu.mbc2.diskSetTitle"), enabled: false },
      ...MBC2_DISK_SET_NAMES.map((name, set) => ({
        id: `mbc2_disk_set_${set}`,
        label: t("menu.mbc2.diskSet", { number: String(set), name }),
        type: "radio" as const,
        checked: diskSet === set,
        click: async () => {
          await setMbc2Live(MC_MBC2_DISK_SET, set, `diskset:${set}`, `Disk Set ${set} from the next RESET`);
        }
      })),
      { type: "separator" },
      {
        id: "mbc2_autoexec",
        label: t("menu.mbc2.autoExec"),
        type: "checkbox",
        checked: autoExec,
        click: async () => {
          await setMbc2Live(MC_MBC2_AUTOEXEC, !autoExec, `autoexec:${autoExec ? 0 : 1}`, `Autoexec: ${autoExec ? "off" : "on"}`);
        }
      }
    ]
  };
}

/** Where Run starts the user's program (plan §3.6); the next Run reads it */
function runMenu(underCpm: boolean): MachineMenuItem {
  const item = (id: string, label: string, cpm: boolean): MachineMenuItem => ({
    id,
    label,
    type: "radio",
    checked: underCpm === cpm,
    click: async () => {
      const value = cpm ? "cpm" : "bare";
      await setMbc2Live(MC_MBC2_RUN, value, `run:${value}`, `Programs run ${cpm ? "under CP/M 2.2" : "on the bare board"}`);
    }
  });
  return {
    id: "mbc2_run",
    label: t("menu.mbc2.run"),
    submenu: [
      item("mbc2_run_bare", t("menu.mbc2.run.bare"), false),
      item("mbc2_run_cpm", t("menu.mbc2.run.cpm"), true)
    ]
  };
}

/** A module goes in or out with the power off: the machine restarts. The printer adapter sits on the port expander */
function modulesMenu(rtc: boolean, gpio: boolean, printer: boolean): MachineMenuItem {
  return {
    id: "mbc2_modules",
    label: t("menu.mbc2.options"),
    submenu: [
      {
        id: "mbc2_module_rtc",
        label: t("menu.mbc2.options.rtc"),
        type: "checkbox",
        checked: rtc,
        click: async () => {
          await setMbc2Config({ [MC_MBC2_RTC]: !rtc }, `Clock module: ${rtc ? "out" : "in"}`);
        }
      },
      {
        id: "mbc2_module_gpio",
        label: t("menu.mbc2.options.gpio"),
        type: "checkbox",
        checked: gpio,
        click: async () => {
          await setMbc2Config(
            { [MC_MBC2_GPIO]: !gpio, ...(gpio ? { [MC_MBC2_PRINTER]: false } : {}) },
            `Port expander: ${gpio ? "out" : "in"}`
          );
        }
      },
      {
        id: "mbc2_module_printer",
        label: t("menu.mbc2.options.printer"),
        type: "checkbox",
        checked: gpio && printer,
        click: async () => {
          const fitted = gpio && printer;
          await setMbc2Config(
            { [MC_MBC2_PRINTER]: !fitted, ...(fitted ? {} : { [MC_MBC2_GPIO]: true }) },
            `Printer adapter: ${fitted ? "out" : "in"}`
          );
        }
      },
      { type: "separator" },
      {
        id: "mbc2_printer_open",
        label: t("menu.mbc2.options.printed"),
        enabled: gpio && printer,
        click: async () => {
          // --- Nothing printed yet is an empty sheet
          appendMbc2Printed(new Uint8Array(0));
          await shell.openPath(mbc2PrinterPath());
        }
      }
    ]
  };
}

/** The labels, named one by one, so the key check sees them */
const TERMINAL_LABEL: Record<Mbc2Terminal, () => string> = {
  vt100: () => t("menu.mbc2.terminal.vt100"),
  uterm: () => t("menu.mbc2.terminal.uterm")
};
const COLOR_LABEL: Record<Mbc2TerminalColor, () => string> = {
  green: () => t("menu.mbc2.terminal.green"),
  amber: () => t("menu.mbc2.terminal.amber"),
  white: () => t("menu.mbc2.terminal.white")
};

function terminalMenu(current: Mbc2Terminal, color: Mbc2TerminalColor, backspaceDeletes: boolean): MachineMenuItem {
  return {
    id: "mbc2_terminal",
    label: t("menu.mbc2.terminal"),
    submenu: [
      ...(["vt100", "uterm"] as const).map((id) => ({
        id: `mbc2_terminal_${id}`,
        label: TERMINAL_LABEL[id](),
        type: "radio" as const,
        checked: current === id,
        // --- Another size is another picture: the machine restarts with it
        click: async () => {
          if (id !== current) await setMbc2Config({ [MC_MBC2_TERMINAL]: id }, `Terminal: ${id}`);
        }
      })),
      { type: "separator" },
      ...(["green", "amber", "white"] as const).map((id) => ({
        id: `mbc2_terminal_${id}`,
        label: COLOR_LABEL[id](),
        type: "radio" as const,
        checked: color === id,
        click: async () => {
          await setMbc2Live(MC_MBC2_TERMINAL_COLOR, id, `color:${id}`, `Terminal: ${id}`);
        }
      })),
      { type: "separator" },
      {
        id: "mbc2_terminal_backspace",
        label: t("menu.mbc2.terminal.backspaceDel"),
        type: "checkbox",
        checked: backspaceDeletes,
        click: async () => {
          const next = backspaceDeletes ? "bs" : "del";
          await setMbc2Live(MC_MBC2_BACKSPACE, next, `backspace:${next}`, `Backspace sends ${next.toUpperCase()}`);
        }
      }
    ]
  };
}

function flowItem(none: boolean): MachineMenuItem {
  return {
    id: "mbc2_flow",
    label: t("menu.mbc2.flowNone"),
    type: "checkbox",
    checked: none,
    click: async () => {
      const next = none ? "paced" : "none";
      await setMbc2Live(MC_MBC2_FLOW, next, `flow:${next}`, `Serial flow control: ${next}`);
    }
  };
}

/** The board's configuration now, or the model's */
function currentConfig(): Record<string, unknown> | undefined {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_MBC2) return undefined;
  return { ...(emulatorState.config ?? getModelConfig(MI_MBC2, emulatorState.modelId) ?? {}) };
}

/** Sets configuration keys and restarts the machine with them */
export async function setMbc2Config(changes: Record<string, unknown>, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  Object.assign(config, changes);
  await setMachineType(MI_MBC2, mainStore.getState()?.emulatorState?.modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}

/** Sets one key, tells the running machine (`Mbc2WasmV2Machine.executeCustomCommand`) and saves it */
export async function setMbc2Live(key: string, value: unknown, command: string, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  config[key] = value;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", command);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}
