import path from "path";
import { app, dialog } from "electron";
import { promises as fs } from "fs";

import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import {
  MC_TEC1G_CART,
  MC_TEC1G_CLOCK,
  MC_TEC1G_CONFIG,
  MC_TEC1G_G_INPUT,
  MC_TEC1G_JOYSTICK,
  MC_TEC1G_MON3_FILE,
  MC_TEC1G_NMI,
  MC_TEC1G_ROM,
  MC_TEC1G_ROM_A14,
  MC_TEC1G_ROM_A15,
  MC_TEC1G_ROM_FILE,
  MC_TEC1G_SERIAL_BAUD,
  MC_TEC1G_SERIAL_LOOPBACK,
  MC_TEC1G_U9,
  MC_TEC1G_U9_FILE,
  MI_TEC1G
} from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { TEC1G_CARDS } from "@emu/machines/tec1g/cards/tec1gCards";
import { SERIAL_BAUD_RATES, SERIAL_DEFAULT_BAUD } from "@common/serial/serialTypes";
import { SETTING_EMU_TEC1_LATCH_VIEW } from "@common/settings/setting-const";
import { t } from "@common/i18n/i18n";
import {
  TEC1G_CLOCK_FAST,
  TEC1G_CONFIG_E,
  TEC1G_CONFIG_K,
  TEC1G_CONFIG_P,
  TEC1G_SLOW_CLOCKS,
  type Tec1gNmiSource,
  type Tec1gU9Content
} from "@emu/machines/tec1g/tec1gMachineInfo";
import {
  isTec1gChipSize,
  TEC1G_MON3_ROM,
  TEC1G_ROM_CHOICES,
  tec1gNeedsMon3,
  tec1gRomChoiceOf,
  type Tec1gRomChoiceId
} from "@emu/machines/tec1g/Tec1gRoms";
import { createBooleanSettingsMenu } from "@main/menus/menu-utils";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction, setMediaAction } from "@state/actions";
import { MEDIA_TEC1G_SD_CARD } from "@common/structs/project-const";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { appSettings, saveAppSettings } from "@main/settings-utils";
import { SD_CARD_FILE_FOLDER } from "./zx-next-menus";

/**
 * The TEC-1G's hardware items (`dev/plans/TEC1G_PLAN.md` §6, D2, D5, D9-D11, D14): the ROM chip (with the user's MON3
 * and ROM files), SW3/SW4 (from the next RESET), U9, the clock, JP1, the CONFIG switches, G.INPUT, the cartridge
 * line, the joystick, the serial line, the latch view and the I/O Log. The LCD's character ROM is A00, the one the
 * kit's sheet shows (Q8): no menu offers another.
 */
