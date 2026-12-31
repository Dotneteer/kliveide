import { withTexts } from "@common/i18n/labels";
import {
  BASIC_EDITOR,
  COMMAND_RESULT_EDITOR,
  CODE_EDITOR,
  TEXT_EDITOR,
  BIN_VIEWER,
  TAP_VIEWER,
  TAPE_BLOCK_VIEWER,
  HT1080Z_TAPE_VIEWER,
  P_FILE_VIEWER,
  DISK_EXPLORER,
  HARD_DISK_EXPLORER,
  NEX_VIEWER,
  TBU_VIEWER,
  FW_VIEWER,
  ROM_ANNOTATION_EDITOR,
  Z88_SNAPSHOT_VIEWER,
  SPECTRUM_SNAPSHOT_VIEWER,
  RZX_VIEWER,
  MACHINE_STATE_VIEWER,
  DEBUG_RECORDING_VIEWER,
  SCR_VIEWER,
  SHC_VIEWER,
  SHR_VIEWER,
  SLR_VIEWER,
  SL2_VIEWER,
  PAL_EDITOR,
  NPL_EDITOR,
  NXP_EDITOR,
  NXI_EDITOR,
  SPR_EDITOR,
  VID_VIEWER,
  IMAGE_VIEWER,
  STATIC_MEMORY_DUMP_VIEWER,
  SPRITE_PATTERN_SNAPSHOT_VIEWER,
  TILE_SNAPSHOT_VIEWER,
  SCRIPT_OUTPUT_VIEWER,
  MEMORY_EDITOR,
  COPPER_EDITOR,
  INT_TIMELINE_EDITOR,
  DMA_LOG_EDITOR,
  IO_LOG_EDITOR,
  SERIAL_TERMINAL_EDITOR,
  DMA_TIMELINE_EDITOR,
  DMA_TRANSFERS_EDITOR,
  NEXTREGS_EDITOR,
  HISTORY_EDITOR,
  PROFILER_EDITOR,
  GRAPHICS_EDITOR,
  FILE_MANAGER_EDITOR,
  SPRITES_EDITOR,
  TILEMAP_EDITOR,
  LAYER2_EDITOR,
  LAYERS_EDITOR,
  PALETTES_EDITOR,
  AUDIO_MIXER_EDITOR,
  DISASSEMBLY_EDITOR,
  UNKNOWN_EDITOR
} from "@state/common-ids";
import { BUILD_FILE, PROJECT_FILE } from "@common/structs/project-const";
import { Activity } from "./abstractions/Activity";
import { MonacoAwareCustomLanguageInfo } from "./abstractions/CustomLanguageInfo";
import { DocumentRendererInfo } from "./abstractions/DocumentRendererInfo";
import { createTextNavigationAdapter } from "./appIde/navigation/textNavigationAdapter";
import { getMonacoTextModel } from "./appIde/navigation/monacoTextModels";

