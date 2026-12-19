import {
  BASIC_EDITOR,
  BASIC_PANEL_ID,
  COPPER_EDITOR,
  COPPER_PANEL_ID,
  INT_TIMELINE_EDITOR,
  INT_TIMELINE_PANEL_ID,
  DMA_LOG_EDITOR,
  DMA_LOG_PANEL_ID,
  IO_LOG_EDITOR,
  IO_LOG_PANEL_ID,
  SERIAL_TERMINAL_EDITOR,
  SERIAL_TERMINAL_PANEL_ID,
  DMA_TIMELINE_EDITOR,
  DMA_TIMELINE_PANEL_ID,
  DMA_TRANSFERS_EDITOR,
  DMA_TRANSFERS_PANEL_ID,
  NEXTREGS_EDITOR,
  NEXTREGS_PANEL_ID,
  DISASSEMBLY_EDITOR,
  DISASSEMBLY_PANEL_ID,
  MEMORY_EDITOR,
  SPRITES_EDITOR,
  SPRITES_PANEL_ID,
  TILEMAP_EDITOR,
  TILEMAP_PANEL_ID,
  LAYER2_EDITOR,
  LAYER2_PANEL_ID,
  LAYERS_EDITOR,
  LAYERS_PANEL_ID,
  PALETTES_EDITOR,
  PALETTES_PANEL_ID,
  AUDIO_MIXER_EDITOR,
  AUDIO_MIXER_PANEL_ID,
  HISTORY_EDITOR,
  HISTORY_PANEL_ID,
  MEMORY_PANEL_ID,
  PROFILER_EDITOR,
  PROFILER_PANEL_ID,
  GRAPHICS_EDITOR,
  GRAPHICS_PANEL_ID,
  FILE_MANAGER_EDITOR,
  FILE_MANAGER_PANEL_ID
} from "@common/state/common-ids";
import type { ProjectDocumentState } from "@renderer/abstractions/ProjectDocumentState";
import { withTexts } from "@common/i18n/labels";

export type SpecialDocumentId =
  | typeof MEMORY_PANEL_ID
  | typeof DISASSEMBLY_PANEL_ID
  | typeof BASIC_PANEL_ID
  | typeof COPPER_PANEL_ID
  | typeof INT_TIMELINE_PANEL_ID
  | typeof DMA_LOG_PANEL_ID
  | typeof IO_LOG_PANEL_ID
  | typeof SERIAL_TERMINAL_PANEL_ID
  | typeof DMA_TIMELINE_PANEL_ID
  | typeof DMA_TRANSFERS_PANEL_ID
  | typeof NEXTREGS_PANEL_ID
  | typeof SPRITES_PANEL_ID
  | typeof TILEMAP_PANEL_ID
  | typeof LAYER2_PANEL_ID
  | typeof LAYERS_PANEL_ID
  | typeof PALETTES_PANEL_ID
  | typeof AUDIO_MIXER_PANEL_ID
  | typeof HISTORY_PANEL_ID
  | typeof PROFILER_PANEL_ID
  | typeof GRAPHICS_PANEL_ID
  | typeof FILE_MANAGER_PANEL_ID;

export type SpecialDocumentDefinition = Pick<
  ProjectDocumentState,
  "id" | "name" | "type" | "iconName" | "iconFill"
> & {
  workspaceRestorable: boolean;
};