export const tec1gHardwareRenderer: MachineMenuRenderer = (windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const emuWindow = windowInfo?.emuWindow;
  const rom = tec1gRomChoiceOf(effective?.[MC_TEC1G_ROM] as string | undefined);
  const hasMon3 = !!effective?.[MC_TEC1G_MON3_FILE];
  const configBits = Number(effective?.[MC_TEC1G_CONFIG] ?? 0) & 0x07;
  const u9 = (effective?.[MC_TEC1G_U9] as Tec1gU9Content | undefined) ?? "empty";
  const nmi = (effective?.[MC_TEC1G_NMI] as Tec1gNmiSource | undefined) ?? "none";
  const clock = Number(effective?.[MC_TEC1G_CLOCK]) || TEC1G_CLOCK_FAST;
  const baud = Number(effective?.[MC_TEC1G_SERIAL_BAUD]) || SERIAL_DEFAULT_BAUD;
  return [
    { type: "separator" },
    romMenu(rom.id, hasMon3, emuWindow),
    {
      id: "tec1g_load_mon3",
      label: t("menu.tec1g.loadMon3"),
      click: async () => {
        const file = await chooseRom(emuWindow, (size) => size === TEC1G_MON3_ROM.size);
        if (file) await setTec1gConfig({ [MC_TEC1G_MON3_FILE]: file }, `MON3 ROM: ${file}`);
      }
    },
    {
      id: "tec1g_load_rom",
      label: t("menu.tec1g.loadRom"),
      click: async () => {
        const file = await chooseRom(emuWindow, isTec1gChipSize);
        if (file) await setTec1gConfig({ [MC_TEC1G_ROM_FILE]: file, [MC_TEC1G_ROM]: "file" }, `ROM chip: ${file}`);
      }
    },
    {
      id: "tec1g_rom_switches",
      label: t("menu.tec1g.romSwitches"),
      submenu: [
        switchItem("tec1g_rom_a14", t("menu.tec1g.romA14"), !!effective?.[MC_TEC1G_ROM_A14], "romA14", MC_TEC1G_ROM_A14),
        switchItem("tec1g_rom_a15", t("menu.tec1g.romA15"), !!effective?.[MC_TEC1G_ROM_A15], "romA15", MC_TEC1G_ROM_A15)
      ]
    },
    u9Menu(u9, emuWindow),
    { type: "separator" },
    clockMenu(clock),
    nmiMenu(nmi),
    {
      id: "tec1g_config",
      label: t("menu.tec1g.config"),
      submenu: [
        configItem("k", t("menu.tec1g.configK"), TEC1G_CONFIG_K, configBits),
        configItem("p", t("menu.tec1g.configP"), TEC1G_CONFIG_P, configBits),
        configItem("e", t("menu.tec1g.configE"), TEC1G_CONFIG_E, configBits)
      ]
    },
    switchItem("tec1g_g_input", t("menu.tec1g.gInput"), !!effective?.[MC_TEC1G_G_INPUT], "gInput", MC_TEC1G_G_INPUT),
    switchItem("tec1g_cart", t("menu.tec1g.cart"), !!effective?.[MC_TEC1G_CART], "cart", MC_TEC1G_CART),
    switchItem("tec1g_joystick", t("menu.tec1g.joystick"), !!effective?.[MC_TEC1G_JOYSTICK], "joystick", MC_TEC1G_JOYSTICK),
    serialMenu(baud, !!effective?.[MC_TEC1G_SERIAL_LOOPBACK]),
    {
      id: "tec1g_cards",
      label: t("menu.tec1g.cards"),
      submenu: [
        ...TEC1G_CARDS.map((card) => ({
          id: `tec1g_card_${card.id}`,
          label: t(card.labelKey as any),
          type: "checkbox" as const,
          checked: !!effective?.[card.configKey],
          // --- Fitting a card is done with the power off: the machine restarts
          click: async () => {
            await setTec1gConfig({ [card.configKey]: !effective?.[card.configKey] }, `Card ${card.id}`);
          }
        })),
        ...sdImageItems(emuWindow)
      ]
    },
    { type: "separator" },
    createBooleanSettingsMenu(SETTING_EMU_TEC1_LATCH_VIEW, { label: t("menu.tec1.latchView") }) as any,
    {
      id: "tec1g_io_log",
      label: t("menu.tec1.ioLog"),
      click: async () => {
        await getIdeApi().executeCommand("show-io-log");
      }
    }
  ];
};

/** Each ROM chip's menu label (named one by one, so the key check sees them) */
const ROM_LABEL: Record<Tec1gRomChoiceId, () => string> = {
  mon3diags: () => t("menu.tec1g.rom.mon3diags"),
  mon3diagsmon1b: () => t("menu.tec1g.rom.mon3diagsmon1b"),
  diags: () => t("menu.tec1g.rom.diags"),
  mon1b: () => t("menu.tec1g.rom.mon1b"),
  mon1: () => t("menu.tec1g.rom.mon1"),
  mon1a: () => t("menu.tec1g.rom.mon1a"),
  mon2: () => t("menu.tec1g.rom.mon2"),
  mon1b2: () => t("menu.tec1g.rom.mon1b2"),
  file: () => t("menu.tec1g.rom.file")
};

function romMenu(current: Tec1gRomChoiceId, hasMon3: boolean, emuWindow: Electron.BrowserWindow | undefined): MachineMenuItem {
  return {
    id: "tec1g_rom",
    label: t("menu.tec1g.rom"),
    submenu: TEC1G_ROM_CHOICES.map((choice) => ({
      id: `tec1g_rom_${choice.id}`,
      label: ROM_LABEL[choice.id](),
      type: "radio" as const,
      checked: current === choice.id,
      click: async () => {
        if (choice.id === current) return;
        // --- MON3 and a user's chip are the user's files (D2): without one, choosing it asks for it
        if (tec1gNeedsMon3(choice) && !hasMon3) {
          const file = await chooseRom(emuWindow, (size) => size === TEC1G_MON3_ROM.size);
          if (file) await setTec1gConfig({ [MC_TEC1G_MON3_FILE]: file, [MC_TEC1G_ROM]: choice.id }, `MON3 ROM: ${file}`);
          return;
        }
        if (choice.id === "file") {
          const file = await chooseRom(emuWindow, isTec1gChipSize);
          if (file) await setTec1gConfig({ [MC_TEC1G_ROM_FILE]: file, [MC_TEC1G_ROM]: "file" }, `ROM chip: ${file}`);
          return;
        }
        await setTec1gConfig({ [MC_TEC1G_ROM]: choice.id }, `ROM chip: ${choice.id}`);
      }
    }))
  };
}