// --- One instance for both editor types: it holds the line-drift tracking state.
const textNavigationAdapter = createTextNavigationAdapter({ getModel: getMonacoTextModel });
import { FileTypeEditor } from "./abstractions/FileTypePattern";
import { OutputPaneInfo } from "./abstractions/OutputPaneInfo";
import { SideBarPanelInfo } from "./abstractions/SideBarPanelInfo";
import { ToolRendererInfo } from "./abstractions/ToolRendererInfo";
import { createBasicPanel } from "./appIde/DocumentPanels/BasicPanel";
import { createCopperListPanel } from "./appIde/DocumentPanels/CopperListPanel";
import { createInterruptTimelinePanel } from "./appIde/DocumentPanels/InterruptTimeline/InterruptTimelinePanel";
import { createDmaPortLogPanel } from "./appIde/DocumentPanels/DmaPortLog/DmaPortLogPanel";
import { createIoLogPanel } from "./appIde/DocumentPanels/IoLog/IoLogPanel";
import { createSerialTerminalPanel } from "./appIde/DocumentPanels/SerialTerminal/SerialTerminalPanel";
import { createDmaBusTimelinePanel } from "./appIde/DocumentPanels/DmaBusTimeline/DmaBusTimelinePanel";
import { createDmaTransfersPanel } from "./appIde/DocumentPanels/DmaTransfers/DmaTransfersPanel";
import { createNextRegDocumentPanel } from "./appIde/DocumentPanels/NextRegs/NextRegDocumentPanel";
import { createExecutionHistoryPanel } from "./appIde/DocumentPanels/ExecutionHistoryPanel";
import { createProfilerPanel } from "./appIde/DocumentPanels/ProfilerPanel";
import { createFileManagerPanel } from "./appIde/DocumentPanels/FileManager/FileManagerPanel";
import { createGraphicsPanel } from "./features/graphics/GraphicsPanel";
import { createSpriteInspectorPanel } from "./appIde/DocumentPanels/SpriteInspector/SpriteInspectorPanel";
import { createTilemapInspectorPanel } from "./appIde/DocumentPanels/TilemapInspector/TilemapInspectorPanel";
import { createLayer2InspectorPanel } from "./appIde/DocumentPanels/Layer2Inspector/Layer2InspectorPanel";
import { createLayersDocumentPanel } from "./appIde/DocumentPanels/LayersDocument/LayersDocumentPanel";
import { createPaletteDocumentPanel } from "./appIde/DocumentPanels/NextPalettes/PaletteDocumentPanel";
import { createCodeEditorPanel } from "./appIde/DocumentPanels/CodeEditorPanel";
import { createTextEditorPanel } from "./appIde/DocumentPanels/TextEditorPanel";
import { createCommandResultPanel } from "./appIde/DocumentPanels/CommandResult";
import { asmKz80LanguageProvider } from "./appIde/project/asmKz80LanguageProvider";
import { asmZxbLanguageProvider } from "./appIde/project/asmZxbLanguageProvider";
import { zxBasLanguageProvider } from "./appIde/project/zxBasLanguageProvider";
import { sinclairBasicLanguageProvider } from "./appIde/project/sinclairBasicLanguageProvider";
import { BreakpointsPanel } from "./appIde/SideBarPanels/BreakpointsPanel";
import { BreakpointsBadge } from "./appIde/SideBarPanels/BreakpointsBadge";
import { UnitTestsPanel } from "./appIde/SideBarPanels/UnitTestsPanel";
import { UnitTestsBadge } from "./appIde/SideBarPanels/UnitTestsBadge";
import { TestingCommands } from "./appIde/SideBarPanels/TestingCommands";
import { WatchBadge } from "./appIde/SideBarPanels/WatchBadge";
import { Z80CpuPanel } from "./appIde/SideBarPanels/Z80CpuPanel";
import { M6502CpuPanel } from "./appIde/SideBarPanels/M6502CpuPanel";
import { ExplorerPanel } from "@renderer/features/explorer/ExplorerPanel";
import { OpenEditorsPanel } from "@renderer/features/openEditors/OpenEditorsPanel";
import { OpenEditorsBadge } from "@renderer/features/openEditors/OpenEditorsBadge";
import { SysVarsPanel } from "./appIde/SideBarPanels/SysVarsPanel";
import { UlaPanel } from "./appIde/SideBarPanels/UlaPanel";
import { TvcVideoPanel } from "./appIde/SideBarPanels/TvcVideoPanel";
import { EpNickPanel } from "./appIde/SideBarPanels/EpNickPanel";
import { EpDavePanel } from "./appIde/SideBarPanels/EpDavePanel";
import { SamAsicPanel } from "./appIde/SideBarPanels/SamAsicPanel";
import { C64VicPanel } from "./appIde/SideBarPanels/C64VicPanel";
import { C64CiaPanel } from "./appIde/SideBarPanels/C64CiaPanel";
import { C64SidPanel } from "./appIde/SideBarPanels/C64SidPanel";
import { CbmDrivePanel } from "./appIde/SideBarPanels/CbmDrivePanel";
import { Vic20VicPanel } from "./appIde/SideBarPanels/Vic20VicPanel";
import { Vic20ViaPanel } from "./appIde/SideBarPanels/Vic20ViaPanel";
import { SamSaaPanel } from "./appIde/SideBarPanels/SamSaaPanel";
import { ScIoPanel } from "./appIde/SideBarPanels/ScIoPanel";
import { Tec1IoPanel } from "./appIde/SideBarPanels/Tec1IoPanel";
import { Mbc2IosPanel } from "./appIde/SideBarPanels/Mbc2IosPanel";
import { Rc2014MemoryPanel } from "./appIde/SideBarPanels/Rc2014MemoryPanel";
import { Rc2014SerialPanel } from "./appIde/SideBarPanels/Rc2014SerialPanel";
import { Tec1gIoPanel } from "./appIde/SideBarPanels/Tec1gIoPanel";
import {
  CommandPanel,
  CommandPanelHeader
} from "./appIde/ToolArea/CommandPanel";
import {
  OutputPanel,
  OutputPanelHeader
} from "./appIde/ToolArea/OutputPanel";
import { createTapeViewerPanel } from "./appIde/DocumentPanels/Tape/TapeViewerPanel";
import { createTapeBlockViewerPanel } from "./appIde/DocumentPanels/Tape/TapeBlockViewerPanel";
import { createHt1080zTapeViewerPanel } from "./appIde/DocumentPanels/Ht1080zTape/Ht1080zTapeViewerPanel";
import { readTapeBlockBytes } from "./appIde/DocumentPanels/Tape/tapeBlockDocument";
import { createPFileViewerPanel } from "./appIde/DocumentPanels/PFile/PFileViewerPanel";
import { readPFileRegion } from "./appIde/DocumentPanels/PFile/pFileDocument";
import { PsgPanel } from "./appIde/SideBarPanels/PsgPanel";
import { NecUpd765Panel } from "./appIde/SideBarPanels/NecUpd765Panel";
import { createDiskExplorerPanel } from "./appIde/DocumentPanels/DiskExplorer/DiskExplorerPanel";
import { createHardDiskExplorerPanel } from "./appIde/DocumentPanels/DiskExplorer/HardDiskExplorerPanel";
import {
  MC_DISK_SUPPORT,
  MF_BLINK,
  MF_PSG,
  MF_ULA,
  MF_Z80,
  MF_M6502,
  CBM_MACHINE_IDS,
  MI_C64,
  MI_VIC20,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014,
  MI_TVC,
  MI_ZXNEXT
} from "@common/machines/constants";
import { BlinkPanel } from "./appIde/SideBarPanels/BlinkPanel";
import { createNexFileViewerPanel } from "./appIde/DocumentPanels/Next/NexFileViewerPanel";
import { createTbuFileViewerPanel } from "./appIde/DocumentPanels/Next/TbuFileViewerPanel";
import { createFwFileViewerPanel } from "./appIde/DocumentPanels/Next/FwFileViewerPanel";
import { createRomAnnotationEditorPanel } from "./appIde/DocumentPanels/Rom/RomAnnotationEditorPanel";
import { createZ88SnapshotViewerPanel } from "./appIde/DocumentPanels/Z88/Z88SnapshotViewerPanel";
import { createSpectrumSnapshotViewerPanel } from "./appIde/DocumentPanels/Spectrum/SpectrumSnapshotViewerPanel";
import { createRzxViewerPanel } from "./appIde/DocumentPanels/Spectrum/RzxViewerPanel";
import { getRzxContextMenuInfo, rzxLaunchCommandBarRenderer } from "@renderer/features/documents/RzxLaunchMenu";
import { readSpectrumBankBytes } from "./appIde/DocumentPanels/Spectrum/spectrumBankDocument";
import {
  createLayer2FileViewerPanel,
  createScrFileViewerPanel,
  createShcFileViewerPanel,
  createShrFileViewerPanel,
  createSlrFileViewerPanel
} from "./appIde/DocumentPanels/Next/ScreenFileViewerPanels";
import { createPalFileEditorPanel } from "./appIde/DocumentPanels/Next/PalFileEditorPanel";
import { createSprFileEditorPanel } from "@renderer/features/sprite-editor/SprFileEditorPanel";
import { createPatternSnapshotPanel } from "@renderer/features/sprites/PatternSnapshotPanel";
import { createTileSnapshotPanel } from "./appIde/DocumentPanels/TileSnapshot/TileSnapshotPanel";
import { createVidFileViewerPanel } from "./appIde/DocumentPanels/Next/VidFileViewerPanel";
import { createBinFileViewerPanel } from "./appIde/DocumentPanels/BinFileViewerPanel";
import { createImageViewerPanel } from "./appIde/DocumentPanels/ImageViewerPanel";
import {
  createStaticMemoryDump,
  openStaticMemoryDump
} from "@renderer/features/memory/StaticMemoryDump";
import {
  createStaticDumpNavigationAdapter,
  disassemblyNavigationAdapter,
  memoryNavigationAdapter
} from "./appIde/navigation/addressNavigationAdapters";
import { readNexBankBytes } from "./appIde/DocumentPanels/Next/nexBankReveal";
import { readZ88BankBytes } from "./appIde/DocumentPanels/Z88/z88BankDocument";
import { fileDocumentNavigationAdapter } from "./appIde/navigation/fileDocumentNavigationAdapter";
import { ksxLanguageProvider } from "./appIde/project/ksxLanguageProvider";
import {
  PANE_ID_BUILD,
  PANE_ID_EMU,
  PANE_ID_LOG,
  PANE_ID_TESTS,
  PANE_ID_AUTOMATION,
  PANE_ID_SCRIPTIMG
} from "@common/integration/constants";
import { ScriptingHistoryPanel } from "./appIde/SideBarPanels/ScriptingHistoryPanel";
import { ScriptingHistoryBadge } from "./appIde/SideBarPanels/ScriptingHistoryBadge";
import { getScriptingContextMenuIfo, scriptingCommandBarRenderer } from "@renderer/features/documents/ScriptingCommandBar";
import {
  getNexLaunchContextMenuInfo,
  nexLaunchCommandBarRenderer
} from "@renderer/features/documents/NexLaunchContextMenu";
import {
  getSpectrumSnapshotContextMenuInfo,
  spectrumSnapshotLaunchCommandBarRenderer
} from "@renderer/features/documents/SpectrumSnapshotLaunchMenu";
import {
  getMachineStateContextMenuInfo,
  machineStateLaunchCommandBarRenderer
} from "@renderer/features/documents/MachineStateLaunchMenu";
import { createMachineStateViewerPanel } from "@renderer/appIde/DocumentPanels/MachineState/MachineStateViewerPanel";
import { createDebugRecordingViewerPanel } from "@renderer/appIde/DocumentPanels/DebugRecording/DebugRecordingViewerPanel";
import {
  debugRecordingLaunchCommandBarRenderer,
  getDebugRecordingContextMenuInfo
} from "@renderer/features/documents/DebugRecordingLaunchMenu";
import {
  getZ88SnapshotContextMenuInfo,
  z88SnapshotLaunchCommandBarRenderer
} from "@renderer/features/documents/Z88SnapshotLaunchMenu";
import {
  getCasTapeLaunchContextMenuInfo,
  getHtTapeLaunchContextMenuInfo,
  getProgramLaunchContextMenuInfo,
  getTapeLaunchContextMenuInfo,
  htTapeLaunchCommandBarRenderer,
  programLaunchCommandBarRenderer,
  tapeLaunchCommandBarRenderer
} from "@renderer/features/documents/TapeLaunchMenu";
import { createScriptOutputPanel } from "./appIde/DocumentPanels/ScriptOutputPanel";
import { createBankedDisassemblyPanel } from "./appIde/DocumentPanels/DisassemblyPanel";
import { createMemoryPanel } from "@renderer/features/memory/MemoryPanel";
import { createUnknownFileViewerPanel } from "./appIde/DocumentPanels/UnknownFileViewerPanel";
import { CopperPanel } from "./appIde/SideBarPanels/CopperPanel";
import { InterruptsPanel } from "./appIde/SideBarPanels/InterruptsPanel";
import { DmaPanel } from "./appIde/SideBarPanels/DmaPanel";
import { MemMappingPanel } from "./appIde/SideBarPanels/MemMappingPanel";
import { VariablesPanel } from "./appIde/debugger/source/VariablesPanel";
import { CallStackPanel } from "./appIde/SideBarPanels/CallStackPanel";
import { PalettePanel, PalettePanelActions } from "./appIde/SideBarPanels/PalettePanel";
import { sjasmZ80LanguageProvider } from "./appIde/project/sjasmZ80LanguageProvider";
import { asm6502LanguageProvider } from "./appIde/project/asm6502LanguageProvider";
import { ca65LanguageProvider } from "./appIde/project/ca65LanguageProvider";
import { WatchPanel } from "./appIde/SideBarPanels/WatchPanel";
import { turboPascalLanguageProvider } from "./appIde/project/turboPascalLanguageProvider";
import { cLanguageProvider } from "./appIde/project/cLanguageProvider";
import { lz80nLanguageProvider } from "./appIde/project/lz80nLanguageProvider";
import { createAudioMixerDocumentPanel } from "./appIde/DocumentPanels/AudioMixer/AudioMixerDocumentPanel";

