import path from "node:path";
import { promises as fs, readFileSync, statSync } from "node:fs";
import { app, type BrowserWindow, dialog } from "electron";
import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";
import type { TerminalColor } from "@emu/machines/z80board/terminalScreen";

import {
  MC_RC2014_BACKSPACE,
  MC_RC2014_CF_PROTECT,
  MC_RC2014_CLOCK,
  MC_RC2014_DIGITAL_IO,
  MC_RC2014_FLOW,
  MC_RC2014_ROM,
  MC_RC2014_ROM_BANK,
  MC_RC2014_ROM_FILE,
  MC_RC2014_ROM_PAGE,
  MC_RC2014_RTC,
  MC_RC2014_RUN,
  MC_RC2014_SOUND,
  MC_RC2014_TERMINAL,
  MC_RC2014_TERMINAL_COLOR,
  MI_RC2014
} from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import {
  isRc2014Monitor,
  isRc2014RomSize,
  rc2014BankCount,
  rc2014RomChoiceOf,
  rc2014RomWindowOf,
  readRc2014RomFile
} from "@emu/machines/rc2014/rc2014Rom";
import { rc2014RomEntries, type Rc2014RomEntry } from "@common/rc2014/romLabels";
import {
  RC2014_MEMORY,
  rc2014ClockOf,
  rc2014HasRtc,
  rc2014ProfileOf,
  rc2014RunsCpm,
  rc2014RunsUnderCpm,
  rc2014SoundOf,
  rc2014SoundsOf,
  type Rc2014Profile,
  type Rc2014Sound
} from "@emu/machines/rc2014/rc2014Profiles";
import type { MessageKey } from "@common/i18n/keys.generated";
import { mainStore } from "@main/main-store";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { MEDIA_RC2014_CF } from "@common/structs/project-const";
import { appSettings, saveAppSettings } from "@main/settings-utils";
import { rc2014CfFile } from "@main/machine-menus/zx-next-menus";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { incMenuVersionAction, setMachineConfigAction, setMediaAction } from "@state/actions";
import {
  serialFlowItem,
  serialTerminalItem,
  terminalBackspaceItem,
  terminalColorItems
} from "./terminal-menu-items";

/** The RC2014's hardware items (`dev/plans/RC2014_PLAN.md` §6): the ROM chip and its jumpers, the Digital I/O module, the terminal and the
 * serial line */
export const rc2014HardwareRenderer: MachineMenuRenderer = (windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const emuWindow = windowInfo?.emuWindow;
  const file = effective?.[MC_RC2014_ROM_FILE] as string | undefined;
  const profile = rc2014ProfileOf(model?.modelId);
  const usesFile = !profile.runsMonitor || rc2014RomChoiceOf(effective?.[MC_RC2014_ROM]) === "file";
  const digitalIo = effective?.[MC_RC2014_DIGITAL_IO] !== false;
  const rtc = rc2014HasRtc(effective);
  return [
    { type: "separator" },
    romMenu(usesFile, file, profile, emuWindow),
    ...(usesFile && file && profile.romJumpers ? bankMenus(file, profile, effective) : []),
    ...clockMenu(profile, effective),
    ...(profile.compactFlash ? [cardMenu(emuWindow, effective?.[MC_RC2014_CF_PROTECT] === true)] : []),
    ...(rc2014RunsCpm(profile) ? [runMenu(rc2014RunsUnderCpm(profile, effective))] : []),
    {
      id: "rc2014_digital_io",
      label: t("menu.rc2014.digitalIo"),
      type: "checkbox",
      checked: digitalIo,
      // --- A module is plugged in with the power off: the machine restarts
      click: () => setRc2014Config({ [MC_RC2014_DIGITAL_IO]: !digitalIo }, `Digital I/O module: ${digitalIo ? "out" : "in"}`)
    },
    {
      id: "rc2014_rtc",
      label: t("menu.rc2014.rtc"),
      type: "checkbox",
      checked: rtc,
      click: () => setRc2014Config({ [MC_RC2014_RTC]: !rtc }, `Clock module: ${rtc ? "out" : "in"}`)
    },
    soundMenu(profile, rc2014SoundOf(profile, effective)),
    terminalMenu(
      effective?.[MC_RC2014_TERMINAL] === "30",
      (effective?.[MC_RC2014_TERMINAL_COLOR] as TerminalColor | undefined) ?? "green",
      effective?.[MC_RC2014_BACKSPACE] === "del"
    ),
    {
      id: "rc2014_serial",
      label: t("menu.mbc2.serial"),
      submenu: [
        serialTerminalItem("rc2014"),
        { type: "separator" },
        serialFlowItem("rc2014", effective?.[MC_RC2014_FLOW] === "none", (flow) =>
          setRc2014Live({ [MC_RC2014_FLOW]: flow }, `flow:${flow}`, `Serial flow control: ${flow}`)
        )
      ]
    },
    { type: "separator" },
    { id: "rc2014_io_log", label: t("menu.tec1.ioLog"), click: async () => void (await getIdeApi().executeCommand("show-io-log")) }
  ];
};

