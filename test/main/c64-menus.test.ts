import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/*
 * The Commodore 64's Machine › Input menu (`dev/plans/commodore/C64.md` §5): the control ports, each played by
 * a host joystick side (the shared joystick bindings), the left side on port 2 unless the ports are swapped.
 * The swap applies live (a custom machine command) and is saved in the machine's configuration.
 */

const { state, dispatch, getSettingValue, setSettingValue, logEmuEvent, issueMachineCommand, displayDialog } = vi.hoisted(() => ({
  state: { emulatorState: { machineId: "c64", modelId: undefined as string | undefined, config: {} as Record<string, unknown> } },
  dispatch: vi.fn(),
  getSettingValue: vi.fn(),
  setSettingValue: vi.fn(),
  logEmuEvent: vi.fn(() => Promise.resolve()),
  issueMachineCommand: vi.fn(() => Promise.resolve(0)),
  displayDialog: vi.fn(() => Promise.resolve())
}));

vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, dialog: {}, shell: {}, BrowserWindow: class {} }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent, setMachineType: vi.fn() }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn(), getSettingValue, setSettingValue }));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => ({ issueMachineCommand, displayDialog }) }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn(() => ({ id: "fast_load" })) }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => "/tmp" }));

import { MC_C64_PORT1_DEVICE, MC_C64_SID_FILTER, MC_C64_SID_FILTER_BIAS, MC_C64_SWAP_PORTS, MI_C64 } from "@common/machines/constants";
import { SETTING_EMU_JOYSTICK_BINDINGS } from "@common/settings/setting-const";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import { c64InputMenuRenderer, c64SoundRenderer, setC64PalBlend } from "@main/machine-menus/c64-menus";


const portsMenu = (config: Record<string, unknown> = {}): MachineMenuItem[] => {
  const [root] = c64InputMenuRenderer({} as any, undefined, undefined, config);
  return root.submenu as MachineMenuItem[];
};
const labels = (items: MachineMenuItem[]) => items.map((i) => i.label).filter(Boolean);

describe("the C64's Machine › Input menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSettingValue.mockReturnValue(undefined); // --- the shipped bindings
    state.emulatorState.config = {};
  });

  it("is registered as the machine's input devices, with the shared mouse menu", () => {
    const items = machineMenuRegistry[MI_C64].devices!.input!({} as any, undefined, undefined, {});
    expect(items.map((i) => i.id).filter(Boolean)).toEqual(["c64_control_ports", "mouse"]);
  });

  it("puts the left joystick on port 2 and lists port 2 first", () => {
    expect(labels(portsMenu())).toEqual([
      "Port 2 (Joystick 1 (left)): driven by",
      "Port 1 (Joystick 2 (right)): driven by",
      "Port 1",
      "Port 2",
      "Swap Control Ports",
      "Configure bindings..."
    ]);
  });

  it("shows the swapped ports, checked", () => {
    const items = portsMenu({ [MC_C64_SWAP_PORTS]: true });
    expect(labels(items).slice(0, 2)).toEqual(["Port 2 (Joystick 2 (right)): driven by", "Port 1 (Joystick 1 (left)): driven by"]);
    expect(items.find((i) => i.id === "c64_swap_ports")?.checked).toBe(true);
  });

  it("chooses what drives a side in the shared joystick bindings", async () => {
    const source = portsMenu()[0].submenu as MachineMenuItem[];
    await source.find((i) => i.id === "c64_joy_left_source_gamepad")!.click!({} as any, {} as any, {} as any);
    expect(setSettingValue).toHaveBeenCalledWith(SETTING_EMU_JOYSTICK_BINDINGS, expect.objectContaining({ left: expect.objectContaining({ source: "gamepad" }) }));
  });

  it("swaps the ports live and saves the choice in the configuration", async () => {
    await portsMenu().find((i) => i.id === "c64_swap_ports")!.click!({} as any, {} as any, {} as any);
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "swapPorts:1");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_C64_SWAP_PORTS]: true } } }));
  });

  it("offers each port's devices, a joystick by default", () => {
    const port1 = portsMenu().find((i) => i.id === "c64_port1_device")!.submenu as MachineMenuItem[];
    expect(port1.map((i) => i.label)).toEqual(["Joystick", "Paddles", "1351 Mouse", "Nothing"]);
    expect(port1.filter((i) => i.checked).map((i) => i.id)).toEqual(["c64_port1_device_joystick"]);
    const paddles = portsMenu({ [MC_C64_PORT1_DEVICE]: "paddles" }).find((i) => i.id === "c64_port1_device")!.submenu as MachineMenuItem[];
    expect(paddles.filter((i) => i.checked).map((i) => i.id)).toEqual(["c64_port1_device_paddles"]);
  });

  it("plugs a device in live and saves it in the configuration", async () => {
    const port1 = portsMenu().find((i) => i.id === "c64_port1_device")!.submenu as MachineMenuItem[];
    await port1.find((i) => i.id === "c64_port1_device_mouse")!.click!({} as any, {} as any, {} as any);
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "portDevice:1:mouse");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_C64_PORT1_DEVICE]: "mouse" } } }));
  });

  it("opens the bindings dialog", async () => {
    await portsMenu().find((i) => i.id === "c64_joy_bindings")!.click!({} as any, {} as any, {} as any);
    expect(displayDialog).toHaveBeenCalled();
  });
});

