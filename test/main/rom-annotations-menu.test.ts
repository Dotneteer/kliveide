import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";

/*
 * Debug › ROM Annotations: a submenu per machine type with
 * ROMs, in registry order, its ROM sets separated; an item runs `rom-ann-open ... -create` in the IDE.
 */

const env = vi.hoisted(() => ({
  executeCommand: vi.fn(),
  showMessageBox: vi.fn(async () => ({ response: 0 })),
  dispatch: vi.fn(),
  ensureNextRomSet: vi.fn(async () => true)
}));

vi.mock("electron", () => ({ dialog: { showMessageBox: env.showMessageBox } }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: () => ({ executeCommand: env.executeCommand }) }));
vi.mock("@main/next-distro/nextModelGate", () => ({ ensureNextRomSet: env.ensureNextRomSet }));
vi.mock("@main/main-store", () => ({ mainStore: { dispatch: env.dispatch } }));

import type { MachineInfo } from "@common/machines/info-types";
import { machineRegistry } from "@common/machines/machine-registry";
import { setLanguage } from "@common/i18n/i18n";
import {
  createRomAnnotationsMenu,
  openRomAnnotations,
  ROM_ANNOTATIONS_MENU_ID
} from "@main/menus/rom-annotations-menu";

const submenu = (item: MenuItemConstructorOptions) => item.submenu as MenuItemConstructorOptions[];
const shape = (items: MenuItemConstructorOptions[]) => items.map((i) => (i.type === "separator" ? "---" : i.label));

describe("createRomAnnotationsMenu", () => {
  beforeEach(() => {
    setLanguage("en");
    vi.clearAllMocks();
  });

  it("lists the machine types that have ROMs, in registry order, by their names", () => {
    const menu = createRomAnnotationsMenu(machineRegistry, vi.fn());
    expect(menu.id).toBe(ROM_ANNOTATIONS_MENU_ID);
    expect(menu.label).toBe("ROM Annotations");
    expect(shape(submenu(menu))).toEqual([
      "ZX Spectrum 48K",
      "ZX Spectrum 128K",
      "ZX Spectrum +2A/+3/+2E/+3E",
      "ZX Spectrum Next",
      "Cambridge Z88",
      "Sinclair ZX81",
      "Sinclair ZX80",
      "HT-1080Z",
      "Videoton TVC",
      "Enterprise",
      "SAM Coupé",
      "Commodore 64",
      "Southern Cross",
      "TEC-1",
      "TEC-1G"
    ]);
  });

  it("lists the C64's BASIC and KERNALs, then the 1541's DOS, by file name", () => {
    const menu = createRomAnnotationsMenu(machineRegistry, vi.fn());
    const c64 = submenu(submenu(menu).find((item) => item.label === "Commodore 64")!);
    expect(shape(c64)).toEqual([
      "c64-basic-901226-01.rom",
      "c64-kernal-901227-03.rom",
      "---",
      "c64-kernal-901227-01.rom",
      "c64-kernal-901227-02.rom",
      "sx64-kernal-251104-04.rom",
      "c64gs-kernal-390852-01.rom",
      "---",
      "1541-dos-325302-01-901229-05.rom"
    ]);
  });

  it("lists the SAM Coupé's two ROMs, one item per 32K file", () => {
    const menu = createRomAnnotationsMenu(machineRegistry, vi.fn());
    const sam = submenu(submenu(menu).find((item) => item.label === "SAM Coupé")!);
    expect(shape(sam)).toEqual(["sam-rom30.rom", "---", "sam-rom31.rom"]);
  });

  it("separates the ROM sets, and lists each file once, whatever its pages", () => {
    const menu = createRomAnnotationsMenu(machineRegistry, vi.fn());
    const nextReleases = submenu(submenu(menu).find((item) => item.label === "ZX Spectrum Next")!);
    // --- One submenu per NextZXOS release: the releases' files have the same names
    expect(shape(nextReleases)).toEqual(["NextZXOS 2.08", "NextZXOS 2.10", "NextZXOS 2.10a"]);
    const next = submenu(nextReleases[0]);
    // --- One item per file: the ROM annotation editor lists a file's pages
    expect(shape(next)).toEqual([
      "enNextZX.rom",
      "---",
      "enNextLG.rom",
      "---",
      "enAltZX.rom",
      "---",
      "enNxtmmc.rom",
      "enNextMf.rom",
      "---",
      "bootrom_ab.bin"
    ]);
    // --- A Next item is labelled by the file name, and its id carries the set's path
    expect(next[0].id).toBe("rom_ann_zxnext_zxnext/nextzxos-2.08/enNextZX.rom");
    // --- The Z88's OZ 4.7: one item for the 512K file
    const z88 = submenu(submenu(menu).find((item) => item.label === "Cambridge Z88")!);
    expect(shape(z88)).toEqual(["z88v47.rom"]);
    const sp128 = submenu(submenu(menu).find((item) => item.label === "ZX Spectrum 128K")!);
    expect(shape(sp128)).toEqual(["sp128-0.rom", "sp128-1.rom"]);
  });

  it("skips a machine type with no ROMs, and passes the picked file on, with no page", async () => {
    const registry: MachineInfo[] = [
      { machineId: "none", displayName: "No ROMs", charSet: {}, features: {} },
      { machineId: "some", displayName: "Some ROMs", charSet: {}, features: {} }
    ];
    const open = vi.fn(async () => {});
    const menu = createRomAnnotationsMenu(registry, open, [
      { machineId: "some", groups: [[{ file: "a.rom" }], [{ file: "b.rom", page: 1 }, { file: "b.rom", page: 2 }]] }
    ]);
    expect(shape(submenu(menu))).toEqual(["Some ROMs"]);
    const items = submenu(submenu(menu)[0]);
    expect(items.map((item) => item.id)).toEqual(["rom_ann_some_a.rom", undefined, "rom_ann_some_b.rom"]);
    await (items[2].click as any)();
    expect(open).toHaveBeenCalledWith({ file: "b.rom" });
  });
});

