import type { AutomationStatusState } from "./AppState";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { ActionCreator } from "./Action";
import { SideBarPanelState } from "./AppState";
import { ToolInfo } from "@renderer/abstractions/ToolInfo";
import { ExportDialogSettings } from "@main/settings";
import { KliveCompilerOutput } from "@abstractions/CompilerInfo";
import type { UnitTestEvent } from "@common/unit-tests/unitTestTypes";

export const initGlobalSettingsAction: ActionCreator = (value: Record<string, any>) => ({
  type: "INIT_GLOBAL_SETTINGS",
  payload: { value }
});

export const setGlobalSettingAction: ActionCreator = (id: string, value: any) => ({
  type: "SET_GLOBAL_SETTING",
  payload: { id, value }
});

export const unloadWindowsAction: ActionCreator = () => ({
  type: "UNLOAD_WINDOWS"
});

export const emuLoadedAction: ActionCreator = () => ({
  type: "EMU_LOADED"
});

export const ideLoadedAction: ActionCreator = () => ({
  type: "IDE_LOADED"
});

/** The automation server's status (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D4) */
export const setAutomationStatusAction: ActionCreator = (status: AutomationStatusState) => ({
  type: "SET_AUTOMATION_STATUS",
  payload: { value: status }
});

export const dimMenuAction: ActionCreator = (flag: boolean) => ({
  type: "DIM_MENU",
  payload: { flag }
});

/**
 * The emulator window's full screen mode (`dev/plans/EMU_FULL_SCREEN_MODE_PLAN.md`): only the
 * picture and the virtual keyboard, with the toolbar and status bar sliding in at the edges. Main
 * owns it; the emulator renderer reads it. `topInset` is the macOS menu bar's height in points: the
 * menu bar slides down over the top edge, so the revealed toolbar sits below it.
 */
export const setEmuFullScreenModeAction: ActionCreator = (flag: boolean, topInset?: number) => ({
  type: "SET_EMU_FULL_SCREEN_MODE",
  payload: { flag, topInset }
});

export const isWindowsAction: ActionCreator = (flag: boolean) => ({
  type: "IS_WINDOWS",
  payload: { flag }
});

/** The resolved display language (`dev/ai/localization.md`, "The runtime"), published by main */
export const setUiLanguageAction: ActionCreator = (
  value: import("@common/i18n/languages").UiLanguageState
) => ({
  type: "SET_UI_LANGUAGE",
  payload: { value }
});

export const emuFocusedAction: ActionCreator = (flag: boolean) => ({
  type: "EMU_FOCUSED",
  payload: { flag }
});

export const ideFocusedAction: ActionCreator = (flag: boolean) => ({
  type: "IDE_FOCUSED",
  payload: { flag }
});

/**
 * Records (or, with `undefined`, clears) the floating document window in a slot
 * (`dev/plans/FLOATING_DOCUMENT_WINDOWS_PLAN.md` §3.4)
 */
export const setFloatingDocumentAction: ActionCreator = (
  slot: number,
  entry?: import("@common/messaging/floating-documents").FloatingDocumentEntry
) => ({
  type: "SET_FLOATING_DOCUMENT",
  payload: { index: slot, value: entry }
});

export const setThemeAction: ActionCreator = (id: string) => ({
  type: "SET_THEME",
  payload: { id }
});

export const setAccentAction: ActionCreator = (id: string) => ({
  type: "SET_ACCENT",
  payload: { id }
});

export const selectActivityAction: ActionCreator = (id: string) => ({
  type: "SET_ACTIVITY",
  payload: { id }
});

export const showFrameInfoAction: ActionCreator = (flag: boolean) => ({
  type: "SHOW_FRAME_INFO",
  payload: { flag }
});

export const setSideBarPanelExpandedAction: ActionCreator = (id: string, flag: boolean) => ({
  type: "SET_SIDEBAR_PANEL_EXPANDED",
  payload: { id, flag }
});