const ACTIVITY_FILE_ID = "file-view";
const ACTIVITY_DEBUG_ID = "debug-view";
const ACTIVITY_MACHINE_INFO_ID = "log-view";
const ACTIVITY_SCRIPTING_ID = "scripting-view";
const ACTIVITY_TEST_ID = "test-view";

// --- Set up activities
export const activityRegistry: Activity[] = [
  withTexts({
    id: ACTIVITY_FILE_ID,
    iconName: "files"
  }, { title: "panels.activity.explorer" }),
  withTexts({
    id: ACTIVITY_DEBUG_ID,
    iconName: "debug"
  }, { title: "panels.activity.debug" }),
  withTexts({
    id: ACTIVITY_MACHINE_INFO_ID,
    iconName: "cpu"
  }, { title: "panels.activity.machineInfo" }),
  withTexts({
    id: ACTIVITY_SCRIPTING_ID,
    iconName: "scroll-text"
  }, { title: "panels.activity.scripting" }),
  withTexts({
    id: ACTIVITY_TEST_ID,
    iconName: "flask-conical",
    // --- Testing → Add unit-test support, and the runs (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D4, D16)
    commands: TestingCommands
  }, { title: "panels.activity.testing" })
];

// --- Set up side bar panels
export const sideBarPanelRegistry: SideBarPanelInfo[] = [
  withTexts({
    id: "openEditorsPanel",
    hostActivity: ACTIVITY_FILE_ID,
    renderer: OpenEditorsPanel,
    badge: OpenEditorsBadge,
    // Collapsed until asked for: the project tree is what the file activity is opened for, and a
    // second expanded panel above it would push the tree down for everyone. The badge keeps the
    // open-editor count visible while the panel stays shut.
    expandedOnInit: false,
    initialSize: 300
  }, { title: "panels.sideBar.openEditors" }),
  withTexts({
    id: "explorerPanel",
    hostActivity: ACTIVITY_FILE_ID,
    renderer: ExplorerPanel,
    expandedOnInit: true
  }, { title: "panels.sideBar.kliveProject" }),
  {
    id: "z80CpuPanel",
    title: "Z80 CPU",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Z80CpuPanel,
    expandedOnInit: true,
    requireFeature: [MF_Z80]
  },
  {
    id: "m6502CpuPanel",
    title: "6502 CPU",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: M6502CpuPanel,
    expandedOnInit: true,
    requireFeature: [MF_M6502]
  },
  withTexts({
    id: "callStackPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    useScrollViewer: false,
    renderer: CallStackPanel,
  }, { title: "panels.sideBar.callStack" }),
  {
    id: "ulaPanel",
    title: "ULA & I/O",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: UlaPanel,
    initialSize: 500,
    requireFeature: [MF_ULA]
  },
  withTexts({
    // --- The Videoton TVC's CRTC, palette, border and video banks (`dev/ai/videoton-tvc.md`, "IDE
    // --- integration")
    id: "tvcVideoPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: TvcVideoPanel,
    initialSize: 500,
    restrictTo: [MI_TVC]
  }, { title: "panels.sideBar.tvcVideo" }),
  withTexts({
    // --- The Enterprise's NICK: ports, counters, the current LPB and the LPT
    id: "epNickPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: EpNickPanel,
    initialSize: 500,
    restrictTo: [MI_ENTERPRISE]
  }, { title: "panels.side.epNick.title" }),
  withTexts({
    // --- The Enterprise's DAVE: paging, interrupts, BFh and sound
    id: "epDavePanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: EpDavePanel,
    initialSize: 500,
    restrictTo: [MI_ENTERPRISE]
  }, { title: "panels.side.epDave.title" }),
  withTexts({
    // --- The SAM Coupé's ASIC: paging, screen, CLUT, interrupts, beam
    id: "samAsicPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: SamAsicPanel,
    initialSize: 500,
    restrictTo: [MI_SAM_COUPE]
  }, { title: "panels.side.samAsic.title" }),
  withTexts({
    // --- The SAM Coupé's SAA 1099: channels, noise, envelopes
    id: "samSaaPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: SamSaaPanel,
    initialSize: 500,
    restrictTo: [MI_SAM_COUPE]
  }, { title: "panels.side.samSaa.title" }),
  withTexts({
    // --- The Southern Cross's ports: the latches, the keypad buffer, the clock
    id: "scIoPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: ScIoPanel,
    initialSize: 300,
    restrictTo: [MI_SOUTHERN_CROSS]
  }, { title: "panels.side.scIo.title" }),
  withTexts({
    // --- The TEC-1's ports: the latches, port 0, the keypad's NMIs, the clock
    id: "tec1IoPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Tec1IoPanel,
    initialSize: 340,
    restrictTo: [MI_TEC1]
  }, { title: "panels.side.tec1Io.title" }),
  withTexts({
    // --- The TEC-1G's ports, LCD, serial line and NMI (`dev/plans/TEC1G_PLAN.md` §6)
    id: "tec1gIoPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Tec1gIoPanel,
    initialSize: 420,
    restrictTo: [MI_TEC1G]
  }, { title: "panels.side.tec1gIo.title" }),
  withTexts({
    // --- What the Z80-MBC2's firmware does: the operation, the disk, the interrupts, the serial line (`dev/plans/Z80_MBC2_PLAN.md` §6)
    id: "mbc2IosPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Mbc2IosPanel,
    initialSize: 380,
    restrictTo: [MI_MBC2]
  }, { title: "panels.side.mbc2Ios.title" }),
  withTexts({
    // --- The RC2014's serial chip: its registers in words, the lines, the interrupts (`dev/plans/RC2014_PLAN.md` §6)
    id: "rc2014SerialPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Rc2014SerialPanel,
    initialSize: 420,
    restrictTo: [MI_RC2014]
  }, { title: "panels.side.rc2014Serial.title" }),
  withTexts({
    // --- What the RC2014's CPU sees, and its Compact Flash card
    id: "rc2014MemoryPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Rc2014MemoryPanel,
    initialSize: 300,
    restrictTo: [MI_RC2014]
  }, { title: "panels.side.rc2014Memory.title" }),
  withTexts({
    // --- The C64's VIC-II: beam, display logic, mode and pointers, sprites, interrupts (IDE_INTEGRATION.md §6)
    id: "c64VicPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: C64VicPanel,
    initialSize: 500,
    restrictTo: [MI_C64]
  }, { title: "panels.side.c64Vic.title" }),
  withTexts({
    // --- The C64's CIA 1 and CIA 2, one at a time: ports, timers, interrupts, TOD, serial port (IDE_INTEGRATION.md §6)
    id: "c64CiaPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: C64CiaPanel,
    initialSize: 500,
    restrictTo: [MI_C64]
  }, { title: "panels.side.c64Cia.title" }),
  withTexts({
    // --- The C64's SID: voices, envelopes, filter, volume (IDE_INTEGRATION.md §6)
    id: "c64SidPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: C64SidPanel,
    initialSize: 500,
    restrictTo: [MI_C64]
  }, { title: "panels.side.c64Sid.title" }),
  withTexts({
    // --- The VIC-20's VIC: beam, text window, addresses, colours, voices, light pen and paddles (VIC20.md, 9l)
    id: "vic20VicPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Vic20VicPanel,
    initialSize: 500,
    restrictTo: [MI_VIC20]
  }, { title: "panels.side.vic20Vic.title" }),
  withTexts({
    // --- The VIC-20's VIA 1 and VIA 2, one at a time (VIC20.md, 9l)
    id: "vic20ViaPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: Vic20ViaPanel,
    initialSize: 500,
    restrictTo: [MI_VIC20]
  }, { title: "panels.side.vic20Via.title" }),
  withTexts({
    // --- Drive 8: the disk, the head, the read logic, VIA 1 or VIA 2 (IDE_INTEGRATION.md §6). The id is in
    // --- users' saved layouts, so it keeps the C64's name
    id: "c64DrivePanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: CbmDrivePanel,
    initialSize: 500,
    restrictTo: CBM_MACHINE_IDS
  }, { title: "panels.side.cbmDrive.title" }),
  {
    id: "blinkPanel",
    title: "BLINK",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: BlinkPanel,
    initialSize: 500,
    requireFeature: [MF_BLINK]
  },
  withTexts({
    id: "variablesPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    renderer: VariablesPanel,
    expandedOnInit: false
  }, { title: "panels.sideBar.variables" }),
  withTexts({
    id: "watchPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    useScrollViewer: false,
    renderer: WatchPanel,
    badge: WatchBadge,
    // --- Collapsed until asked for: the badge shows how many expressions it holds
    expandedOnInit: false
  }, { title: "panels.sideBar.watch" }),
  withTexts({
    id: "breakpointsPanel",
    hostActivity: ACTIVITY_DEBUG_ID,
    useScrollViewer: false,
    renderer: BreakpointsPanel,
    badge: BreakpointsBadge,
    expandedOnInit: true
  }, { title: "panels.sideBar.breakpoints" }),
  withTexts({
    id: "sysVarsPanel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    useScrollViewer: false,
    renderer: SysVarsPanel
  }, { title: "panels.sideBar.systemVariables" }),
  {
    id: "psgPanel",
    title: "PSG (AY-3-8912)",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: PsgPanel,
    initialSize: 500,
    requireFeature: [MF_PSG]
  },
  withTexts({
    id: "necUpd765Panel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: NecUpd765Panel,
    initialSize: 500,
    // Renders a VirtualizedList, which brings its own ScrollViewer.
    useScrollViewer: false,
    requireConfig: [MC_DISK_SUPPORT]
  }, { title: "panels.sideBar.necUpd765Log" }),
  withTexts({
    id: "nextPalettePanel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: PalettePanel,
    // --- Pops the panel out into the Palette document
    headerActions: PalettePanelActions,
    restrictTo: [MI_ZXNEXT]
  }, { title: "panels.sideBar.nextPalettes" }),
  withTexts({
    id: "nextMemoryMappingPanel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: MemMappingPanel,
    restrictTo: [MI_ZXNEXT]
  }, { title: "panels.sideBar.nextMemoryMapping" }),
  {
    // --- The Copper's live state (`dev/plans/COPPER_DEBUGGING_PLAN.md` D16); the Copper List document
    // --- and Step Copper are where it is debugged
    id: "nextCopperPanel",
    title: "Copper",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: CopperPanel,
    restrictTo: [MI_ZXNEXT]
  },
  withTexts({
    // --- The Next's interrupt system, with the other
    // --- Next machine information. The Next Registers are a document (View › Machine Views)
    id: "nextInterruptsPanel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: InterruptsPanel,
    restrictTo: [MI_ZXNEXT]
  }, { title: "panels.sideBar.interrupts" }),
  withTexts({
    // --- The Next's DMA at a pause, below the interrupts
    id: "nextDmaPanel",
    hostActivity: ACTIVITY_MACHINE_INFO_ID,
    renderer: DmaPanel,
    restrictTo: [MI_ZXNEXT]
  }, { title: "panels.sideBar.dma" }),
  withTexts({
    // --- The Testing activity's first panel (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D13)
    id: "unitTestsPanel",
    hostActivity: ACTIVITY_TEST_ID,
    renderer: UnitTestsPanel,
    badge: UnitTestsBadge,
    expandedOnInit: true,
    // --- Renders a VirtualizedList, which brings its own ScrollViewer.
    useScrollViewer: false
  }, { title: "panels.sideBar.unitTests" }),
  withTexts({
    id: "scriptingHistory",
    hostActivity: ACTIVITY_SCRIPTING_ID,
    renderer: ScriptingHistoryPanel,
    badge: ScriptingHistoryBadge,
    initialSize: 500,
    // Renders a VirtualizedList, which brings its own ScrollViewer.
    useScrollViewer: false
  }, { title: "panels.sideBar.scriptingHistory" }),
];

