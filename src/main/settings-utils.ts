import fs from "fs";
import { Setting } from "@abstractions/Setting";
import { mainStore } from "@main/main-store";
import { get, set, unset } from "lodash";
import { saveUserSettingAction } from "@state/actions";
import { KliveGlobalSettings } from "../common/settings/setting-definitions";
import { getRecentProjects, saveKliveProject, setRecentProjects } from "./projects";
import { getKliveHomeBase } from "./portable";
import { AppSettings } from "./settings";
import { ensureSettingsFileDirectory, resolveSettingsFilePath } from "./settings-path";
import { chosenMachine } from "./standInMachine";

/**
 * Get the specified seeting definition.
 * @param id Setting identifier
 * @returns The setting definition, if found; otherwise, null.
 */
export function getSettingDefinition(id: string): Setting | null {
  const setting = KliveGlobalSettings[id];
  return setting ? { ...setting } : null;
}

/**
 * Gets the value of the specified setting from the main store.
 * @param id Setting identifier
 * @returns The value of the setting, or null if the setting does not exist.
 */
export function getSettingValue(id: string): any {
  const setting = getSettingDefinition(id);
  if (!setting) {
    // --- This setting does not exist
    return null;
  }

  const state = mainStore.getState()?.globalSettings || {};
  return get(state, setting.id, setting.defaultValue);
}

export function setSettingValue(id: string, value: any): void {
  const setting = getSettingDefinition(id);
  if (!setting) {
    // --- This setting does not exist
    return;
  }

  const state = mainStore.getState();
  const currentValue = get(state.globalSettings, setting.id);
  if (currentValue === value) {
    // --- No change
    return;
  }

  // --- Check if the value is valid
  switch (setting.type) {
    case "string":
      if (typeof value !== "string") {
        throw new Error(`Invalid value for setting ${id}: expected string, got ${typeof value}`);
      }
      break;
    case "number":
      if (typeof value !== "number") {
        throw new Error(`Invalid value for setting ${id}: expected number, got ${typeof value}`);
      }
      break;
    case "boolean":
      if (typeof value !== "boolean") {
        throw new Error(`Invalid value for setting ${id}: expected boolean, got ${typeof value}`);
      }
      break;
    case "array":
      if (!Array.isArray(value)) {
        throw new Error(`Invalid value for setting ${id}: expected array, got ${typeof value}`);
      }
      break;
    case "object":
      if (typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`Invalid value for setting ${id}: expected object, got ${typeof value}`);
      }
      break;
    case "any":
      // --- No validation for "any" type
      break;
  }

  // --- Update the state with the new value
  mainStore.dispatch({
    type: "SET_GLOBAL_SETTING",
    payload: { id, value }
  });

  // --- Save the setting if required
  if (setting.saveWithIde) {
    saveAppSettings();
  }
  if (setting.saveWithProject) {
    // --- Intentionally not awaited: this function is synchronous and is called from menu
    // --- handlers that cannot await. That is safe because `saveKliveProject` serializes its
    // --- saves internally (so this one cannot be reordered against another) and reports its own
    // --- failures, so it neither loses writes nor rejects.
    void saveKliveProject();
  }
}

/**
 * Applies a user setting (as `set -u` does), publishes it to the renderers and saves it.
 * @param key The setting key (`automation.enabled`)
 * @param value The value, or undefined to remove it
 */
export function applyUserSetting(key: string, value?: any): void {
  if (!key) return;
  appSettings.userSettings ??= {};
  if (value === undefined) {
    unset(appSettings.userSettings, key);
  } else {
    set(appSettings.userSettings, key, value);
  }
  // --- Publish the change to the renderers before saving. Without this the file on disk and the
  // --- running session disagree until the next start: the `set` command (and `sjasmp-reset`,
  // --- which builds on it) would write a setting that the IDE keeps reporting as unset.
  mainStore.dispatch(saveUserSettingAction({ ...appSettings.userSettings }));
  saveAppSettings();
}

