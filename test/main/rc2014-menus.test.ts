import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineMenuItem } from "@common/machines/info-types";

/* The RC2014's Machine menu: the ROM chip and its jumpers, the Digital I/O module; and Run's offer of the monitor. */

const state = vi.hoisted(() => ({
  emulatorState: { machineId: "rc2014", modelId: "classic2", machineState: 0, config: {} as Record<string, unknown> },
  media: {} as Record<string, unknown>
}));
const emuApi = vi.hoisted(() => ({ issueMachineCommand: vi.fn() }));
const electron = vi.hoisted(() => ({ dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn(), showMessageBox: vi.fn() } }));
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
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: () => ({ executeCommand: vi.fn() }) }));

import {
  MC_RC2014_CF_PROTECT,
  MC_RC2014_DIGITAL_IO,
  MC_RC2014_ROM,
  MC_RC2014_ROM_BANK,
  MC_RC2014_CLOCK,
  MC_RC2014_ROM_FILE,
  MC_RC2014_ROM_PAGE,
  MC_RC2014_RTC,
  MC_RC2014_RUN,
  MC_RC2014_SOUND,
  MI_RC2014
} from "@common/machines/constants";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { machineMenuRegistry } from "@main/machine-menus/machine-menu-registry";
import { offerRc2014Monitor, rc2014HardwareRenderer } from "@main/machine-menus/rc2014-menus";

const MONITOR_FILE = join(__dirname, "../../src/public/roms/rc2014-scm10.rom");

const items = () => rc2014HardwareRenderer({} as any, {} as any, { modelId: state.emulatorState.modelId } as any, state.emulatorState.config) as MachineMenuItem[];
const all = () => items().flatMap((i) => [i, ...((i.submenu as MachineMenuItem[]) ?? [])]);
const item = (id: string) => all().find((i) => i.id === id)!;
const click = (id: string) => (item(id).click as any)();
const newConfig = () => registered.setMachineType.mock.calls.at(-1)?.[2];