describe("openRomAnnotations", () => {
  const window = {} as any;

  beforeEach(() => {
    setLanguage("en");
    vi.clearAllMocks();
  });

  it("shows the IDE and runs rom-ann-open with -create", async () => {
    env.executeCommand.mockResolvedValue({ success: true });
    const ensureIdeWindow = vi.fn();
    await openRomAnnotations({ file: "zxnext/nextzxos-2.08/enNextZX.rom", page: 3 }, ensureIdeWindow, window);
    expect(ensureIdeWindow).toHaveBeenCalled();
    expect(env.executeCommand).toHaveBeenCalledWith("rom-ann-open zxnext/nextzxos-2.08/enNextZX.rom -page 3 -create");
    expect(env.showMessageBox).not.toHaveBeenCalled();
  });

  it("offers the download for a Next ROM whose distribution is not here, and opens nothing when declined", async () => {
    env.ensureNextRomSet.mockResolvedValueOnce(false);
    const ensureIdeWindow = vi.fn();
    await openRomAnnotations({ file: "zxnext/nextzxos-2.10/enNextZX.rom" }, ensureIdeWindow, window);
    expect(env.ensureNextRomSet).toHaveBeenCalledWith("nextzxos-2.10");
    expect(ensureIdeWindow).not.toHaveBeenCalled();
    expect(env.executeCommand).not.toHaveBeenCalled();
    expect(env.showMessageBox).not.toHaveBeenCalled();
  });

  it("asks for no download for another machine's ROM", async () => {
    env.executeCommand.mockResolvedValue({ success: true });
    await openRomAnnotations({ file: "sp48.rom" }, vi.fn(), window);
    expect(env.ensureNextRomSet).not.toHaveBeenCalled();
  });

  it("says why in a message box when the command fails, with the menu dimmed meanwhile", async () => {
    env.executeCommand.mockResolvedValue({ success: false, finalMessage: "Cannot write the working copy." });
    await openRomAnnotations({ file: "sp48.rom" }, vi.fn(), window);
    expect(env.showMessageBox).toHaveBeenCalledWith(window, {
      type: "error",
      title: "ROM Annotations",
      message: "Cannot write the working copy."
    });
    expect(env.dispatch).toHaveBeenCalledTimes(2);
  });
});