function romMenu(
  usesFile: boolean,
  file: string | undefined,
  profile: Rc2014Profile,
  emuWindow: BrowserWindow | undefined
): MachineMenuItem {
  return {
    id: "rc2014_rom",
    label: t("menu.rc2014.rom"),
    submenu: [
      ...(profile.runsMonitor
        ? [
            {
              id: "rc2014_rom_scm",
              label: t("emu.rc2014.bank.monitor"),
              type: "radio" as const,
              checked: !usesFile,
              // --- Also the way back from a program that Run left in the socket, so it always restarts the machine
              click: () => setRc2014Config({ [MC_RC2014_ROM]: "scm" }, "ROM chip: Small Computer Monitor")
            }
          ]
        : []),
      ...(file
        ? [
            {
              id: "rc2014_rom_last",
              label: path.basename(file),
              type: "radio" as const,
              checked: usesFile,
              click: () => setRc2014Config({ [MC_RC2014_ROM]: "file" }, `ROM chip: ${file}`)
            }
          ]
        : []),
      { type: "separator" },
      {
        id: "rc2014_rom_file",
        label: t("menu.rc2014.romFile"),
        click: async () => {
          const chosen = await chooseRom(emuWindow, profile.romSocketSize);
          if (!chosen) return;
          await setRc2014Config(
            { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: chosen, [MC_RC2014_ROM_BANK]: 0, [MC_RC2014_ROM_PAGE]: undefined },
            `ROM chip: ${chosen}`
          );
        }
      },
      ...(profile.memory === RC2014_MEMORY.zed
        ? [{ id: "rc2014_rom_save", label: t("menu.rc2014.romSave"), enabled: !!file, click: () => saveRomChip(emuWindow, file!) }]
        : [])
    ]
  };
}

/** The Zed's flash chip as the machine has it, into a new file: the user's own file changes only if the user picks it here */
async function saveRomChip(emuWindow: BrowserWindow | undefined, file: string): Promise<void> {
  const chip = (await getEmuApi().issueMachineCommand("custom", "romChip")) as Uint8Array | undefined;
  if (!chip) {
    await dialog.showMessageBox({ type: "info", title: t("messages.rc2014.romSaveTitle"), message: t("messages.rc2014.romSaveNone") });
    return;
  }
  const options: Electron.SaveDialogOptions = {
    title: t("messages.rc2014.romSaveTitle"),
    defaultPath: path.join(path.dirname(file), `${path.parse(file).name}-saved.rom`),
    filters: [{ name: t("common.filter.romFiles"), extensions: ["rom", "bin"] }]
  };
  const result = emuWindow ? await dialog.showSaveDialog(emuWindow, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return;
  try {
    await fs.writeFile(result.filePath, chip);
  } catch (err) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.rc2014.romSaveTitle"),
      message: t("messages.rc2014.romSaveFailed", { file: path.basename(result.filePath), error: String((err as Error)?.message ?? err) })
    });
    return;
  }
  await logEmuEvent(`ROM chip saved: ${result.filePath}`);
}

const SOUND_LABELS: Record<Rc2014Sound, MessageKey> = {
  none: "menu.rc2014.sound.none",
  rev5: "menu.rc2014.sound.rev5",
  msx: "menu.rc2014.sound.msx",
  coleco: "menu.rc2014.sound.coleco"
};

/** The YM2149 Sound Module, by its ports. A module is plugged in with the power off: the machine restarts */
function soundMenu(profile: Rc2014Profile, current: Rc2014Sound): MachineMenuItem {
  return {
    id: "rc2014_sound",
    label: t("menu.rc2014.sound"),
    submenu: rc2014SoundsOf(profile).map((sound) => ({
      id: `rc2014_sound_${sound}`,
      label: t(SOUND_LABELS[sound]),
      type: "radio" as const,
      checked: sound === current,
      click: () => setRc2014Config({ [MC_RC2014_SOUND]: sound }, `Sound module: ${sound}`)
    }))
  };
}

