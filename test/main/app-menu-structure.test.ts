import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";

/*
 * The shape of the application menu (`dev/plans/MENU_REDESIGN_PLAN.md` §3, §7 Phase 1 step 7): the
 * menus and their first-level items for the machines whose menus differ most, and — because macOS
 * fires an accelerator only for an item that is in the menu — every keyboard shortcut.
 */

const env = vi.hoisted(() => ({
  state: {} as any,
  settings: {} as Record<string, unknown>,
  emuFocused: true,
  ideVisible: true
}));

vi.mock("electron", () => ({
  app: { name: "Klive", getPath: () => "/tmp", getVersion: () => "1.0" },
  dialog: {},
  shell: { openExternal: vi.fn() },
  Menu: {},
  BrowserWindow: class {
    static getFocusedWindow() {
      return null;
    }
  }
}));
vi.mock("@main/electron-utils", () => ({ __DARWIN__: true, __WIN32__: false }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => env.state, dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn(), openFolder: vi.fn(), openFolderByPath: vi.fn() }));
vi.mock("@main/settings-utils", async () => {
  const { KliveGlobalSettings } = await import("@common/settings/setting-definitions");
  return {
    appSettings: {},
    saveAppSettings: vi.fn(),
    getSettingDefinition: (id: string) => KliveGlobalSettings[id] ?? null,
    getSettingValue: (id: string) => env.settings[id] ?? KliveGlobalSettings[id]?.defaultValue,
    setSettingValue: vi.fn()
  };
});
vi.mock("@main/index", () => ({
  isEmuWindowFocused: () => env.emuFocused,
  isIdeWindowFocused: () => !env.emuFocused,
  isIdeWindowVisible: () => env.ideVisible,
  showIdeWindow: vi.fn(),
  hideIdeWindow: vi.fn(),
  focusEmuWindow: vi.fn(),
  getAppWindows: () => ({})
}));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: vi.fn() }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent: vi.fn(), setMachineType: vi.fn() }));
vi.mock("@main/file-watcher", () => ({ fileChangeWatcher: { stopWatching: vi.fn() } }));
vi.mock("@main/build", () => ({ collectedBuildTasks: [] }));
vi.mock("@main/emu-window-sizing", () => ({ fitEmuWindowToScreen: vi.fn() }));
vi.mock("@main/recording/window-recording/windowRecordingController", () => ({
  toggleWindowRecording: vi.fn()
}));

import { createMenuContext, createMenuTemplate, disableAllMenuItems, EDIT_MENU_ID } from "@main/app-menu";
import { hideIdeWindow, showIdeWindow } from "@main/index";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { machineRegistry } from "@common/machines/machine-registry";
import { MC_DISK_SUPPORT } from "@common/machines/constants";
import { setLanguage } from "@common/i18n/i18n";
import { ROM_ANNOTATION_CATALOG, romCatalogFileName } from "@common/roms/romAnnotationCatalog";
import { NEXT_ROM_SETS } from "@common/zxnext/romSets";

const window = { isDestroyed: () => false, isFullScreen: () => false, isFocused: () => true } as any;

function pentagonModelId(): string {
  const sp128 = machineRegistry.find((m) => m.machineId === "sp128")!;
  return sp128.models!.find((m) => (m.config?.[MC_DISK_SUPPORT] ?? 0) > 0)!.modelId;
}

function buildMenu(machineId: string, modelId?: string, focus: "emu" | "ide" = "emu", advancedDebugging = true) {
  env.emuFocused = focus === "emu";
  env.state = {
    ideFocused: focus === "ide",
    theme: "dark",
    emulatorState: {
      machineId,
      modelId,
      machineState: MachineControllerState.Paused,
      clockMultiplier: 1,
      soundLevel: 0.4,
      screenRecordingAvailable: true,
      advancedDebugging
    },
    media: {},
    project: {},
    ideView: { volatileDocs: {} }
  };
  return createMenuTemplate(createMenuContext(window, window));
}

