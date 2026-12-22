import { readFileSync, rmSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/* The Z80-MBC2's Machine menu: the SD card, the boot, the clock, the terminal and the serial line. */

const state = vi.hoisted(() => ({ media: {} as Record<string, unknown>, emulatorState: { machineId: "mbc2", modelId: undefined, config: {} as Record<string, unknown> } }));
const emuApi = vi.hoisted(() => ({ issueMachineCommand: vi.fn() }));
const ideApi = vi.hoisted(() => ({ executeCommand: vi.fn() }));
const electron = vi.hoisted(() => ({ dialog: { showOpenDialog: vi.fn() }, shell: { openPath: vi.fn(), openExternal: vi.fn() } }));
vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, ...electron, BrowserWindow: class {} }));
// --- A folder of this run's own, for the printed file
const home = vi.hoisted(() => `${process.env.TMPDIR ?? "/tmp"}/mbc2-menus-${process.pid}`);
const store = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => state, dispatch: store.dispatch } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
const registered = vi.hoisted(() => ({ logEmuEvent: vi.fn(), setMachineType: vi.fn() }));
vi.mock("@main/registeredMachines", () => registered);
vi.mock("@main/menus/menu-utils", () => ({ createBooleanSettingsMenu: vi.fn((id: string) => ({ id })) }));
vi.mock("@main/settings-utils", () => ({ appSettings: {}, saveAppSettings: vi.fn() }));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => home }));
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

  it("is registered, and offers the SD card, the boot, where programs run, the clock, the terminal, the serial line and the modules", () => {
    expect(machineMenuRegistry[MI_MBC2].hardwareItems).toBe(mbc2HardwareRenderer);
    expect(items().flatMap((i) => i.id ?? [])).toEqual(["mbc2_card", "mbc2_boot", "mbc2_run", "mbc2_clock", "mbc2_terminal", "mbc2_serial", "mbc2_modules"]);
    for (const rate of MBC2_BAUD_RATES) expect(item(`mbc2_baud_${rate}`)).toBeDefined();
  });

  it("has ids that are unique, and checks the defaults", () => {
    const ids = all().flatMap((i) => i.id ?? []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(checked()).toEqual([
      "mbc2_disk_set_0",
      "mbc2_run_bare",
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

  it("chooses where Run starts a program, without a restart", async () => {
    await click("mbc2_run_cpm");
    expect(emuApi.issueMachineCommand).toHaveBeenLastCalledWith("custom", "run:cpm");
    expect(registered.setMachineType).not.toHaveBeenCalled();
    state.emulatorState.config = { mbc2Run: "cpm" };
    expect([item("mbc2_run_bare").checked, item("mbc2_run_cpm").checked]).toEqual([false, true]);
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

  it("fits the printer adapter with the port expander under it, and takes both out together", async () => {
    expect(item("mbc2_printer_open").enabled).toBe(false);
    await click("mbc2_module_printer");
    expect(registered.setMachineType).toHaveBeenLastCalledWith(MI_MBC2, undefined, { mbc2Printer: true, mbc2Gpio: true });
    state.emulatorState.config = { mbc2Printer: true, mbc2Gpio: true };
    expect(checked()).toEqual(expect.arrayContaining(["mbc2_module_gpio", "mbc2_module_printer"]));
    expect(item("mbc2_printer_open").enabled).toBe(true);
    await click("mbc2_module_gpio");
    expect(registered.setMachineType).toHaveBeenLastCalledWith(MI_MBC2, undefined, { mbc2Printer: false, mbc2Gpio: false });
    await click("mbc2_module_printer");
    expect(registered.setMachineType).toHaveBeenLastCalledWith(MI_MBC2, undefined, { mbc2Printer: false, mbc2Gpio: true });
  });

  it("adds what is printed to one file, and opens it", async () => {
    const { appendMbc2Printed, mbc2PrinterPath } = await import("@main/mbc2-printer");
    rmSync(home, { recursive: true, force: true });
    appendMbc2Printed(new Uint8Array([0x48, 0x69]));
    appendMbc2Printed(new Uint8Array([0x21, 0xff]));
    expect([...readFileSync(mbc2PrinterPath())]).toEqual([0x48, 0x69, 0x21, 0xff]);
    await click("mbc2_printer_open");
    expect(electron.shell.openPath).toHaveBeenCalledWith(mbc2PrinterPath());
    rmSync(home, { recursive: true, force: true });
  });

  it("opens the Serial Terminal", async () => {
    await click("mbc2_serial_terminal");
    expect(ideApi.executeCommand).toHaveBeenCalledWith("show-serial-terminal");
  });
});