// --- Set up tool panels
export const toolPanelRegistry: ToolRendererInfo[] = [
  withTexts({
    id: "commands",
    renderer: CommandPanel,
    headerRenderer: CommandPanelHeader
  }, { name: "panels.tool.commands" }),
  withTexts({
    id: "output",
    renderer: OutputPanel,
    headerRenderer: OutputPanelHeader
  }, { name: "panels.tool.output" })
];

// --- Set up output panes
export const outputPaneRegistry: OutputPaneInfo[] = [
  withTexts({
    id: PANE_ID_EMU,
  }, { displayName: "panels.outputPane.emulator" }),
  withTexts({
    id: PANE_ID_BUILD,
  }, { displayName: "panels.outputPane.build" }),
  withTexts({
    id: PANE_ID_SCRIPTIMG,
  }, { displayName: "panels.outputPane.scriptOutput" }),
  withTexts({
    // --- Logpoint output (`dev/plans/LOGPOINTS_PLAN.md` §4.3): its own pane, so a busy logpoint can
    // --- be cleared without losing build or machine messages
    id: PANE_ID_LOG,
  }, { displayName: "panels.outputPane.log" }),
  withTexts({
    // --- Unit-test results (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D16)
    id: PANE_ID_TESTS,
  }, { displayName: "panels.outputPane.tests" }),
  withTexts({
    // --- What scripts did through the automation server (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D13)
    id: PANE_ID_AUTOMATION,
  }, { displayName: "panels.outputPane.automation" })
];

