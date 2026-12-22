import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/* The Z80-MBC2's Machine menu: the SD card, the boot, the clock, the terminal and the serial line. */

const state = vi.hoisted(() => ({ media: {} as Record<string, unknown>, emulatorState: { machineId: "mbc2", modelId: undefined, config: {} as Record<string, unknown> } }));
const emuApi = vi.hoisted(() => ({ issueMachineCommand: vi.fn() }));
const ideApi = vi.hoisted(() => ({ executeCommand: vi.fn() }));
const electron = vi.hoisted(() => ({ dialog: { showOpenDialog: vi.fn() }, shell: { openPath: vi.fn(), openExternal: vi.fn() } }));
vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, ...electron, BrowserWindow: class {} }));
const store = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch: store.dispatch } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
const registered = vi.hoisted(() => ({ logEmuEvent: vi.fn(), setMachineType: vi.fn() }));
vi.mock("@main/registeredMachines", () => registered);
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn((id: string) => ({ id })) }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn() }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => "/tmp" }));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => emuApi }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: () => ideApi }));

import { MC_MBC2_TERMINAL, MI_MBC2 } from "@common/machines/constants";
import { MEDIA_MBC2_SD_FOLDER } from "@common/structs/project-const";
import { setMediaAction } from "@state/actions";
import { MBC2_BAUD_RATES } from "@emu/machines/mbc2/mbc2MachineInfo";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import { mbc2HardwareRenderer } from "@main/machine-menus/mbc2-menus";

const items = () => mbc2HardwareRenderer({} as any, {} as any, undefined, state.emulatorState.config) as MachineMenuItem[];
const all = () => items().flatMap((i) => [i, ...((i.submenu as MachineMenuItem[]) ?? [])]);
const item = (id: string) => all().find((i) => i.id === id)!;
const click = (id: string) => (item(id).click as any)();
const checked = () => all().filter((i) => i.checked).map((i) => i.id);

describe("the Z80-MBC2's Machine menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.config = {};
    state.media = {};
  });

  it("is registered, and offers the SD card, the boot, the clock, the terminal, the serial line and the modules", () => {
    expect(machineMenuRegistry[MI_MBC2].hardwareItems).toBe(mbc2HardwareRenderer);
    expect(items().flatMap((i) => i.id ?? [])).toEqual(["mbc2_card", "mbc2_boot", "mbc2_clock", "mbc2_terminal", "mbc2_serial", "mbc2_modules"]);
    for (const rate of MBC2_BAUD_RATES) expect(item(`mbc2_baud_${rate}`)).toBeDefined();
  });

  it("has ids that are unique, and checks the defaults", () => {
    const ids = all().flatMap((i) => i.id ?? []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(checked()).toEqual([
      "mbc2_disk_set_0",
      "mbc2_clock_4000000",
      "mbc2_terminal_vt100",
      "mbc2_terminal_green",
      "mbc2_baud_115200",
      "mbc2_module_rtc"
    ]);
  });

  it("restarts the machine for another terminal, and not for the same one", async () => {
    await click("mbc2_terminal_vt100");
    expect(registered.setMachineType).not.toHaveBeenCalled();
    await click("mbc2_terminal_uterm");
    expect(registered.setMachineType).toHaveBeenCalledWith(MI_MBC2, undefined, { [MC_MBC2_TERMINAL]: "uterm" });
  });

  it("gives the running machine the other settings", async () => {
    await click("mbc2_terminal_amber");
    await click("mbc2_terminal_backspace");
    await click("mbc2_baud_9600");
    await click("mbc2_flow");
    expect(emuApi.issueMachineCommand.mock.calls.map((c) => c[1])).toEqual(["color:amber", "backspace:del", "baud:9600", "flow:none"]);
    expect(registered.setMachineType).not.toHaveBeenCalled();
  });

  it("chooses what IOS starts, and opens its menu", async () => {
    await click("mbc2_boot_iload");
    await click("mbc2_disk_set_2");
    await click("mbc2_autoexec");
    await click("mbc2_boot_menu");
    expect(emuApi.issueMachineCommand.mock.calls.map((c) => c[1])).toEqual(["boot:iload", "diskset:2", "autoexec:1", "bootmenu"]);
    state.emulatorState.config = { mbc2Boot: "os", mbc2DiskSet: 2, mbc2AutoExec: true };
    expect(checked().slice(0, 3)).toEqual(["mbc2_boot_os", "mbc2_disk_set_2", "mbc2_autoexec"]);
  });

  it("puts a folder in as the SD card, and takes it out", async () => {
    expect([item("mbc2_card_open").enabled, item("mbc2_card_eject").enabled]).toEqual([false, false]);
    electron.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await click("mbc2_card_select");
    expect(store.dispatch).not.toHaveBeenCalled();
    electron.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: ["/cards/my card"] });
    await click("mbc2_card_select");
    expect(store.dispatch.mock.calls[0][0]).toEqual(setMediaAction(MEDIA_MBC2_SD_FOLDER, "/cards/my card"));
    // --- The board loses the file it had open on the card that is gone
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "card");
    state.media = { [MEDIA_MBC2_SD_FOLDER]: "/cards/my card" };
    expect(item("mbc2_card_now").label).toBe("my card");
    await click("mbc2_card_open");
    expect(electron.shell.openPath).toHaveBeenCalledWith("/cards/my card");
    store.dispatch.mockClear();
    await click("mbc2_card_eject");
    expect(store.dispatch.mock.calls[0][0]).toEqual(setMediaAction(MEDIA_MBC2_SD_FOLDER, undefined));
  });

  it("write-protects the card, and shows where its files come from", async () => {
    await click("mbc2_card_protect");
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "protect:1");
    state.emulatorState.config = { mbc2SdProtect: true };
    expect(item("mbc2_card_protect").checked).toBe(true);
    await click("mbc2_card_protect");
    expect(emuApi.issueMachineCommand).toHaveBeenLastCalledWith("custom", "protect:0");
    await click("mbc2_card_page");
    expect(electron.shell.openExternal).toHaveBeenCalledWith("https://github.com/SuperFabius/Z80-MBC2");
  });

  it("restarts the machine for a module", async () => {
    await click("mbc2_module_rtc");
    await click("mbc2_module_gpio");
    expect(registered.setMachineType.mock.calls.map((c) => c[2])).toEqual([{ mbc2Rtc: false }, { mbc2Gpio: true }]);
  });

  it("opens the Serial Terminal", async () => {
    await click("mbc2_serial_terminal");
    expect(ideApi.executeCommand).toHaveBeenCalledWith("show-serial-terminal");
  });
});
