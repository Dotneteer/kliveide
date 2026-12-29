import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/* The VIC-20's Machine › RAM Expansion (`dev/plans/commodore/VIC20.md`, D-9.2), Machine › Input (step 9g) and Machine › Disks (9h) menus */

const { state, setMachineType, saveKliveProject, dispatch, issueMachineCommand, setSettingValue, showOpenDialog, setDiskWriteProtection } = vi.hoisted(() => ({
  state: {
    emulatorState: { machineId: "vic20", modelId: "vic20-ntsc", config: {} as Record<string, unknown> },
    media: {} as Record<string, unknown>
  },
  setMachineType: vi.fn(() => Promise.resolve()),
  saveKliveProject: vi.fn(() => Promise.resolve()),
  dispatch: vi.fn(),
  issueMachineCommand: vi.fn(() => Promise.resolve()),
  setSettingValue: vi.fn(),
  showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
  setDiskWriteProtection: vi.fn(() => Promise.resolve())
}));

vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, dialog: { showOpenDialog }, shell: {}, BrowserWindow: class {} }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch } }));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => ({ issueMachineCommand, setDiskWriteProtection }) }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn(), getSettingValue: () => undefined, setSettingValue }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn(() => ({ id: "fast_load" })) }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => "/tmp" }));
vi.mock("@main/projects", () => ({ saveKliveProject }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent: vi.fn(() => Promise.resolve()), setMachineType }));

import { MC_VIC20_DRIVE_SOUND, MC_VIC20_PORT_DEVICE, MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import { SETTING_EMU_JOYSTICK_BINDINGS } from "@common/settings/setting-const";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import { selectMediaFile } from "@main/machine-menus/zx-specrum-menus";
import { vic20InputMenuRenderer, vic20RamMenuRenderer } from "@main/machine-menus/vic20-menus";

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

describe("the VIC-20's Input menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
  });
  const port = (config: Record<string, unknown> = {}): MachineMenuItem[] =>
    vic20InputMenuRenderer({} as any, undefined, undefined, config)[0].submenu as MachineMenuItem[];

  it("is registered with the shared mouse menu, which turns the paddles", () => {
    const items = machineMenuRegistry[MI_VIC20].devices!.input!({} as any, undefined as any, undefined, {});
    expect(items.map((i) => i.id).filter(Boolean)).toEqual(["vic20_control_port", "mouse"]);
  });

  it("offers the port's devices, a joystick by default, and what drives the joystick", () => {
    expect(port().map((i) => i.label).filter(Boolean)).toEqual([
      "Joystick", "Paddles", "Light Pen", "Nothing", "Joystick driven by", "Configure bindings..."
    ]);
    const checked = (config = {}) => port(config).filter((i) => i.checked).map((i) => i.id);
    expect(checked()).toEqual(["vic20_port_device_joystick"]);
    expect(checked({ [MC_VIC20_PORT_DEVICE]: "lightpen" })).toEqual(["vic20_port_device_lightpen"]);
  });

  it("plugs a device in live and saves it; the joystick is the default and not stored", async () => {
    await click(port(), "vic20_port_device_lightpen");
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "portDevice:lightpen");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_VIC20_PORT_DEVICE]: "lightpen" } } }));
    expect(saveKliveProject).toHaveBeenCalled();
    expect(setMachineType).not.toHaveBeenCalled();
    state.emulatorState.config = { [MC_VIC20_PORT_DEVICE]: "paddles" };
    await click(port(), "vic20_port_device_joystick");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: {} } }));
  });

  it("chooses the joystick's source in the shared bindings", async () => {
    await click(port().find((i) => i.id === "vic20_joy_left_source")!.submenu as MachineMenuItem[], "vic20_joy_left_source_gamepad");
    expect(setSettingValue).toHaveBeenCalledWith(SETTING_EMU_JOYSTICK_BINDINGS, expect.objectContaining({ left: expect.objectContaining({ source: "gamepad" }) }));
  });
});

describe("the VIC-20's Disks menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
    state.media = {};
  });
  const disks = () => machineMenuRegistry[MI_VIC20].devices!.disks!({} as any, undefined as any, undefined, {});
  const ids = () => disks().map((i) => i.id).filter(Boolean);

  it("is drive 8's, without the C64's Run from Disk", () => {
    expect(ids()).toEqual([
      "vic20_insert_disk_8", "vic20_insert_blank_disk_8", "vic20_load_run_disk_8", "vic20_protect_disk_8", "vic20_drive_sounds"
    ]);
    state.media = { diskA: { diskFile: "/d/game.d64", writeProtected: true } };
    expect(ids()).toContain("vic20_eject_disk_8");
    expect(disks().find((i) => i.id === "vic20_protect_disk_8")).toMatchObject({ checked: true, enabled: true });
  });

  it("loads and runs the disk, and protects it", async () => {
    state.media = { diskA: { diskFile: "/d/game.d64" } };
    await click(disks(), "vic20_load_run_disk_8");
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "loadAndRunDisk");
    await click(disks(), "vic20_protect_disk_8");
    expect(setDiskWriteProtection).toHaveBeenCalledWith(0, true);
  });

  it("turns the drive's sounds on live, in the VIC-20's own setting; off is the default and not stored", async () => {
    await click(disks(), "vic20_drive_sounds");
    expect(issueMachineCommand).toHaveBeenCalledWith("custom", "driveSound:on");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: { [MC_VIC20_DRIVE_SOUND]: true } } }));
    state.emulatorState.config = { [MC_VIC20_DRIVE_SOUND]: true };
    await click(disks(), "vic20_drive_sounds");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: { value: {} } }));
  });

  it("opens the Commodore disk dialog from the media strip too", async () => {
    await selectMediaFile({} as any, "diskA");
    expect(showOpenDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ filters: expect.arrayContaining([expect.objectContaining({ extensions: ["d64", "g64", "p64", "nib"] })]) })
    );
  });
});