export let appSettings: AppSettings = {};
export let settingsFileLoaded = false;

/**
 * The main store holds the saved settings only after main has restored them, which it does when
 * the emulator window first reports it is loaded. Until then the store has defaults: a save in that
 * window - a window-state save when a window opens, maximises or is fitted to the machine's screen -
 * must not copy them over the settings it loaded, or every global setting (the display language,
 * panel sizes, fonts...) is lost at start-up.
 */
let appStateRestored = false;

/** Called once main has put the loaded settings into the store */
export function markAppStateRestored(): void {
  appStateRestored = true;
}

export function saveAppSettings(): void {
  const filename = getSettingsFilePath();
  ensureSettingsFileDirectory(filename);
  if (appStateRestored) copyStateToAppSettings();

  // --- Save to the settings file
  fs.writeFileSync(getSettingsFilePath(), JSON.stringify(appSettings, null, 2), {
    encoding: "utf8",
    flag: "w"
  });
}

/**
 * Writes the settings as soon as the open folder closes. Opening a folder saves them at once
 * (`openFolderByPath`); closing one only changed the store, so until a clean quit the file still
 * named the closed folder, and an exit that skips the quit handlers (a crash, a force quit, a
 * development run stopped from its terminal) left it there: the next start reopened a project the
 * user had closed.
 * @param previous The folder that was open before the store changed
 * @param current The folder open now
 * @returns true when the settings were written
 */
export function saveAppSettingsWhenFolderClosed(
  previous: string | null | undefined,
  current: string | null | undefined
): boolean {
  if (!previous || current) return false;
  saveAppSettings();
  return true;
}

/** Takes the settings the store owns into `appSettings`, ready to be written */
function copyStateToAppSettings(): void {
  const state = mainStore.getState();
  appSettings.startScreenDisplayed = state.startScreenDisplayed;
  appSettings.theme = state.theme;
  appSettings.accent = state.accent;
  appSettings.globalSettings = state.globalSettings;
  appSettings.ideSettings = state.ideSettings;
  // --- While a machine stands in for a declined one (a Next without its SD card), the chosen one is kept
  const chosen = chosenMachine();
  appSettings.machineId = chosen ? chosen.machineId : state.emulatorState?.machineId;
  appSettings.modelId = chosen ? chosen.modelId : state.emulatorState?.modelId;
  appSettings.config = chosen ? chosen.config : state.emulatorState?.config;
  appSettings.machineSpecific = state.emulatorState?.machineSpecific;
  appSettings.clockMultiplier = state.emulatorState?.clockMultiplier ?? 1;
  appSettings.soundLevel = state.emulatorState?.soundLevel ?? 0.5;
  appSettings.windowRecording = {
    idePosition: state.emulatorState?.windowRecordingIdePosition ?? "left",
    pointer: state.emulatorState?.windowRecordingPointer ?? true,
    clicks: state.emulatorState?.windowRecordingClicks ?? true,
    hiDpi: state.emulatorState?.windowRecordingHiDpi ?? false
  };
  appSettings.media = state.media ?? {};
  appSettings.keyMappingFile = state.keyMappingFile;
  appSettings.project = { folderPath: state.project?.folderPath };
  appSettings.recentProjects = getRecentProjects();
}

export function loadAppSettings(): void {
  const settingsFilePath = getSettingsFilePath();
  settingsFileLoaded = false;
  try {
    const contents = fs.readFileSync(settingsFilePath, "utf8");
    appSettings = JSON.parse(contents) as AppSettings;
    settingsFileLoaded = true;

    // --- Apply settings to the current main-only state
    setRecentProjects(appSettings.recentProjects ?? []);
  } catch {
    appSettings = {};
  }
}

export function getSettingsFilePath(): string {
  return resolveSettingsFilePath(getKliveHomeBase());
}