const U9_LABEL: Record<Tec1gU9Content, () => string> = {
  empty: () => t("menu.tec1g.u9.empty"),
  ram: () => t("menu.tec1g.u9.ram"),
  rom: () => t("menu.tec1g.u9.rom")
};

function u9Menu(current: Tec1gU9Content, emuWindow: Electron.BrowserWindow | undefined): MachineMenuItem {
  return {
    id: "tec1g_u9",
    label: t("menu.tec1g.u9"),
    submenu: (["empty", "ram", "rom"] as const).map((id) => ({
      id: `tec1g_u9_${id}`,
      label: U9_LABEL[id](),
      type: "radio" as const,
      checked: current === id,
      click: async () => {
        if (id === "rom") {
          const file = await chooseRom(emuWindow, (size) => [0x800, 0x1000, 0x2000, 0x4000, 0x8000].includes(size));
          if (file) await setTec1gConfig({ [MC_TEC1G_U9]: "rom", [MC_TEC1G_U9_FILE]: file }, `U9: ROM ${file}`);
          return;
        }
        if (id !== current) await setTec1gConfig({ [MC_TEC1G_U9]: id === "empty" ? undefined : id }, `U9: ${id}`);
      }
    }))
  };
}

function clockLabel(hz: number): string {
  if (hz === TEC1G_CLOCK_FAST) return t("menu.tec1g.clock.fast", { mhz: String(hz / 1_000_000) });
  return t("menu.tec1g.clock.slow", { khz: String(hz / 1000) });
}

function clockMenu(current: number): MachineMenuItem {
  return {
    id: "tec1g_clock",
    label: t("menu.tec1.clock"),
    submenu: [TEC1G_CLOCK_FAST, ...TEC1G_SLOW_CLOCKS].map((hz) => ({
      id: `tec1g_clock_${hz}`,
      label: clockLabel(hz),
      type: "radio" as const,
      checked: current === hz,
      click: async () => {
        await setTec1gLive(MC_TEC1G_CLOCK, hz, `clock:${hz}`, `Clock: ${hz} Hz`);
      }
    }))
  };
}

const NMI_LABEL: Record<Tec1gNmiSource, () => string> = {
  keypad: () => t("menu.tec1g.nmi.keypad"),
  halt: () => t("menu.tec1g.nmi.halt"),
  none: () => t("menu.tec1g.nmi.none")
};

function nmiMenu(current: Tec1gNmiSource): MachineMenuItem {
  return {
    id: "tec1g_nmi",
    label: t("menu.tec1g.nmi"),
    submenu: (["keypad", "halt", "none"] as const).map((id) => ({
      id: `tec1g_nmi_${id}`,
      label: NMI_LABEL[id](),
      type: "radio" as const,
      checked: current === id,
      click: async () => {
        await setTec1gLive(MC_TEC1G_NMI, id, `nmi:${id}`, `JP1: ${id}`);
      }
    }))
  };
}

function configItem(id: string, label: string, bit: number, bits: number): MachineMenuItem {
  return {
    id: `tec1g_config_${id}`,
    label,
    type: "checkbox",
    checked: (bits & bit) !== 0,
    click: async () => {
      const next = bits ^ bit;
      await setTec1gLive(MC_TEC1G_CONFIG, next, `config:${next}`, `CONFIG: ${next}`);
    }
  };
}

/** An on/off setting the machine takes at once (`command:0|1`); SW3/SW4 take effect at the next RESET (D9) */
/**
 * The GPIO SD card's image (`MEDIA_TEC1G_SD_CARD`): a `.img`, `.hdf` or `.cim` the card reads its sectors from, through
 * the main process's sector API as card `SD_CARD_TEC1G`. Swapped only while the machine is stopped, as the DivMMC's.
 */
