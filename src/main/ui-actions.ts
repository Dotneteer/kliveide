/*
 * The main-process actions the Settings dialog and the in-window controls run
 * (`dev/plans/MENU_REDESIGN_PLAN.md` §4–§5). Every action calls the code its old menu item called, so
 * moving a command out of the menu changes where it is, not what it does. The renderers reach these
 * through `MainApi.runUiAction`; the ids are listed in `@common/settings/ui-action-ids`.
 */
import fs from "fs";
import path from "path";
import { app, BrowserWindow, dialog, shell } from "electron";

import type { UiActionId } from "@common/settings/ui-action-ids";
import type { SettingsPageId } from "@common/settings/settings-pages";
import type { SettingsDialogData } from "@common/settings/settings-dialog";
import { ACCENT_MENU_ITEMS } from "@common/theming/accents";
import { applyProjectSettingAction, setAccentAction, setKeyMappingsAction, setThemeAction } from "@state/actions";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import type {
  MachineSelectDialogData,
  MachineSelectDialogResult
} from "@common/messaging/machine-select-dialog";
import { normalizeMachineFavorites } from "@common/machines/machine-favorites";
import { machineRegistry } from "@common/machines/machine-registry";
import { MF_ALLOW_SCAN_LINES } from "@common/machines/constants";
import { SETTING_EMU_MACHINE_FAVORITES, SETTING_EMU_SCANLINE_EFFECT } from "@common/settings/setting-const";
import { setMachineType } from "./registeredMachines";
import {
  EXCLUDED_PROJECT_ITEMS_DIALOG,
  MACHINE_SELECT_DIALOG,
  JOYSTICK_BINDINGS_DIALOG,
  SETTINGS_DIALOG,
  SJASMPLUS_INTEGRATION_DIALOG,
  LZ80N_INTEGRATION_DIALOG,
  BORIEL_SETUP_DIALOG,
  Z88DK_INTEGRATION_DIALOG
} from "@messaging/dialog-ids";
import { mainStore } from "./main-store";
import { rememberSettingsPage, settingsPageToOpen } from "./settings-page-memory";
import { saveKliveProject } from "./projects";
import {
  appSettings,
  applyUserSetting,
  getSettingValue,
  saveAppSettings,
  setSettingValue
} from "./settings-utils";
import {
  AUTOMATION_ENABLED_SETTING,
  AUTOMATION_LEVEL_SETTING,
  AUTOMATION_LEVELS
} from "@common/automation/protocol";
import { parseKeyMappings } from "./key-mappings/keymapping-parser";
import { setClockMultiplier, setSoundLevel } from "./emulator-preferences";
import { setEffectiveBasicCompiler } from "./boriel-integration/boriel-main";
import { LZ80N_OPTIMIZE } from "./lz80n-integration/lz80n-config";
import { setZ88dkProjectOption } from "./z88dk-integration/z88dk-main";
import { Z88DK_CLIB, Z88DK_COMPILER, Z88DK_OPTIMISE } from "./z88dk-integration/z88dk-config";
import {
  type WindowRecordingPreference,
  windowRecordingPreferenceAction
} from "./recording/window-recording/windowRecordingMenu";
import { setZ88Lcd } from "./machine-menus/z88-menus";
import { setC64PalBlend } from "./machine-menus/c64-menus";
import { setVic20Ram } from "./machine-menus/vic20-menus";
import {
  forgetTrdosRom,
  resetSp48RomFile,
  selectSp48RomFile,
  selectTrdosRomFile
} from "./machine-menus/zx-specrum-menus";
import { forgetTimexRom, selectTimexRom } from "./machine-menus/timex-menus";
import { forgetEsxDosRom, selectEsxDosRomFile } from "./machine-menus/divmmc-menus";
import { forgetInterface1Rom, selectInterface1RomFile } from "./machine-menus/interface1-menus";
import { forgetScorpionRom, selectScorpionRomFile } from "./machine-menus/scorpion-menus";
import { nextRtcForget, nextRtcSetToHost } from "./zxnext-rtc";
import {
  forgetCa65LinkerConfig,
  resetCc65Folder,
  selectCa65LinkerConfig,
  selectCc65Folder
} from "./ca65-integration/cc65-main";
import { toggleWindowRecording } from "./recording/window-recording/windowRecordingController";
import { focusEmuWindow, getAppWindows, isIdeWindowFocused, isIdeWindowVisible, showIdeWindow } from ".";
import { t } from "@common/i18n/i18n";
import { ADVANCED_DEBUGGING_SETTING } from "@common/features/advancedDebugging";
import { nextModelsNeedingDownload } from "@main/next-distro/nextModelGate";

