import { describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/*
 * The TEC-1's Machine menu (`dev/plans/TEC1_PLAN.md` D5, §3.2, §3.7): the clock, the front panel's latch view and
 * the I/O log.
 */

const state = vi.hoisted(() => ({ emulatorState: { machineId: "tec1", modelId: "tec1d", config: {} as Record<string, unknown> } }));
const emuApi = vi.hoisted(() => ({ issueMachineCommand: vi.fn() }));
vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, dialog: {}, shell: {}, BrowserWindow: class {} }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent: vi.fn(), setMachineType: vi.fn() }));
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn((id: string) => ({ id })) }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn() }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => "/tmp" }));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => emuApi }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));

import { machineRegistry } from "@common/machines/machine-registry";
import { MC_TEC1_CLOCK, MI_TEC1 } from "@common/machines/constants";
import { SETTING_EMU_TEC1_LATCH_VIEW } from "@common/settings/setting-const";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import { setTec1Clock, tec1ClockChoices, tec1HardwareRenderer } from "@main/machine-menus/tec1-menus";

const tec1 = machineRegistry.find((m) => m.machineId === MI_TEC1)!;
const modelOf = (id: string) => tec1.models!.find((m) => m.modelId === id)!;
const ids = (items: MachineMenuItem[]) => items.flatMap((i) => (i.id ? [i.id] : []));

describe("the TEC-1's Machine menu", () => {
  it("is registered with its hardware items", () => {
    expect(machineMenuRegistry[MI_TEC1].hardwareItems).toBe(tec1HardwareRenderer);
  });

  it("offers the clock, the latch view and the I/O log", () => {
    const items = tec1HardwareRenderer({} as any, tec1, modelOf("tec1d"), modelOf("tec1d").config);
    expect(ids(items)).toEqual(["tec1_clock", SETTING_EMU_TEC1_LATCH_VIEW, "tec1_io_log"]);
  });

  it("offers the speed control's steps and the crystal, checking the model's own; the TEC-1F adds 4 MHz", () => {
    const clock = (modelId: string) =>
      tec1HardwareRenderer({} as any, tec1, modelOf(modelId), modelOf(modelId).config).find((i) => i.id === "tec1_clock")!;
    const tec1d = clock("tec1d").submenu as MachineMenuItem[];
    expect(ids(tec1d)).toEqual(["tec1_clock_250000", "tec1_clock_500000", "tec1_clock_1000000", "tec1_clock_2000000", "tec1_clock_1789773"]);
    expect(tec1d.filter((i) => i.checked).map((i) => i.id)).toEqual(["tec1_clock_1789773"]);
    const first = clock("tec1").submenu as MachineMenuItem[];
    expect(first.filter((i) => i.checked).map((i) => i.id)).toEqual(["tec1_clock_1000000"]);
    expect(tec1ClockChoices("tec1f")).toContain(4_000_000);
    expect(tec1ClockChoices("tec1d")).not.toContain(4_000_000);
  });

  it("sets the clock live and keeps it in the configuration", async () => {
    await setTec1Clock(250_000);
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "clock:250000");
    const { mainStore } = await import("@main/main-store");
    expect(mainStore.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SET_MACHINE_CONFIG", payload: { value: expect.objectContaining({ [MC_TEC1_CLOCK]: 250_000 }) } })
    );
  });
});