function sdImageItems(emuWindow: any): MachineMenuItem[] {
  const image = mainStore.getState().media?.[MEDIA_TEC1G_SD_CARD] as string | undefined;
  const machineState = mainStore.getState().emulatorState?.machineState;
  const stopped = machineState === MachineControllerState.Stopped || machineState === MachineControllerState.None;
  return [
    { type: "separator" },
    {
      id: "tec1g_sd_select",
      label: t("menu.tec1g.sdImage.select"),
      enabled: stopped,
      click: async () => {
        const result = await dialog.showOpenDialog(emuWindow, {
          title: t("messages.sdCard.select"),
          defaultPath: appSettings?.folders?.[SD_CARD_FILE_FOLDER] || (image ? path.dirname(image) : app.getPath("home")),
          filters: [
            { name: t("common.filter.sdCardImages"), extensions: ["img", "hdf", "cim"] },
            { name: t("common.filter.allFiles"), extensions: ["*"] }
          ],
          properties: ["openFile"]
        });
        if (result.canceled || result.filePaths.length < 1) return;
        const file = result.filePaths[0];
        mainStore.dispatch(setMediaAction(MEDIA_TEC1G_SD_CARD, file));
        appSettings.folders ??= {};
        appSettings.folders[SD_CARD_FILE_FOLDER] = path.dirname(file);
        await saveKliveProject();
        saveAppSettings();
        await logEmuEvent(`TEC-1G SD card: ${file}`);
      }
    },
    {
      id: "tec1g_sd_remove",
      label: t("menu.tec1g.sdImage.remove"),
      enabled: stopped && !!image,
      click: async () => {
        mainStore.dispatch(setMediaAction(MEDIA_TEC1G_SD_CARD, undefined));
        await saveKliveProject();
        saveAppSettings();
      }
    }
  ];
}

function switchItem(id: string, label: string, on: boolean, command: string, key: string): MachineMenuItem {
  return {
    id,
    label,
    type: "checkbox",
    checked: on,
    click: async () => {
      await setTec1gLive(key, !on || undefined, `${command}:${on ? 0 : 1}`, `${command}: ${on ? "off" : "on"}`);
    }
  };
}

function serialMenu(current: number, loopback: boolean): MachineMenuItem {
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
      switchItem("tec1g_serial_loopback", t("menu.tec1g.serialLoopback"), loopback, "loopback", MC_TEC1G_SERIAL_LOOPBACK),
      { type: "separator" },
      ...SERIAL_BAUD_RATES.map((baud) => ({
        id: `tec1g_serial_baud_${baud}`,
        label: t("menu.tec1g.serialBaud", { baud }),
        type: "radio" as const,
        checked: current === baud,
        click: async () => {
          await setTec1gLive(MC_TEC1G_SERIAL_BAUD, baud, `baud:${baud}`, `Serial: ${baud} baud`);
        }
      }))
    ]
  };
}

/** Asks for a user's ROM file; undefined when cancelled or its size is not one `sizeOk` takes */
async function chooseRom(
  emuWindow: Electron.BrowserWindow | undefined,
  sizeOk: (size: number) => boolean
): Promise<string | undefined> {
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
  if (!sizeOk(size)) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.tec1.romSizeTitle"),
      message: t("messages.tec1g.romSize", { file: path.basename(file), size: String(size) })
    });
    return undefined;
  }
  return file;
}

/** The 1G's configuration now, or the model's */
function currentConfig(): Record<string, unknown> | undefined {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_TEC1G) return undefined;
  return { ...(emulatorState.config ?? getModelConfig(MI_TEC1G, emulatorState.modelId) ?? {}) };
}

/** Sets configuration keys (undefined removes one) and restarts the machine with them, as a new chip needs */
export async function setTec1gConfig(changes: Record<string, unknown>, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete config[key];
    else config[key] = value;
  }
  await setMachineType(MI_TEC1G, mainStore.getState()?.emulatorState?.modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}

/** Sets one key, tells the running machine (`Tec1gWasmV2Machine.executeCustomCommand`) and saves it */
export async function setTec1gLive(key: string, value: unknown, command: string, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  if (value === undefined) delete config[key];
  else config[key] = value;
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", command);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}

/** Sets the serial line's baud live and saves it with the machine's configuration */
export async function setTec1gSerialBaud(baud: number): Promise<void> {
  await setTec1gLive(MC_TEC1G_SERIAL_BAUD, baud, `baud:${baud}`, `Serial: ${baud} baud`);
}