/** The contributor guide the Language page links to (`src/common/i18n/locales/README.md`) */
export const TRANSLATION_GUIDE_URL =
  "https://github.com/Dotneteer/kliveide/blob/master/src/common/i18n/locales/README.md";

const KEY_MAPPING_FOLDER = "keyMappingFolder";

/** The window a dialog started from Settings or a control belongs to */
function ownerWindow(): BrowserWindow | undefined {
  const { emuWindow } = getAppWindows();
  return BrowserWindow.getFocusedWindow() ?? emuWindow ?? undefined;
}

/**
 * Shows a dialog in the focused window: the IDE's when the IDE has the focus, the emulator's
 * otherwise (dialogs both registries render, such as Select Machine and Settings).
 */
export async function displayDialogInFocusedWindow(dialogId: number, data?: unknown): Promise<unknown> {
  const ideFocused = !!mainStore.getState()?.ideFocused || isIdeWindowFocused();
  return ideFocused
    ? await getIdeApi().displayDialog(dialogId, data)
    : await getEmuApi().displayDialog(dialogId, data);
}

/**
 * Opens the Settings dialog in the focused window, on `page` or, when none is named, on the page
 * it was last showing
 */
export async function openSettingsDialog(page?: SettingsPageId): Promise<void> {
  const data: SettingsDialogData = { page: settingsPageToOpen(page) };
  await displayDialogInFocusedWindow(SETTINGS_DIALOG, data);
}

/**
 * Opens the Select Machine dialog in the focused window and applies its result
 */
export async function openMachineSelector(): Promise<void> {
  const appState = mainStore.getState();
  const machineFavorites = normalizeMachineFavorites(
    getSettingValue(SETTING_EMU_MACHINE_FAVORITES),
    machineRegistry
  );
  const data: MachineSelectDialogData = {
    favorites: machineFavorites,
    current: appState?.emulatorState?.machineId
      ? { machineId: appState.emulatorState.machineId, modelId: appState.emulatorState.modelId }
      : undefined,
    downloadNeeded: nextModelsNeedingDownload()
  };
  const result = (await displayDialogInFocusedWindow(MACHINE_SELECT_DIALOG, data)) as
    | MachineSelectDialogResult
    | undefined;
  await applyMachineSelectResult(result);
}

/**
 * Switches the emulator to a machine type, as the Machine type menu and the Select Machine dialog
 * both do.
 */
export async function selectMachineType(machineId: string, modelId?: string): Promise<void> {
  await setMachineType(machineId, modelId);
  if (modelId !== undefined) {
    const newMachine = machineRegistry.find((m) => m.machineId === machineId);
    if (newMachine?.features?.[MF_ALLOW_SCAN_LINES] === false) {
      // --- Turn off scanline effect for machines that support it by default
      setSettingValue(SETTING_EMU_SCANLINE_EFFECT, "off");
    }
  }
  await saveKliveProject();
}

/**
 * Applies what the Select Machine dialog returned: the dialog itself has no side effects.
 * @param result The dialog result; undefined when cancelled
 */
async function applyMachineSelectResult(result: MachineSelectDialogResult | undefined): Promise<void> {
  if (!result) return;
  if (result.favorites) {
    setSettingValue(
      SETTING_EMU_MACHINE_FAVORITES,
      normalizeMachineFavorites(result.favorites, machineRegistry)
    );
  }
  if (result.switchTo) {
    await selectMachineType(result.switchTo.machineId, result.switchTo.modelId);
  }
}

