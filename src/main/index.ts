// ====================================================================================================================
// This file contains the startup code of the Klive application.
//
// This code creates two renderer processes with their corresponding windows:
// - `emuWindow`: Displays the emulator
// - `ideWindow`: Displays the IDE tools
//
// By default, only the EMU window is displayed. The app displays the IDE window whenever the user requests directly
// (with the Show IDE function) or indirectly (with any other menu commands that require the IDE).
//
// The app manages the communication among the three processes (main, emu, ide). The application state is synched;
// thus, if any of these processes change the state, the actions causing the changes are sent to the other two
// processes.
//
// Both renderer processes load the same `index.html` file into their browsers. However, they add a parameter to let
// the renderer process know whether it functions as an emulator (`?emu` parameter) or as an IDE window (`?ide`
// parameter).
// ====================================================================================================================
import { app, shell, BrowserWindow, ipcMain, Menu } from "electron";
import { DEFAULT_ACCENT } from "@common/theming/accents";

import fs from "fs";
import { release } from "os";
import { join } from "path";
import { is } from "@electron-toolkit/utils";

import {
  defaultResponse,
  RequestMessage,
  ResponseMessage
} from "@messaging/messages-core";
import {
  emuFocusedAction,
  ideFocusedAction,
  saveUserSettingAction,
  isWindowsAction,
  unloadWindowsAction,
  setClockMultiplierAction,
  setSoundLevelAction,
  setWindowRecordingClicksAction,
  setWindowRecordingHiDpiAction,
  setWindowRecordingIdePositionAction,
  setWindowRecordingPointerAction,
  setThemeAction,
  setAccentAction,
  startScreenDisplayedAction,
  setKeyMappingsAction,
  setMachineSpecificAction,
  setMediaAction,
  initGlobalSettingsAction,
  setMachineTypeAction,
  setModelTypeAction,
  setScreenRecordingAvailableAction,
  setAdvancedDebuggingAction
} from "@state/actions";
import { isFFmpegAvailable } from "./recording/ffmpegAvailable";
import { Unsubscribe } from "@state/redux-light";
import { getEmuApi, registerMainToEmuMessenger } from "@messaging/MainToEmuMessenger";
import { BORIEL_SETUP_DIALOG } from "@messaging/dialog-ids";
import { scheduleBorielSetupOffer } from "./boriel-integration/boriel-main";
import { registerMainToIdeMessenger } from "@messaging/MainToIdeMessenger";
import { handleRendererRequest } from "./renderer-request-handler";
import {
  getFloatingWindows,
  initFloatingWindows,
  isFloatingWindowFocused,
  saveAllIdeRenderersBeforeQuit
} from "./floating-windows-host";
import {
  FLOATING_WINDOW_DEFAULT_HEIGHT,
  FLOATING_WINDOW_DEFAULT_WIDTH,
  FLOATING_WINDOW_MIN_HEIGHT,
  FLOATING_WINDOW_MIN_WIDTH
} from "./floating-windows";
import type { FloatSlot } from "@messaging/messages-core";
import type { FloatingWindowBounds } from "@messaging/floating-documents";
import { onEmuWindowLeftFullScreen, resetEmuFullScreenMode } from "./emu-full-screen-mode";
import { createSettingsReader } from "@utils/SettingsReader";
import { readAdvancedDebuggingSetting } from "@common/features/advancedDebugging";
import { MEDIA_C64_CARTRIDGE, MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_DOCK, MEDIA_MICRODRIVES, MEDIA_TAPE, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { splitSavedSdCardSlots } from "@main/next-sd/sdCardSlots";
import { setSelectedMicrodriveFile } from "./machine-menus/interface1-menus";

import { invalidateMenuCache, setupMenu } from "./app-menu";
import { createUiLanguageSync } from "./ui-language";
import { __WIN32__ } from "./electron-utils";
import { processRendererToMainMessages } from "./RendererToMainProcessor";
import { mainStore } from "./main-store";
import { createWindowStateManager } from "./WindowStateManager";
import { changeMachineType, logEmuEvent } from "./registeredMachines";
import { setStandIn } from "./standInMachine";
import { showStandInMessage } from "./standInMessage";
import { beginStartupMachine } from "./startupMachine";
import { noteDeclinedAtStartup, readyNextModel } from "./next-distro/nextModelGate";
import { MI_ZXNEXT } from "@common/machines/constants";
import { getLaunchSwitches, resolveLaunchMachine, skipsLastProjectReopen, START_SWITCH } from "./launch-switches";
import {
  FALLBACK_SESSION_MACHINE,
  getMachineName,
  getModelConfig,
  resolveSavedMachine
} from "@common/machines/machine-registry";
import { parseKeyMappings } from "./key-mappings/keymapping-parser";
import { setSelectedDiskFile, setSelectedTapeFile } from "./machine-menus/zx-specrum-menus";
import { setDockFile } from "./machine-menus/timex-menus";
import { setC64CartridgeFile } from "./machine-menus/c64-cart-menus";
import { setVic20CartridgeFile } from "./machine-menus/vic20-cart-menus";
import { processBuildFile } from "./build";
import { machineMenuRegistry } from "./machine-menus/machine-menu-registry";
import { SETTING_EMU_STAY_ON_TOP, SETTING_IDE_CLOSE_EMU, SETTING_IDE_OPEN_LAST_PROJECT } from "@common/settings/setting-const";
import {
  appSettings,
  getSettingValue,
  loadAppSettings,
  markAppStateRestored,
  saveAppSettingsWhenFolderClosed,
  saveAppSettings,
  settingsFileLoaded
} from "./settings-utils";
import { KLIVE_HOME_FOLDER } from "./settings";
import { nextRtcStore } from "./zxnext-rtc";
import { refreshCc65Info } from "./ca65-integration/cc65-main";
import { KLIVE_APP_VERSION } from "./app-version";
import { EMU_INITIAL_MIN_HEIGHT, EMU_MIN_CONTENT_WIDTH } from "@common/utils/emu-window-size";
import { emuMachineSizeStore } from "./emu-machine-sizes";
import { getKliveHomeBase, initPortableMode } from "./portable";
import { initAutomation, stopAutomationNow } from "./automation/automation-controller";

// --- The Windows zip build keeps its data beside the executable (#1382). This must run before anything reads a Klive
// --- folder, and before the single-instance lock, which lives in Electron's userData folder.
initPortableMode();

// --- We use the same index.html file for the EMU and IDE renderers. The UI receives a parameter to
// --- determine which UI to display
const EMU_QP = "?emu"; // EMU discriminator
const IDE_QP = "?ide"; // IDE discriminator
process.env.DIST_ELECTRON = join(__dirname, "../..");
process.env.DIST = join(process.env.DIST_ELECTRON, "dist");
process.env.PUBLIC = app.isPackaged
  ? process.resourcesPath
  : join(process.env.DIST_ELECTRON, "src/public");
// --- A development run finds the Next distributions where `npm run next-distro:fetch` makes them; a packaged app has
// --- only the user's own. A development run started with the variable set keeps it: another folder, or empty for none
// --- (the manual tests and the doc screenshots use that to see a model that needs the download)
process.env.KLIVE_NEXT_DISTRO_DEV = app.isPackaged
  ? ""
  : (process.env.KLIVE_NEXT_DISTRO_DEV ?? join(process.env.DIST_ELECTRON, ".local/next-distro"));

// --- Disable GPU Acceleration for Windows 7
if (release().startsWith("6.1")) app.disableHardwareAcceleration();

// --- Performance flags for production
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');

// --- Set application name for Windows 10+ notifications
if (__WIN32__) app.setAppUserModelId(app.getName());

// --- Electron otherwise reports its runtime version when launched from the built entry point.
app.setVersion(KLIVE_APP_VERSION);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

loadAppSettings();
const shouldShowFirstStartupDialog = !settingsFileLoaded || !appSettings.startScreenDisplayed;

// --- Store initial user settings
mainStore.dispatch(saveUserSettingAction(appSettings.userSettings));

// --- Get seeting used
const settingsReader = createSettingsReader(mainStore.getState());
const allowDevTools = !!settingsReader.readSetting("devTools.allow");
const displayIdeDevTools = !!settingsReader.readSetting("devTools.ide") && allowDevTools;
const displayEmuDevTools = !!settingsReader.readSetting("devTools.emu") && allowDevTools;
// --- The G4/G5 feature group switch: read once, published below (`@common/features/advancedDebugging`)
const advancedDebugging = readAdvancedDebuggingSetting(settingsReader);
mainStore.dispatch(setAdvancedDebuggingAction(advancedDebugging));

// --- Copy workers to the public Klive folder
// const workerDestFolder = path.join(app.getPath("home"), KLIVE_HOME_FOLDER);
// if (!fs.existsSync(workerDestFolder)) {
//   fs.mkdirSync(workerDestFolder, { recursive: true });
// }
// const workerFile = path.join(workerDestFolder, COMPILER_WORKER_FILE + ".js");
// if (fs.existsSync(workerFile)) {
//   fs.unlinkSync(workerFile); // Remove the file if it exists
// }
// // --- Copy the Worker file from the public resources
// const sourceWorkerFile = path.join(process.env.PUBLIC, "workers", COMPILER_WORKER_FILE + ".js");
// if (fs.existsSync(sourceWorkerFile) && fs.statSync(sourceWorkerFile).isFile()) {
//   fs.copyFileSync(sourceWorkerFile, workerFile);
// }

// --- Remove the chunck folder, if it exists
// const chunkFolder = path.join(workerDestFolder, "chunks");
// if (fs.existsSync(chunkFolder) && fs.statSync(chunkFolder).isDirectory()) {
//   fs.rmSync(chunkFolder, { recursive: true, force: true });
// }
// const sourceChunksFolder = path.join(process.env.PUBLIC, "workers", "chunks");
// if (fs.existsSync(sourceChunksFolder) && fs.statSync(sourceChunksFolder).isDirectory()) {
//   // --- Copy all files from the source chunks folder
//   fs.readdirSync(sourceChunksFolder).forEach((file) => {
//     const sourceFile = path.join(sourceChunksFolder, file);
//     const destFile = path.join(workerDestFolder, "chunks", file);
//     if (fs.statSync(sourceFile).isFile()) {
//       fs.copyFileSync(sourceFile, destFile);
//     }
//   });
// }

// --- Hold references to the renderer windows
let ideWindow: BrowserWindow | null = null;
let emuWindow: BrowserWindow | null = null;

// --- Sign if closing the IDE window is allowed
let allowCloseIde: boolean;
let ideWindowStateSaved = false;
let ideSaved: boolean;

// --- Flag indicating if any virtual machine has been initialized
let machineTypeInitialized: boolean;

// --- Flag indicating the visibility of the IDE window when the EMU window was closed.
// --- By default, the IDE window is created, loaded. However, it remains hidden.
let ideVisibleOnClose = false;

// --- Unsubscribe function for the store state change subscription
let storeUnsubscribe: Unsubscribe | undefined;
// --- Projects wait for the session's machine (`startupMachine.ts`)
const startupMachineReady = beginStartupMachine();

// --- URLs/URIs for the EMU and IDE windows
const preload = join(__dirname, "../preload/index.js");

// --- Store the latest build menu version to detect changes
let lastBuildMenuVersion = 0;

// --- Track the previous stay-on-top setting to detect changes
let lastStayOnTopValue: boolean | undefined = undefined;

// --- The display language: resolved here, published to both renderers (`dev/ai/localization.md`, "The runtime")
const syncUiLanguage = createUiLanguageSync({
  getState: () => mainStore.getState(),
  dispatch: (action) => mainStore.dispatch(action),
  systemLocales: () => {
    const preferred = app.getPreferredSystemLanguages?.() ?? [];
    return preferred.length ? preferred : [app.getLocale()];
  },
  devTools: is.dev,
  // --- The menus are rebuilt only when their signature changes; a new language must rebuild them
  onChanged: () => invalidateMenuCache()
});

async function initializeMachineTypes() {
  Object.entries(machineMenuRegistry).forEach(async ([_, machine]) => {
    await machine.initializer?.();
  });
}

// --- Prepare the application windows
async function createAppWindows() {
  // --- Reset renderer window flags used during re-activation
  machineTypeInitialized = false;
  // --- A re-created emulator window starts with its normal chrome
  resetEmuFullScreenMode((action) => mainStore.dispatch(action, "main"));
  allowCloseIde = false;
  ideSaved = false;
  lastStayOnTopValue = undefined;

  // --- Create state manager for the EMU window
  const emuWindowStateManager = createWindowStateManager(appSettings?.windowStates?.emuWindow, {
    defaultWidth: 720,
    defaultHeight: 540,
    maximize: true,
    fullScreen: true,
    stateSaver: (state) => {
      appSettings.windowStates ??= {};
      appSettings.windowStates.emuWindow = state;
      // --- The window's normal size is also the current machine's own (issue #1377).
      // --- `emuMachineSizeStore.save` writes the settings file too.
      const machineId = mainStore.getState().emulatorState?.machineId;
      if (machineId) {
        emuMachineSizeStore.save(machineId, { width: state.width, height: state.height });
      } else {
        saveAppSettings();
      }
    }
  });

  // --- Create the EMU window
  emuWindow = new BrowserWindow({
    title: "Emu window",
    icon: join(process.env.PUBLIC, "images/klive-logo.png"),
    // --- The emulator panel replaces this minimum with one that fits the current machine's picture
    // --- (issue #1377). It starts low so a compact saved window (a Z88) is not stretched at startup.
    minWidth: EMU_MIN_CONTENT_WIDTH,
    minHeight: EMU_INITIAL_MIN_HEIGHT,
    x: emuWindowStateManager.x,
    y: emuWindowStateManager.y,
    width: emuWindowStateManager.width,
    height: emuWindowStateManager.height,
    webPreferences: {
      preload,
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      backgroundThrottling: false,
      enableWebSQL: false,
      spellcheck: false
    }
  });
  if (displayEmuDevTools) {
    emuWindow.webContents.openDevTools();
  }

  emuWindowStateManager.manage(emuWindow);

  // --- Initialize the always-on-top state based on the saved setting
  const initialStayOnTop = !!getSettingValue(SETTING_EMU_STAY_ON_TOP);
  emuWindow.setAlwaysOnTop(initialStayOnTop, process.platform === "linux" ? "normal" : undefined);
  lastStayOnTopValue = initialStayOnTop;

  // --- Create state manager for the EMU window
  const ideWindowStateManager = createWindowStateManager(appSettings?.windowStates?.ideWindow, {
    defaultWidth: 640,
    defaultHeight: 480,
    maximize: false,
    fullScreen: false,
    stateSaver: (state) => {
      appSettings.windowStates ??= {};
      appSettings.windowStates.ideWindow = state;
      appSettings.windowStates.showIdeOnStartup = ideWindow.isVisible();
      saveAppSettings();
    }
  });

  // --- Create the IDE window
  const disableIde = process.argv.includes("--noide");
  const forceIde = process.argv.includes("--showide");
  const showIde =
    !disableIde &&
    (forceIde || ideVisibleOnClose || (appSettings?.windowStates?.showIdeOnStartup ?? false));
  const maximizeIde = showIde && (appSettings?.windowStates?.ideWindow?.isMaximized ?? false);
  ideWindow = new BrowserWindow({
    title: "Ide window",
    icon: join(process.env.PUBLIC, "images/klive-logo.png"),
    minWidth: 640,
    minHeight: 480,
    x: ideWindowStateManager.x,
    y: ideWindowStateManager.y,
    width: ideWindowStateManager.width,
    height: ideWindowStateManager.height,
    webPreferences: {
      preload,
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      backgroundThrottling: false,
      enableWebSQL: false,
      spellcheck: false
    },
    show: showIde
  });
  if (displayIdeDevTools && !!appSettings.windowStates?.showIdeOnStartup) {
    ideWindow.webContents.toggleDevTools();
  }

  ideWindowStateManager.manage(ideWindow);

  // --- Set IDE window in file watcher

  // --- Initialize messaging
  registerMainToEmuMessenger(emuWindow);
  registerMainToIdeMessenger(ideWindow);

  // --- Floating document windows
  initFloatingWindows({
    createWindow: createFloatingWindow,
    defaultBounds: defaultFloatingWindowBounds,
    showIdeWindow
  });
  let lastFolderPath = mainStore.getState()?.project?.folderPath;

  // --- Prepare the main menu. Update items on application state change
  Menu.setApplicationMenu(null);
  invalidateMenuCache();
  syncUiLanguage();
  setupMenu(emuWindow, ideWindow);

  // --- Respond to state changes
  storeUnsubscribe = mainStore.subscribe(async () => {
    // --- First, so that everything below (the menus) already uses a changed language
    syncUiLanguage();
    const state = mainStore.getState();

    if (state.emuLoaded && !machineTypeInitialized) {
      // --- Sign machine initialization is done, so we do not run into this code again
      machineTypeInitialized = true;

      // --- Set the flag indicating if we're using Windows
      mainStore.dispatch(isWindowsAction(__WIN32__));

      // --- Detect FFmpeg availability (may be absent on some platforms, e.g. win32-arm64)
      mainStore.dispatch(setScreenRecordingAvailableAction(isFFmpegAvailable()));

      // --- The advanced-debugging switch, re-sent now that the windows exist to receive it
      mainStore.dispatch(setAdvancedDebuggingAction(advancedDebugging));

      // --- Store all global settings
      mainStore.dispatch(initGlobalSettingsAction(appSettings.globalSettings ?? {}));

      // --- Publish the display language now that both windows can receive it
      syncUiLanguage(true);

      // --- Re-send the saved user settings. They are dispatched once before the windows
      // --- exist, and that forward reaches no renderer, so the IDE would start with an
      // --- empty `userSettings` and report integrations (SJASMPLUS, PASTA/80, ...) as
      // --- unconfigured until they were set up again.
      mainStore.dispatch(saveUserSettingAction(appSettings.userSettings ?? {}));

      // --- Set saved traits
      if (appSettings.startScreenDisplayed) {
        mainStore.dispatch(startScreenDisplayedAction());
      }
      mainStore.dispatch(setThemeAction(appSettings.theme ?? "dark"));
      mainStore.dispatch(setAccentAction(appSettings.accent ?? DEFAULT_ACCENT));

      // --- Update IDE Settings
      mainStore.dispatch(setMachineSpecificAction(appSettings.machineSpecific ?? {}));
      mainStore.dispatch(setClockMultiplierAction(appSettings.clockMultiplier ?? 1));
      mainStore.dispatch(setSoundLevelAction(appSettings.soundLevel ?? 0.5));
      const windowRecording = appSettings.windowRecording ?? {};
      mainStore.dispatch(setWindowRecordingIdePositionAction(windowRecording.idePosition ?? "left"));
      mainStore.dispatch(setWindowRecordingPointerAction(windowRecording.pointer ?? true));
      mainStore.dispatch(setWindowRecordingClicksAction(windowRecording.clicks ?? true));
      mainStore.dispatch(setWindowRecordingHiDpiAction(windowRecording.hiDpi ?? false));
      // --- Settings saved before the DivMMC had a slot of its own keep its card in the Next's
      appSettings.media = splitSavedSdCardSlots(appSettings.media, appSettings.machineId);
      if (appSettings.media) {
        Object.entries(appSettings.media).forEach(([key, value]) => {
          mainStore.dispatch(setMediaAction(key, value));
        });
      }

      // --- At this point the machine can be initialized. The saved machine is made into one the
      // --- registry has: a missing or unknown model is the machine's own default (it used to be the
      // --- ZX Spectrum's "pal" whatever the machine), and a retired model id names its replacement
      // --- (e.g. the Next's removed "compatibility" model) - `setMachineType` resolves that for the
      // --- emulator, and resolving it here keeps the dispatch below from writing the retired id back.
      try {
        const saved = resolveSavedMachine(appSettings.machineId, appSettings.modelId, appSettings.config);
        let machineId = saved.machineId;
        let modelId = saved.modelId;
        let machineConfig = saved.config;

        // --- `--machine <id>[:<model>]` replaces the saved machine; a bad one leaves it in place
        const launchSwitches = getLaunchSwitches();
        const launchProblems = [...launchSwitches.errors];
        if (launchSwitches.machine) {
          const resolved = resolveLaunchMachine(launchSwitches.machine, {
            machineId,
            modelId,
            config: machineConfig
          });
          if (resolved.machine) {
            machineId = resolved.machine.machineId;
            modelId = resolved.machine.modelId;
            machineConfig = resolved.machine.config;
          } else if (resolved.error) {
            launchProblems.push(resolved.error);
          }
        }
        // --- A machine that fails to start must not end the startup here: everything below - the
        // --- media, the menus and `markAppStateRestored`, without which no save writes the session
        // --- back and the settings file stays as it was loaded, the last project included - would
        // --- never run. The session then starts on the fallback machine.
        let outcome: Awaited<ReturnType<typeof changeMachineType>> | undefined;
        try {
          outcome = await changeMachineType(machineId, modelId, machineConfig);
        } catch (err) {
          const problem = `The ${machineId}${modelId ? `:${modelId}` : ""} machine could not start: ${err instanceof Error ? err.message : String(err)}`;
          launchProblems.push(problem);
          machineId = FALLBACK_SESSION_MACHINE.machineId;
          modelId = FALLBACK_SESSION_MACHINE.modelId;
          machineConfig = getModelConfig(machineId, modelId);
          try {
            outcome = await changeMachineType(machineId, modelId, machineConfig);
          } catch (fallbackErr) {
            launchProblems.push(
              `The ${machineId}:${modelId} machine could not start either: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`
            );
          }
        }
        if (outcome === "declined" && machineId === MI_ZXNEXT) {
          // --- The saved Next model needs its system software, and the user did not download it: this session runs
          // --- a Next that is ready, or a ZX Spectrum 48K, and the settings keep the saved machine until the user
          // --- changes the machine on purpose
          setStandIn({ machineId, modelId, config: machineConfig });
          const reopens = !!getSettingValue(SETTING_IDE_OPEN_LAST_PROJECT) && !skipsLastProjectReopen(launchSwitches);
          noteDeclinedAtStartup(modelId, reopens ? appSettings.project?.folderPath : undefined);
          const nextModel = readyNextModel();
          const standIn = nextModel
            ? { machineId: MI_ZXNEXT as string, modelId: nextModel as string }
            : { ...FALLBACK_SESSION_MACHINE };
          const standInConfig = getModelConfig(standIn.machineId, standIn.modelId) ?? {};
          if ((await changeMachineType(standIn.machineId, standIn.modelId, standInConfig, { keepStandIn: true })) === "applied") {
            await logEmuEvent(
              `This session runs the ${getMachineName(standIn.machineId, standIn.modelId)}; ` +
                `the ${getMachineName(machineId, modelId)} stays the saved machine`,
              "yellow"
            );
            showStandInMessage({ machineId, modelId }, standIn);
            machineId = standIn.machineId;
            modelId = standIn.modelId;
            machineConfig = standInConfig;
          }
        }
        for (const problem of launchProblems) {
          console.warn(problem);
          await logEmuEvent(problem, "bright-red");
        }

        // --- Ready, sign the machine type state change
        mainStore.dispatch(setMachineTypeAction(machineId));
        mainStore.dispatch(setModelTypeAction(modelId));
        // --- From now on the store holds the loaded settings, and saves may write them back
        markAppStateRestored();
      } finally {
        // --- The IDE may reopen its last project now
        startupMachineReady();
      }

      if (appSettings.media?.[MEDIA_TAPE]) {
        // --- The last session's tape may belong to another machine (a TVC or HT-1080Z .cas waits
        // --- for its own machine, also after `--machine`): restore it without announcing that
        await setSelectedTapeFile(appSettings.media[MEDIA_TAPE], true, true);
      }

      const diskAState = appSettings.media?.[MEDIA_DISK_A];
      if (diskAState?.diskFile) {
        await setSelectedDiskFile(0, diskAState.diskFile, diskAState.writeProtected ?? true);
      }
      const diskBState = appSettings.media?.[MEDIA_DISK_B];
      if (diskBState?.diskFile) {
        await setSelectedDiskFile(1, diskBState.diskFile, diskBState.writeProtected ?? true);
      }
      // --- The Interface 1's Microdrives (MICRODRIVE_PLAN)
      for (let drive = 0; drive < MEDIA_MICRODRIVES.length; drive++) {
        const microdrive = appSettings.media?.[MEDIA_MICRODRIVES[drive]];
        if (microdrive?.diskFile && fs.existsSync(microdrive.diskFile)) {
          await setSelectedMicrodriveFile(drive, microdrive.diskFile, microdrive.writeProtected);
        }
      }
      // --- A Timex 2068's cartridge
      const dockFile = appSettings.media?.[MEDIA_DOCK];
      if (typeof dockFile === "string" && dockFile) {
        await setDockFile(dockFile, false);
      }
      // --- A C64's cartridge (step 7n)
      const c64CartFile = appSettings.media?.[MEDIA_C64_CARTRIDGE];
      if (typeof c64CartFile === "string" && c64CartFile) {
        await setC64CartridgeFile(c64CartFile, false);
      }
      const vic20CartFile = appSettings.media?.[MEDIA_VIC20_CARTRIDGE];
      if (typeof vic20CartFile === "string" && vic20CartFile) {
        await setVic20CartridgeFile(vic20CartFile, false);
      }

      // --- The ZX Spectrum Next's kept real-time clocks, for the Settings dialog's Kept clock row
      try {
        nextRtcStore.publish();
      } catch {
        // --- Intentionally ignored: the row then shows no kept clock
      }

      // --- The cc65 that builds ca65 projects, for the Settings dialog's cc65 row (step 7o)
      void refreshCc65Info().catch(() => undefined);

      // --- Set key mappings
      if (appSettings.keyMappingFile) {
        try {
          const mappingSource = fs.readFileSync(appSettings.keyMappingFile, "utf8");
          const mappings = parseKeyMappings(mappingSource);
          mainStore.dispatch(setKeyMappingsAction(appSettings.keyMappingFile, mappings));
        } catch (err) {
          // --- Intentionally ignored
        }
      }

      // --- `--start`: run the machine now that it and its media are in place
      if (getLaunchSwitches().start) {
        try {
          await getEmuApi().issueMachineCommand("start");
        } catch (err) {
          const message = `${START_SWITCH} could not start the machine: ${err instanceof Error ? err.message : String(err)}`;
          console.warn(message);
          await logEmuEvent(message, "bright-red");
        }
      }

      setupMenu(emuWindow, ideWindow);
    }

    // --- Handle build file version changes
    if (state.project?.hasBuildFile && state.project?.buildFileVersion !== lastBuildMenuVersion) {
      lastBuildMenuVersion = state.project?.buildFileVersion;
      (async () => await processBuildFile())();
    }

    // --- Manage the Stay on top for the emu window
    // --- Only update the window state when the setting actually changes
    const isEmuOnTop = !!getSettingValue(SETTING_EMU_STAY_ON_TOP);
    if (lastStayOnTopValue !== isEmuOnTop) {
      lastStayOnTopValue = isEmuOnTop;
      // Use "normal" level for better compatibility across platforms, especially Linux
      // The level parameter helps window managers properly handle the always-on-top state
      emuWindow?.setAlwaysOnTop(isEmuOnTop, process.platform === "linux" ? "normal" : undefined);
    }

    // --- The project changed: its floating windows close, after their saves are flushed (plan §2.3)
    const folderPath = state?.project?.folderPath;
    if (folderPath !== lastFolderPath) {
      const hadProject = !!lastFolderPath;
      // --- A closed folder is written at once, so no later start reopens it
      saveAppSettingsWhenFolderClosed(lastFolderPath, folderPath);
      lastFolderPath = folderPath;
      const floating = getFloatingWindows();
      if (hadProject && floating && floating.count > 0) {
        void floating.saveAllBeforeQuit().finally(() => floating.destroyAll());
      }
    }

    // --- Adjust menu items whenever the app state changes
    setupMenu(emuWindow, ideWindow);
  });

  // --- We use a little hack here. We pass the application path value in the query parameter
  // --- of the URL we pass to the browser windows. The IDE window will use this parameter to
  // --- initialize the Monaco editor as soon as the IDE app starts.
  const devAppPath = `&apppath=${encodeURIComponent(app.getAppPath())}`;
  const prodAppPath = `&apppath=${encodeURIComponent(process.resourcesPath)}`;
  const firstStartupDialogQuery = shouldShowFirstStartupDialog ? "&firststart=1" : "";

  // --- HMR for renderer base on electron-vite cli.
  // --- Load the remote URL for development or the local html file for production.
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  const prodUrl = join(__dirname, "../renderer/index.html");
  if (is.dev && devUrl) {
    emuWindow.loadURL(devUrl + EMU_QP + devAppPath + firstStartupDialogQuery);
    ideWindow.loadURL(devUrl + IDE_QP + devAppPath);
  } else {
    emuWindow.loadFile(prodUrl, {
      search: EMU_QP + prodAppPath + firstStartupDialogQuery
    });
    ideWindow.loadFile(prodUrl, {
      search: IDE_QP + prodAppPath
    });
  }

  if (maximizeIde) {
    ideWindow.maximize();
  }

  // --- Test actively push message to the Electron-Renderer
  ideWindow.webContents.on("did-finish-load", () => {
    ideWindow?.webContents.send("main-process-message", new Date().toLocaleString("en-US"));
    if (appSettings.windowStates?.ideZoomFactor != undefined) {
      ideWindow.webContents.setZoomFactor(appSettings.windowStates?.ideZoomFactor ?? 1.0);
    }
  });

  // --- Make all links open with the browser, not with the application
  ideWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https:")) shell.openExternal(url);
    return { action: "deny" };
  });

  // --- Sign when IDE is focused
  ideWindow.on("focus", () => {
    mainStore.dispatch(ideFocusedAction(true));
  });

  // --- Sign when IDE loses the focus
  ideWindow.on("blur", () => {
    mainStore.dispatch(ideFocusedAction(false));
  });

  // --- Do not close the IDE (unless exiting the app), only hide it
  ideWindow.on("close", async (e) => {
    const closeIde = getSettingValue(SETTING_IDE_CLOSE_EMU);

    if (ideWindow?.webContents) {
      appSettings.windowStates ??= {};
      appSettings.windowStates.ideZoomFactor = ideWindow.webContents.getZoomFactor();
    }
    if (allowCloseIde) {
      // --- The emu allows closing the IDE
      if (!ideSaved) {
        // --- Do not allow the ide close while IDE is not saved
        e.preventDefault();
        // --- Make sure all edited documents are saved
        const canClose = await saveOnClose();
        if (!canClose) {
          allowCloseIde = false;
          return;
        }

        // --- Try to close the IDE (provided, it's not disposed)
        ideWindow?.close();
      }
      return;
    }

    e.preventDefault();
    if (closeIde) {
      // --- Close the EMU window as well
      emuWindow?.close();
    } else {
      // --- Do not allow the IDE close, instead, hide it.
      hideIdeWindow();
    }
  });

  // --- Test actively push message to the Electron-Renderer
  emuWindow.webContents.on("did-finish-load", () => {
    emuWindow?.webContents.send("main-process-message", new Date().toLocaleString("en-US"));
    // --- Set emu zoom factor
    if (appSettings.windowStates?.emuZoomFactor != undefined) {
      emuWindow.webContents.setZoomFactor(appSettings.windowStates?.emuZoomFactor ?? 1.0);
    }
  });

  // --- Make all links open with the browser, not with the application
  emuWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https:")) shell.openExternal(url);
    return { action: "deny" };
  });

  // --- Sign when EMU is focused
  emuWindow.on("focus", () => {
    mainStore.dispatch(emuFocusedAction(true), "main");

    // On Linux with certain window managers (like Cinnamon), the always-on-top state
    // can get lost or incorrectly reported. Re-apply it on focus to ensure consistency.
    if (process.platform === "linux" && lastStayOnTopValue !== undefined) {
      const currentSetting = !!getSettingValue(SETTING_EMU_STAY_ON_TOP);
      emuWindow.setAlwaysOnTop(currentSetting, "normal");
    }
  });

  // --- Sign when EMU loses the focus
  emuWindow.on("blur", () => {
    mainStore.dispatch(emuFocusedAction(false), "main");
  });

  // --- Leaving native full screen by any route (the green button, Ctrl+Cmd+F, the OS's gesture)
  // --- also ends the emulator's full screen mode
  emuWindow.on("leave-full-screen", () => {
    onEmuWindowLeftFullScreen((action) => mainStore.dispatch(action, "main"));
  });

  // --- Close the emu window with the IDE window
  emuWindow.on("close", async (e) => {
    if (emuWindow?.webContents) {
      appSettings.windowStates ??= {};
      appSettings.windowStates.emuZoomFactor = emuWindow.webContents.getZoomFactor();
    }
    saveAppSettings();
    if (!ideSaved) {
      // --- Do not allow the emu close while IDE is not saved
      e.preventDefault();
      // --- Start saving the IDE and return back from event. The IDE will be still alive
      const canClose = await saveOnClose();
      if (!canClose) {
        allowCloseIde = false;
        return;
      }

      // --- Close both renderer windows (unless already disposed), and the floating ones
      allowCloseIde = true;
      getFloatingWindows()?.setQuitting(true);
      getFloatingWindows()?.destroyAll();
      ideWindow?.close();
      emuWindow.close();
    } else {
      // --- The IDE is saved, so the app can be closed.
      app.quit();
    }
  });
}