describe("the RC2014's Machine menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.modelId = "classic2";
    state.emulatorState.config = {};
    state.emulatorState.machineState = 0;
    state.media = {};
  });

  it("offers the ROM chip, the Digital I/O module, the terminal and the serial line, the defaults checked", () => {
    expect(machineMenuRegistry[MI_RC2014].hardwareItems).toBe(rc2014HardwareRenderer);
    expect(items().flatMap((i) => i.id ?? [])).toEqual(["rc2014_rom", "rc2014_digital_io", "rc2014_rtc", "rc2014_sound", "rc2014_terminal", "rc2014_serial", "rc2014_io_log"]);
    const checked = all().filter((i) => i.checked).map((i) => i.id);
    expect(checked).toEqual(["rc2014_rom_scm", "rc2014_digital_io", "rc2014_sound_none", "rc2014_terminal_24", "rc2014_terminal_green"]);
    const ids = all().flatMap((i) => i.id ?? []);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("plugs a chosen file in, with the jumpers on bank 0, and keeps it when the monitor comes back", async () => {
    state.emulatorState.config = { [MC_RC2014_ROM_BANK]: 3 };
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [MONITOR_FILE] });
    await click("rc2014_rom_file");
    expect(newConfig()).toEqual({ [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: MONITOR_FILE, [MC_RC2014_ROM_BANK]: 0 });
    state.emulatorState.config = newConfig();
    expect([item("rc2014_rom_last").label, item("rc2014_rom_last").checked]).toEqual(["rc2014-scm10.rom", true]);
    await click("rc2014_rom_scm");
    expect(newConfig()).toMatchObject({ [MC_RC2014_ROM]: "scm", [MC_RC2014_ROM_FILE]: MONITOR_FILE });
  });

  it("has only the user's file for the Zed Pro, no jumpers, and offers no monitor", async () => {
    state.emulatorState.modelId = "zedpro";
    state.emulatorState.config = { [MC_RC2014_ROM_FILE]: MONITOR_FILE };
    expect(item("rc2014_rom_scm")).toBeUndefined();
    expect([item("rc2014_rom_last").checked, item("rc2014_rom_bank"), !!item("rc2014_clock"), !!item("rc2014_cf")]).toEqual([true, undefined, true, true]);
    expect(await offerRc2014Monitor()).toBe(false);
    expect(electron.dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("plugs in the clock and the sound module, which has no A0h beside the 68B50", async () => {
    const sounds = () => (item("rc2014_sound").submenu as MachineMenuItem[]).map((i) => i.id);
    expect(sounds()).toEqual(["rc2014_sound_none", "rc2014_sound_rev5", "rc2014_sound_coleco"]);
    await click("rc2014_rtc");
    expect(newConfig()).toEqual({ [MC_RC2014_RTC]: true });
    state.emulatorState.modelId = "zed2";
    expect(sounds()).toContain("rc2014_sound_msx");
    await click("rc2014_sound_msx");
    expect(newConfig()).toEqual({ [MC_RC2014_SOUND]: "msx" });
  });

  it("saves the Zed's flash chip as the machine has it, and never without being told where", async () => {
    expect(item("rc2014_rom_save")).toBeUndefined();
    state.emulatorState.modelId = "zed2";
    expect(item("rc2014_rom_save").enabled).toBe(false);
    const folder = mkdtempSync(join(tmpdir(), "rc2014-"));
    state.emulatorState.config = { [MC_RC2014_ROM_FILE]: join(folder, "zed.rom") };
    const chip = Uint8Array.of(1, 2, 3);
    emuApi.issueMachineCommand.mockResolvedValue(chip);
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true });
    await click("rc2014_rom_save");
    expect(electron.dialog.showSaveDialog.mock.calls[0].at(-1).defaultPath).toBe(join(folder, "zed-saved.rom"));
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: join(folder, "new.rom") });
    await click("rc2014_rom_save");
    expect(emuApi.issueMachineCommand).toHaveBeenLastCalledWith("custom", "romChip");
    expect(new Uint8Array(readFileSync(join(folder, "new.rom")))).toEqual(chip);
    // --- Run left the user's own program in the socket
    emuApi.issueMachineCommand.mockResolvedValue(undefined);
    await click("rc2014_rom_save");
    expect(electron.dialog.showMessageBox).toHaveBeenCalledTimes(1);
    expect(electron.dialog.showSaveDialog).toHaveBeenCalledTimes(2);
    rmSync(folder, { recursive: true });
  });

  it("offers to run programs under CP/M on the kits that run it from a card", async () => {
    for (const modelId of ["classic2", "mini2", "zedpro"]) {
      state.emulatorState.modelId = modelId;
      expect(item("rc2014_run"), modelId).toBeUndefined();
    }
    state.emulatorState.modelId = "pro";
    expect(all().filter((i) => i.checked && i.id?.startsWith("rc2014_run")).map((i) => i.id)).toEqual(["rc2014_run_monitor"]);
    await click("rc2014_run_cpm");
    expect(emuApi.issueMachineCommand).toHaveBeenLastCalledWith("custom", "run:cpm");
    state.emulatorState.config = { [MC_RC2014_RUN]: "cpm" };
    expect(item("rc2014_run_cpm").checked).toBe(true);
  });

  it("has banks only for a chip with more than one, named for a factory image, and moves the jumpers live", async () => {
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: MONITOR_FILE };
    expect(item("rc2014_rom_bank")).toBeUndefined();
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: "/roms/R0000009.BIN" };
    const banks = item("rc2014_rom_bank").submenu as MachineMenuItem[];
    expect([banks.length, banks[0].label, banks[7].label]).toEqual([8, "0: BASIC (32K RAM)", "7: Small Computer Monitor"]);
    await click("rc2014_rom_bank_7");
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "bank:7:8");
    expect(registered.setMachineType).not.toHaveBeenCalled();
  });

  it("offers page sizes where the jumpers have them, and keeps the bank at a multiple", async () => {
    state.emulatorState.modelId = "pro";
    // --- A chip of 64K that Klive does not know
    const folder = mkdtempSync(join(tmpdir(), "rc2014-"));
    const file = join(folder, "mine.bin");
    writeFileSync(file, new Uint8Array(0x10000));
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: file, [MC_RC2014_ROM_BANK]: 5 };
    expect((item("rc2014_rom_page").submenu as MachineMenuItem[]).map((i) => i.label)).toEqual(["8K", "16K", "32K"]);
    await click("rc2014_rom_page_16");
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "bank:4:16");
    state.emulatorState.config[MC_RC2014_ROM_PAGE] = 16;
    const banks = item("rc2014_rom_bank").submenu as MachineMenuItem[];
    expect(banks.map((b) => [b.label, b.checked])).toEqual([["0", false], ["2", false], ["4", true], ["6", false]]);
    rmSync(folder, { recursive: true });
  });

  it("names a 16K program once", () => {
    state.emulatorState.modelId = "pro";
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: "/roms/24886009.BIN", [MC_RC2014_ROM_BANK]: 2 };
    const banks = item("rc2014_rom_bank").submenu as MachineMenuItem[];
    expect(banks.map((b) => b.label).slice(1, 4)).toEqual([
      "1: BASIC (56K RAM, SIO)",
      "2: Small Computer Monitor with BASIC (16K)",
      "4: CP/M Loader (SIO)"
    ]);
    expect(banks.findIndex((b) => b.checked)).toBe(2);
  });

  it("has a clock on the Pro only, and restarts the machine with it", async () => {
    expect(item("rc2014_clock")).toBeUndefined();
    state.emulatorState.modelId = "pro";
    expect((item("rc2014_clock").submenu as MachineMenuItem[])[1].label).toBe("3.6864 MHz (57600 baud)");
    await click("rc2014_clock_3686400");
    expect(newConfig()).toMatchObject({ [MC_RC2014_CLOCK]: 3_686_400 });
  });

  it("has a Compact Flash card on the kits with the module, swapped only while the machine is stopped", async () => {
    expect(item("rc2014_cf")).toBeUndefined();
    state.emulatorState.modelId = "mini2cpm";
    expect([item("rc2014_cf_now").label, item("rc2014_cf_eject").enabled]).toEqual(["No Card", false]);
    const folder = mkdtempSync(join(tmpdir(), "rc2014-"));
    const [card, odd] = [join(folder, "cpm.img"), join(folder, "odd.img")];
    writeFileSync(card, new Uint8Array(1024));
    writeFileSync(odd, new Uint8Array(1000));
    const media = () => store.dispatch.mock.calls.map(([a]) => a).filter((a) => /media/i.test(a.type)).map((a) => a.payload);
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [odd] });
    await click("rc2014_cf_select");
    expect([media(), electron.dialog.showMessageBox.mock.calls[0][0].message]).toEqual([[], expect.stringContaining("1000")]);
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [card] });
    await click("rc2014_cf_select");
    expect(media()).toEqual([expect.objectContaining({ id: "rc2014Cf" })]);
    state.media = { rc2014Cf: card };
    expect([item("rc2014_cf_now").label, item("rc2014_cf_eject").enabled]).toEqual(["cpm.img", true]);
    state.emulatorState.machineState = MachineControllerState.Running;
    expect([item("rc2014_cf_select").enabled, item("rc2014_cf_eject").enabled]).toEqual([false, false]);
    await click("rc2014_cf_protect");
    expect(emuApi.issueMachineCommand).toHaveBeenCalledWith("custom", "protect:on");
    state.emulatorState.config = { [MC_RC2014_CF_PROTECT]: true };
    expect(item("rc2014_cf_protect").checked).toBe(true);
    rmSync(folder, { recursive: true });
  });

  it("takes the Digital I/O module out and puts it back", async () => {
    await click("rc2014_digital_io");
    expect(newConfig()).toEqual({ [MC_RC2014_DIGITAL_IO]: false });
    state.emulatorState.config = newConfig();
    await click("rc2014_digital_io");
    expect(newConfig()).toEqual({ [MC_RC2014_DIGITAL_IO]: true });
  });
});

describe("Run's offer of the monitor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.emulatorState.modelId = "classic2";
    state.emulatorState.config = {};
  });

  it("does not ask when the monitor is there, shipped or in the user's chip", async () => {
    expect(readFileSync(MONITOR_FILE).length).toBe(0x2000);
    expect(await offerRc2014Monitor()).toBe(true);
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: MONITOR_FILE };
    expect(await offerRc2014Monitor()).toBe(true);
    expect(electron.dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("puts the monitor back when the user agrees, and changes nothing when not", async () => {
    state.emulatorState.config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: join(__dirname, "../../package.json") };
    electron.dialog.showMessageBox.mockResolvedValue({ response: 1 });
    expect(await offerRc2014Monitor()).toBe(false);
    expect(registered.setMachineType).not.toHaveBeenCalled();
    electron.dialog.showMessageBox.mockResolvedValue({ response: 0 });
    expect(await offerRc2014Monitor()).toBe(true);
    expect(newConfig()).toMatchObject({ [MC_RC2014_ROM]: "scm" });
  });
});