export const setSideBarPanelsStateAction: ActionCreator = (
  panelsState: Record<string, SideBarPanelState>
) => ({
  type: "SET_SIDEBAR_PANELS_STATE",
  payload: { panelsState }
});

export const setSideBarPanelSizeAction: ActionCreator = (
  id: string,
  size: number,
  nextId: string,
  nextSize: number
) => ({
  type: "SET_SIDEBAR_PANEL_SIZE",
  payload: { id, size, nextId, nextSize }
});

export const setToolsAction: ActionCreator = (tools: ToolInfo[]) => ({
  type: "SET_TOOLS",
  payload: { tools }
});

export const setMachineTypeAction: ActionCreator = (id: string) => ({
  type: "SET_MACHINE_TYPE",
  payload: { id }
});

export const setModelTypeAction: ActionCreator = (id: string) => ({
  type: "SET_MODEL_TYPE",
  payload: { id }
});

export const setMachineConfigAction: ActionCreator = (value: any) => ({
  type: "SET_MACHINE_CONFIG",
  payload: { value }
});

export const setMachineStateAction: ActionCreator = (
  state: MachineControllerState,
  numValue: number
) => ({
  type: "SET_MACHINE_STATE",
  payload: { state, numValue }
});

export const muteSoundAction: ActionCreator = (flag: boolean) => ({
  type: "MUTE_SOUND",
  payload: { flag }
});

export const setSoundLevelAction: ActionCreator = (numValue: number) => ({
  type: "SET_SOUND_LEVEL",
  payload: { numValue }
});

export const setClockMultiplierAction: ActionCreator = (numValue: number) => ({
  type: "SET_CLOCK_MULTIPLIER",
  payload: { numValue }
});

/** The Interface 1's running Microdrive motors, bit n drive n + 1 (`dev/plans/MICRODRIVE_PLAN.md`) */
export const setMicrodriveMotorsAction: ActionCreator = (numValue: number) => ({
  type: "SET_MICRODRIVE_MOTORS",
  payload: { numValue }
});

/** A Commodore drive's activity for the media strip, packed by `encodeCbmDriveStatus` (`common/commodore/driveStatus.ts`) */
export const setDriveStatusAction: ActionCreator = (numValue: number) => ({
  type: "SET_DRIVE_STATUS",
  payload: { numValue }
});

/** A Commodore Datasette's state for the media strip, packed by `encodeCbmTapeStatus` (`common/commodore/tapeStatus.ts`) */
export const setTapeStatusAction: ActionCreator = (numValue: number) => ({
  type: "SET_TAPE_STATUS",
  payload: { numValue }
});

export const setAudioSampleRateAction: ActionCreator = (numValue: number) => ({
  type: "SET_AUDIO_SAMPLE_RATE",
  payload: { numValue }
});

export const setScreenRecordingStateAction: ActionCreator = (
  recordingState: import("./AppState").ScreenRecordingState,
  file?: string,
  fps?: import("./AppState").RecordingFps
) => ({
  type: "SET_SCREEN_RECORDING_STATE",
  payload: { id: recordingState, value: file, text: fps }
});

export const setMouseCapturedAction: ActionCreator = (captured: boolean) => ({
  type: "SET_MOUSE_CAPTURED",
  payload: { flag: captured }
});

/**
 * The ZX Spectrum Next layer debug view (`dev/plans/LAYER_COMPOSITION_PLAN.md` D2, D4): the strip, the
 * menu and the `layers` command all set it; the emulator window applies it to the machine.
 */
export const setNextLayersAction: ActionCreator = (
  value: import("@common/zxnext/layers/layerMix").NextLayerViewState
) => ({
  type: "SET_NEXT_LAYERS",
  payload: { value }
});

/**
 * The history cursor moved (`dev/plans/LITE_STEP_BACK_PLAN.md` D3): steps back from the present (0 at
 * the present) and the record it is on
 */