/** What a chosen file holds, read once for each content: a menu is built often, and a Mini II's HEX file is long */
let lastRom: { file: string; time: number; banks: number; entries?: Rc2014RomEntry[] } | undefined;
function romInfoOf(file: string): NonNullable<typeof lastRom> {
  try {
    const time = statSync(file).mtimeMs;
    if (lastRom?.file === file && lastRom.time === time) return lastRom;
    const image = readRc2014RomFile(file, new Uint8Array(readFileSync(file)));
    lastRom = { file, time, banks: rc2014BankCount(image?.length ?? 0), entries: rc2014RomEntries(file, image) };
    return lastRom;
  } catch {
    // --- A file that is gone: the machine says so when it starts
    return { file, time: 0, banks: 1, entries: rc2014RomEntries(file, undefined) };
  }
}

/** The jumpers, for a chip with more than one 8K bank: the software a known chip holds (`romLabels.ts`), or the numbers */
function bankMenus(file: string, profile: Rc2014Profile, config: Record<string, unknown> | undefined): MachineMenuItem[] {
  const { banks, entries } = romInfoOf(file);
  if (!entries && banks < 2) return [];
  const window = rc2014RomWindowOf(config, profile, entries);
  const item = (bank: number, pages: number, label: string, checked: boolean, id = `rc2014_rom_bank_${bank}`): MachineMenuItem => ({
    id,
    label,
    type: "radio",
    checked,
    click: () =>
      setRc2014Live(
        { [MC_RC2014_ROM_BANK]: bank, [MC_RC2014_ROM_PAGE]: pages * 8 },
        `bank:${bank}:${pages * 8}`,
        `ROM bank ${bank}, ${pages * 8}K, from the next RESET`
      )
  });
  if (entries) {
    // --- An unusual page size, set by hand, shows at the software that starts there
    const fits = entries.filter((e) => e.pages <= profile.maxRomPages);
    const current = fits.find((e) => e.bank === window.bank && e.pages === window.pages) ?? fits.find((e) => e.bank === window.bank);
    return [
      {
        id: "rc2014_rom_bank",
        label: t("menu.rc2014.romBank"),
        submenu: fits.map((e, i) =>
          item(
            e.bank,
            e.pages,
            t(e.pages > 1 ? "menu.rc2014.bankItem16" : "menu.rc2014.bankItem", { bank: e.bank, name: t(e.name) }),
            e === current,
            `rc2014_rom_bank_${i}`
          )
        )
      }
    ];
  }
  const count = Math.min(banks, profile.romSocketSize / 0x2000) / window.pages;
  return [
    {
      id: "rc2014_rom_bank",
      label: t("menu.rc2014.romBank"),
      submenu: Array.from({ length: Math.max(1, count) }, (_, i) => i * window.pages).map((bank) =>
        item(bank, window.pages, String(bank), window.bank === bank)
      )
    },
    ...(profile.maxRomPages > 1
      ? [
          {
            id: "rc2014_rom_page",
            label: t("menu.rc2014.romPage"),
            submenu: [1, 2, 4]
              .filter((pages) => pages <= profile.maxRomPages)
              .map((pages) =>
                item(
                  window.bank & ~(pages - 1),
                  pages,
                  t("menu.rc2014.romPageItem", { size: pages * 8 }),
                  window.pages === pages,
                  `rc2014_rom_page_${pages * 8}`
                )
              )
          }
        ]
      : [])
  ];
}

/** Where Run starts the user's program (plan §9 (g)); the next Run reads it */
function runMenu(underCpm: boolean): MachineMenuItem {
  const item = (run: "monitor" | "cpm", label: string): MachineMenuItem => ({
    id: `rc2014_run_${run}`,
    label,
    type: "radio",
    checked: underCpm === (run === "cpm"),
    click: () => setRc2014Live({ [MC_RC2014_RUN]: run }, `run:${run}`, `Programs run ${run === "cpm" ? "under CP/M 2.2" : "through the monitor"}`)
  });
  return {
    id: "rc2014_run",
    label: t("menu.rc2014.run"),
    submenu: [item("monitor", t("menu.rc2014.run.monitor")), item("cpm", t("menu.rc2014.run.cpm"))]
  };
}