const labels = (items: unknown) =>
  ((items as MenuItemConstructorOptions[]) ?? [])
    .filter((i) => i.type !== "separator" && i.visible !== false)
    .map((i) => i.label ?? i.role);

function menu(template: MenuItemConstructorOptions[], label: string): MenuItemConstructorOptions[] {
  const found = template.find((m) => m.label === label);
  if (!found) throw new Error(`No ${label} menu`);
  return found.submenu as MenuItemConstructorOptions[];
}

function submenu(items: MenuItemConstructorOptions[], label: string): MenuItemConstructorOptions[] {
  const found = items.find((m) => m.label === label);
  if (!found) throw new Error(`No ${label} submenu`);
  return found.submenu as MenuItemConstructorOptions[];
}

function accelerators(items: MenuItemConstructorOptions[]): string[] {
  return items.flatMap((i) => [
    ...(i.accelerator && i.visible !== false ? [i.accelerator as string] : []),
    ...(Array.isArray(i.submenu) ? accelerators(i.submenu) : [])
  ]);
}

describe("the application menu", () => {
  beforeEach(() => {
    env.settings = {};
    env.ideVisible = true;
  });

  it("has the menus of the redesign, and no IDE menu", () => {
    expect(buildMenu("sp48").map((m) => m.label)).toEqual([
      "Klive",
      "File",
      "Edit",
      "View",
      "Machine",
      "Debug",
      "Help"
    ]);
  });

  it("offers Install Command Line Tool in the Klive menu (UNIT_TESTS_CLI_PLAN D12)", () => {
    const klive = labels(menu(buildMenu("sp48"), "Klive"));
    expect(klive.indexOf("Install Command Line Tool...")).toBe(klive.indexOf("Settings...") + 1);
  });

  it("opens every emulator file from one File item, without the old duplicates", () => {
    const file = labels(menu(buildMenu("sp48"), "File"));
    expect(file).toContain("Open File...");
    expect(file).not.toContain("Load ZX Spectrum Snapshot...");
    expect(file).not.toContain("Play RZX Recording...");
    expect(file).not.toContain("Load Machine State...");
    expect(file).toEqual([
      "New Project...",
      "Open Folder...",
      // --- Disabled unless a plain folder is open
      "Make Klive Project...",
      "Open File...",
      "File Manager...",
      "Save Snapshot...",
      "Save Machine State...",
      "Quick Save State",
      "Quick Restore State",
      "Close Folder"
    ]);
  });

  it("enables Make Klive Project... only while a plain folder is open", () => {
    const makeItem = () =>
      menu(createMenuTemplate(createMenuContext(window, window)), "File").find((i) => i.id === "make_project");
    buildMenu("sp48");
    env.state.project = undefined;
    expect(makeItem()?.enabled).toBe(false);
    env.state.project = { folderPath: "/work/game", isKliveProject: false };
    expect(makeItem()?.enabled).toBe(true);
    env.state.project = { folderPath: "/work/game", isKliveProject: true };
    expect(makeItem()?.enabled).toBe(false);
  });

  it("gives a ZX Spectrum 48K a Tape submenu, its ULA options and RZX in Record", () => {
    const machine = menu(buildMenu("sp48"), "Machine");
    expect(labels(machine)).toEqual([
      // --- Opens Settings on the Machine page: every option of the running machine
      "Configure ZX Spectrum 48K...",
      "Machine Type",
      "Start",
      "Pause",
      "Stop",
      "Restart",
      "Speed",
      "Sound",
      "Tape",
      "Interfaces",
      "Input",
      "ZX Spectrum 48K",
      "Record"
    ]);
    expect(labels(submenu(machine, "Tape"))).toEqual(["Rewind", "Insert Tape...", "Eject", "Fast load"]);
    // --- The DivMMC (DISK_IMAGES_AND_FILE_SYSTEMS_PLAN C5) and the Interface 1 (MICRODRIVE_PLAN): off
    // --- until one is connected
    expect(labels(submenu(machine, "Interfaces"))).toEqual(["DivMMC Interface", "Interface 1"]);
    // --- The ULA's snow and late timing (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phases 4, 5)
    expect(labels(submenu(machine, "ZX Spectrum 48K"))).toEqual(["Snow Effect", "Late ULA Timing"]);
    expect(labels(submenu(machine, "Record"))).toEqual([
      "Start Video Recording",
      "Pause Video Recording",
      "Start IDE + Emulator recording",
      "RZX: Record",
      "RZX: Stop and Save...",
      "RZX: Insert Rollback Point",
      "RZX: Roll Back",
      "RZX: Render a Recording to Video...",
      "Recording Settings..."
    ]);
  });

  it("gives the Pentagon a Disks submenu that holds the drives directly", () => {
    const machine = menu(buildMenu("sp128", pentagonModelId()), "Machine");
    expect(labels(machine)).toContain("Disks");
    const disks = labels(submenu(machine, "Disks"));
    expect(disks).toContain("Create Disk File...");
    expect(disks).not.toContain("Floppy Disks");
    expect(labels(machine)).not.toContain("TR-DOS ROM");
  });

  it("puts the connected Interface 1's Microdrives in Machine › Interfaces", () => {
    buildMenu("sp48");
    env.state.emulatorState.config = { interface1: true };
    env.state.media = { microdrive1: { diskFile: "/c/games.mdr", writeProtected: true } };
    const machine = menu(createMenuTemplate(createMenuContext(window, window)), "Machine");
    expect(labels(submenu(machine, "Interfaces"))).toEqual([
      "DivMMC Interface",
      "Interface 1",
      "Fast Microdrive",
      "Boot Cartridge in Microdrive 1",
      "Change Cartridge in Microdrive 1...",
      "New Blank Cartridge in Microdrive 1...",
      "Save Cartridge in Microdrive 1 As...",
      "Eject Microdrive 1",
      "Write Protect Microdrive 1",
      "Insert Cartridge into Microdrive 2...",
      "New Blank Cartridge in Microdrive 2...",
      "Write Protect Microdrive 2"
    ]);
    // --- The Pentagon has neither interface
    expect(labels(menu(buildMenu("sp128", pentagonModelId()), "Machine"))).not.toContain("Interfaces");
  });

  it("gives the Next its SD card, input and hardware submenus, and Step Copper in Debug", () => {
    const template = buildMenu("zxnext");
    const machine = menu(template, "Machine");
    expect(labels(machine)).toEqual([
      "Configure ZX Spectrum Next...",
      "Machine Type",
      "Start",
      "Pause",
      "Stop",
      "Restart",
      // --- No Speed: the Next sets its own CPU speed (MF_ALLOW_CLOCK_MULTIPLIER)
      "Sound",
      // --- The 48K ROM's tape routines through the Next's EAR input
      "Tape",
      "SD Card",
      "Input",
      "ZX Spectrum Next",
      "Record"
    ]);
    expect(labels(submenu(machine, "Input"))).toEqual(["Joystick", "Mouse", "Input Settings..."]);
    expect(labels(submenu(machine, "ZX Spectrum Next"))[0]).toMatch(/^F1 /);
    expect(labels(submenu(machine, "Tape"))).toContain("Rewind");
    // --- The Next's sound output choice, after the levels (next-audio-output.ts)
    expect(labels(submenu(machine, "Sound")).at(-1)).toBe("Output");
    expect(labels(machine)).not.toContain("Layers");
    expect(labels(menu(template, "Debug"))).toContain("Step Copper");
    // --- Every machine with MF_EXEC_HISTORY (EXECUTION_HISTORY_VIEWER_PLAN §4.5): every Z80 machine
    // --- (EXECUTION_HISTORY_ALL_CORES_PLAN), not an unknown machine
    expect(labels(menu(template, "Debug"))).toContain("Execution History");
    expect(labels(menu(buildMenu("sp48"), "Debug"))).toContain("Execution History");
    expect(labels(menu(buildMenu("zx81"), "Debug"))).toContain("Execution History");
    expect(labels(menu(buildMenu("unknown"), "Debug"))).not.toContain("Execution History");
    // --- Export Execution History... (TRACE_EXPORT_PLAN D13): with the history, not while running (D10)
    const exportItem = (template: MenuItemConstructorOptions[]) =>
      menu(template, "Debug").find((i) => i.id === "export_execution_history");
    expect(exportItem(buildMenu("sp48"))).toMatchObject({ label: "Export Execution History...", enabled: true });
    expect(exportItem(buildMenu("unknown"))).toBeUndefined();
    const running = buildMenu("sp48");
    env.state.emulatorState.machineState = MachineControllerState.Running;
    expect(exportItem(createMenuTemplate(createMenuContext(window, window)))?.enabled).toBe(false);
    expect(exportItem(running)?.enabled).toBe(true);
    // --- Debug recordings (DEBUG_SESSION_RECORDING_PLAN D2): saving needs a live timeline (D17)
    const debugLabels = labels(menu(buildMenu("sp48"), "Debug"));
    expect(debugLabels).toContain("Save Debug Recording...");
    expect(debugLabels).toContain("Open Debug Recording...");
    expect(labels(menu(buildMenu("unknown"), "Debug"))).not.toContain("Open Debug Recording...");
    // --- ROM Annotations: every machine, whatever runs
    expect(labels(menu(buildMenu("unknown"), "Debug"))).toContain("ROM Annotations");
    expect(labels(menu(buildMenu("zxnext", undefined, "emu", false), "Debug"))).toContain("ROM Annotations");
    const saveItem = (template: MenuItemConstructorOptions[]) => menu(template, "Debug").find((i) => i.id === "save_debug_recording");
    expect(saveItem(buildMenu("sp48"))?.enabled).toBe(false);
    buildMenu("zxnext");
    env.state.emulatorState.reverseDebug = { active: true, mode: "live" };
    expect(saveItem(createMenuTemplate(createMenuContext(window, window)))?.enabled).toBe(true);
    // --- The advanced-debugging switch off (the default): the whole G4 group is gone, keys included
    const off = menu(buildMenu("zxnext", undefined, "emu", false), "Debug");
    for (const id of [
      "step_back",
      "step_forward",
      "step_back_over",
      "step_back_out",
      "reverse_continue",
      "history_present",
      "show_execution_history",
      "export_execution_history",
      "save_debug_recording",
      "open_debug_recording"
    ]) {
      expect(off.find((i) => i.id === id), id).toBeUndefined();
    }
    expect(labels(submenu(menu(template, "View"), "Machine Views"))).toEqual([
      "Memory",
      "Disassembly",
      "Audio Mixer",
      "BASIC Listing",
      "Next Registers",
      "Copper List",
      "Sprite Inspector",
      "Tilemap Inspector",
      "Layer 2 Inspector",
      "Layers",
      "Palettes"
    ]);
  });

  it("offers the Audio Mixer on every machine with sound, and not on one without", () => {
    const views = (machineId: string) => labels(submenu(menu(buildMenu(machineId, undefined, "emu"), "View"), "Machine Views"));
    for (const machineId of ["sp48", "sp128", "zxnext", "z88", "tvc", "ep", "sam", "c64"]) {
      expect(views(machineId), machineId).toContain("Audio Mixer");
    }
    for (const machineId of ["zx81", "zx80", "unknown"]) {
      expect(views(machineId), machineId).not.toContain("Audio Mixer");
    }
  });

  it("offers Export Disassembly as Source... on every machine whose memory can be annotated", () => {
    const exportSource = (machineId: string, advanced = true) =>
      menu(buildMenu(machineId, undefined, "emu", advanced), "Debug").find((i) => i.id === "export_disassembly_source");
    for (const machineId of ["sp48", "zxnext", "zx81", "zx80", "z88"]) {
      expect(exportSource(machineId), machineId).toMatchObject({ label: "Export Disassembly as Source..." });
    }
    // --- Not an advanced-debugging feature: it stays with the switch off
    expect(exportSource("sp48", false)).toBeDefined();
    expect(exportSource("unknown")).toBeUndefined();
  });

  it("puts the C64's SID filter in Sound and keeps no machine-named submenu (IDE_INTEGRATION.md step 7q)", () => {
    const template = buildMenu("c64", "c64-pal");
    const machine = menu(template, "Machine");
    expect(labels(machine)).not.toContain("Commodore 64");
    expect(labels(machine)).toEqual(expect.arrayContaining(["Sound", "Tape", "Disks", "Cartridge", "Input"]));
    expect(labels(submenu(machine, "Sound"))).toContain("SID Filter");
  });

  it("has the VIC-20's devices, and its RAM expansion in Settings (VIC20.md, D-9.2)", () => {
    const machine = menu(buildMenu("vic20", "vic20-pal"), "Machine");
    expect(labels(machine)).toEqual(expect.arrayContaining(["Tape", "Disks", "Cartridge", "Input"]));
    expect(labels(machine)).not.toContain("VIC-20");
  });

  it("gives the Z88 its hardware actions and help links, and no setup items", () => {
    const template = buildMenu("z88");
    const machine = menu(template, "Machine");
    expect(labels(machine)).not.toContain("Keyboard layout");
    expect(labels(machine)).not.toContain("LCD resolution");
    const hardware = machine.find((i) => i.id === "machine_hardware")!;
    expect(labels(hardware.submenu)).toEqual([
      "Soft Reset",
      "Hard Reset",
      "Press Both SHIFT Keys",
      "Raise Battery Low Signal"
    ]);
    expect(labels(menu(template, "Help"))).toContain("Cambridge Z88 Resources");
  });

  // --- The redesign's limit is twelve (MENU_REDESIGN_PLAN §3). Machine may have thirteen: its first
  // --- item, Configure <machine>..., opens the Settings page that holds the running machine's own
  // --- options, and the busiest machine (the 48K) already had twelve without it.
  it("keeps no machine's Machine menu over thirteen or View menu over twelve first-level items", () => {
    for (const [machineId, modelId] of [
      ["sp48"],
      ["sp128", pentagonModelId()],
      ["zxnext"],
      ["z88"],
      ["zx81"],
      ["sam"],
      ["c64", "c64-pal"],
      ["vic20", "vic20-pal"]
    ] as [string, string?][]) {
      for (const focus of ["emu", "ide"] as const) {
        const template = buildMenu(machineId, modelId, focus);
        expect(labels(menu(template, "Machine")).length, `${machineId} Machine`).toBeLessThanOrEqual(13);
        expect(labels(menu(template, "View")).length, `${machineId} View`).toBeLessThanOrEqual(12);
      }
    }
  });

  it("shows the parts of the focused window in View", () => {
    expect(labels(menu(buildMenu("sp48", undefined, "emu"), "View"))).toContain("Virtual Keyboard");
    const ideView = labels(menu(buildMenu("sp48", undefined, "ide"), "View"));
    expect(ideView).toContain("Sidebar");
    expect(ideView).toContain("Command and Output");
    expect(ideView).not.toContain("Virtual Keyboard");
  });

  it("makes View › Show IDE a checkbox that shows or hides the IDE window", () => {
    const click = (item: MenuItemConstructorOptions) =>
      (item.click as unknown as () => void)();
    try {
      env.ideVisible = true;
      const shown = menu(buildMenu("sp48"), "View").find((i) => i.id === "show_ide_window")!;
      expect(shown).toMatchObject({ label: "Show IDE", type: "checkbox", checked: true });
      expect(shown.visible).not.toBe(false);
      click(shown);
      expect(hideIdeWindow).toHaveBeenCalledTimes(1);

      env.ideVisible = false;
      const hidden = menu(buildMenu("sp48"), "View").find((i) => i.id === "show_ide_window")!;
      expect(hidden).toMatchObject({ type: "checkbox", checked: false });
      click(hidden);
      expect(showIdeWindow).toHaveBeenCalledTimes(1);
    } finally {
      env.ideVisible = true;
      vi.mocked(hideIdeWindow).mockClear();
      vi.mocked(showIdeWindow).mockClear();
    }
  });

  it("keeps navigation in View for both windows, as its shortcuts work from the emulator", () => {
    expect(labels(menu(buildMenu("sp48", undefined, "emu"), "View"))).toContain("Go Back");
    expect(labels(menu(buildMenu("sp48", undefined, "ide"), "View"))).toContain("Go Forward");
  });

  it("keeps every keyboard shortcut the menu had", () => {
    const keys = (machineId: string) => new Set(buildMenu(machineId).flatMap((m) => accelerators([m])));
    const common = [
      "F5", // Start
      "Shift+F5", // Pause
      "F4", // Stop
      "Shift+F4", // Restart
      "Ctrl+F5", // Start with Debugging
      "F12", // Step Into (macOS)
      "F10", // Step Over
      "Shift+F12", // Step Out (macOS)
      "Shift+F10", // Step Over Line
      "CmdOrCtrl+Shift+M", // Select machine…
      "CmdOrCtrl+Alt+S", // Quick Save State
      "CmdOrCtrl+Alt+L", // Quick Restore State
      "Ctrl+Shift+F7", // IDE + Emulator recording
      "Ctrl+Shift+F9" // Toggle Full Screen
    ];
    for (const key of common) expect(keys("zxnext"), key).toContain(key);
    for (const key of ["F6", "F8", "F9"]) expect(keys("z88"), key).toContain(key);
  });
});