/*
 * Machine › Sound › SID Filter (`dev/plans/commodore/SID_STAGE_B.md` B4; in Sound since IDE_INTEGRATION.md step 7q): the 6581's non-linear filter or stage A's
 * linear one, and the 6581 curve's bias; both live (custom machine commands) and saved in the configuration.
 */
describe("the C64's Machine › Sound › SID Filter menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
  });
  const sidMenu = (config: Record<string, unknown> = {}): MachineMenuItem[] => {
    const root = c64SoundRenderer({} as any, undefined, undefined, config).find((i) => i.id === "c64_sid_filter");
    return root?.submenu as MachineMenuItem[];
  };
  const biasMenu = (config: Record<string, unknown> = {}) => sidMenu(config).find((i) => i.id === "c64_sid_filter_bias")?.submenu as MachineMenuItem[];

  it("checks Accurate and the Normal bias by default", () => {
    expect(sidMenu().find((i) => i.id === "c64_sid_filter_accurate")?.checked).toBe(true);
    expect(sidMenu().find((i) => i.id === "c64_sid_filter_linear")?.checked).toBe(false);
    expect(biasMenu().filter((i) => i.checked).map((i) => i.id)).toEqual(["c64_sid_filter_bias_0"]);
  });

  it("shows the saved choices", () => {
    const config = { [MC_C64_SID_FILTER]: "linear", [MC_C64_SID_FILTER_BIAS]: -500 };
    expect(sidMenu(config).find((i) => i.id === "c64_sid_filter_linear")?.checked).toBe(true);
    expect(biasMenu(config).filter((i) => i.checked).map((i) => i.id)).toEqual(["c64_sid_filter_bias_-500"]);
  });

  it("switches to the linear filter live and saves it", async () => {
    await sidMenu().find((i) => i.id === "c64_sid_filter_linear")?.click?.();
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "sidFilter:linear");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_C64_SID_FILTER]: "linear" } } }));
  });

  it("sets the bias live, and the Normal step removes it from the configuration", async () => {
    await biasMenu().find((i) => i.id === "c64_sid_filter_bias_1000")?.click?.();
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "sidFilterBias:1000");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_C64_SID_FILTER_BIAS]: 1000 } } }));
    vi.clearAllMocks();
    state.emulatorState.config = { [MC_C64_SID_FILTER_BIAS]: 1000 };
    await biasMenu().find((i) => i.id === "c64_sid_filter_bias_0")?.click?.();
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "sidFilterBias:0");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: {} } }));
  });
});

/*
 * PAL colour blending (`MC_C64_PAL_BLEND`) is a Settings row since IDE_INTEGRATION.md step 7q: its action restarts
 * the machine with the new configuration, and does nothing when the value would not change.
 */
describe("the C64's PAL colour blending", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
  });
  afterEach(() => {
    state.emulatorState.machineId = "c64";
    state.emulatorState.modelId = undefined;
  });

  it("restarts the machine with the delay line on, and off again", async () => {
    const { setMachineType } = await import("@main/registeredMachines");
    state.emulatorState.machineId = "c64";
    state.emulatorState.modelId = "c64-pal";
    await setC64PalBlend(true);
    expect(setMachineType).toHaveBeenLastCalledWith("c64", "c64-pal", expect.objectContaining({ c64PalBlend: true }));
    state.emulatorState.config = { c64PalBlend: true };
    await setC64PalBlend(true);
    expect(setMachineType).toHaveBeenCalledTimes(1);
    await setC64PalBlend(false);
    expect((setMachineType as any).mock.calls.at(-1)[2]).not.toHaveProperty("c64PalBlend");
  });

  it("leaves another machine alone", async () => {
    const { setMachineType } = await import("@main/registeredMachines");
    state.emulatorState.machineId = "sp48";
    await setC64PalBlend(true);
    expect(setMachineType).not.toHaveBeenCalled();
  });
});

describe("the C64 models' device menus (8c)", () => {
  const devices = (modelId: string) => {
    const d = machineMenuRegistry[MI_C64].devices!;
    const model = { modelId, displayName: modelId, config: {} };
    return {
      tape: d.tape!({} as any, undefined as any, model, {}).length > 0,
      disks: d.disks!({} as any, undefined as any, model, {}).length > 0,
      cartridge: d.cartridge!({} as any, undefined as any, model, {}).length > 0
    };
  };

  it("shows a menu for each port the model has", () => {
    expect(devices("c64-pal")).toEqual({ tape: true, disks: true, cartridge: true });
    expect(devices("sx64")).toEqual({ tape: false, disks: true, cartridge: true });
    expect(devices("c64gs")).toEqual({ tape: false, disks: false, cartridge: true });
  });
});
