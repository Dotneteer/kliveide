import { Setting } from "@abstractions/Setting";
import { DEFAULT_MONOSPACE_FONT_ID } from "@common/settings/monospace-fonts";
import {
  DEFAULT_EDITOR_FONT_SIZE,
  DEFAULT_PANEL_FONT_SIZE
} from "@common/settings/font-sizes";
import { DEFAULT_NEX_OUTPUT_FOLDER } from "@common/utils/nex-output-folder";
import { PANE_ID_EMU } from "@common/integration/constants";
import { DEFAULT_ZOOM_STEP } from "@common/settings/zoom-steps";
import {
  DEFAULT_MOUSE_CAPTURE_ENABLED,
  DEFAULT_MOUSE_SENSITIVITY,
  DEFAULT_MOUSE_POINTER_DISPLAY
} from "@common/settings/mouse-capture";
import { DEFAULT_JOYSTICK_BINDINGS } from "@common/settings/joystick-bindings";
import { DEFAULT_NEXT_AUDIO_OUTPUT } from "@common/settings/next-audio-output";
import { DEFAULT_NEXT_RTC_CLOCK } from "@common/settings/next-rtc-clock";
import {
  SETTING_EMU_FAST_LOAD,
  SETTING_EMU_HT_CPU_DASH,
  SETTING_EMU_HT_VIDEO_CUT,
  SETTING_EMU_SC_SLOW_CLOCK,
  SETTING_EMU_SC_LATCH_VIEW,
  SETTING_EMU_TEC1_LATCH_VIEW,
  SETTING_EMU_ULA_LATE_TIMING,
  SETTING_EMU_ULA_SNOW,
  SETTING_EMU_NEXT_AUDIO_OUTPUT,
  SETTING_EMU_NEXT_RTC_CLOCK,
  SETTING_EMU_NEXT_RTC_KEEP,
  SETTING_EMU_REVERSE_DEBUGGING,
  SETTING_EMU_REVERSE_DEBUG_MEMORY_MB,
  SETTING_EMU_PROFILE_RESET_ON_START,
  SETTING_EMU_PROFILE_RESET_AFTER_INJECTION,
  SETTING_EMU_PROFILE_COUNTERS,
  SETTING_IDE_COVERAGE_LINE_TINT,
  SETTING_IDE_PROFILER_INLAYS,
  SETTING_ASM6502_UNDOCUMENTED,
  SETTING_EMU_TRDOS_ROM,
  SETTING_EMU_ESXDOS_ROM,
  SETTING_EMU_IF1_ROM,
  SETTING_EMU_FAST_MICRODRIVE,
  SETTING_EMU_TC2048_ROM,
  SETTING_EMU_TC2068_ROM,
  SETTING_EMU_TS2068_ROM,
  SETTING_EMU_SCORPION_ROM,
  SETTING_EMU_KEYBOARD_LAYOUT,
  SETTING_EMU_SHOW_BEAM_POSITION,
  SETTING_EMU_SHOW_INSTANT_SCREEN,
  SETTING_EMU_SHOW_KEYBOARD,
  SETTING_EMU_SHOW_MEDIA_INFO,
  SETTING_EMU_SHOW_NEXT_LAYERS,
  SETTING_EMU_SHOW_STATUS_BAR,
  SETTING_EMU_SHOW_TOOLBAR,
  SETTING_EMU_STAY_ON_TOP,
  SETTING_EMU_STEP_IN_INTERRUPTS,
  SETTING_EMU_STOP_ON_ERRORS,
  SETTING_EMU_JUST_MY_CODE,
  SETTING_EMU_SCANLINE_EFFECT,
  SETTING_EMU_TV_NOISE,
  SETTING_EMU_ZOOM_STEP,
  SETTING_EMU_MOUSE_CAPTURE,
  SETTING_EMU_MOUSE_SHOW_POINTER,
  SETTING_EMU_MOUSE_SENSITIVITY,
  SETTING_EMU_JOYSTICK_BINDINGS,
  SETTING_EMU_MACHINE_FAVORITES,
  SETTING_IDE_ACTIVE_OUTPUT_PANE,
  SETTING_IDE_ACTIVE_TOOL,
  SETTING_IDE_CLOSE_EMU,
  SETTING_IDE_FOCUS_EMU_ON_RUN,
  SETTING_IDE_NEX_TO_PROJECT,
  SETTING_IDE_NEX_OUTPUT_FOLDER,
  SETTING_IDE_NAV_RECORD_TAB_SWITCH,
  SETTING_IDE_LANGUAGE,
  SETTING_IDE_I18N_SHOW_KEYS,
  SETTING_EDITOR_FONT_SIZE,
  SETTING_EDITOR_FONT_FAMILY,
  SETTING_PANEL_FONT_FAMILY,
  SETTING_PANEL_FONT_SIZE,
  SETTING_IDE_MAXIMIZE_TOOLS,
  SETTING_IDE_OPEN_LAST_PROJECT,
  SETTING_IDE_SHOW_SIDEBAR,
  SETTING_IDE_SHOW_STATUS_BAR,
  SETTING_IDE_SHOW_TOOLBAR,
  SETTING_IDE_SHOW_TOOLS,
  SETTING_IDE_SIDEBAR_TO_RIGHT,
  SETTING_IDE_SIDEBAR_WIDTH,
  SETTING_IDE_SYNC_BREAKPOINTS,
  SETTING_IDE_BP_GROUP_BY_KIND,
  SETTING_FM_SHOW_HIDDEN,
  SETTING_FM_DELETE_PERMANENTLY,
  SETTING_IDE_TOOLPANEL_HEIGHT,
  SETTING_IDE_TOOLS_ON_TOP,
  SETTING_EDITOR_AUTOCOMPLETE,
  SETTING_EDITOR_TABSIZE,
  SETTING_EDITOR_INSERT_SPACES,
  SETTING_EDITOR_RENDER_WHITESPACE,
  SETTING_EDITOR_SHOW_MINIMAP,
  SETTING_EDITOR_DETECT_INDENTATION,
  SETTING_EDITOR_SELECTION_HIGHLIGHT,
  SETTING_EDITOR_OCCURRENCES_HIGHLIGHT,
  SETTING_EMU_KEYBOARD_HEIGHT,
  SETTING_EMU_AUDIO_MIXER,
  SETTING_EMU_KEYBOARD_HEIGHTS,
  SETTING_NEXT_DISTRO_LOCATIONS,
  SETTING_EMU_SHOW_PERFORMANCE_INFO,
  SETTING_EDITOR_QUICK_SUGGESTION_DELAY,
  SETTING_EDITOR_ALLOW_BACKGROUND_COMPILE
} from "@common/settings/setting-const";

