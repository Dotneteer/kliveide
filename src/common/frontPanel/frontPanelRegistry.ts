import { SC_FRONT_PANEL } from "@emu/machines/southernCross/scFrontPanel";
import type { FrontPanel } from "./frontPanelTypes";

/*
 * The front panels by id: a machine names its panel in `MachineInfo.frontPanel`
 * (`dev/ai/front-panel-machines.md`). A new panel is one line here.
 */
const FRONT_PANELS: Record<string, FrontPanel> = {
  [SC_FRONT_PANEL.id]: SC_FRONT_PANEL
};

/** The panel with an id, or undefined */
export function getFrontPanel(id: string | undefined): FrontPanel | undefined {
  return id ? FRONT_PANELS[id] : undefined;
}

/** Every registered panel (for the framework's tests) */
export function allFrontPanels(): FrontPanel[] {
  return Object.values(FRONT_PANELS);
}