/** The folder dialog starts beside the card chosen last (`appSettings.folders`) */
const CF_FOLDER = "rc2014CfFolder";

/** The Compact Flash card, an image file. It is swapped only while the machine is stopped: CP/M does not expect it to change */
function cardMenu(emuWindow: BrowserWindow | undefined, writeProtected: boolean): MachineMenuItem {
  const file = rc2014CfFile();
  const machineState = mainStore.getState().emulatorState?.machineState;
  const stopped = machineState === MachineControllerState.Stopped || machineState === MachineControllerState.None;
  return {
    id: "rc2014_cf",
    label: t("menu.rc2014.cf"),
    submenu: [
      // --- A file's name is no text of Klive's
      { id: "rc2014_cf_now", label: file ? path.basename(file) : t("menu.rc2014.cf.none"), enabled: false },
      { type: "separator" },
      {
        id: "rc2014_cf_select",
        label: t("menu.rc2014.cf.select"),
        enabled: stopped,
        click: async () => {
          const chosen = await chooseCard(emuWindow, file);
          if (chosen) await setCard(chosen);
        }
      },
      { id: "rc2014_cf_eject", label: t("menu.rc2014.cf.eject"), enabled: stopped && !!file, click: () => setCard(undefined) },
      { type: "separator" },
      {
        id: "rc2014_cf_protect",
        label: t("menu.rc2014.cf.protect"),
        type: "checkbox",
        checked: writeProtected,
        click: () =>
          setRc2014Live(
            { [MC_RC2014_CF_PROTECT]: !writeProtected },
            `protect:${writeProtected ? "off" : "on"}`,
            `Compact Flash write protection: ${writeProtected ? "off" : "on"}`
          )
      }
    ]
  };
}

async function setCard(file: string | undefined): Promise<void> {
  mainStore.dispatch(setMediaAction(MEDIA_RC2014_CF, file));
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  saveAppSettings();
  await logEmuEvent(file ? `Compact Flash card: ${file}` : "Compact Flash card ejected");
}

async function chooseCard(emuWindow: BrowserWindow | undefined, current: string | undefined): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: t("messages.rc2014.selectCf"),
    defaultPath: current ? path.dirname(current) : (appSettings?.folders?.[CF_FOLDER] ?? app.getPath("home")),
    filters: [
      { name: t("common.filter.sdCardImages"), extensions: ["img", "hdf", "cim"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  };
  const result = emuWindow ? await dialog.showOpenDialog(emuWindow, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length < 1) return undefined;
  const file = result.filePaths[0];
  const { size } = await fs.stat(file);
  // --- A container (.hdf, .cim) has a header of its own size
  if (!/\.(hdf|cim)$/i.test(file) && (!size || size % 512)) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.rc2014.cfSizeTitle"),
      message: t("messages.rc2014.cfSize", { file: path.basename(file), size })
    });
    return undefined;
  }
  appSettings.folders ??= {};
  appSettings.folders[CF_FOLDER] = path.dirname(file);
  return file;
}

/** The Pro's clock module. The serial line runs on the CPU's clock, so its usual speed is a 64th of it (RP §3) */
function clockMenu(profile: Rc2014Profile, config: Record<string, unknown> | undefined): MachineMenuItem[] {
  if (profile.clocks.length < 2) return [];
  const clock = rc2014ClockOf(profile, config?.[MC_RC2014_CLOCK]);
  return [
    {
      id: "rc2014_clock",
      label: t("menu.rc2014.clock"),
      submenu: profile.clocks.map((hz) => ({
        id: `rc2014_clock_${hz}`,
        label: t("menu.rc2014.clockItem", { mhz: String(hz / 1_000_000), baud: hz / 64 }),
        type: "radio" as const,
        checked: hz === clock,
        click: () => setRc2014Config({ [MC_RC2014_CLOCK]: hz }, `Clock: ${hz} Hz`)
      }))
    }
  ];
}

/**
 * Run starts a program through the Small Computer Monitor (plan §3.7). With another ROM in the socket, asks whether to put
 * the monitor back, and does so.
 * @returns Whether the monitor is in the ROM window
 */