/*
 * The registered settings. Their `title` and `description` are English documentation for
 * developers and are not shown anywhere: the Settings dialog shows its rows' own translated texts
 * (`settings-pages.ts`, `en/settings.json`), and a menu checkbox passes its own label
 * (`createBooleanSettingsMenu`). So they are deliberately not translation keys
 * (`dev/ai/localization.md`).
 */
const settingDefinitions: Setting[] = [
  {
    id: SETTING_EMU_SHOW_TOOLBAR,
    title: "Show the Toolbar",
    description: "Show or hide the toolbar in the Emulator view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_STATUS_BAR,
    title: "Show the Status Bar",
    description: "Show or hide the status bar in the Emulator view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_PERFORMANCE_INFO,
    title: "Show Performance Info in the Status Bar",
    description:
      "Show or hide the frame times, frame count and PC value on the left of the Emulator " +
      "view's status bar. The machine name and clock frequency stay visible either way.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_KEYBOARD,
    title: "Show the Virtual Keyboard",
    description: "Show or hide the virtual keyboard in the Emulator view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_INSTANT_SCREEN,
    title: "Show the Instant Screen",
    description: "Show or hide the instant screen in the Emulator view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_BEAM_POSITION,
    title: "Show the Beam Position",
    description:
      "While the machine is paused, show where the raster beam is on the emulator screen: a line " +
      "across its row, its position (line, tact, frame tact), and the part of the picture still " +
      "showing the previous frame. The paused picture is drawn up to the beam first.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_MEDIA_INFO,
    title: "Show Media Information",
    description:
      "Show or hide the strip under the ZX Spectrum 48K/128K/+2E/+3E screen that names the " +
      "inserted tape file and, on models with floppy drives, the disk file in each drive.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SHOW_NEXT_LAYERS,
    title: "Show Layers",
    description:
      "Show or hide the strip under the ZX Spectrum Next screen that hides, solos and probes the " +
      "video layers (ULA, tilemap, Layer 2, sprites) in priority order. Toggling a layer from the " +
      "Machine menu or the layers command shows it.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SCANLINE_EFFECT,
    title: "Scanline Effect Intensity",
    description: "Intensity of the CRT scanline effect (off, 50%, 25%, or 12.5%).",
    type: "string",
    defaultValue: "off",
    saveWithIde: true,
    boundTo: "emu"
  },
  // --- The ZX Spectrum ULA's timing variants (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phases 4, 5)
  {
    id: SETTING_EMU_ULA_LATE_TIMING,
    title: "Late ULA Timing",
    description:
      "ZX Spectrum 16K, 48K and 128K: run the ULA one T-state later against the interrupt, as many " +
      "real machines do (\"late\" or \"alternate\" timing). Contention, the screen reads, the border " +
      "and the floating bus all move by one T-state. Off: the documented (\"early\") timings.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_NEXT_AUDIO_OUTPUT,
    title: "ZX Spectrum Next Sound Output",
    description:
      "Which of the Next's sound outputs Klive plays: the audio jack (the default; a very loud mix " +
      "wraps around as on the real jack), the internal speaker (one mono mix, switched by NextReg $08 " +
      "bit 4, or only the beeper with NextReg $06 bit 6), or HDMI (the whole sum, silenced by NextReg " +
      "$09 bit 2).",
    type: "string",
    defaultValue: DEFAULT_NEXT_AUDIO_OUTPUT,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_NEXT_RTC_CLOCK,
    title: "ZX Spectrum Next Real-Time Clock",
    description:
      "What the Next's real-time clock follows: the host's clock (the default; the real time, as the " +
      "battery-backed chip shows it) or emulated time (stops while the debugger pauses, runs fast or " +
      "slow with the emulator).",
    type: "string",
    defaultValue: DEFAULT_NEXT_RTC_CLOCK,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_NEXT_RTC_KEEP,
    title: "Keep the ZX Spectrum Next's Clock",
    description:
      "Keep the Next's real-time clock (a time set with .time or .date, and its 56 bytes of RAM) " +
      "between sessions, as the battery on a real board does. Each Next model keeps its own.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_ULA_SNOW,
    title: "Snow Effect",
    description:
      "ZX Spectrum 16K, 48K and 128K: with the I register pointing at contended memory, the CPU's " +
      "memory refresh disturbs the ULA's screen reads and the picture shows 'snow', as on the real " +
      "machine. Turn it off for programs that set I there and should not show it.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TV_NOISE,
    title: "Show TV Noise Without Sync",
    description:
      "When a ZX80 or ZX81 sends no usable sync (a ZX81 running a program in FAST mode, a ZX80 " +
      "while it computes), show the noise a real television showed instead of a black screen. " +
      "Only the display changes: the machine and its picture are not affected.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_ZOOM_STEP,
    title: "Screen Zoom Steps",
    description:
      "Granularity of the emulator screen's fit to its panel: 1 (whole steps), 0.5 (half steps) " +
      "or 0.25 (quarter steps).",
    type: "number",
    defaultValue: DEFAULT_ZOOM_STEP,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_MOUSE_CAPTURE,
    title: "Capture the mouse",
    description:
      "Let the emulator take the host mouse, so it can drive the machine's own mouse. While " +
      "captured the host cursor is hidden; press Esc to release it.",
    type: "boolean",
    defaultValue: DEFAULT_MOUSE_CAPTURE_ENABLED,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_MOUSE_SHOW_POINTER,
    title: "Show the captured pointer",
    description:
      "When to draw Klive's own pointer over the screen while the mouse is captured: always, " +
      "only while no program on the machine reads the mouse, or never.",
    type: "string",
    defaultValue: DEFAULT_MOUSE_POINTER_DISPLAY,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_MOUSE_SENSITIVITY,
    title: "Mouse sensitivity",
    description:
      "How far the machine's pointer travels for a given movement of the host mouse. Separate " +
      "from the machine's own DPI setting, which software controls.",
    type: "number",
    defaultValue: DEFAULT_MOUSE_SENSITIVITY,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_JOYSTICK_BINDINGS,
    title: "Joystick bindings",
    description:
      "Which host key drives each pin of the machine's two joystick connectors, and whether each " +
      "connector is driven by the keyboard, a gamepad, or nothing.",
    type: "object",
    defaultValue: DEFAULT_JOYSTICK_BINDINGS,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_MACHINE_FAVORITES,
    title: "Favourite machines",
    description:
      "The models listed in the Machine > Machine type menu, in menu order, each optionally followed " +
      "by a separator. Edited in the Select Machine dialog; absent means the built-in defaults.",
    type: "array",
    defaultValue: undefined,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_ESXDOS_ROM,
    title: "esxDOS ROM file",
    description:
      "The 8K esxDOS ROM the DivMMC interface boots on the 48K, the 128K and the +2A/+3. Klive cannot " +
      "ship it, so the DivMMC works once you name your own copy.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_FAST_MICRODRIVE,
    title: "Fast Microdrive",
    description:
      "While a Microdrive's motor runs, the emulator runs as fast as it can. The emulated timing is " +
      "unchanged, so the Interface 1 ROM works as at real speed.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_IF1_ROM,
    title: "Interface 1 ROM file",
    description:
      "An 8K ZX Interface 1 ROM that replaces the second-edition ROM Klive ships, for example the " +
      "first edition. Empty means the shipped ROM.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TRDOS_ROM,
    title: "TR-DOS ROM file",
    description:
      "The 16K TR-DOS ROM the Pentagon 128's Beta 128 disk interface boots. Klive cannot ship it " +
      "(its rights are unclear), so the Pentagon's disks are available once you name your own copy.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TC2048_ROM,
    title: "TC2048 ROM file",
    description:
      "The 16K ROM the Timex Computer 2048 boots. Klive cannot ship Timex's ROM (its rights are " +
      "unclear), so without your own copy the TC2048 boots the Sinclair 48K ROM, which differs from " +
      "it only by a hook that clears port $FF when it starts up.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TC2068_ROM,
    title: "TC2068 ROM file",
    description:
      "The 24K ROM the Timex Computer 2068 boots: its 16K HOME ROM followed by its 8K EXROM. Klive " +
      "cannot ship it; without it the TC2068 boots the Sinclair 48K ROM and has no EXROM.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TS2068_ROM,
    title: "TS2068 ROM file",
    description:
      "The 24K ROM the Timex Sinclair 2068 boots: its 16K HOME ROM followed by its 8K EXROM. Klive " +
      "cannot ship it; without it the TS2068 boots the Sinclair 48K ROM and has no EXROM.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SCORPION_ROM,
    title: "Scorpion ZS-256 ROM file",
    description:
      "The 64K ROM the Scorpion ZS-256 boots: the 128K editor, 48K BASIC, the service monitor and " +
      "TR-DOS. Klive cannot ship it; without it the Scorpion boots the 128K ROMs and takes TR-DOS " +
      "from the TR-DOS ROM file.",
    type: "string",
    defaultValue: "",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_FAST_LOAD,
    title: "Fast load",
    description: "Allows the emulator fast tape load mode.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  // --- The HT-1080Z's video switches (`dev/plans/HT1080Z_PLAN.md` §6, D7)
  {
    id: SETTING_EMU_HT_VIDEO_CUT,
    title: "HT-1080Z VIDEO CUT",
    description: "The HT-1080Z's VIDEO CUT switch: the picture is blanked while the machine runs on.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_HT_CPU_DASH,
    title: "HT-1080Z video RAM access dash",
    description:
      "When the CPU reads or writes the HT-1080Z's video RAM, the character cells at the beam are blanked, as on the real machine.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  // --- The Southern Cross's clock and front panel view
  {
    id: SETTING_EMU_SC_SLOW_CLOCK,
    title: "Southern Cross SLOW clock",
    description: "The Southern Cross runs at its SLOW clock instead of 4 MHz, slow enough to watch the display being multiplexed.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_SC_LATCH_VIEW,
    title: "Southern Cross latch view",
    description:
      "The Southern Cross front panel shows what the display latches light at this instant, at full brightness, instead of what the eye sees of the multiplexed scan.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_TEC1_LATCH_VIEW,
    title: "TEC-1 latch view",
    description:
      "The TEC-1 front panel shows what the display latches light at this instant, at full brightness, instead of what the eye sees of the multiplexed scan.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  // --- Reverse debugging (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D2, D6)
  {
    id: SETTING_EMU_REVERSE_DEBUGGING,
    title: "Reverse Debugging",
    description:
      "Debug sessions keep a timeline of keyframes and inputs, so the debugger can go back to any " +
      "earlier instruction with the whole machine as it was then.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_REVERSE_DEBUG_MEMORY_MB,
    title: "Reverse Debugging Memory (MB)",
    description:
      "The memory the reverse-debugging timeline may use, 64 to 2048 MB; when it is full, the oldest " +
      "part of the timeline goes. 0: the smaller of 512 MB and a sixteenth of the computer's memory.",
    type: "number",
    defaultValue: 0,
    saveWithIde: true,
    boundTo: "emu"
  },
  // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D6, T11)
  {
    id: SETTING_EMU_PROFILE_RESET_ON_START,
    title: "Clear Coverage When the Machine Starts",
    description: "Code coverage and the heat map start over when the machine starts from Stopped.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_PROFILE_RESET_AFTER_INJECTION,
    title: "Clear Coverage After Code Injection",
    description:
      "When a program is started by injecting it, coverage starts after the ROM has booted to the " +
      "injection point, so the boot does not show as covered.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_PROFILE_COUNTERS,
    title: "Count Executions, Reads and Writes",
    description:
      "Coverage also counts how often each byte was executed, read and written, and the time each " +
      "instruction took. Off: only whether it happened, which costs less.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_IDE_COVERAGE_LINE_TINT,
    title: "Tint Covered Source Lines",
    description: "Covered source lines get a tinted background as well as the coverage strip.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_PROFILER_INLAYS,
    title: "Show Profile Hints in the Editor",
    description:
      "With a profile present, each routine's first line shows its share of the time and its calls " +
      "(\"9.4% · 1,204 calls\").",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_ASM6502_UNDOCUMENTED,
    title: "Undocumented 6502 Instructions",
    description:
      "The Klive 6502 assembler accepts the NMOS 6502's undocumented instructions (lax, sax, slo, nop #n...).",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  // --- Source-level debugging of a compiled program (Klive BASIC, plan §10.2.7, §10.10, §10.12)
  {
    id: SETTING_EMU_STEP_IN_INTERRUPTS,
    title: "Stop in Interrupt Handlers While Stepping",
    description:
      "Source steps also stop at statements of interrupt handlers (a BASIC SUB installed as an IM2 " +
      "handler). Off: a handler taken during a step runs outside it. Breakpoints always stop.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_STOP_ON_ERRORS,
    title: "Stop at Runtime Errors",
    description:
      "A debug run of a compiled program stops where it raises a BASIC error, before the ROM " +
      "prints the report, and shows the statement that raised it.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_JUST_MY_CODE,
    title: "Just My Code",
    description:
      "Source stepping runs through the standard library as it runs through the runtime. Off: " +
      "stepping also stops in the library's statements.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_STAY_ON_TOP,
    title: "Keep Emulator on Top",
    description: "Allows the emulator to stay on top of other windows.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_KEYBOARD_LAYOUT,
    title: "Keyboard Layout",
    description: "Keyboard layout for the emulator.",
    type: "string",
    defaultValue: "uk",
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    id: SETTING_EMU_KEYBOARD_HEIGHT,
    title: "(keyboard height)",
    type: "string",
    defaultValue: "33%",
    saveWithIde: true,
    volatile: true
  },
  {
    // --- The audio mixer: each machine type's channels' mute, solo
    // --- and fader, keyed by machine ID, then by channel ID (`AudioMixerSettingsByMachine`)
    id: SETTING_EMU_AUDIO_MIXER,
    title: "Audio mixer",
    description: "Each machine type's audio mixer: which sound sources are muted or soloed, and their levels.",
    type: "object",
    defaultValue: {},
    saveWithIde: true,
    boundTo: "emu"
  },
  {
    // --- The folder of each downloaded ZX Spectrum Next distribution (`NextDistroLocations`)
    id: SETTING_NEXT_DISTRO_LOCATIONS,
    title: "(ZX Spectrum Next distributions)",
    type: "object",
    defaultValue: {},
    saveWithIde: true,
    volatile: true
  },
  {
    // --- Each machine's keyboard height, keyed by machine ID (issue #1377). A machine with no
    // --- entry yet uses SETTING_EMU_KEYBOARD_HEIGHT, the height last set on any machine.
    id: SETTING_EMU_KEYBOARD_HEIGHTS,
    title: "(keyboard height per machine)",
    type: "object",
    defaultValue: {},
    saveWithIde: true,
    volatile: true
  },
  {
    id: SETTING_IDE_SHOW_TOOLBAR,
    title: "Show the Toolbar",
    description: "Show or hide the toolbar in the IDE view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SHOW_STATUS_BAR,
    title: "Show the Status Bar",
    description: "Show or hide the status bar in the IDE view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SHOW_SIDEBAR,
    title: "Show the Sidebar",
    description: "Show or hide the sidebar in the IDE view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SIDEBAR_TO_RIGHT,
    title: "Move the Sidebar to the Right",
    description: "Moves the sidebar to the right side of the IDE view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SHOW_TOOLS,
    title: "Show Command and Output",
    description: "Displays the command and output panels in the IDE view.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_TOOLS_ON_TOP,
    title: "Move Commands and Output to the top",
    description: "Moves the command and output panels to the top of the IDE view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_MAXIMIZE_TOOLS,
    title: "Maximize Commands and Output",
    description: "Maximizes the command and output panels in the IDE view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_FM_SHOW_HIDDEN,
    title: "File Manager: Show Hidden Files",
    description: "Show hidden files (names starting with a dot) in new File Manager panes.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_FM_DELETE_PERMANENTLY,
    title: "File Manager: Delete Permanently",
    description: "Delete this computer's files for good instead of moving them to the trash.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SYNC_BREAKPOINTS,
    title: "Sync the Source with the Current Breakpoint",
    description: "Sync the source with the current breakpoint in the IDE view.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_BP_GROUP_BY_KIND,
    title: "Group Breakpoints by Kind",
    description:
      "Show the Breakpoints view grouped under a header per breakpoint kind. Turning this off " +
      "hides the headers; it does not change the order of the rows.",
    type: "boolean",
    // --- On by default: grouping is the right shape for a mixed set, and it is also what makes
    // --- the six type icons learnable. The toggle is for someone watching one routine, where the
    // --- single header costs a row and says nothing.
    defaultValue: true,
    // --- Bound to the IDE, not to a project: a view preference that travelled in `.kliveproject`
    // --- would be shared through source control.
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_SIDEBAR_WIDTH,
    title: "(Sidebar width)",
    type: "string",
    defaultValue: "25%",
    saveWithIde: true,
    volatile: true
  },
  {
    id: SETTING_IDE_TOOLPANEL_HEIGHT,
    title: "(Toolpanel height)",
    type: "string",
    defaultValue: "33%",
    saveWithIde: true,
    volatile: true
  },
  {
    id: SETTING_IDE_ACTIVE_TOOL,
    title: "(active tool)",
    type: "string",
    defaultValue: "commands",
    saveWithIde: true,
    volatile: true
  },
  {
    id: SETTING_IDE_ACTIVE_OUTPUT_PANE,
    title: "(active output pane)",
    type: "string",
    defaultValue: PANE_ID_EMU,
    saveWithIde: true,
    volatile: true
  },
  {
    id: SETTING_IDE_OPEN_LAST_PROJECT,
    title: "Open the last project at startup",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_CLOSE_EMU,
    title: "Close Emulator when IDE is closed",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_FOCUS_EMU_ON_RUN,
    title: "Focus the emulator after Run or Debug",
    description:
      "When Run or Debug has started the program, the emulator window gets the keyboard focus, so the keys you press reach the machine.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_NEX_TO_PROJECT,
    title: "Save the .nex file in the project folder",
    description: "Each successful ZX Spectrum Next build saves its .nex file in the project folder.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_NEX_OUTPUT_FOLDER,
    title: "Folder of the .nex file",
    description: "The folder of the .nex file, relative to the project folder; empty for the project folder itself.",
    type: "string",
    defaultValue: DEFAULT_NEX_OUTPUT_FOLDER,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_NAV_RECORD_TAB_SWITCH,
    title: "Record tab switches in the navigation history",
    description:
      "Switching documents with a tab, the Open Editors panel or the Explorer adds a Go Back / Go Forward location.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_IDE_LANGUAGE,
    title: "Display Language",
    description:
      "The language of Klive's menus, dialogs and panels: \"system\" follows the operating system, " +
      "or a language id (en). Technical names stay in English.",
    type: "string",
    defaultValue: "system",
    saveWithIde: true
  },
  {
    id: SETTING_IDE_I18N_SHOW_KEYS,
    title: "Show Translation Keys",
    description: "Show every translated text as its translation key, to find the entry to fix.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true
  },
  {
    id: SETTING_PANEL_FONT_FAMILY,
    title: "Panel Font",
    description:
      "Monospace font used by the monitoring panels and views (memory, disassembly, CPU, ULA and " +
      "the rest). Chosen from the same list as the editor font; the choices offered depend on the " +
      "platform.",
    type: "string",
    defaultValue: DEFAULT_MONOSPACE_FONT_ID,
    saveWithIde: true,
  },
  {
    id: SETTING_PANEL_FONT_SIZE,
    title: "Panel Font Size",
    description:
      "Font size, in pixels, of the data shown by the monitoring panels and views. Panel titles, " +
      "tabs and the status bar keep their own size, just as the editor's font size leaves the " +
      "chrome around it alone.",
    type: "number",
    defaultValue: DEFAULT_PANEL_FONT_SIZE,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_FONT_FAMILY,
    title: "Font Family",
    description: "Monospace font used by the editor. The choices offered depend on the platform.",
    type: "string",
    defaultValue: DEFAULT_MONOSPACE_FONT_ID,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_FONT_SIZE,
    title: "Font Size",
    description: "Font size for the editor.",
    type: "number",
    defaultValue: DEFAULT_EDITOR_FONT_SIZE,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_AUTOCOMPLETE,
    title: "Enable AutoComplete",
    description: "Enable or disable the auto-complete feature in the editor.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_TABSIZE,
    title: "Tab size",
    description: "Number of spaces per tab in the editor.",
    type: "number",
    defaultValue: 4,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_INSERT_SPACES,
    title: "Insert Spaces Instead of Tabs",
    description: "Use spaces instead of tabs for indentation.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_RENDER_WHITESPACE,
    title: "Render whitespace characters",
    description: "Render whitespace characters in the editor.",
    type: "string",
    defaultValue: "none",
    saveWithIde: true,
  },
  {
    // --- Issue #1742: toggled from View › Minimap and the Settings dialog's Editor page
    id: SETTING_EDITOR_SHOW_MINIMAP,
    title: "Show Minimap",
    description: "Shows the minimap (the zoomed-out view of the document) beside the code editor.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
    boundTo: "ide"
  },
  {
    id: SETTING_EDITOR_DETECT_INDENTATION,
    title: "Detect Indentation",
    description: "Automatically detect indentation settings.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_SELECTION_HIGHLIGHT,
    title: "Enable Selection Highlight",
    description: "Enable or disable the selection highlight feature in the editor.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_OCCURRENCES_HIGHLIGHT,
    title: "Enable Occurrences Highlight",
    description: "Enable or disable the occurrences highlight feature in the editor.",
    type: "boolean",
    defaultValue: true,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_QUICK_SUGGESTION_DELAY,
    title: "Quick Suggestion Delay",
    description: "Delay in milliseconds for quick suggestions.",
    type: "number",
    defaultValue: 100,
    saveWithIde: true,
  },
  {
    id: SETTING_EDITOR_ALLOW_BACKGROUND_COMPILE,
    title: "Allow Background Compile",
    description: "Enable or disable background compilation in the editor.",
    type: "boolean",
    defaultValue: false,
    saveWithIde: true,
  }
];

export const KliveGlobalSettings: Record<string, Setting> = settingDefinitions.reduce(
  (acc, setting) => {
    acc[setting.id] = setting;
    return acc;
  },
  {}
);