export const setHistoryPositionAction: ActionCreator = (
  position: number,
  sequence?: number,
  memoryIsHistorical = false
) => ({
  type: "SET_HISTORY_POSITION",
  payload: { value: { position, sequence, memoryIsHistorical } }
});

/** The emulator holds a quick-saved machine state (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` D19) */
export const setQuickStateAvailableAction: ActionCreator = (available: boolean) => ({
  type: "SET_QUICK_STATE_AVAILABLE",
  payload: { flag: available }
});

/** The reverse-debugging timeline's state (`dev/plans/REVERSE_DEBUGGING_PLAN.md` §4.4); undefined clears it */
export const setReverseDebugStateAction: ActionCreator = (reverseDebug?: import("./AppState").ReverseDebugState) => ({
  type: "SET_REVERSE_DEBUG_STATE",
  payload: { value: reverseDebug }
});

/** The RZX session's state (`dev/plans/RZX_PLAN.md` §4.6); undefined clears it */
export const setRzxStateAction: ActionCreator = (rzx?: import("./AppState").RzxState) => ({
  type: "SET_RZX_STATE",
  payload: { value: rzx }
});

/** The advanced-debugging feature switch, as the main process read it at startup */
export const setAdvancedDebuggingAction: ActionCreator = (enabled: boolean) => ({
  type: "SET_ADVANCED_DEBUGGING",
  payload: { flag: enabled }
});

export const setScreenRecordingAvailableAction: ActionCreator = (available: boolean) => ({
  type: "SET_SCREEN_RECORDING_AVAILABLE",
  payload: { flag: available }
});

export const setScreenRecordingQualityAction: ActionCreator = (
  quality: import("./AppState").RecordingQuality
) => ({
  type: "SET_SCREEN_RECORDING_QUALITY",
  payload: { id: quality }
});

export const setScreenRecordingFormatAction: ActionCreator = (
  format: import("./AppState").RecordingFormat
) => ({
  type: "SET_SCREEN_RECORDING_FORMAT",
  payload: { id: format }
});

export const setWindowRecordingStateAction: ActionCreator = (
  recordingState: import("./AppState").WindowRecordingState,
  file?: string
) => ({
  type: "SET_WINDOW_RECORDING_STATE",
  payload: { id: recordingState, file }
});

export const setWindowRecordingIdePositionAction: ActionCreator = (
  position: import("./AppState").RecordingIdePosition
) => ({
  type: "SET_WINDOW_RECORDING_IDE_POSITION",
  payload: { id: position }
});

export const setWindowRecordingPointerAction: ActionCreator = (flag: boolean) => ({
  type: "SET_WINDOW_RECORDING_POINTER",
  payload: { flag }
});

export const setWindowRecordingClicksAction: ActionCreator = (flag: boolean) => ({
  type: "SET_WINDOW_RECORDING_CLICKS",
  payload: { flag }
});

export const setWindowRecordingHiDpiAction: ActionCreator = (flag: boolean) => ({
  type: "SET_WINDOW_RECORDING_HIDPI",
  payload: { flag }
});

export const setMediaAction: ActionCreator = (id: string, value: any) => ({
  type: "SET_MEDIA",
  payload: { id, value }
});

export const setIdeStatusMessageAction: ActionCreator = (text: string, flag?: boolean) => ({
  type: "SET_IDE_STATUS_MESSAGE",
  payload: { text, flag }
});

export const setCursorPositionAction: ActionCreator = (line: number, column: number) => ({
  type: "SET_CURSOR_POSITION",
  payload: { line, column }
});

export const setSourceFrameAction: ActionCreator = (frame: number) => ({
  type: "SET_SOURCE_FRAME",
  payload: { index: frame }
});

/** The memory view's heat map mode (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D14) */
export const setMemoryHeatModeAction: ActionCreator = (mode: string) => ({
  type: "SET_MEMORY_HEAT_MODE",
  payload: { text: mode }
});