// --- Initialize the renderer windows whenever the app is ready to display them
app.whenReady().then(() => {
  initializeMachineTypes();
  createAppWindows();
  // --- Offer to install the bundled Boriel BASIC kit (`dev/ai/boriel/integration.md`, "The installation offer")
  scheduleBorielSetupOffer(() => getEmuApi().displayDialog(BORIEL_SETUP_DIALOG, { mode: "offer" }));
  // --- The automation server, when the settings or `--automation` ask for it (COMMAND_LINE_AUTOMATION_PLAN D4)
  initAutomation();
});

// --- When the user is about to quit the app, allow closing the IDE window
app.on("before-quit", (_e) => {
  allowCloseIde = true;
  getFloatingWindows()?.setQuitting(true);
  ideWindowStateSaved = true;
  saveAppSettings();
  // --- The connection file must not outlive the process (COMMAND_LINE_AUTOMATION_PLAN D5)
  stopAutomationNow();
});

// --- Close all windows when requested so
app.on("window-all-closed", () => {
  storeUnsubscribe();
  ideWindow = null;
  emuWindow = null;
  app.quit();
});

// --- Focus on the main window if the user tried to open another. Its argv is ignored on purpose:
// --- honouring it would be a second, unauthenticated control channel (COMMAND_LINE_AUTOMATION_PLAN T1)
app.on("second-instance", () => {
  if (ideWindow) {
    if (ideWindow.isMinimized()) ideWindow.restore();
    ideWindow.focus();
  }
});

