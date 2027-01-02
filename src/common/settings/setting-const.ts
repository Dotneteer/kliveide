export const SETTING_EMU_SHOW_TOOLBAR = "emuViewOptions.showToolbar";
export const SETTING_EMU_SHOW_STATUS_BAR = "emuViewOptions.showStatusBar";
export const SETTING_EMU_SHOW_PERFORMANCE_INFO = "emuViewOptions.showPerformanceInfo";
export const SETTING_EMU_SHOW_KEYBOARD = "emuViewOptions.showKeyboard";
export const SETTING_EMU_SHOW_INSTANT_SCREEN = "emuViewOptions.showInstantScreen";
export const SETTING_EMU_SHOW_MEDIA_INFO = "emuViewOptions.showMediaInfo";
export const SETTING_EMU_SHOW_NEXT_LAYERS = "emuViewOptions.showNextLayers";
/** The beam position overlay on the paused screen (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` D8) */
export const SETTING_EMU_SHOW_BEAM_POSITION = "emuViewOptions.showBeamPosition";
export const SETTING_EMU_SCANLINE_EFFECT = "emuOptions.scanlineEffect";
/**
 * Show TV noise instead of a black screen when the ZX80/81 sends no usable sync (a ZX81 running a
 * program in FAST mode, a ZX80 computing): what a real television showed. Off by default.
 */
export const SETTING_EMU_TV_NOISE = "emuOptions.tvNoise";
export const SETTING_EMU_ZOOM_STEP = "emuOptions.zoomStep";
export const SETTING_EMU_MOUSE_CAPTURE = "emuOptions.mouseCapture";
export const SETTING_EMU_MOUSE_SHOW_POINTER = "emuOptions.mouseShowPointer";
export const SETTING_EMU_MOUSE_SENSITIVITY = "emuOptions.mouseSensitivity";
export const SETTING_EMU_JOYSTICK_BINDINGS = "emuOptions.joystickBindings";
export const SETTING_EMU_MACHINE_FAVORITES = "emuOptions.machineFavorites";
export const SETTING_EMU_FAST_LOAD = "emuOptions.fastLoad";
/** The HT-1080Z's VIDEO CUT switch, which blanks the picture (`dev/plans/HT1080Z_PLAN.md` §6): off */
export const SETTING_EMU_HT_VIDEO_CUT = "emuOptions.ht1080zVideoCut";
/** The HT-1080Z's dash: a CPU access to video RAM blanks cells at the beam (D7): on */
export const SETTING_EMU_HT_CPU_DASH = "emuOptions.ht1080zCpuDash";
/** The Southern Cross's SLOW clock: off, 4 MHz */
export const SETTING_EMU_SC_SLOW_CLOCK = "emuOptions.southernCrossSlowClock";
/** The Southern Cross's front panel shows the latches, not the persisted lights (§3.2): off */
export const SETTING_EMU_SC_LATCH_VIEW = "emuOptions.southernCrossLatchView";
/** The TEC-1 front panel shows the display latches as they are now (`TEC1_LATCH_VIEW`) */
export const SETTING_EMU_TEC1_LATCH_VIEW = "emuOptions.tec1LatchView";
/** ZX Spectrum 16K/48K/128K: late ("alternate") ULA timing, one T-state later (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phase 4): off */
export const SETTING_EMU_ULA_LATE_TIMING = "emuOptions.ulaLateTiming";
/** ZX Spectrum 16K/48K/128K: the snow effect (Phase 5): on */
export const SETTING_EMU_ULA_SNOW = "emuOptions.ulaSnow";
// --- The ZX Spectrum Next output Klive plays: "jack", "speaker" or "hdmi" (`next-audio-output.ts`)
export const SETTING_EMU_NEXT_AUDIO_OUTPUT = "emuOptions.nextAudioOutput";
// --- The ZX Spectrum Next's real-time clock: what it follows, and keeping it between sessions
export const SETTING_EMU_NEXT_RTC_CLOCK = "emuOptions.nextRtcClock";
export const SETTING_EMU_NEXT_RTC_KEEP = "emuOptions.nextRtcKeep";
/** Reverse debugging in debug sessions (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D2): on by default */
export const SETTING_EMU_REVERSE_DEBUGGING = "emuOptions.reverseDebugging";
/** The reverse-debugging keyframe budget in MB (D6); 0: the smaller of 512 MB and 1/16 of memory */
export const SETTING_EMU_REVERSE_DEBUG_MEMORY_MB = "emuOptions.reverseDebugMemoryMb";
/*
 * Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D6, T11, §4.3)
 */
