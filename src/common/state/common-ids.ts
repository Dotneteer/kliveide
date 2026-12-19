export const CODE_EDITOR = "CodeEditor";
export const TEXT_EDITOR = "TextEditor";
export const BIN_VIEWER = "BinViewer";
export const DISASSEMBLY_PANEL_ID = "$disassembly";
export const DISASSEMBLY_EDITOR = "Disassembly";
export const MEMORY_PANEL_ID = "$memory";
export const MEMORY_EDITOR = "Memory";
export const BASIC_PANEL_ID = "$basic";
export const BASIC_EDITOR = "Basic";
export const COPPER_PANEL_ID = "$copper";
export const COPPER_EDITOR = "CopperList";
// --- The ZX Spectrum Next Interrupt Timeline (`dev/plans/NEXT_INTERRUPTS_DEBUGGING_PLAN.md` §4.2)
export const INT_TIMELINE_PANEL_ID = "$intTimeline";
export const INT_TIMELINE_EDITOR = "InterruptTimeline";
export const DMA_LOG_PANEL_ID = "$dmaLog";
export const DMA_LOG_EDITOR = "DmaPortLog";
// --- The I/O Log of a core with the shared I/O log (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6)
export const IO_LOG_PANEL_ID = "$ioLog";
export const IO_LOG_EDITOR = "IoLog";
export const SERIAL_TERMINAL_PANEL_ID = "$serialTerminal";
export const SERIAL_TERMINAL_EDITOR = "SerialTerminal";
export const DMA_TIMELINE_PANEL_ID = "$dmaTimeline";
export const DMA_TIMELINE_EDITOR = "DmaBusTimeline";
export const DMA_TRANSFERS_PANEL_ID = "$dmaTransfers";
export const DMA_TRANSFERS_EDITOR = "DmaTransfers";
// --- The ZX Spectrum Next registers as a document, popped out of the Debug sidebar panel
export const NEXTREGS_PANEL_ID = "$nextRegs";
export const NEXTREGS_EDITOR = "NextRegisters";
export const SPRITES_PANEL_ID = "$sprites";
export const SPRITES_EDITOR = "SpriteInspector";
export const TILEMAP_PANEL_ID = "$tilemap";
export const TILEMAP_EDITOR = "TilemapInspector";
export const LAYER2_PANEL_ID = "$layer2";
export const LAYER2_EDITOR = "Layer2Inspector";
export const LAYERS_PANEL_ID = "$layers";
export const LAYERS_EDITOR = "LayersDocument";
// --- The ZX Spectrum Next palettes as a document, popped out of the Next Palettes panel
// --- (`dev/plans/NEXT_PALETTE_DEBUGGING_PLAN.md` §4)
export const PALETTES_PANEL_ID = "$palettes";
export const PALETTES_EDITOR = "NextPalettes";
export const AUDIO_MIXER_PANEL_ID = "$audioMixer";
export const AUDIO_MIXER_EDITOR = "AudioMixerDocument";
export const HISTORY_PANEL_ID = "$history";
export const HISTORY_EDITOR = "ExecutionHistory";
export const PROFILER_PANEL_ID = "$profiler";
export const PROFILER_EDITOR = "Profiler";
// --- The graphics finder over the paused machine (`dev/patterns/reverse-engineering-tools.md`, "Graphics finder")
export const GRAPHICS_PANEL_ID = "$graphics";
export const GRAPHICS_EDITOR = "GraphicsFinder";
// --- The two-pane File Manager (`dev/ai/file-manager.md`, D1)
export const FILE_MANAGER_PANEL_ID = "$fileManager";
export const FILE_MANAGER_EDITOR = "FileManager";
export const UNKNOWN_EDITOR = "Unknown";
export const COMMAND_RESULT_EDITOR = "CommandResult";
export const STATIC_MEMORY_DUMP_VIEWER = "StaticMemoryDumpViewer";
export const SPRITE_PATTERN_SNAPSHOT_VIEWER = "SpritePatternSnapshot";
export const TILE_SNAPSHOT_VIEWER = "TileSnapshot";
export const TAP_VIEWER = "TapViewer";
// --- A tape block popped out as a BASIC listing or a screen (`dev/plans/TAPE_VIEWER_PLAN.md` §4.5)
export const TAPE_BLOCK_VIEWER = "TapeBlockViewer";
// --- An HT-1080Z .cas, .cmd or tokenised .bas (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D5)
export const HT1080Z_TAPE_VIEWER = "Ht1080zTapeViewer";
/** The ZX81 `.P` program file viewer */
export const P_FILE_VIEWER = "PFileViewer";
/** The Disk Explorer: `.dsk`, `.trd` and `.scl` images (DISK_IMAGES_AND_FILE_SYSTEMS_PLAN B4) */
export const DISK_EXPLORER = "DiskExplorer";
/** The Disk Explorer for hard-disk images: `.img`, `.hdf`, `.cim` (DISK_IMAGES_AND_FILE_SYSTEMS_PLAN C2) */
export const HARD_DISK_EXPLORER = "HardDiskExplorer";
export const NEX_VIEWER = "NexViewer";
/** The ZX Spectrum Next core update file, `TBBLUE.TBU` (`dev/plans/TBBLUE_TBU_VIEWER_PLAN.md`) */
export const TBU_VIEWER = "TbuViewer";
/** The ZX Spectrum Next firmware file, `TBBLUE.FW` (`dev/plans/TBBLUE_FW_VIEWER_PLAN.md`) */
export const FW_VIEWER = "FwViewer";
// --- A ROM sidecar opened for editing (`dev/plans/ROM_ANNOTATION_EDITING_PLAN.md` R4)
export const ROM_ANNOTATION_EDITOR = "RomAnnotationEditor";
export const Z88_SNAPSHOT_VIEWER = "Z88SnapshotViewer";
export const SPECTRUM_SNAPSHOT_VIEWER = "SpectrumSnapshotViewer";
export const RZX_VIEWER = "RzxViewer";
export const MACHINE_STATE_VIEWER = "MachineStateViewer";
export const DEBUG_RECORDING_VIEWER = "DebugRecordingViewer";
export const SCR_VIEWER = "ScsViewer";
export const SHC_VIEWER = "ShcViewer";
export const SHR_VIEWER = "ShrViewer";
export const SLR_VIEWER = "SlrViewer";
export const SL2_VIEWER = "Sl2Viewer";
export const PAL_EDITOR = "PalEditor";
export const NPL_EDITOR = "NplEditor";
export const NXI_EDITOR = "NxiEditor";
export const SPR_EDITOR = "SprEditor";
export const VID_VIEWER = "VidViewer";
export const IMAGE_VIEWER = "ImageViewer";
export const SCRIPT_OUTPUT_VIEWER = "ScriptOutputViewer";
