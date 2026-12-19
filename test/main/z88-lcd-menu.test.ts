import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The Z88 LCD resolution (Settings › Machine, formerly a Machine menu item). The emulator changes the
 * LCD of the running machine and hard-resets it, keeping its ROM and its cards (what is written into
 * them included). It used to rebuild the machine from the model's default configuration, which put
 * the model's ROM back and emptied the slots.
 *
 * Only when no Z88 is live does it rebuild the machine - from the current configuration, not the
 * model's - and it never changes the machine registry: `getModelConfig` used to hand out the
 * registered model's own config object, the handler assigned `MC_SCREEN_SIZE` into it, and from then
 * on every use of that model carried the last chosen size.
 *
 * The change hard-resets a running or paused Z88, so it asks first then, as F8 and F9 do (issue #1765);
 * a Z88 not started yet or stopped has nothing to lose and changes without asking.
 */

const { getState, dispatch, setMachineType, saveKliveProject, setZ88LcdSize, showMessageBox } = vi.hoisted(() => ({
  getState: vi.fn(),
  dispatch: vi.fn(),
  setMachineType: vi.fn(() => Promise.resolve(true)),
  saveKliveProject: vi.fn(() => Promise.resolve()),
  setZ88LcdSize: vi.fn(() => Promise.resolve(true)),
  showMessageBox: vi.fn()
}));

vi.mock("electron", () => ({
  app: { getPath: vi.fn(() => "/tmp") },
  BrowserWindow: vi.fn(),
  dialog: { showMessageBox }
}));
vi.mock("@main/main-store", () => ({ mainStore: { getState, dispatch } }));
vi.mock("@main/projects", () => ({ saveKliveProject }));
vi.mock("@main/registeredMachines", () => ({ setMachineType }));
vi.mock("@main/settings-utils", () => ({ getSettingValue: vi.fn(), setSettingValue: vi.fn() }));
vi.mock("@common/messaging/MainToEmuMessenger", () => ({ getEmuApi: vi.fn(() => ({ setZ88LcdSize })) }));

import { machineRegistry, getModelConfig } from "@common/machines/machine-registry";
import { MC_SCREEN_SIZE, MC_Z88_INTRAM, MC_Z88_INTROM, MC_Z88_SLOT1, MC_Z88_SLOT3 } from "@common/machines/constants";
import { setZ88Lcd, Z88_LCD_SIZES } from "@main/machine-menus/z88-menus";
import { MachineControllerState } from "@common/abstractions/MachineControllerState";

/** The emulator state with a Z88 in the given controller state */
const z88In = (machineState: MachineControllerState) => ({
  emulatorState: { machineId: "z88", modelId: "OZ40", config: userConfig(), machineState }
});

/** Picks the size the way the Settings dialog does: by its label's value */
function lcdItem(label: string): { click: (...args: unknown[]) => Promise<void> } {
  const size = Z88_LCD_SIZES.find((s) => s.label === label);
  if (!size) throw new Error(`No LCD size '${label}'`);
  return { click: () => setZ88Lcd(size.value) };
}

const oz40 = () => machineRegistry.find((m) => m.machineId === "z88").models.find((m) => m.modelId === "OZ40");

/** A configuration the user changed: another ROM and cards in slots 1 and 3 */
const userConfig = () => ({
  ...oz40().config,
  [MC_Z88_INTROM]: "z88ukv40",
  [MC_Z88_INTRAM]: 0x1f,
  [MC_Z88_SLOT1]: { cardType: "RAM128", size: 128 },
  [MC_Z88_SLOT3]: { cardType: "AMDF29F040B", size: 512, file: "/cards/apps.epr" }
});

describe("Z88 LCD resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setZ88LcdSize.mockResolvedValue(true);
    showMessageBox.mockResolvedValue({ response: 0 });
    getState.mockReturnValue({ emulatorState: { machineId: "z88", modelId: "OZ40", config: userConfig() } });
  });

  it("offers the five 640-pixel-wide LCDs", () => {
    expect(Z88_LCD_SIZES.map((s) => s.label)).toEqual(["640 x 64", "640 x 200", "640 x 256", "640 x 320", "640 x 480"]);
    expect(Z88_LCD_SIZES.map((s) => s.value)).toEqual(["640x64", "640x200", "640x256", "640x320", "640x480"]);
  });

  it("leaves the machine alone when the size is already in force", async () => {
    getState.mockReturnValue({
      emulatorState: { machineId: "z88", modelId: "OZ40", config: { [MC_SCREEN_SIZE]: "640x256" } }
    });
    await lcdItem("640 x 256").click();
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(setZ88LcdSize).not.toHaveBeenCalled();
    expect(setMachineType).not.toHaveBeenCalled();
    expect(saveKliveProject).not.toHaveBeenCalled();
  });

  it.each([
    ["running", MachineControllerState.Running],
    ["pausing", MachineControllerState.Pausing],
    ["paused", MachineControllerState.Paused]
  ])("asks before changing a %s Z88, No being the default", async (_name, machineState) => {
    getState.mockReturnValue(z88In(machineState));
    const owner = { id: "settings-owner" };
    await setZ88Lcd("640x200", owner as never);

    expect(showMessageBox).toHaveBeenCalledTimes(1);
    const [window, options] = showMessageBox.mock.calls[0];
    expect(window).toBe(owner);
    expect(options).toMatchObject({ type: "question", title: "LCD Resolution", buttons: ["Yes", "No"], defaultId: 1, cancelId: 1 });
    expect(options.message).toMatch(/hard resets the Z88/);
    expect(setZ88LcdSize).toHaveBeenCalledExactlyOnceWith("640x200");
  });

  it("changes nothing after No", async () => {
    getState.mockReturnValue(z88In(MachineControllerState.Running));
    showMessageBox.mockResolvedValue({ response: 1 });

    await lcdItem("640 x 200").click();

    expect(setZ88LcdSize).not.toHaveBeenCalled();
    expect(setMachineType).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect(saveKliveProject).not.toHaveBeenCalled();
  });

  it.each([
    ["not started yet", MachineControllerState.None],
    ["stopping", MachineControllerState.Stopping],
    ["stopped", MachineControllerState.Stopped]
  ])("changes a Z88 %s without asking", async (_name, machineState) => {
    getState.mockReturnValue(z88In(machineState));

    await lcdItem("640 x 200").click();

    expect(showMessageBox).not.toHaveBeenCalled();
    expect(setZ88LcdSize).toHaveBeenCalledExactlyOnceWith("640x200");
    expect(saveKliveProject).toHaveBeenCalledTimes(1);
  });

  it("does not ask when the emulator runs another machine", async () => {
    setZ88LcdSize.mockResolvedValue(false);
    getState.mockReturnValue({
      emulatorState: { machineId: "sp48", modelId: "OZ40", config: userConfig(), machineState: MachineControllerState.Running }
    });

    await lcdItem("640 x 200").click();

    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it("changes the LCD of the live machine instead of rebuilding it", async () => {
    await lcdItem("640 x 200").click();

    expect(setZ88LcdSize).toHaveBeenCalledExactlyOnceWith("640x200");
    expect(setMachineType).not.toHaveBeenCalled();
    expect(saveKliveProject).toHaveBeenCalledTimes(1);
  });

  it("rebuilds the machine from the current configuration, ROM and cards included, when no Z88 is live", async () => {
    setZ88LcdSize.mockResolvedValue(false);

    await lcdItem("640 x 480").click();

    expect(setMachineType).toHaveBeenCalledTimes(1);
    const [machineId, modelId, config] = setMachineType.mock.calls[0] as unknown as [string, string, any];
    expect([machineId, modelId]).toEqual(["z88", "OZ40"]);
    expect(config).toEqual({ ...userConfig(), [MC_SCREEN_SIZE]: "640x480" });
    expect(saveKliveProject).toHaveBeenCalledTimes(1);
  });

  it("starts from the model's configuration only when there is no current one", async () => {
    setZ88LcdSize.mockResolvedValue(false);
    getState.mockReturnValue({ emulatorState: { machineId: "z88", modelId: "OZ40" } });

    await lcdItem("640 x 256").click();

    const [, , config] = setMachineType.mock.calls[0] as unknown as [string, string, any];
    expect(config).toEqual({ ...oz40().config, [MC_SCREEN_SIZE]: "640x256" });
  });

  it("leaves the registered model's configuration unchanged", async () => {
    setZ88LcdSize.mockResolvedValue(false);
    getState.mockReturnValue({ emulatorState: { machineId: "z88", modelId: "OZ40" } });
    const before = structuredClone(oz40().config);

    await lcdItem("640 x 480").click();
    await lcdItem("640 x 320").click();

    expect(oz40().config).toEqual(before);
    expect(oz40().config[MC_SCREEN_SIZE]).toBeUndefined();
    const [, , config] = setMachineType.mock.calls[1] as unknown as [string, string, any];
    expect(config).not.toBe(oz40().config);
  });
});

describe("getModelConfig", () => {
  it("returns a copy: changing it does not change the registry", () => {
    const config = getModelConfig("z88", "OZ40");
    expect(config).toEqual(oz40().config);
    expect(config).not.toBe(oz40().config);
    config[MC_SCREEN_SIZE] = "640x480";
    expect(oz40().config[MC_SCREEN_SIZE]).toBeUndefined();
  });

  it("answers undefined for an unknown machine or model", () => {
    expect(getModelConfig("no-such-machine", "OZ40")).toBeUndefined();
    expect(getModelConfig("z88", "no-such-model")).toBeUndefined();
  });
});