const specialDocumentDefinitions: Record<SpecialDocumentId, SpecialDocumentDefinition> = {
  [MEMORY_PANEL_ID]: withTexts({
    id: MEMORY_PANEL_ID,
    type: MEMORY_EDITOR,
    iconName: "memory-icon",
    workspaceRestorable: true
  }, { name: "panels.document.machineMemory" }),
  [DISASSEMBLY_PANEL_ID]: withTexts({
    id: DISASSEMBLY_PANEL_ID,
    type: DISASSEMBLY_EDITOR,
    iconName: "disassembly-icon",
    workspaceRestorable: true
  }, { name: "panels.document.disassembly" }),
  [BASIC_PANEL_ID]: withTexts({
    id: BASIC_PANEL_ID,
    type: BASIC_EDITOR,
    workspaceRestorable: true
  }, { name: "panels.document.basicListing" }),
  // --- The ZX Spectrum Next Copper list (`dev/plans/COPPER_DEBUGGING_PLAN.md` §4.5)
  [COPPER_PANEL_ID]: withTexts({
    id: COPPER_PANEL_ID,
    type: COPPER_EDITOR,
    iconName: "bp-copper",
    workspaceRestorable: true
  }, { name: "panels.document.copperList" }),
  // --- The ZX Spectrum Next Interrupt Timeline (`dev/plans/NEXT_INTERRUPTS_DEBUGGING_PLAN.md` §4.2)
  [INT_TIMELINE_PANEL_ID]: withTexts({
    id: INT_TIMELINE_PANEL_ID,
    type: INT_TIMELINE_EDITOR,
    iconName: "int-timeline",
    workspaceRestorable: true
  }, { name: "panels.document.interruptTimeline" }),
  // --- The ZX Spectrum Next DMA Port Log (`dev/plans/NEXT_DMA_DEBUGGING_PLAN.md` §11.3)
  [DMA_LOG_PANEL_ID]: withTexts({
    id: DMA_LOG_PANEL_ID,
    type: DMA_LOG_EDITOR,
    iconName: "dma-log",
    workspaceRestorable: true
  }, { name: "panels.document.dmaPortLog" }),
  // --- The I/O Log of a core with the shared I/O log (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6)
  [IO_LOG_PANEL_ID]: withTexts({
    id: IO_LOG_PANEL_ID,
    type: IO_LOG_EDITOR,
    iconName: "dma-log",
    workspaceRestorable: true
  }, { name: "panels.document.ioLog" }),
  // --- The Serial Terminal of a machine with a serial line (`dev/plans/TEC1G_PLAN.md` §3.7, D14)
  [SERIAL_TERMINAL_PANEL_ID]: withTexts({
    id: SERIAL_TERMINAL_PANEL_ID,
    type: SERIAL_TERMINAL_EDITOR,
    iconName: "terminal",
    workspaceRestorable: true
  }, { name: "panels.document.serialTerminal" }),
  // --- The ZX Spectrum Next DMA Bus Timeline (`dev/plans/NEXT_DMA_DEBUGGING_PLAN.md` §13.2)
  [DMA_TIMELINE_PANEL_ID]: withTexts({
    id: DMA_TIMELINE_PANEL_ID,
    type: DMA_TIMELINE_EDITOR,
    iconName: "int-timeline",
    workspaceRestorable: true
  }, { name: "panels.document.dmaBusTimeline" }),
  // --- The ZX Spectrum Next DMA Transfers (`dev/plans/NEXT_DMA_DEBUGGING_PLAN.md` §14.2)
  [DMA_TRANSFERS_PANEL_ID]: withTexts({
    id: DMA_TRANSFERS_PANEL_ID,
    type: DMA_TRANSFERS_EDITOR,
    iconName: "dma-log",
    workspaceRestorable: true
  }, { name: "panels.document.dmaTransfers" }),
  // --- The ZX Spectrum Next registers, popped out of the Debug sidebar's Next Registers panel
  [NEXTREGS_PANEL_ID]: withTexts({
    id: NEXTREGS_PANEL_ID,
    type: NEXTREGS_EDITOR,
    iconName: "sliders-horizontal",
    workspaceRestorable: true
  }, { name: "panels.document.nextRegisters" }),
  // --- The ZX Spectrum Next sprites and pattern RAM (`dev/plans/SPRITE_INSPECTOR_PLAN.md` §4.4)
  [SPRITES_PANEL_ID]: withTexts({
    id: SPRITES_PANEL_ID,
    type: SPRITES_EDITOR,
    iconName: "sprites",
    workspaceRestorable: true
  }, { name: "panels.document.spriteInspector" }),
  // --- The ZX Spectrum Next tilemap and its tile definitions (`dev/plans/TILEMAP_INSPECTOR_PLAN.md` §4.4)
  [TILEMAP_PANEL_ID]: withTexts({
    id: TILEMAP_PANEL_ID,
    type: TILEMAP_EDITOR,
    iconName: "tilemap",
    workspaceRestorable: true
  }, { name: "panels.document.tilemapInspector" }),
  // --- The ZX Spectrum Next's Layer 2 image, banks and windows (`dev/plans/LAYER2_INSPECTOR_PLAN.md` §4.4)
  [LAYER2_PANEL_ID]: withTexts({
    id: LAYER2_PANEL_ID,
    type: LAYER2_EDITOR,
    iconName: "layer2",
    workspaceRestorable: true
  }, { name: "panels.document.layer2Inspector" }),
  // --- The ZX Spectrum Next's layer composition (`dev/plans/LAYER_COMPOSITION_PLAN.md` D9)
  [LAYERS_PANEL_ID]: withTexts({
    id: LAYERS_PANEL_ID,
    type: LAYERS_EDITOR,
    iconName: "layers",
    workspaceRestorable: true
  }, { name: "panels.document.layers" }),
  // --- The ZX Spectrum Next palettes (`dev/plans/NEXT_PALETTE_DEBUGGING_PLAN.md` §4)
  [PALETTES_PANEL_ID]: withTexts({
    id: PALETTES_PANEL_ID,
    type: PALETTES_EDITOR,
    iconName: "palette",
    workspaceRestorable: true
  }, { name: "panels.document.nextPalettes" }),
  // --- The audio mixer (`dev/plans/AUDIO_MIXER_PLAN.md` §3.4)
  [AUDIO_MIXER_PANEL_ID]: withTexts({
    id: AUDIO_MIXER_PANEL_ID,
    type: AUDIO_MIXER_EDITOR,
    iconName: "audio-lines",
    workspaceRestorable: true
  }, { name: "panels.document.audioMixer" }),
  // --- The execution history (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` §4.6, D13)
  [HISTORY_PANEL_ID]: withTexts({
    id: HISTORY_PANEL_ID,
    type: HISTORY_EDITOR,
    iconName: "history",
    workspaceRestorable: true
  }, { name: "panels.document.executionHistory" }),
  // --- The profiler (`dev/plans/PROFILER_PLAN.md` D14)
  [PROFILER_PANEL_ID]: withTexts({
    id: PROFILER_PANEL_ID,
    type: PROFILER_EDITOR,
    iconName: "gauge",
    workspaceRestorable: true
  }, { name: "panels.document.profiler" }),
  // --- The graphics finder over the paused machine (`dev/patterns/reverse-engineering-tools.md`, "Graphics finder")
  [GRAPHICS_PANEL_ID]: withTexts({
    id: GRAPHICS_PANEL_ID,
    type: GRAPHICS_EDITOR,
    iconName: "sprite",
    workspaceRestorable: true
  }, { name: "panels.document.graphics" }),
  // --- The two-pane File Manager (`dev/ai/file-manager.md`, D1)
  [FILE_MANAGER_PANEL_ID]: withTexts({
    id: FILE_MANAGER_PANEL_ID,
    type: FILE_MANAGER_EDITOR,
    iconName: "columns-2",
    workspaceRestorable: true
  }, { name: "panels.document.fileManager" })
};