/** Clear the profile when a machine starts from Stopped (as DeZog does): on by default */
export const SETTING_EMU_PROFILE_RESET_ON_START = "emuOptions.profileResetOnStart";
/** Clear the profile after a code-injection flow, so the ROM's boot is not counted (T11, Q3): on */
export const SETTING_EMU_PROFILE_RESET_AFTER_INJECTION = "emuOptions.profileResetAfterInjection";
/** Keep execution, read and write counts as well as the flags (D2, Q1): on */
export const SETTING_EMU_PROFILE_COUNTERS = "emuOptions.profileCounters";
/** Tint covered source lines' background as well as marking the strip (D12): on */
export const SETTING_IDE_COVERAGE_LINE_TINT = "ideViewOptions.coverageLineTint";
/** The profiler's hints at each routine's first line (`dev/plans/PROFILER_PLAN.md` D15): on */
export const SETTING_IDE_PROFILER_INLAYS = "ideViewOptions.profilerInlays";
/**
 * The Klive 6502 assembler accepts the NMOS 6502's undocumented instructions (`lax`, `sax`, `slo`,
 * `nop #n`...); off, they are errors (M1005). A project's own value wins over the user's: off
 */
export const SETTING_ASM6502_UNDOCUMENTED = "asm6502.undocumentedInstructions";
/** The TR-DOS ROM file the Pentagon's Beta 128 boots (`dev/plans/BETA128_TRDOS_PLAN.md` Q1): Klive cannot ship it */
export const SETTING_EMU_TRDOS_ROM = "emuOptions.trdosRomFile";
/** The 8K esxDOS ROM the DivMMC boots (`dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md` C5): Klive cannot ship it */
export const SETTING_EMU_ESXDOS_ROM = "emuOptions.esxDosRomFile";
/**
 * An Interface 1 ROM file that replaces the shipped v2 ROM (`dev/plans/MICRODRIVE_PLAN.md` Q1): empty means
 * the shipped `if1-2.rom`
 */
