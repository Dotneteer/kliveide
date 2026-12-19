import { SC_FRONT_PANEL } from "@emu/machines/southernCross/scFrontPanel";
import { TEC1_FRONT_PANEL, TEC1B_FRONT_PANEL } from "@emu/machines/tec1/tec1FrontPanel";
import { TEC1G_FRONT_PANEL } from "@emu/machines/tec1g/tec1gFrontPanel";
import type { FrontPanel } from "./frontPanelTypes";

/*
 * The front panels by id: a machine names its panel in `MachineInfo.frontPanel`
 * (`dev/ai/front-panel-machines.md`). A new panel is one line here.
 */
const FRONT_PANELS: Record<string, FrontPanel> = {
  [SC_FRONT_PANEL.id]: SC_FRONT_PANEL,
  [TEC1_FRONT_PANEL.id]: TEC1_FRONT_PANEL,
  [TEC1B_FRONT_PANEL.id]: TEC1B_FRONT_PANEL,
  [TEC1G_FRONT_PANEL.id]: TEC1G_FRONT_PANEL
};

/**
 * A machine's panel per model, where models differ (the TEC-1 has Shift from the TEC-1B on): the machine's
 * `frontPanel` id, then the model's panel id. A model not listed uses the machine's panel.
 */
const MODEL_PANELS: Record<string, Record<string, string>> = {
  [TEC1_FRONT_PANEL.id]: { tec1b: TEC1B_FRONT_PANEL.id, tec1d: TEC1B_FRONT_PANEL.id, tec1f: TEC1B_FRONT_PANEL.id }
};

/** The panel with an id (for a model, if the machine's panels differ by model), or undefined */
export function getFrontPanel(id: string | undefined, modelId?: string): FrontPanel | undefined {
  if (!id) return undefined;
  const modelPanel = modelId ? MODEL_PANELS[id]?.[modelId] : undefined;
  return FRONT_PANELS[modelPanel ?? id];
}

/** Every registered panel (for the framework's tests) */
export function allFrontPanels(): FrontPanel[] {
  return Object.values(FRONT_PANELS);
}
