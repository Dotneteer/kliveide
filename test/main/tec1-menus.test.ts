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
const registered = vi.hoisted(() => ({ logEmuEvent: vi.fn(), setMachineType: vi.fn() }));
vi.mock("@main/registeredMachines", () => registered);
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn((id: string) => ({ id })) }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn() }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => "/tmp" }));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => emuApi }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));

import { machineRegistry } from "@common/machines/machine-registry";
import {
  MC_TEC1_CLOCK,
  MC_TEC1_EXP_RAM,
  MC_TEC1_MON_SELECT,
  MC_TEC1_MONITOR,
  MC_TEC1_UTIL_FILE,
  MI_TEC1
} from "@common/machines/constants";
import { SETTING_EMU_TEC1_LATCH_VIEW } from "@common/settings/setting-const";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import {
  isTec1RomSize,
  setTec1Clock,
  setTec1Config,
  setTec1MonSelect,
  tec1ClockChoices,
  tec1HardwareRenderer,
  tec1MonitorChoices
} from "@main/machine-menus/tec1-menus";

const tec1 = machineRegistry.find((m) => m.machineId === MI_TEC1)!;
const modelOf = (id: string) => tec1.models!.find((m) => m.modelId === id)!;
const ids = (items: MachineMenuItem[]) => items.flatMap((i) => (i.id ? [i.id] : []));

describe("the TEC-1's Machine menu", () => {
  it("is registered with its hardware items", () => {
    expect(machineMenuRegistry[MI_TEC1].hardwareItems).toBe(tec1HardwareRenderer);
  });

  it("offers the monitor, MON SELECT on the 2732, the ROM files, the expansion RAM, the clock, the latch view and the I/O log", () => {
    const items = tec1HardwareRenderer({} as any, tec1, modelOf("tec1d"), modelOf("tec1d").config);
    expect(ids(items)).toEqual([
      "tec1_monitor",
      "tec1_mon_select",
      "tec1_load_jmon",
      "tec1_load_utilities",
      "tec1_expansion_ram",
      "tec1_clock",
      SETTING_EMU_TEC1_LATCH_VIEW,
      "tec1_io_log"
    ]);
    const mon1 = tec1HardwareRenderer({} as any, tec1, modelOf("tec1"), { [MC_TEC1_UTIL_FILE]: "/u.bin" });
    expect(ids(mon1)).not.toContain("tec1_mon_select");
    expect(ids(mon1)).toContain("tec1_remove_utilities");
  });

  it("offers each model the monitors its socket takes, checking the configured one", () => {
    expect(tec1MonitorChoices("tec1")).toEqual(["mon1", "mon1a", "mon1b", "mon2", "mon1b2", "jmon"]);
    expect(tec1MonitorChoices("tec1f")).toEqual(["scm18"]);
    const items = tec1HardwareRenderer({} as any, tec1, modelOf("tec1b"), { [MC_TEC1_MONITOR]: "mon2" });
    const monitors = items.find((i) => i.id === "tec1_monitor")!.submenu as MachineMenuItem[];
    expect(monitors.filter((i) => i.checked).map((i) => i.id)).toEqual(["tec1_monitor_mon2"]);
  });

  it("greys out the 2K sockets' items on the TEC-1F, whose 8K ROM has no room for them", () => {
    const items = tec1HardwareRenderer({} as any, tec1, modelOf("tec1f"), modelOf("tec1f").config);
    for (const id of ["tec1_load_jmon", "tec1_load_utilities", "tec1_expansion_ram"]) {
      expect(items.find((i) => i.id === id)!.enabled).toBe(false);
    }
  });

  it("takes a 2K or 4K file as a user's ROM, nothing else", () => {
    expect([0x800, 0x1000, 0x7ff, 0x2000, 0].map(isTec1RomSize)).toEqual([true, true, false, false, false]);
  });

  it("restarts the machine with a changed configuration", async () => {
    await setTec1Config({ [MC_TEC1_EXP_RAM]: true, [MC_TEC1_MONITOR]: "mon2" }, "test");
    expect(registered.setMachineType).toHaveBeenCalledWith(
      MI_TEC1,
      "tec1d",
      expect.objectContaining({ [MC_TEC1_EXP_RAM]: true, [MC_TEC1_MONITOR]: "mon2" })
    );
  });

  it("flips MON SELECT without a restart; the machine takes it at RESET", async () => {
    registered.setMachineType.mockClear();
    await setTec1MonSelect(false);
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "monSelect:0");
    expect(registered.setMachineType).not.toHaveBeenCalled();
    const { mainStore } = await import("@main/main-store");
    expect(mainStore.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SET_MACHINE_CONFIG", payload: { value: expect.objectContaining({ [MC_TEC1_MON_SELECT]: false }) } })
    );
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