describe("the menu while a dialog is open", () => {
  it("keeps the Edit menu enabled, so dialog fields can cut, copy, paste, undo and select all", () => {
    const template = buildMenu("sp48");
    disableAllMenuItems(template);
    const edit = template.find((menu) => menu.id === EDIT_MENU_ID)!;
    const roles = (edit.submenu as MenuItemConstructorOptions[]).map((item) => item.role).filter(Boolean);
    expect(roles).toEqual(expect.arrayContaining(["cut", "copy", "paste", "undo", "selectAll"]));
    expect(edit.enabled).not.toBe(false);
    expect((edit.submenu as MenuItemConstructorOptions[]).every((item) => item.enabled !== false)).toBe(true);
    // --- Everything else is still dimmed
    const file = template.find((menu) => menu.label === "File")!;
    expect(file.enabled).toBe(false);
  });
});


/*
 * The menus in another language (`dev/ai/localization.md`): in the pseudo-locale every
 * label is pseudo text, except the names that are never translated (D9) - the app name, machine
 * and model names, the Z88's LCD sizes, the ROM file names of Debug › ROM Annotations. Untranslated
 * English here is a label that was missed.
 */
describe("the menu in the pseudo-locale", () => {
  const NEVER_TRANSLATED = new Set<string>([
    "Klive",
    ...machineRegistry.flatMap((m) => [m.displayName, ...(m.models ?? []).map((mo) => mo.displayName)]),
    ...ROM_ANNOTATION_CATALOG.flatMap((m) => m.groups.flat().map((entry) => romCatalogFileName(entry))),
    // --- The NextZXOS releases the ROM Annotations menu groups the Next's ROMs by: product names
    ...Object.values(NEXT_ROM_SETS).map((set) => `NextZXOS ${set.nextZxOs}`)
  ]);
  const isPseudo = (label: string) => /^\[.*~+\]$/.test(label);

  function walk(items: MenuItemConstructorOptions[], path: string[], out: { path: string; item: MenuItemConstructorOptions }[]) {
    for (const item of items ?? []) {
      if (item.type === "separator") continue;
      const here = [...path, String(item.label ?? item.role)];
      out.push({ path: here.join(" › "), item });
      if (Array.isArray(item.submenu)) walk(item.submenu, here, out);
    }
    return out;
  }

  beforeEach(() => {
    env.settings = {};
    env.ideVisible = false;
    setLanguage("qps");
  });

  it.each([["sp48"], ["sp128", "pentagon"], ["zxnext"], ["z88"], ["zx81"], ["zx80"], ["timex", "tc2068"], ["timex", "ts2068"], ["sp3e"], ["scorpion"], ["sam"], ["c64", "c64-pal"]])(
    "labels every %s item in the current language",
    (machineId, model) => {
      const modelId = model === "pentagon" ? pentagonModelId() : model;
      const all = [
        ...walk(buildMenu(machineId, modelId, "emu"), [], []),
        ...walk(buildMenu(machineId, modelId, "ide"), [], [])
      ];
      const untranslated = all
        .filter(({ item }) => {
          const label = String(item.label ?? "");
          if (NEVER_TRANSLATED.has(label) || /^\d+ x \d+$/.test(label)) return false;
          return !isPseudo(label);
        })
        .map(({ path }) => path);
      expect(untranslated).toEqual([]);
    }
  );

  it("gives every role item an explicit label, so the OS cannot label it in its own language", () => {
    const roles = walk(buildMenu("sp48"), [], []).filter(({ item }) => item.role);
    expect(roles.length).toBeGreaterThan(10);
    expect(roles.filter(({ item }) => !item.label).map(({ path }) => path)).toEqual([]);
  });
});