// --- Activate the windows either by displaying or re-creating them
app.on("activate", () => {
  const allWindows = BrowserWindow.getAllWindows();
  if (allWindows.length) {
    for (let i = allWindows.length - 1; i >= 0; i--) {
      allWindows[i].focus();
    }
  } else {
    // --- Let's initialize the machine type again after creating the window
    mainStore.dispatch(unloadWindowsAction());

    // --- Now, re-create the renderer windows
    createAppWindows();
  }
});

// https://www.electronjs.org/docs/latest/api/app#appsetaboutpaneloptionsoptions
// app.setAboutPanelOptions(...);

// --- The renderers' requests: the emulator, the IDE and the floating document windows share one
// --- handler, which answers the renderer that sent the request
function registerRendererRequestChannel(
  requestChannel: "EmuToMain" | "IdeToMain" | "FloatToMain",
  responseChannel: "EmuToMainResponse" | "IdeToMainResponse" | "FloatToMainResponse",
  fallbackWindow: () => BrowserWindow | null
): void {
  ipcMain.on(requestChannel, async (ev, msg: RequestMessage) => {
    const sender = ev?.sender;
    const window =
      (sender && !sender.isDestroyed() ? BrowserWindow.fromWebContents(sender) : null) ??
      fallbackWindow();
    await handleRendererRequest({
      msg,
      sender,
      responseChannel,
      forwardActions,
      processRequest: (request) => processRendererToMainMessages(request, window)
    });
  });
}