export const incBreakpointsVersionAction: ActionCreator = () => ({
  type: "INC_BPS_VERSION"
});

/**
 * Breakpoint hit counters moved (conditional breakpoints, plan §4.5). Separate from
 * `incBreakpointsVersionAction` so a live count refreshes the Breakpoints panel without telling
 * every editor and the NEX sidecar sync that the breakpoint set itself changed. Throttled by the
 * machine controller: at most every 10 frames while running, and once on pause.
 */
export const incBreakpointHitsVersionAction: ActionCreator = () => ({
  type: "INC_BP_HITS_VERSION"
});

/**
 * The access profile's switch (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D6): Debug -> Code
 * Coverage and `coverage on|off`. One switch per session, not a setting. `calls` is the profiler's
 * call tracker (`dev/plans/PROFILER_PLAN.md` D1).
 */
export const setProfilingAction: ActionCreator = (enabled: boolean, counters: boolean, calls?: boolean) => ({
  type: "SET_PROFILING",
  payload: { value: { enabled, counters, ...(calls ? { calls } : {}) } }
});

/**
 * The access profile moved (§4.2): coverage strips, the disassembly cell and the heat map refresh.
 * Throttled by the machine controller like `incBreakpointHitsVersionAction`.
 */
export const incProfileVersionAction: ActionCreator = () => ({
  type: "INC_PROFILE_VERSION"
});

export const incToolCommandSeqNoAction: ActionCreator = () => ({
  type: "INC_TOOL_CMD_SEQ"
});

export const openFolderAction: ActionCreator = (file: string, flag: boolean) => ({
  type: "OPEN_FOLDER",
  payload: { file, flag }
});

export const workspaceLoadedAction: ActionCreator = () => ({
  type: "WORKSPACE_LOADED"
});

export const closeFolderAction: ActionCreator = () => ({
  type: "CLOSE_FOLDER"
});

export const setBuildRootAction: ActionCreator = (files: string[], flag: boolean) => ({
  type: "SET_BUILD_ROOT",
  payload: { files, flag }
});

export const incProjectFileVersionAction: ActionCreator = () => ({
  type: "INC_PROJECT_FILE_VERSION"
});

export const incProjectViewStateVersionAction: ActionCreator = () => ({
  type: "INC_PROJECT_VIEWSTATE_VERSION"
});

export const addExcludedProjectItemsAction: ActionCreator = (files: string[]) => ({
  type: "ADD_EXCLUDED_PROJECT_ITEMS",
  payload: { files }
});

export const setExcludedProjectItemsAction: ActionCreator = (files: string[]) => ({
  type: "SET_EXCLUDED_PROJECT_ITEMS",
  payload: { files }
});

export const refreshExcludedProjectItemsAction: ActionCreator = () => ({
  type: "REFRESH_EXCLUDED_PROJECT_ITEMS"
});

export const resetCompileAction: ActionCreator = () => ({
  type: "RESET_COMPILE"
});

export const startCompileAction: ActionCreator = (file: string) => ({
  type: "START_COMPILE",
  payload: { file }
});

export const endCompileAction: ActionCreator = (
  compileResult: KliveCompilerOutput,
  failed?: string,
  endedAt?: number
) => ({
  type: "END_COMPILE",
  payload: { compileResult, failed, endedAt }
});

// --- Unit tests (`dev/plans/Z80_UNIT_TESTS_PLAN.md` §4.3)

/** A run starts: the tests it runs lose their old results */
export const unitTestsRunStartedAction: ActionCreator = (ids: string[], startedAt: number) => ({
  type: "UNIT_TESTS_RUN_STARTED",
  payload: { ids, startedAt }
});

/** One event of a run (`UnitTestEvent`; log lines travel inside the result) */
export const unitTestEventAction: ActionCreator = (event: UnitTestEvent) => ({
  type: "UNIT_TEST_EVENT",
  payload: { event }
});