export const SETTING_EMU_IF1_ROM = "emuOptions.interface1RomFile";
/** Run unthrottled while a Microdrive's motor runs (`dev/plans/MICRODRIVE_PLAN.md` §3 M6, Q6): off */
export const SETTING_EMU_FAST_MICRODRIVE = "emuOptions.fastMicrodrive";
/** The TC2048 ROM file the Timex boots (`dev/plans/TIMEX_SCORPION_PLAN.md` P5): Klive cannot ship it */
export const SETTING_EMU_TC2048_ROM = "emuOptions.tc2048RomFile";
/** The TC2068's and TS2068's 24K ROM files (the HOME ROM, then the EXROM); Klive cannot ship them */
export const SETTING_EMU_TC2068_ROM = "emuOptions.tc2068RomFile";
export const SETTING_EMU_TS2068_ROM = "emuOptions.ts2068RomFile";
/** The Scorpion ZS-256's 64K ROM file (`dev/plans/TIMEX_SCORPION_PLAN.md` G9.4c); Klive cannot ship it */
export const SETTING_EMU_SCORPION_ROM = "emuOptions.scorpionRomFile";
export const SETTING_EMU_STAY_ON_TOP = "emuOptions.stayOnTop";
export const SETTING_EMU_STEP_IN_INTERRUPTS = "emuOptions.sourceStepStopsInInterrupts";
export const SETTING_EMU_STOP_ON_ERRORS = "emuOptions.stopOnRuntimeErrors";
export const SETTING_EMU_JUST_MY_CODE = "emuOptions.justMyCode";
export const SETTING_EMU_KEYBOARD_LAYOUT = "emuOptions.keyboardLayout";
export const SETTING_EMU_KEYBOARD_HEIGHT = "emuOptions.keyboardPanelHeight";
/** Where the ZX Spectrum Next distributions are (`NextDistroLocations`) */
export const SETTING_NEXT_DISTRO_LOCATIONS = "emuOptions.nextDistroLocations";
export const SETTING_EMU_KEYBOARD_HEIGHTS = "emuOptions.keyboardPanelHeights";
/** The audio mixer's mute, solo and fader per channel, keyed by machine ID (`AudioMixerSettingsByMachine`) */
export const SETTING_EMU_AUDIO_MIXER = "emuOptions.audioMixer";
export const SETTING_IDE_SHOW_TOOLBAR = "ideViewOptions.showToolbar";
// --- The File Manager (`dev/ai/file-manager.md`, D7)
export const SETTING_FM_SHOW_HIDDEN = "ideViewOptions.fileManagerShowHidden";
export const SETTING_FM_DELETE_PERMANENTLY = "ideViewOptions.fileManagerDeletePermanently";
export const SETTING_IDE_SHOW_STATUS_BAR = "ideViewOptions.showStatusBar";
export const SETTING_IDE_SHOW_SIDEBAR = "ideViewOptions.showSidebar";
export const SETTING_IDE_SIDEBAR_TO_RIGHT = "ideViewOptions.sideBarToRight";
export const SETTING_IDE_SHOW_TOOLS = "ideViewOptions.showTools";
export const SETTING_IDE_TOOLS_ON_TOP = "ideViewOptions.toolPanelsOnTop";
export const SETTING_IDE_MAXIMIZE_TOOLS = "ideViewOptions.maximizeTools";
export const SETTING_IDE_SYNC_BREAKPOINTS = "ideViewOptions.syncBreakpoints";
export const SETTING_IDE_BP_GROUP_BY_KIND = "ideViewOptions.breakpointsGroupByKind";
export const SETTING_IDE_SIDEBAR_WIDTH = "ideViewOptions.sideBarWidth";
export const SETTING_IDE_TOOLPANEL_HEIGHT = "ideViewOptions.toolPanelHeight";
export const SETTING_IDE_ACTIVE_TOOL = "ideViewOptions.activeTool";
export const SETTING_IDE_ACTIVE_OUTPUT_PANE = "ideViewOptions.activeOutputPane";
export const SETTING_IDE_OPEN_LAST_PROJECT = "ideBehavior.openLastProject";
export const SETTING_IDE_CLOSE_EMU = "ideBehavior.closeEmuWithIde";
/** Give the emulator window the keyboard focus once Run or Debug has started the program: on */
export const SETTING_IDE_FOCUS_EMU_ON_RUN = "ideBehavior.focusEmuOnRun";
/** Save the .nex file of each ZX Spectrum Next build in the project folder: on */
export const SETTING_IDE_NEX_TO_PROJECT = "ideBehavior.saveNexToProject";
/** The folder of that file, relative to the project folder (`@common/utils/nex-output-folder`) */
export const SETTING_IDE_NEX_OUTPUT_FOLDER = "ideBehavior.nexOutputFolder";
export const SETTING_IDE_NAV_RECORD_TAB_SWITCH = "ideBehavior.navRecordTabSwitches";
// --- The display language (`dev/ai/localization.md`, D8): "system" or a `languages.ts` id
export const SETTING_IDE_LANGUAGE = "ideViewOptions.language";
// --- Every text shows its translation key (`dev/ai/localization.md`, "The tooling")
export const SETTING_IDE_I18N_SHOW_KEYS = "ideViewOptions.i18nShowKeys";
export const SETTING_PANEL_FONT_FAMILY = "panelOptions.fontFamily";
export const SETTING_PANEL_FONT_SIZE = "panelOptions.fontSize";
export const SETTING_EDITOR_FONT_SIZE = "editorOptions.fontSize";
export const SETTING_EDITOR_FONT_FAMILY = "editorOptions.fontFamily";
export const SETTING_EDITOR_AUTOCOMPLETE = "editorOptions.autoComplete";
export const SETTING_EDITOR_TABSIZE = "editorOptions.tabSize";
export const SETTING_EDITOR_INSERT_SPACES = "editorOptions.insertSpaces";
export const SETTING_EDITOR_RENDER_WHITESPACE = "editorOptions.renderWhitespaces";
export const SETTING_EDITOR_SHOW_MINIMAP = "editorOptions.showMinimap";
export const SETTING_EDITOR_DETECT_INDENTATION = "editorOptions.detectIndentation";
export const SETTING_EDITOR_SELECTION_HIGHLIGHT = "editorOptions.enableSelectionHighlight";
export const SETTING_EDITOR_OCCURRENCES_HIGHLIGHT = "editorOptions.enableOccurrencesHighlight";
export const SETTING_EDITOR_QUICK_SUGGESTION_DELAY = "editorOptions.quickSuggestionDelay";
export const SETTING_EDITOR_ALLOW_BACKGROUND_COMPILE = "editorOptions.allowBackgroundCompile";