registerRendererRequestChannel("EmuToMain", "EmuToMainResponse", () => emuWindow);
registerRendererRequestChannel("IdeToMain", "IdeToMainResponse", () => ideWindow);
registerRendererRequestChannel("FloatToMain", "FloatToMainResponse", () => ideWindow);

// --- Handle custom token loading requests from renderer
ipcMain.handle("load-custom-tokens", async (_event, languageId: string) => {
  try {
    const settingsFolderPath = join(getKliveHomeBase(), KLIVE_HOME_FOLDER);
    const tokenFilePath = join(settingsFolderPath, `${languageId}.tokens.json`);
    
    // Check if the file exists
    if (!fs.existsSync(tokenFilePath)) {
      return null;
    }

    // Read and parse the token file
    const tokenFileContent = fs.readFileSync(tokenFilePath, "utf8");
    return JSON.parse(tokenFileContent);
  } catch (error) {
    // Return null on error to allow silent failure
    return null;
  }
});


// --- Process an action forward message coming from any of the renderers
async function forwardActions(message: RequestMessage): Promise<ResponseMessage | null> {
  if (message.type !== "ForwardAction") return null;
  mainStore.dispatch(message.action, message.sourceId);
  return defaultResponse();
}

// --- The save that runs while the app closes: the IDE window and the emulator window both start it,
// --- and they must share one. A second request to the IDE, sent while its window is already going
// --- down, is never answered, and `saveAllBeforeQuit` has no timeout: the quit stalled for good.
let saveOnClosePending: Promise<boolean> | undefined;