/** The run ended (finished, cancelled or failed to start) */
export const unitTestsRunEndedAction: ActionCreator = (finishedAt: number, problem?: string) => ({
  type: "UNIT_TESTS_RUN_ENDED",
  payload: { finishedAt, problem }
});

/** Forgets every result */
export const unitTestsClearAction: ActionCreator = () => ({
  type: "UNIT_TESTS_CLEAR"
});

export const incInjectionVersionAction: ActionCreator = () => ({
  type: "INC_INJECTION_VERSION"
});

export const incDocHubServiceVersionAction: ActionCreator = (index) => ({
  type: "INC_DOC_HUB_SERVICE_VERSION",
  payload: { index }
});

export const setVolatileDocStateAction: ActionCreator = (id, flag) => ({
  type: "SET_VOLATILE_DOC_STATE",
  payload: { id, flag }
});

export const incEditorVersionAction: ActionCreator = () => ({
  type: "INC_EDITOR_VERSION"
});

/** Publishes the navigation history's UI state (a `NavigationHistoryState`). */
export const setNavHistoryStateAction: ActionCreator = (value) => ({
  type: "SET_NAV_HISTORY_STATE",
  payload: { value }
});

export const setDebuggingAction: ActionCreator = (flag) => ({
  type: "SET_DEBUGGING",
  payload: { flag }
});

export const setProjectDebuggingAction: ActionCreator = (flag) => ({
  type: "SET_PROJECT_DEBUGGING",
  payload: { flag }
});

export const applyProjectSettingAction: ActionCreator = (id, value) => ({
  type: "APPLY_PROJECT_SETTING",
  payload: { id, value }
});

export const applyUserSettingAction: ActionCreator = (id, value) => ({
  type: "APPLY_USER_SETTING",
  payload: { id, value }
});

export const saveUserSettingAction: ActionCreator = (value) => ({
  type: "SAVE_USER_SETTINGS",
  payload: { value }
});

export const saveProjectSettingAction: ActionCreator = (value) => ({
  type: "SAVE_PROJECT_SETTINGS",
  payload: { value }
});

export const startScreenDisplayedAction: ActionCreator = () => ({
  type: "START_SCREEN_DISPLAYED"
});

export const setNextRtcKeptAction: ActionCreator = (value) => ({
  type: "SET_NEXT_RTC_KEPT",
  payload: { value }
});

/** The cc65 Klive found (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o): main probes it, Settings shows it */
export const setCc65InfoAction: ActionCreator = (value) => ({
  type: "SET_CC65_INFO",
  payload: { value }
});

export const setKeyMappingsAction: ActionCreator = (file, value) => ({
  type: "SET_KEY_MAPPINGS",
  payload: { file, value }
});

export const emuSetKeyboardLayoutAction: ActionCreator = (id: string) => ({
  type: "EMU_SET_KEYBOARD_LAYOUT",
  payload: { id }
});

export const incMenuVersionAction: ActionCreator = () => ({
  type: "INC_MENU_VERSION"
});

export const setMachineSpecificAction: ActionCreator = (value: any) => ({
  type: "SET_MACHINE_SPECIFIC",
  payload: { value }
});

export const incExploreViewVersionAction: ActionCreator = () => ({
  type: "INC_EXPLORER_VIEW_VERSION"
});

export const setScriptsStatusAction: ActionCreator = (value: any) => ({
  type: "SET_SCRIPTS_STATUS",
  payload: { value }
});

export const setProjectBuildFileAction: ActionCreator = (flag) => ({
  type: "SET_PROJECT_BUILD_FILE",
  payload: { flag }
});

export const incBuildFileVersionAction: ActionCreator = () => ({
  type: "INC_BUILD_FILE_VERSION"
});

export const setExportDialogInfoAction: ActionCreator = (value: ExportDialogSettings) => ({
  type: "SET_IDE_EXPORT_DIALOG",
  payload: { value }
});