export async function offerRc2014Monitor(): Promise<boolean> {
  const config = currentConfig();
  if (!config) return false;
  const profile = rc2014ProfileOf(mainStore.getState()?.emulatorState?.modelId);
  if (!profile.runsMonitor) return false;
  if (rc2014RomChoiceOf(config[MC_RC2014_ROM]) === "scm") return true;
  const file = config[MC_RC2014_ROM_FILE] as string | undefined;
  try {
    const image = file && readRc2014RomFile(file, new Uint8Array(await fs.readFile(file)));
    const { bank, pages } = rc2014RomWindowOf(config, profile, image && rc2014RomEntries(file, image));
    if (image && isRc2014Monitor(image, bank, pages)) return true;
  } catch {
    // --- A file that is gone holds no monitor
  }
  const { response } = await dialog.showMessageBox({
    type: "question",
    title: t("messages.rc2014.monitorTitle"),
    message: t("messages.rc2014.monitorNeeded"),
    buttons: [t("messages.rc2014.monitorSwitch"), t("common.button.cancel")],
    defaultId: 0,
    cancelId: 1
  });
  if (response !== 0) return false;
  await setRc2014Config({ [MC_RC2014_ROM]: "scm" }, "ROM chip: Small Computer Monitor");
  return true;
}

function terminalMenu(tall: boolean, color: TerminalColor, backspaceDeletes: boolean): MachineMenuItem {
  // --- Another size is another picture: the machine restarts with it
  const size = (rows: "24" | "30", label: string): MachineMenuItem => ({
    id: `rc2014_terminal_${rows}`,
    label,
    type: "radio",
    checked: tall === (rows === "30"),
    click: async () => {
      if (tall !== (rows === "30")) await setRc2014Config({ [MC_RC2014_TERMINAL]: rows }, `Terminal: ${rows} rows`);
    }
  });
  return {
    id: "rc2014_terminal",
    label: t("menu.mbc2.terminal"),
    submenu: [
      size("24", t("menu.rc2014.terminal.rows24")),
      size("30", t("menu.rc2014.terminal.rows30")),
      { type: "separator" },
      ...terminalColorItems("rc2014", color, (id) =>
        setRc2014Live({ [MC_RC2014_TERMINAL_COLOR]: id }, `color:${id}`, `Terminal: ${id}`)
      ),
      { type: "separator" },
      terminalBackspaceItem("rc2014", backspaceDeletes, (sends) =>
        setRc2014Live({ [MC_RC2014_BACKSPACE]: sends }, `backspace:${sends}`, `Backspace sends ${sends.toUpperCase()}`)
      )
    ]
  };
}

/** Asks for a ROM file that fits the socket */
async function chooseRom(emuWindow: BrowserWindow | undefined, socketSize: number): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: t("messages.rom.select"),
    defaultPath: app.getPath("home"),
    filters: [
      { name: t("common.filter.romFiles"), extensions: ["bin", "rom", "hex"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  };
  const result = emuWindow ? await dialog.showOpenDialog(emuWindow, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length < 1) return undefined;
  const file = result.filePaths[0];
  const image = readRc2014RomFile(file, new Uint8Array(await fs.readFile(file)));
  if (!image) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.rc2014.romSizeTitle"),
      message: t("messages.rc2014.romHex", { file: path.basename(file) })
    });
    return undefined;
  }
  const size = image.length;
  if (!isRc2014RomSize(size, socketSize)) {
    await dialog.showMessageBox({
      type: "error",
      title: t("messages.rc2014.romSizeTitle"),
      message: t("messages.rc2014.romSize", { file: path.basename(file), size, max: socketSize / 1024 })
    });
    return undefined;
  }
  return file;
}

/** The machine's configuration now, or the model's */
function currentConfig(): Record<string, unknown> | undefined {
  const emulatorState = mainStore.getState()?.emulatorState;
  if (emulatorState?.machineId !== MI_RC2014) return undefined;
  return { ...(emulatorState.config ?? getModelConfig(MI_RC2014, emulatorState.modelId) ?? {}) };
}

/** Sets configuration keys and restarts the machine with them */
async function setRc2014Config(changes: Record<string, unknown>, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  Object.assign(config, changes);
  await setMachineType(MI_RC2014, mainStore.getState()?.emulatorState?.modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}

/** Sets configuration keys, tells the running machine (`Rc2014WasmV2Machine.executeCustomCommand`) and saves them */
async function setRc2014Live(changes: Record<string, unknown>, command: string, event: string): Promise<void> {
  const config = currentConfig();
  if (!config) return;
  Object.assign(config, changes);
  mainStore.dispatch(setMachineConfigAction(config));
  await getEmuApi().issueMachineCommand("custom", command);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English
  await logEmuEvent(event);
}