// --- Set up document panel renderers
export const documentPanelRegistry: DocumentRendererInfo[] = [
  {
    id: UNKNOWN_EDITOR,
    renderer: createUnknownFileViewerPanel
  },
  {
    id: CODE_EDITOR,
    renderer: createCodeEditorPanel,
    navigation: textNavigationAdapter
  },
  {
    id: TEXT_EDITOR,
    renderer: createTextEditorPanel,
    icon: "note",
    navigation: textNavigationAdapter
  },
  {
    id: DISASSEMBLY_EDITOR,
    renderer: createBankedDisassemblyPanel,
    icon: "disassembly-icon",
    navigation: disassemblyNavigationAdapter
  },
  {
    id: MEMORY_EDITOR,
    renderer: createMemoryPanel,
    icon: "memory-icon",
    navigation: memoryNavigationAdapter
  },
  {
    id: BASIC_EDITOR,
    renderer: createBasicPanel,
    icon: "code"
  },
  {
    id: COPPER_EDITOR,
    renderer: createCopperListPanel,
    icon: "bp-copper"
  },
  {
    id: INT_TIMELINE_EDITOR,
    renderer: createInterruptTimelinePanel,
    icon: "int-timeline"
  },
  {
    // --- The Next's DMA Port Log
    id: DMA_LOG_EDITOR,
    renderer: createDmaPortLogPanel,
    icon: "dma-log"
  },
  {
    // --- The I/O Log of a core with the shared I/O log
    id: IO_LOG_EDITOR,
    renderer: createIoLogPanel,
    icon: "dma-log"
  },
  {
    // --- The Serial Terminal of a machine with a serial line (`dev/plans/TEC1G_PLAN.md` §3.7, D14)
    id: SERIAL_TERMINAL_EDITOR,
    renderer: createSerialTerminalPanel,
    icon: "terminal"
  },
  {
    // --- The Next's DMA Bus Timeline
    id: DMA_TIMELINE_EDITOR,
    renderer: createDmaBusTimelinePanel,
    icon: "int-timeline"
  },
  {
    // --- The Next's DMA Transfers
    id: DMA_TRANSFERS_EDITOR,
    renderer: createDmaTransfersPanel,
    icon: "dma-log"
  },
  {
    // --- The Next Registers panel popped out into a document
    id: NEXTREGS_EDITOR,
    renderer: createNextRegDocumentPanel,
    icon: "sliders-horizontal"
  },
  {
    id: HISTORY_EDITOR,
    renderer: createExecutionHistoryPanel,
    icon: "history"
  },
  {
    id: PROFILER_EDITOR,
    renderer: createProfilerPanel,
    icon: "gauge"
  },
  {
    // --- The two-pane File Manager (`dev/ai/file-manager.md`, D1)
    id: FILE_MANAGER_EDITOR,
    renderer: createFileManagerPanel,
    icon: "columns-2"
  },
  {
    id: GRAPHICS_EDITOR,
    renderer: createGraphicsPanel,
    icon: "sprite"
  },
  {
    id: SPRITES_EDITOR,
    renderer: createSpriteInspectorPanel,
    icon: "sprites"
  },
  {
    id: TILEMAP_EDITOR,
    renderer: createTilemapInspectorPanel,
    icon: "tilemap"
  },
  {
    id: LAYER2_EDITOR,
    renderer: createLayer2InspectorPanel,
    icon: "layer2"
  },
  {
    id: LAYERS_EDITOR,
    renderer: createLayersDocumentPanel,
    icon: "layers"
  },
  {
    // --- The Next palettes, popped out of the Next Palettes panel
    id: PALETTES_EDITOR,
    renderer: createPaletteDocumentPanel,
    icon: "palette"
  },
  {
    id: AUDIO_MIXER_EDITOR,
    renderer: createAudioMixerDocumentPanel,
    icon: "audio-lines"
  },
  {
    id: COMMAND_RESULT_EDITOR,
    renderer: createCommandResultPanel,
    icon: "code"
  },
  {
    // --- A tilemap tile popped out of the Tilemap Inspector: a read-only tile viewer
    id: TILE_SNAPSHOT_VIEWER,
    renderer: createTileSnapshotPanel,
    icon: "tilemap"
  },
  {
    // --- A sprite pattern popped out of the Sprite Inspector: the sprite editor, read-only
    id: SPRITE_PATTERN_SNAPSHOT_VIEWER,
    renderer: createPatternSnapshotPanel,
    icon: "sprites"
  },
  {
    id: STATIC_MEMORY_DUMP_VIEWER,
    renderer: createStaticMemoryDump,
    icon: "memory-icon",
    navigation: createStaticDumpNavigationAdapter({
      openStaticMemoryDump,
      readNexBankBytes,
      readZ88BankBytes,
      readSpectrumBankBytes,
      readTapeBlockBytes,
      readPFileRegion
    })
  },
  {
    id: TAP_VIEWER,
    renderer: createTapeViewerPanel,
    icon: "@file-tap-tzx",
    // --- Its blocks pop out into documents, and Go Back must return here
    // --- (`dev/plans/TAPE_VIEWER_PLAN.md` §4.5)
    navigation: fileDocumentNavigationAdapter
  },
  {
    // --- An HT-1080Z .cas, .cmd or tokenised .bas (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D5)
    id: HT1080Z_TAPE_VIEWER,
    renderer: createHt1080zTapeViewerPanel,
    icon: "@file-tap-tzx",
    // --- Its parts pop out into documents, and Go Back must return here
    navigation: fileDocumentNavigationAdapter
  },
  {
    id: TAPE_BLOCK_VIEWER,
    renderer: createTapeBlockViewerPanel,
    icon: "code"
  },
  {
    // --- A ZX81 (or ZX80) program file: its parts, each poppable as memory, disassembly, BASIC or
    // --- the screen
    id: P_FILE_VIEWER,
    renderer: createPFileViewerPanel,
    icon: "@file-tap-tzx",
    // --- Its parts pop out into documents, and Go Back must return here
    navigation: fileDocumentNavigationAdapter
  },
  {
    id: DISK_EXPLORER,
    renderer: createDiskExplorerPanel,
    icon: "floppy",
    // --- A file pops out as memory or disassembly, and Go Back must return here
    navigation: fileDocumentNavigationAdapter
  },
  {
    id: HARD_DISK_EXPLORER,
    renderer: createHardDiskExplorerPanel,
    icon: "floppy",
    navigation: fileDocumentNavigationAdapter
  },
  {
    // --- A ROM sidecar: its pages, matched to the ROM by CRC, open as editable bank documents
    id: ROM_ANNOTATION_EDITOR,
    renderer: createRomAnnotationEditorPanel,
    icon: "note"
  },
  {
    id: NEX_VIEWER,
    renderer: createNexFileViewerPanel,
    icon: "chip",
    navigation: fileDocumentNavigationAdapter
  },
  {
    // --- The Next's core update file
    id: TBU_VIEWER,
    renderer: createTbuFileViewerPanel,
    icon: "cpu"
  },
  {
    // --- The Next's firmware file
    id: FW_VIEWER,
    renderer: createFwFileViewerPanel,
    icon: "cpu"
  },
  {
    // --- `.sna`, `.z80` and `.szx` (`dev/plans/ZX_SPECTRUM_SNAPSHOT_PLAN.md` §4.8)
    id: SPECTRUM_SNAPSHOT_VIEWER,
    renderer: createSpectrumSnapshotViewerPanel,
    icon: "chip",
    // --- Its RAM banks pop out into documents, and Go Back must return here
    navigation: fileDocumentNavigationAdapter
  },
  {
    // --- RZX input recordings (`dev/plans/RZX_PLAN.md` §4.6)
    id: RZX_VIEWER,
    renderer: createRzxViewerPanel,
    icon: "chip",
    // --- The first snapshot's RAM banks pop out into documents, and Go Back must return here
    navigation: fileDocumentNavigationAdapter
  },
  {
    // --- Klive state files (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.9)
    id: MACHINE_STATE_VIEWER,
    renderer: createMachineStateViewerPanel,
    icon: "chip"
  },
  {
    // --- Debug recordings (`dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` D19)
    id: DEBUG_RECORDING_VIEWER,
    renderer: createDebugRecordingViewerPanel,
    icon: "history"
  },
  {
    id: Z88_SNAPSHOT_VIEWER,
    renderer: createZ88SnapshotViewerPanel,
    icon: "chip",
    // --- Its banks pop out into documents, and Go Back must return here
    // --- (`dev/plans/Z88_SLOT_BROWSER_PLAN.md` §4.4)
    navigation: fileDocumentNavigationAdapter
  },
  {
    id: SCR_VIEWER,
    renderer: createScrFileViewerPanel,
    icon: "vm"
  },
  {
    id: SHC_VIEWER,
    renderer: createShcFileViewerPanel,
    icon: "vm"
  },
  {
    id: SHR_VIEWER,
    renderer: createShrFileViewerPanel,
    icon: "vm"
  },
  {
    id: SLR_VIEWER,
    renderer: createSlrFileViewerPanel,
    icon: "vm"
  },
  {
    id: SL2_VIEWER,
    renderer: createLayer2FileViewerPanel,
    icon: "vm"
  },
  {
    id: PAL_EDITOR,
    renderer: createPalFileEditorPanel,
    icon: "palette"
  },
  {
    id: NPL_EDITOR,
    renderer: createPalFileEditorPanel,
    icon: "palette"
  },
  {
    id: NXP_EDITOR,
    renderer: createPalFileEditorPanel,
    icon: "palette"
  },
  {
    id: NXI_EDITOR,
    renderer: createLayer2FileViewerPanel,
    icon: "layers"
  },
  {
    id: SPR_EDITOR,
    renderer: createSprFileEditorPanel,
    icon: "sprite"
  },
  {
    id: VID_VIEWER,
    renderer: createVidFileViewerPanel,
    icon: "video"
  },
  {
    id: BIN_VIEWER,
    renderer: createBinFileViewerPanel,
    icon: "file-code"
  },
  {
    id: IMAGE_VIEWER,
    renderer: createImageViewerPanel,
    icon: "preview"
  },
  {
    id: SCRIPT_OUTPUT_VIEWER,
    renderer: createScriptOutputPanel,
    icon: "note"
  },
];