/** Asks for a key mapping file and puts it in force */
export async function selectKeyMappingFile(browserWindow: BrowserWindow): Promise<void> {
  const lastFile = appSettings.keyMappingFile;
  const defaultPath =
    appSettings?.folders?.[KEY_MAPPING_FOLDER] ||
    (lastFile ? path.dirname(lastFile) : app.getPath("home"));
  const dialogResult = await dialog.showOpenDialog(browserWindow, {
    title: t("messages.keyMapping.select"),
    defaultPath,
    filters: [
      { name: t("common.filter.keyMappingFiles"), extensions: ["keymap"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (dialogResult.canceled || dialogResult.filePaths.length < 1) return;

  const filename = dialogResult.filePaths[0];
  try {
    const mappingSource = fs.readFileSync(filename, "utf8");
    const mappings = parseKeyMappings(mappingSource);
    mainStore.dispatch(setKeyMappingsAction(filename, mappings));
    appSettings.folders ??= {};
    appSettings.folders[KEY_MAPPING_FOLDER] = path.dirname(filename);
    saveAppSettings();
    await saveKliveProject();
  } catch (err) {
    dialog.showErrorBox(
      t("messages.keyMapping.readErrorTitle"),
      t("messages.readFileError", { file: filename, error: (err as Error).message })
    );
  }
}

/** The recording preferences the emulator renderer owns, and the commands that set them */
const RECORDING_COMMANDS: Record<string, Record<string, string>> = {
  "set:recordingFps": { native: "set-fps-native", half: "set-fps-half" },
  "set:recordingQuality": { lossless: "set-quality-lossless", high: "set-quality-high", good: "set-quality-good" },
  "set:recordingFormat": { mp4: "set-format-mp4", webm: "set-format-webm", mkv: "set-format-mkv" }
};

const WINDOW_RECORDING_PREFERENCES: Record<string, WindowRecordingPreference> = {
  "set:windowRecordingIdePosition": "idePosition",
  "set:windowRecordingPointer": "pointer",
  "set:windowRecordingClicks": "clicks",
  "set:windowRecordingHiDpi": "hiDpi"
};

/**
 * Runs one UI action.
 * @param actionId The action
 * @param value Its argument: the new value of a `set:` action, the page of `open-settings`
 * @returns An error message for an unknown action or value, undefined when done
 */
export async function runUiAction(actionId: UiActionId, value?: unknown): Promise<string | undefined> {
  const owner = ownerWindow();

  const recording = RECORDING_COMMANDS[actionId];
  if (recording) {
    const command = recording[String(value)];
    if (!command) return `Unknown value for ${actionId}: ${value}`;
    await getEmuApi().issueRecordingCommand(command as any);
    return undefined;
  }
  const windowPreference = WINDOW_RECORDING_PREFERENCES[actionId];
  if (windowPreference) {
    const action = windowRecordingPreferenceAction(windowPreference, value);
    if (!action) return `Unknown value for ${actionId}: ${value}`;
    mainStore.dispatch(action);
    saveAppSettings();
    return undefined;
  }

  switch (actionId) {
    case "open-settings":
      await openSettingsDialog(value as SettingsPageId | undefined);
      return undefined;
    case "open:audio-mixer": {
      // --- The emulator's sound popover opens the IDE's Audio Mixer document
      showIdeWindow();
      const { ideWindow } = getAppWindows();
      if (ideWindow && !ideWindow.isDestroyed()) ideWindow.focus();
      await getIdeApi().executeCommand("show-audio-mixer");
      return undefined;
    }
    case "settings:page-shown":
      return rememberSettingsPage(value) ? undefined : `Unknown Settings page: ${value}`;
    case "toggle-ide-emu-recording": {
      // --- The same rules as Machine › Record: one recording at a time, and a visible IDE
      const emu = mainStore.getState()?.emulatorState;
      const recording = emu?.windowRecordingState === "recording";
      const screenIdle = !emu?.screenRecordingState || emu.screenRecordingState === "idle";
      if (!recording && !screenIdle) return "A video recording is running.";
      if (!recording && !isIdeWindowVisible()) return "The IDE must be visible to be recorded.";
      const { emuWindow, ideWindow } = getAppWindows();
      await toggleWindowRecording(emuWindow, ideWindow);
      return undefined;
    }
    case "open-machine-selector":
      await openMachineSelector();
      return undefined;
    case "set:clockMultiplier":
      await setClockMultiplier(Number(value));
      return undefined;
    case "set:soundLevel":
      await setSoundLevel(Number(value));
      return undefined;
    case "set:theme":
      if (value !== "light" && value !== "dark") return `Unknown theme: ${value}`;
      mainStore.dispatch(setThemeAction(value));
      await saveKliveProject();
      return undefined;
    case "set:accent": {
      const accent = ACCENT_MENU_ITEMS.find((a) => a.id === value);
      if (!accent) return `Unknown accent: ${value}`;
      mainStore.dispatch(setAccentAction(accent.id));
      await saveKliveProject();
      return undefined;
    }
    case "set:z88Lcd":
      await setZ88Lcd(String(value), ownerWindow());
      return undefined;
    case "set:c64PalBlend":
      await setC64PalBlend(value === true);
      return undefined;
    case "set:vic20Ram":
      await setVic20Ram(Number(value));
      return undefined;
    // --- The automation server reads these two user settings (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md`
    // --- D4, D7) and starts, stops or re-levels itself when they change
    case "set:automationEnabled":
      applyUserSetting(AUTOMATION_ENABLED_SETTING, value ? "1" : "0");
      return undefined;
    // --- The advanced-debugging switch is a user setting, the one `set -u features.advancedDebugging`
    // --- writes; the main process reads it once, at startup (`@common/features/advancedDebugging`)
    case "set:advancedDebugging":
      applyUserSetting(ADVANCED_DEBUGGING_SETTING, value ? "1" : "0");
      return undefined;
    case "set:automationLevel":
      if (!(AUTOMATION_LEVELS as readonly unknown[]).includes(value)) return `Unknown automation level: ${value}`;
      applyUserSetting(AUTOMATION_LEVEL_SETTING, value);
      return undefined;
    // --- Klive BASIC or Boriel BASIC for .zxbas/.bas: the setting that decides now (the project's, when
    // --- it chooses one; else the user's)
    case "set:basicCompiler":
      if (value !== "klive" && value !== "boriel") return `Unknown BASIC compiler: ${value}`;
      await setEffectiveBasicCompiler(value);
      return undefined;
    case "set:z88dkCompiler":
      return await setZ88dkProjectOption(Z88DK_COMPILER, value);
    case "set:z88dkClib":
      return await setZ88dkProjectOption(Z88DK_CLIB, value);
    case "set:z88dkOptimise":
      return await setZ88dkProjectOption(Z88DK_OPTIMISE, value);
    case "set:lz80nOptimize":
      if (!mainStore.getState().project?.isKliveProject) return "Open a Klive project to change its LZ80N options.";
      // --- On is the default: the project file names the option only when it is off
      mainStore.dispatch(applyProjectSettingAction(LZ80N_OPTIMIZE, value ? undefined : false));
      await saveKliveProject();
      return undefined;
    case "rom:sp48:select":
      await selectSp48RomFile(owner);
      return undefined;
    case "rom:sp48:reset":
      await resetSp48RomFile();
      return undefined;
    case "rom:trdos:select":
      await selectTrdosRomFile(owner);
      return undefined;
    case "rom:trdos:forget":
      await forgetTrdosRom();
      return undefined;
    case "rom:esxdos:select":
      await selectEsxDosRomFile(owner);
      return undefined;
    case "rom:esxdos:forget":
      await forgetEsxDosRom();
      return undefined;
    case "rom:if1:select":
      await selectInterface1RomFile(owner);
      return undefined;
    case "rom:if1:forget":
      await forgetInterface1Rom();
      return undefined;
    case "rom:timex:select":
      await selectTimexRom(owner);
      return undefined;
    case "rom:timex:forget":
      await forgetTimexRom();
      return undefined;
    case "rom:scorpion:select":
      await selectScorpionRomFile(owner);
      return undefined;
    case "rtc:next:host":
      await nextRtcSetToHost();
      return undefined;
    case "rtc:next:forget":
      await nextRtcForget();
      return undefined;
    case "rom:scorpion:forget":
      await forgetScorpionRom();
      return undefined;
    // --- cc65 for ca65 projects (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18)
    case "cc65:select":
      return await selectCc65Folder(owner);
    case "cc65:reset":
      await resetCc65Folder();
      return undefined;
    case "ca65cfg:select":
      return await selectCa65LinkerConfig(owner);
    case "ca65cfg:forget":
      return await forgetCa65LinkerConfig();
    case "keymap:select":
      await selectKeyMappingFile(owner);
      return undefined;
    case "keymap:reset":
      mainStore.dispatch(setKeyMappingsAction(undefined, undefined));
      await saveKliveProject();
      return undefined;
    case "dialog:joystick-bindings":
      // --- An emulator dialog: the bindings are tested against the emulator's own input
      focusEmuWindow();
      await getEmuApi().displayDialog(JOYSTICK_BINDINGS_DIALOG);
      return undefined;
    case "dialog:sjasmplus":
      showIdeWindow();
      await getIdeApi().displayDialog(SJASMPLUS_INTEGRATION_DIALOG);
      return undefined;
    case "dialog:boriel":
      showIdeWindow();
      await getIdeApi().displayDialog(BORIEL_SETUP_DIALOG, { mode: "settings" });
      return undefined;
    case "dialog:z88dk":
      showIdeWindow();
      await getIdeApi().displayDialog(Z88DK_INTEGRATION_DIALOG);
      return undefined;
    case "dialog:lz80n":
      showIdeWindow();
      await getIdeApi().displayDialog(LZ80N_INTEGRATION_DIALOG);
      return undefined;
    case "dialog:excluded-items":
      showIdeWindow();
      await getIdeApi().displayDialog(EXCLUDED_PROJECT_ITEMS_DIALOG);
      return undefined;
    case "open:translation-guide":
      await shell.openExternal(TRANSLATION_GUIDE_URL);
      return undefined;
    default:
      return `Unknown UI action: ${actionId}`;
  }
}