async function saveOnClose() {
  saveOnClosePending ??= (async () => {
    // --- The floating windows first, then the IDE: `false` from any of them stops the quit (plan §3.3)
    ideSaved = await saveAllIdeRenderersBeforeQuit();
    return ideSaved;
  })().finally(() => {
    saveOnClosePending = undefined;
  });
  return await saveOnClosePending;
}

/**
 * Creates the window of a floating document:
 * frameless, with Klive's own header, the same renderer bundle in satellite mode (`?float=<slot>`)
 */
function createFloatingWindow(slot: FloatSlot, bounds: FloatingWindowBounds | undefined): BrowserWindow {
  const window = new BrowserWindow({
    title: "Klive document",
    icon: join(process.env.PUBLIC, "images/klive-logo.png"),
    frame: false,
    minWidth: FLOATING_WINDOW_MIN_WIDTH,
    minHeight: FLOATING_WINDOW_MIN_HEIGHT,
    x: bounds?.x,
    y: bounds?.y,
    width: bounds?.width ?? FLOATING_WINDOW_DEFAULT_WIDTH,
    height: bounds?.height ?? FLOATING_WINDOW_DEFAULT_HEIGHT,
    webPreferences: {
      preload,
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      backgroundThrottling: false,
      enableWebSQL: false,
      spellcheck: false
    },
    show: true
  });

  // --- The window takes the IDE's menu (its accelerators) at the next menu update; a reused slot must
  // --- not keep the previous window's menu signature
  invalidateMenuCache();

  const floatQuery = `?float=${slot}`;
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (is.dev && devUrl) {
    window.loadURL(devUrl + floatQuery + `&apppath=${encodeURIComponent(app.getAppPath())}`);
  } else {
    window.loadFile(join(__dirname, "../renderer/index.html"), {
      search: floatQuery + `&apppath=${encodeURIComponent(process.resourcesPath)}`
    });
  }
  window.webContents.on("did-finish-load", () => {
    if (appSettings.windowStates?.ideZoomFactor != undefined) {
      window.webContents.setZoomFactor(appSettings.windowStates?.ideZoomFactor ?? 1.0);
    }
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https:")) shell.openExternal(url);
    return { action: "deny" };
  });
  return window;
}

