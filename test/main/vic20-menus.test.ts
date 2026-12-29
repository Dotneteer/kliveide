import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/* The VIC-20's Machine › RAM Expansion menu (`dev/plans/commodore/VIC20.md`, D-9.2) */

const { state, setMachineType, saveKliveProject } = vi.hoisted(() => ({
  state: { emulatorState: { machineId: "vic20", modelId: "vic20-ntsc", config: {} as Record<string, unknown> } },
  setMachineType: vi.fn(() => Promise.resolve()),
  saveKliveProject: vi.fn(() => Promise.resolve())
}));

vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, dialog: {}, shell: {}, BrowserWindow: class {} }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({ saveKliveProject }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent: vi.fn(() => Promise.resolve()), setMachineType }));

import { MC_VIC20_RAM } from "@common/machines/constants";
import { vic20RamMenuRenderer } from "@main/machine-menus/vic20-menus";

const presets = (config: Record<string, unknown> = {}): MachineMenuItem[] => {
  const [root] = vic20RamMenuRenderer({} as any, undefined, undefined, config);
  expect(root.label).toBe("RAM Expansion");
  return root.submenu as MachineMenuItem[];
};
const click = (items: MachineMenuItem[], id: string) => items.find((i) => i.id === id)!.click!({} as any, {} as any, {} as any);

describe("the VIC-20's RAM Expansion menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
  });

  it("offers the presets, none by default", () => {
    expect(presets().map((i) => i.label)).toEqual(["None", "3K", "8K", "16K", "24K", "All (35K)"]);
    expect(presets().filter((i) => i.checked).map((i) => i.id)).toEqual(["vic20_ram_none"]);
    expect(presets({ [MC_VIC20_RAM]: 14 }).filter((i) => i.checked).map((i) => i.id)).toEqual(["vic20_ram_24k"]);
    // --- A combination that is no preset (BLK5 alone) checks none
    expect(presets({ [MC_VIC20_RAM]: 16 }).filter((i) => i.checked)).toEqual([]);
  });

  it("restarts the machine with the new RAM and saves it", async () => {
    await click(presets(), "vic20_ram_8k");
    expect(setMachineType).toHaveBeenCalledWith("vic20", "vic20-ntsc", { [MC_VIC20_RAM]: 2 });
    expect(saveKliveProject).toHaveBeenCalled();
  });

  it("stores nothing for None, and does nothing for the fitted one", async () => {
    state.emulatorState.config = { [MC_VIC20_RAM]: 2 };
    await click(presets({ [MC_VIC20_RAM]: 2 }), "vic20_ram_8k");
    expect(setMachineType).not.toHaveBeenCalled();
    await click(presets({ [MC_VIC20_RAM]: 2 }), "vic20_ram_none");
    expect(setMachineType).toHaveBeenCalledWith("vic20", "vic20-ntsc", {});
  });
});