/**
 * The project's annotation sidecar, relative to its folder (`.kliveproject`'s `annotations`). Absent
 * means the default, `annotations.dis` (`dev/patterns/annotations.md`).
 */
export const setProjectAnnotationsAction: ActionCreator = (value: string | undefined) => ({
  type: "SET_PROJECT_ANNOTATIONS",
  payload: { value }
});

export const setWorkspaceSettingsAction: ActionCreator = (id: string, value: any) => ({
  type: "SET_WORKSPACE_SETTINGS",
  payload: { id, value }
});

export const incEmuViewVersionAction: ActionCreator = () => ({
  type: "INC_EMU_VIEW_VERSION"
});

export const resetBackgroundCompileAction: ActionCreator = () => ({
  type: "RESET_BACKGROUND_COMPILE"
});

export const startBackgroundCompileAction: ActionCreator = () => ({
  type: "START_BACKGROUND_COMPILE"
});

export const endBackgroundCompileAction: ActionCreator = (value: any) => ({
  type: "END_BACKGROUND_COMPILE",
  payload: { value }
});

export const setLanguageIntelAction: ActionCreator = (value: any) => ({
  type: "SET_LANGUAGE_INTEL",
  payload: { value }
});

/** A Klive BASIC intel snapshot (`BasicIntelData`), stored under its root file. */
export const setBasicIntelAction: ActionCreator = (value: any) => ({
  type: "SET_BASIC_INTEL",
  payload: { value }
});

// --- Watch expression actions
export const addWatchAction: ActionCreator = (watch: any) => ({
  type: "ADD_WATCH",
  payload: { watch }
});

export const removeWatchAction: ActionCreator = (symbol: string) => ({
  type: "REMOVE_WATCH",
  payload: { symbol }
});

export const clearWatchAction: ActionCreator = () => ({
  type: "CLEAR_WATCH"
});

/**
 * Replaces the whole watch list in one action — used when a project is opened.
 *
 * One action rather than a clear followed by an add per watch, for the same reason
 * `restoreBreakpoints` installs its whole set atomically (see `openFolder` in `main/projects.ts`):
 * every dispatch is forwarded across processes, so a multi-step restore leaves windows observing a
 * half-restored list, and anything the user does in between can be wiped or duplicated.
 */
export const setWatchesAction: ActionCreator = (watches: any[]) => ({
  type: "SET_WATCHES",
  payload: { watches }
});

// --- Source-level watch expressions (the Variables panel, plan §10.8), in the program's language
export const addSourceWatchAction: ActionCreator = (expression: string) => ({
  type: "ADD_SOURCE_WATCH",
  payload: { text: expression }
});

export const removeSourceWatchAction: ActionCreator = (index: number) => ({
  type: "REMOVE_SOURCE_WATCH",
  payload: { index }
});

/** Replaces the list in one action, as `setWatchesAction` does, when a project is opened. */
export const setSourceWatchesAction: ActionCreator = (watches: string[]) => ({
  type: "SET_SOURCE_WATCHES",
  payload: { value: watches }
});

/**
 * Which logpoint groups log (`dev/plans/LOGPOINTS_PLAN.md` §4.2): all, none, or only the listed ones.
 * An absent value means everything on, which is what a project without the setting restores.
 */
/**
 * Which DeZog comment kinds a build turns into breakpoints
 * (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` S6). Absent means both on.
 */
export const setSourceCommentsAction: ActionCreator = (switches?: {
  assertion?: boolean;
  wpmem?: boolean;
}) => ({
  type: "SET_SOURCE_COMMENTS",
  payload: { value: switches }
});

export const setLogpointGroupsAction: ActionCreator = (groups?: {
  enabled: boolean;
  groups?: string[];
}) => ({
  type: "SET_LOGPOINT_GROUPS",
  payload: { value: groups }
});