/**
 * Where a new floating window opens: near the IDE window, each further one a little lower and to
 * the right so they do not cover each other exactly
 */
function defaultFloatingWindowBounds(): FloatingWindowBounds | undefined {
  if (!ideWindow || ideWindow.isDestroyed()) return undefined;
  const ide = ideWindow.getBounds();
  const offset = 40 + 24 * (getFloatingWindows()?.count ?? 0);
  return {
    x: ide.x + offset,
    y: ide.y + offset,
    width: Math.min(FLOATING_WINDOW_DEFAULT_WIDTH, Math.max(FLOATING_WINDOW_MIN_WIDTH, ide.width - offset)),
    height: Math.min(FLOATING_WINDOW_DEFAULT_HEIGHT, Math.max(FLOATING_WINDOW_MIN_HEIGHT, ide.height - offset))
  };
}

export function isEmuWindowFocused() {
  return (emuWindow?.isDestroyed() ?? false) === false && emuWindow.isFocused?.();
}

/**
 * Brings the emulator window to the front and gives it the keyboard focus (restoring it if it is
 * minimized), so the keys the user presses next reach the machine rather than the IDE.
 */
export function focusEmuWindow(): void {
  if (!emuWindow || emuWindow.isDestroyed()) return;
  if (emuWindow.isMinimized()) emuWindow.restore();
  emuWindow.show();
  emuWindow.focus();
  // --- The page inside must have focus too, or the machine's keyboard handlers stay silent
  emuWindow.webContents.focus();
}