export function isSpecialDocumentId(id: string): id is SpecialDocumentId {
  return id in specialDocumentDefinitions;
}

export function getSpecialDocumentDefinition(
  id: SpecialDocumentId
): SpecialDocumentDefinition {
  return specialDocumentDefinitions[id];
}

export function createSpecialDocument(id: SpecialDocumentId): ProjectDocumentState {
  const { workspaceRestorable: _, ...document } = getSpecialDocumentDefinition(id);
  return { ...document };
}

export function isWorkspaceRestorableSpecialDocument(
  document: Pick<ProjectDocumentState, "id" | "type">
): document is Pick<ProjectDocumentState, "id" | "type"> & { id: SpecialDocumentId } {
  if (!isSpecialDocumentId(document.id)) return false;

  const definition = getSpecialDocumentDefinition(document.id);
  return definition.workspaceRestorable && definition.type === document.type;
}

export function getLegacySpecialDocumentWorkspaceSettingIds(): string[] {
  return Object.values(specialDocumentDefinitions)
    .filter((definition) => definition.workspaceRestorable)
    .map((definition) => definition.type);
}

/**
 * The name a document shows. A special document's name is stored in the document state when it
 * opens, so it would stay in the language of that moment; this reads its definition instead, which
 * translates on every read.
 */
export function documentDisplayName(document: Pick<ProjectDocumentState, "id" | "type" | "name">): string {
  if (!isSpecialDocumentId(document.id)) return document.name;
  const definition = getSpecialDocumentDefinition(document.id);
  return definition.type === document.type ? definition.name : document.name;
}