// --- The registry of ile types
export const fileTypeRegistry: FileTypeEditor[] = [
  {
    matchType: "name",
    pattern: PROJECT_FILE,
    editor: CODE_EDITOR,
    subType: "json",
    isReadOnly: true,
    icon: "file-project"
  },
  {
    matchType: "name",
    pattern: BUILD_FILE,
    editor: CODE_EDITOR,
    subType: "ksx",
    icon: "combine"
  },
  {
    matchType: "ends",
    pattern: ".c",
    canBeBuildRoot: true,
    editor: CODE_EDITOR,
    subType: "c",
    icon: "@file-c"
  },
  {
    matchType: "ends",
    pattern: ".lz80n",
    canBeBuildRoot: true,
    editor: CODE_EDITOR,
    subType: "lz80n",
    icon: "file-lz80n"
  },
  {
    matchType: "ends",
    pattern: ".lua",
    canBeBuildRoot: true,
    editor: CODE_EDITOR,
    subType: "lua",
    icon: "@file-c"
  },
  {
    matchType: "ends",
    pattern: ".h",
    editor: CODE_EDITOR,
    subType: "c",
    icon: "@file-h"
  },
  {
    matchType: "ends",
    pattern: ".kz80.asm",
    editor: CODE_EDITOR,
    subType: "kz80-asm",
    icon: "file-kz80-asm"
  },
  {
    matchType: "ends",
    pattern: ".k6502.asm",
    editor: CODE_EDITOR,
    subType: "k6502-asm",
    canBeBuildRoot: true,
    icon: "file-k6502-asm"
  },
  {
    // --- ca65 sources, built by a user-installed cc65 (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o)
    matchType: "ends",
    pattern: ".s",
    editor: CODE_EDITOR,
    subType: "ca65",
    canBeBuildRoot: true,
    icon: "file-k6502-asm"
  },
  {
    matchType: "ends",
    pattern: ".sjasm",
    editor: CODE_EDITOR,
    subType: "sjasmp",
    canBeBuildRoot: true,
    icon: "file-sjasmp"
  },
  {
    matchType: "ends",
    pattern: ".asm",
    editor: CODE_EDITOR,
    subType: "kz80-asm",
    canBeBuildRoot: true,
    icon: "file-kz80-asm"
  },
  {
    matchType: "ends",
    pattern: ".zxb.asm",
    editor: CODE_EDITOR,
    subType: "zxbasm",
    icon: "@file-zxb-asm"
  },
  {
    matchType: "ends",
    pattern: ".zxbas",
    editor: CODE_EDITOR,
    subType: "zxbas",
    icon: "file-zxbas"
  },
  {
    // --- A Sinclair BASIC listing; a project may map
    // --- `.bas` to it through its `languages` setting
    matchType: "ends",
    pattern: ".sbas",
    ignoreCase: true,
    editor: CODE_EDITOR,
    subType: "sinclairbas",
    icon: "file-sinclairbas"
  },
  {
    matchType: "ends",
    pattern: ".bas",
    // --- A tokenised HT-1080Z program, by its content (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D1-D3);
    // --- any other .bas is BASIC source, the entry below
    contentKind: "ht1080zBasic",
    ignoreCase: true,
    editor: HT1080Z_TAPE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: htTapeLaunchCommandBarRenderer,
    contextMenuInfo: getHtTapeLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".bas",
    editor: CODE_EDITOR,
    subType: "zxbas",
    icon: "file-zxbas"
  },
  {
    matchType: "ends",
    pattern: ".pas",
    editor: CODE_EDITOR,
    subType: "pasta80",
    icon: "@file-text-txt"
  },
  {
    matchType: "ends",
    pattern: ".txt",
    editor: TEXT_EDITOR,
    icon: "@file-text-txt"
  },
  {
    matchType: "name",
    pattern: "build.ksx",
    editor: CODE_EDITOR,
    subType: "ksx",
    icon: "@file-ksx",
  },
  {
    matchType: "ends",
    pattern: ".ksx",
    editor: CODE_EDITOR,
    subType: "ksx",
    icon: "@file-ksx",
    documentTabRenderer: scriptingCommandBarRenderer,
    contextMenuInfo: getScriptingContextMenuIfo
  },
  {
    matchType: "ends",
    pattern: ".tzx",
    // --- Tapes come from old media and other systems, where GAME.TAP is as common as game.tap
    ignoreCase: true,
    editor: TAP_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: tapeLaunchCommandBarRenderer,
    contextMenuInfo: getTapeLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".tap",
    // --- Tapes come from old media and other systems, where GAME.TAP is as common as game.tap
    ignoreCase: true,
    editor: TAP_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: tapeLaunchCommandBarRenderer,
    contextMenuInfo: getTapeLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".cas",
    // --- An HT-1080Z tape (`dev/plans/HT1080Z_PLAN.md` §9) or a Videoton TVC one
    // --- (`dev/ai/videoton-tvc.md`, "Tape, disks and files"): the viewer reads which from the bytes
    // --- (`detectCasFormat`) and shows either, and Run/Insert/Debug are enabled on that machine only
    ignoreCase: true,
    editor: HT1080Z_TAPE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: htTapeLaunchCommandBarRenderer,
    contextMenuInfo: getCasTapeLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".cmd",
    // --- An HT-1080Z tape (`dev/plans/HT1080Z_PLAN.md` §9): its parts in the HT tape viewer
    // --- (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D5), Run/Insert/Debug
    ignoreCase: true,
    editor: HT1080Z_TAPE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: htTapeLaunchCommandBarRenderer,
    contextMenuInfo: getHtTapeLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".p",
    // --- A ZX80/ZX81 program file, which the machine's tape plays (`dev/ai/zx8081.md`, "Files, tape and the IDE")
    ignoreCase: true,
    editor: P_FILE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: programLaunchCommandBarRenderer,
    contextMenuInfo: getProgramLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".81",
    // --- A ZX80/ZX81 program file, which the machine's tape plays (`dev/ai/zx8081.md`, "Files, tape and the IDE")
    ignoreCase: true,
    editor: P_FILE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: programLaunchCommandBarRenderer,
    contextMenuInfo: getProgramLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".o",
    // --- A ZX80/ZX81 program file, which the machine's tape plays (`dev/ai/zx8081.md`, "Files, tape and the IDE")
    ignoreCase: true,
    editor: P_FILE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: programLaunchCommandBarRenderer,
    contextMenuInfo: getProgramLaunchContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".80",
    // --- A ZX80/ZX81 program file, which the machine's tape plays (`dev/ai/zx8081.md`, "Files, tape and the IDE")
    ignoreCase: true,
    editor: P_FILE_VIEWER,
    icon: "@file-tap-tzx",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: programLaunchCommandBarRenderer,
    contextMenuInfo: getProgramLaunchContextMenuInfo
  },
  // --- Disk images in the Disk Explorer (`dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md` B4): the
  // --- explorer edits the file through the main process, so the document itself stays read-only
  ...[".dsk", ".trd", ".scl"].map((pattern) => ({
    matchType: "ends" as const,
    pattern,
    ignoreCase: true,
    editor: DISK_EXPLORER,
    icon: "floppy",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  })),
  // --- The 1541's D64 disks (`dev/plans/commodore/IDE_INTEGRATION.md` step 7l): the same explorer, a row per track
  {
    matchType: "ends" as const,
    pattern: ".d64",
    ignoreCase: true,
    editor: DISK_EXPLORER,
    icon: "floppy",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  // --- Microdrive cartridges (`dev/plans/MICRODRIVE_PLAN.md` Phase 3): the same explorer, one row of sectors
  {
    matchType: "ends" as const,
    pattern: ".mdr",
    ignoreCase: true,
    editor: DISK_EXPLORER,
    icon: "microdrive",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  // --- Hard-disk images and SD cards (C2): gigabytes, so the document holds none of the file
  // --- (`noContent`); the explorer asks the main process for the folder and the file it shows
  ...[".img", ".hdf", ".cim"].map((pattern) => ({
    matchType: "ends" as const,
    pattern,
    ignoreCase: true,
    editor: HARD_DISK_EXPLORER,
    icon: "floppy",
    isBinary: true,
    isReadOnly: true,
    noContent: true,
    openPermanent: true
  })),
  /*
   * SkoolKit files (`dev/patterns/reverse-engineering-tools.md`, "SkoolKit import and export"): plain text in the editor;
   * `skool-import` reads them. `.ctl` is registered only as text, because the extension is generic.
   * Monaco colouring for skool files is a later follow-up.
   */
  {
    matchType: "ends",
    pattern: ".skool",
    editor: TEXT_EDITOR,
    icon: "@file-text-txt"
  },
  {
    matchType: "ends",
    pattern: ".ctl",
    editor: TEXT_EDITOR,
    icon: "@file-text-txt"
  },
  /*
   * A ROM's annotations (`sp48.rom.dis`): opened in the ROM annotation editor, which edits a working
   * copy or a custom ROM's sidecar and shows a shipped one read-only. Before `.dis`, which it would
   * otherwise match. `dev/plans/ROM_ANNOTATION_EDITING_PLAN.md` R4.
   */
  {
    matchType: "ends",
    pattern: ".rom.dis",
    editor: ROM_ANNOTATION_EDITOR,
    icon: "note",
    isReadOnly: true
  },
  // --- The ZX Spectrum Next anti-brick core's boot ROM (`zxnext/<set>/bootrom_ab.bin`) is the one
  // --- shipped ROM not named `.rom`; matched by its name (the path's end: the Explorer passes full
  // --- paths), so other `.bin.dis` files stay annotation sets
  {
    matchType: "ends",
    pattern: "bootrom_ab.bin.dis",
    editor: ROM_ANNOTATION_EDITOR,
    icon: "note",
    isReadOnly: true
  },
  /*
   * Annotation sidecars of every kind (`dev/patterns/annotations.md`, "Commands"):
   * `game.nex.dis`, `game.z80.dis`, a project's `annotations.dis`, a ROM's `sp48.rom.dis`. Read-only
   * JSON: they are edited through the annotation dialogs, which keep the file valid.
   */
  {
    matchType: "ends",
    pattern: ".dis",
    editor: CODE_EDITOR,
    subType: "json",
    icon: "note",
    isReadOnly: true
  },
  // --- The ZX Spectrum Next's core update file, by its exact name only: other `.tbu` files are not
  // --- this format. FAT cards give it in any case.
  {
    matchType: "name",
    pattern: "TBBLUE.TBU",
    ignoreCase: true,
    editor: TBU_VIEWER,
    icon: "cpu",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  // --- The Next's firmware file, by its exact name only
  {
    matchType: "name",
    pattern: "TBBLUE.FW",
    ignoreCase: true,
    editor: FW_VIEWER,
    icon: "cpu",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".nex",
    ignoreCase: true,
    editor: NEX_VIEWER,
    icon: "chip",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: nexLaunchCommandBarRenderer,
    contextMenuInfo: getNexLaunchContextMenuInfo
  },
  /*
   * Re-enabled in Phase 37, after six months dark.
   *
   * This entry went in live in January 2024 and was commented out in March 2026 by the experimental
   * PASTA/80 integration — a Pascal-compiler feature with no relationship to snapshot viewing, whose
   * compiler writes a `<stem>.z80` temp file beside its `.bin` and deletes it again unless the user
   * has opted into `pasta80.keepTempFiles`. So the collision it avoided affects only that opt-in,
   * and it cost every user the viewer for the most widely supported ZX Spectrum snapshot format
   * there is — 913 lines of complete, working parser that nothing could reach.
   *
   * If that temp file turns out not to be a snapshot, the snapshot viewer
   * (`loadSpectrumSnapshotFileContents`) says so rather than throwing, and its Run/Debug actions
   * refuse it through the `zx-snapshot` command's parse.
   */
  {
    matchType: "ends",
    pattern: ".z80",
    editor: SPECTRUM_SNAPSHOT_VIEWER,
    icon: "chip",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: spectrumSnapshotLaunchCommandBarRenderer,
    contextMenuInfo: getSpectrumSnapshotContextMenuInfo
  },
  {
    // --- An OZvm Cambridge Z88 snapshot (`dev/plans/Z88_SNAPSHOT_PLAN.md` §4.8)
    matchType: "ends",
    pattern: ".z88",
    ignoreCase: true,
    editor: Z88_SNAPSHOT_VIEWER,
    icon: "chip",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: z88SnapshotLaunchCommandBarRenderer,
    contextMenuInfo: getZ88SnapshotContextMenuInfo
  },
  {
    // --- ZX Spectrum snapshots (`dev/plans/ZX_SPECTRUM_SNAPSHOT_PLAN.md` §4.8-4.9)
    matchType: "ends",
    pattern: ".sna",
    editor: SPECTRUM_SNAPSHOT_VIEWER,
    icon: "chip",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: spectrumSnapshotLaunchCommandBarRenderer,
    contextMenuInfo: getSpectrumSnapshotContextMenuInfo
  },
  {
    matchType: "ends",
    pattern: ".szx",
    editor: SPECTRUM_SNAPSHOT_VIEWER,
    icon: "chip",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: spectrumSnapshotLaunchCommandBarRenderer,
    contextMenuInfo: getSpectrumSnapshotContextMenuInfo
  },
  {
    // --- RZX input recordings (`dev/plans/RZX_PLAN.md` §4.6)
    matchType: "ends",
    pattern: ".rzx",
    editor: RZX_VIEWER,
    icon: "chip",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: rzxLaunchCommandBarRenderer,
    contextMenuInfo: getRzxContextMenuInfo
  },
  {
    // --- Klive state files (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.9)
    matchType: "ends",
    pattern: ".kls",
    editor: MACHINE_STATE_VIEWER,
    icon: "chip",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: machineStateLaunchCommandBarRenderer,
    contextMenuInfo: getMachineStateContextMenuInfo
  },
  {
    // --- Debug recordings (`dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` D19)
    matchType: "ends",
    pattern: ".klr",
    editor: DEBUG_RECORDING_VIEWER,
    icon: "history",
    ignoreCase: true,
    isBinary: true,
    isReadOnly: true,
    openPermanent: true,
    documentTabRenderer: debugRecordingLaunchCommandBarRenderer,
    contextMenuInfo: getDebugRecordingContextMenuInfo
  },
  {
    // --- Binary file types match any case (`ignoreCase`): they come from SD cards, NextZXOS and
    // --- other systems, where 8.3 names such as SCREEN.SCR are upper case. Source files do not.
    matchType: "ends",
    pattern: ".scr",
    ignoreCase: true,
    editor: SCR_VIEWER,
    icon: "vm",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".shc",
    ignoreCase: true,
    editor: SHC_VIEWER,
    icon: "vm",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".shr",
    ignoreCase: true,
    editor: SHR_VIEWER,
    icon: "vm",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".slr",
    ignoreCase: true,
    editor: SLR_VIEWER,
    icon: "vm",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".sl2",
    ignoreCase: true,
    editor: SL2_VIEWER,
    icon: "vm",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".pal",
    ignoreCase: true,
    editor: PAL_EDITOR,
    icon: "palette",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".npl",
    ignoreCase: true,
    editor: NPL_EDITOR,
    icon: "palette",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".nxp",
    ignoreCase: true,
    editor: NXP_EDITOR,
    icon: "palette",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".nxi",
    ignoreCase: true,
    editor: NXI_EDITOR,
    icon: "layers",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".spr",
    ignoreCase: true,
    editor: SPR_EDITOR,
    icon: "sprite",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".vid",
    ignoreCase: true,
    editor: VID_VIEWER,
    icon: "video",
    isBinary: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".bin",
    ignoreCase: true,
    editor: BIN_VIEWER,
    icon: "file-code",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".rom",
    ignoreCase: true,
    editor: BIN_VIEWER,
    icon: "file-code",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".png",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".jpg",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".jpeg",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".gif",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".bmp",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".webp",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".ico",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".svg",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".tiff",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },
  {
    matchType: "ends",
    pattern: ".tif",
    ignoreCase: true,
    editor: IMAGE_VIEWER,
    icon: "preview",
    isBinary: true,
    isReadOnly: true,
    openPermanent: true
  },];

export const unknownFileType: FileTypeEditor = {
  pattern: "*",
  editor: UNKNOWN_EDITOR,
  icon: "code"
};

// --- Supported custom languages
export const customLanguagesRegistry: MonacoAwareCustomLanguageInfo[] = [
  asmKz80LanguageProvider,
  asmZxbLanguageProvider,
  zxBasLanguageProvider,
  sinclairBasicLanguageProvider,
  ksxLanguageProvider,
  sjasmZ80LanguageProvider,
  asm6502LanguageProvider,
  ca65LanguageProvider,
  turboPascalLanguageProvider,
  cLanguageProvider,
  lz80nLanguageProvider,
];