export function isEmuWindowVisible() {
  return (emuWindow?.isDestroyed() ?? false) === false && emuWindow.isVisible?.();
}

/**
 * Whether the IDE has the focus: its window, or a floating document window, which counts as the IDE
 * for the menus
 */
export function isIdeWindowFocused() {
  return (
    ((ideWindow?.isDestroyed() ?? false) === false && !!ideWindow.isFocused?.()) ||
    isFloatingWindowFocused()
  );
}

export function isIdeWindowVisible() {
  return (ideWindow?.isDestroyed() ?? false) === false && ideWindow.isVisible?.();
}

/** The emulator and IDE windows (either may be null before startup or after closing) */
export function getAppWindows(): { emuWindow: BrowserWindow | null; ideWindow: BrowserWindow | null } {
  return { emuWindow, ideWindow };
}

/**
 * Shows the IDE window (maximized if it was) and remembers to show it at the next start. The menu
 * and the actions that need the IDE (its dialogs, its views) call this first.
 */
export function showIdeWindow(): void {
  if (!ideWindow || ideWindow.isDestroyed()) return;
  ideWindow.show();
  if (appSettings?.windowStates?.ideWindow?.isMaximized) {
    ideWindow.maximize();
  }
  appSettings.windowStates ??= {};
  appSettings.windowStates.showIdeOnStartup = true;
  saveAppSettings();
}

/**
 * Hides the IDE window (it is never closed while the app runs) and remembers to keep it hidden at
 * the next start. Closing the IDE window and unchecking View › Show IDE both come here.
 */
export function hideIdeWindow(): void {
  if (!ideWindow || ideWindow.isDestroyed()) return;
  ideWindow.hide();
  if (appSettings.windowStates) {
    // --- Make sure to save the last IDE settings
    appSettings.windowStates.showIdeOnStartup = false;
    saveAppSettings();
  }

  // --- IDE is hidden, so it's not focused
  mainStore.dispatch(ideFocusedAction(false));
}