describe("View › Toggle Full Screen", () => {
  function fakeWin() {
    return {
      isDestroyed: () => false,
      isFocused: () => true,
      isFullScreen: vi.fn(() => false),
      setFullScreen: vi.fn(),
      isSimpleFullScreen: vi.fn(() => false),
      setSimpleFullScreen: vi.fn()
    };
  }

  async function clickToggle(focus: "emu" | "ide") {
    const { mainStore } = await import("@main/main-store");
    const { resetEmuFullScreenMode } = await import("@main/emu-full-screen-mode");
    resetEmuFullScreenMode();
    vi.mocked(mainStore.dispatch).mockClear();
    buildMenu("sp48", undefined, focus);
    const emu = fakeWin();
    const ide = fakeWin();
    const template = createMenuTemplate(createMenuContext(emu as any, ide as any));
    const item = menu(template, "View").find((i) => i.id === "toggle_full_screen")!;
    (item.click as any)();
    return { emu, ide, dispatch: vi.mocked(mainStore.dispatch) };
  }

  it("puts the emulator window into its full screen mode (simple full screen on macOS)", async () => {
    const { emu, ide, dispatch } = await clickToggle("emu");
    expect(emu.setSimpleFullScreen).toHaveBeenCalledWith(true);
    expect(emu.setFullScreen).not.toHaveBeenCalled();
    expect(ide.setFullScreen).not.toHaveBeenCalled();
    // --- The mocked `electron` has no `screen`: the menu bar's height falls back to a plain one
    expect(dispatch.mock.calls[0][0]).toEqual({
      type: "SET_EMU_FULL_SCREEN_MODE",
      payload: { flag: true, topInset: 24 }
    });
  });

  it("keeps plain OS full screen for the IDE window", async () => {
    const { emu, ide, dispatch } = await clickToggle("ide");
    expect(ide.setFullScreen).toHaveBeenCalledWith(true);
    expect(emu.setSimpleFullScreen).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
