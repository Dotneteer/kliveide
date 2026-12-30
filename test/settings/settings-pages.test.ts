import { VIC20_RAM_PRESETS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { describe, expect, it } from "vitest";
import type { AppState } from "@common/state/AppState";
import {
  SETTINGS_PAGES,
  SETTINGS_ROWS,
  isSettingsRowApplicable,
  isSettingsRowLocked,
  readSettingsRowValue,
  settingIdOf,
  settingsRowDefault,
  settingsRowMatches,
  settingsRowOptions
} from "@common/settings/settings-pages";
import { KliveGlobalSettings } from "@common/settings/setting-definitions";
import { machineRegistry } from "@common/machines/machine-registry";
import { MC_DISK_SUPPORT, MC_SCREEN_SIZE, MC_SP48_ROM_FILE, MC_TIMEX_MODEL } from "@common/machines/constants";
import {
  SETTING_EMU_MOUSE_CAPTURE,
  SETTING_EMU_TC2068_ROM,
  SETTING_IDE_SIDEBAR_TO_RIGHT
} from "@common/settings/setting-const";

/*
 * The Settings dialog's content (`dev/plans/MENU_REDESIGN_PLAN.md` §4): what each row reads, where it
 * applies, and what the search finds.
 */

const row = (id: string) => {
  const found = SETTINGS_ROWS.find((r) => r.id === id);
  if (!found) throw new Error(`No row ${id}`);
  return found;
};

const stateOf = (partial: Record<string, unknown>) => partial as unknown as AppState;
const running = (machineId: string, modelId?: string, config: Record<string, unknown> = {}) =>
  stateOf({ emulatorState: { machineId, modelId, config } });

describe("the settings rows", () => {
  it("have unique ids, and every page has rows", () => {
    expect(new Set(SETTINGS_ROWS.map((r) => r.id)).size).toBe(SETTINGS_ROWS.length);
    for (const page of SETTINGS_PAGES) {
      expect(SETTINGS_ROWS.some((r) => r.page === page.id), page.id).toBe(true);
    }
  });

  it("name only registered settings", () => {
    for (const r of SETTINGS_ROWS) {
      if (r.source?.kind === "setting") expect(KliveGlobalSettings[r.source.settingId], r.id).toBeDefined();
    }
  });

  it("give every select and accent its choices, and every value-less row a button", () => {
    for (const r of SETTINGS_ROWS) {
      if (r.editor === "select" || r.editor === "accent") {
        expect(settingsRowOptions(r, { isWindows: false }).length, r.id).toBeGreaterThan(1);
      }
      if (r.editor === "button" || r.editor === "file") expect(r.buttons?.length, r.id).toBeGreaterThan(0);
      if (r.editor !== "button") expect(r.source, r.id).toBeDefined();
    }
  });

  it("offer every registered setting's default among a select's choices", () => {
    for (const r of SETTINGS_ROWS.filter((x) => x.editor === "select" && x.source?.kind === "setting")) {
      const def = settingsRowDefault(r, undefined);
      const values = settingsRowOptions(r, { isWindows: false }).map((o) => o.value);
      expect(values, r.id).toContain(def);
    }
  });
});

describe("readSettingsRowValue", () => {
  it("reads a stored setting, and the default when none is stored", () => {
    expect(readSettingsRowValue(row("sidebarToRight"), stateOf({ globalSettings: {} }))).toBe(
      KliveGlobalSettings[SETTING_IDE_SIDEBAR_TO_RIGHT].defaultValue
    );
    const stored = stateOf({ globalSettings: { ideViewOptions: { sideBarToRight: true } } });
    expect(readSettingsRowValue(row("sidebarToRight"), stored)).toBe(true);
  });

  it("reads the app-state values", () => {
    const state = stateOf({
      theme: "light",
      accent: "ember",
      keyMappingFile: "/k/my.keymap",
      emulatorState: {
        config: { [MC_SCREEN_SIZE]: "640x256", [MC_SP48_ROM_FILE]: "/r/48.rom" },
        screenRecordingFormat: "webm",
        windowRecordingPointer: false
      }
    });
    expect(readSettingsRowValue(row("theme"), state)).toBe("light");
    expect(readSettingsRowValue(row("accent"), state)).toBe("ember");
    expect(readSettingsRowValue(row("keyMapping"), state)).toBe("/k/my.keymap");
    expect(readSettingsRowValue(row("z88Lcd"), state)).toBe("640x256");
    expect(readSettingsRowValue(row("sp48Rom"), state)).toBe("/r/48.rom");
    expect(readSettingsRowValue(row("recordingFormat"), state)).toBe("webm");
    expect(readSettingsRowValue(row("windowRecordingPointer"), state)).toBe(false);
  });

  it("falls back to the defaults the old menus showed ticked", () => {
    const empty = stateOf({});
    expect(readSettingsRowValue(row("theme"), empty)).toBe("dark");
    expect(readSettingsRowValue(row("recordingQuality"), empty)).toBe("good");
    expect(readSettingsRowValue(row("recordingFps"), empty)).toBe("native");
    expect(readSettingsRowValue(row("windowRecordingIdePosition"), empty)).toBe("left");
    expect(readSettingsRowValue(row("windowRecordingClicks"), empty)).toBe(true);
    expect(readSettingsRowValue(row("windowRecordingHiDpi"), empty)).toBe(false);
  });

  it("reads the running Timex model's own ROM setting", () => {
    const tc2068 = running("timex", undefined, { [MC_TIMEX_MODEL]: "tc2068" });
    expect(settingIdOf(row("timexRom"), tc2068)).toBe(SETTING_EMU_TC2068_ROM);
  });
});

describe("isSettingsRowApplicable", () => {
  it("shows a machine's rows only while it runs", () => {
    expect(isSettingsRowApplicable(row("sp48Rom"), running("sp48"))).toBe(true);
    expect(isSettingsRowApplicable(row("sp48Rom"), running("zxnext"))).toBe(false);
    expect(isSettingsRowApplicable(row("z88Lcd"), running("z88"))).toBe(true);
    // --- The C64's PAL colour blending, a Machine menu item until IDE_INTEGRATION.md step 7q
    expect(isSettingsRowApplicable(row("c64PalBlend"), running("c64"))).toBe(true);
    expect(isSettingsRowApplicable(row("c64PalBlend"), running("sam"))).toBe(false);
    expect(readSettingsRowValue(row("c64PalBlend"), running("c64", undefined, { c64PalBlend: true }))).toBe(true);
    expect(readSettingsRowValue(row("c64PalBlend"), running("c64"))).toBe(false);
    // --- The VIC-20's RAM expansion, whose values are the blocks fitted
    expect(isSettingsRowApplicable(row("vic20Ram"), running("vic20"))).toBe(true);
    expect(isSettingsRowApplicable(row("vic20Ram"), running("c64"))).toBe(false);
    expect(readSettingsRowValue(row("vic20Ram"), running("vic20"))).toBe("0");
    expect(readSettingsRowValue(row("vic20Ram"), running("vic20", undefined, { vic20Ram: 14 }))).toBe("14");
    expect(row("vic20Ram").options!.map((o) => Number(o.value))).toEqual(VIC20_RAM_PRESETS.map((p) => p.blocks));
    expect(isSettingsRowApplicable(row("mouseCapture"), running("zxnext"))).toBe(true);
    expect(isSettingsRowApplicable(row("mouseCapture"), running("sp48"))).toBe(false);
  });

  it("shows the beam position only on a machine with a raster beam", () => {
    for (const id of ["sp48", "sp128", "spp3e", "timex", "scorpion", "zxnext"]) {
      expect(isSettingsRowApplicable(row("beamPosition"), running(id)), id).toBe(true);
    }
    expect(isSettingsRowApplicable(row("beamPosition"), running("z88"))).toBe(false);
  });

  it("shows the TR-DOS ROM only for a model with a Beta 128", () => {
    const sp128 = machineRegistry.find((m) => m.machineId === "sp128")!;
    const withDisks = sp128.models!.find((m) => (m.config?.[MC_DISK_SUPPORT] ?? 0) > 0)!;
    const withoutDisks = sp128.models!.find((m) => !(m.config?.[MC_DISK_SUPPORT] ?? 0))!;
    expect(isSettingsRowApplicable(row("trdosRom"), running("sp128", withDisks.modelId))).toBe(true);
    expect(isSettingsRowApplicable(row("trdosRom"), running("sp128", withoutDisks.modelId))).toBe(false);
    expect(isSettingsRowApplicable(row("trdosRom"), running("sp48"))).toBe(false);
  });

  it("shows the excluded items only for a Klive project", () => {
    expect(isSettingsRowApplicable(row("excludedItems"), stateOf({ project: { isKliveProject: true } }))).toBe(true);
    expect(isSettingsRowApplicable(row("excludedItems"), stateOf({ project: {} }))).toBe(false);
  });
});

describe("isSettingsRowLocked", () => {
  it("locks the IDE + Emulator options while that recording runs", () => {
    const recording = stateOf({ emulatorState: { windowRecordingState: "recording" } });
    expect(isSettingsRowLocked(row("windowRecordingHiDpi"), recording)).toBe(true);
    expect(isSettingsRowLocked(row("windowRecordingHiDpi"), stateOf({}))).toBe(false);
  });

  it("locks the video options while a video recording runs", () => {
    const recording = stateOf({ emulatorState: { screenRecordingState: "recording" } });
    expect(isSettingsRowLocked(row("recordingFormat"), recording)).toBe(true);
    expect(isSettingsRowLocked(row("recordingFormat"), stateOf({ emulatorState: { screenRecordingState: "idle" } }))).toBe(false);
  });

  it("locks the pointer and sensitivity while mouse capture is off", () => {
    const off = stateOf({ globalSettings: { emuOptions: { mouseCapture: false } } });
    const on = stateOf({ globalSettings: { emuOptions: { mouseCapture: true } } });
    expect(SETTING_EMU_MOUSE_CAPTURE).toBe("emuOptions.mouseCapture");
    expect(isSettingsRowLocked(row("mouseSensitivity"), off)).toBe(true);
    expect(isSettingsRowLocked(row("mouseSensitivity"), on)).toBe(false);
  });
});

describe("settingsRowMatches", () => {
  it("finds a row by its title, its group and its page", () => {
    expect(settingsRowMatches(row("tabSize"), "tab")).toBe(true);
    expect(settingsRowMatches(row("tabSize"), "indentation")).toBe(true);
    expect(settingsRowMatches(row("tabSize"), "editor")).toBe(true);
    expect(settingsRowMatches(row("tabSize"), "joystick")).toBe(false);
  });

  it("finds the new place by the old menu path", () => {
    expect(settingsRowMatches(row("scanlineEffect"), "machine scanline")).toBe(true);
    expect(settingsRowMatches(row("sjasmplus"), "integrations")).toBe(true);
  });

  it("matches everything for an empty search", () => {
    expect(settingsRowMatches(row("tabSize"), "  ")).toBe(true);
  });
});

describe("the BASIC compiler rows (`dev/ai/boriel/integration.md`, 'Editor, settings and status bar')", () => {
  // --- KLIVE-BASIC-OFF: the compiler row is commented out (`dev/ai/klive-basic-switch.md`)
  it.skip("show the compiler that builds now: the project's choice wins over the user's", () => {
    expect(readSettingsRowValue(row("basicCompiler"), stateOf({}))).toBe("klive");
    expect(readSettingsRowValue(row("basicCompiler"), stateOf({ userSettings: { zxbasic: { compiler: "boriel" } } }))).toBe("boriel");
    const overridden = stateOf({ userSettings: { zxbasic: { compiler: "boriel" } }, projectSettings: { zxbasic: { compiler: "klive" } } });
    expect(readSettingsRowValue(row("basicCompiler"), overridden)).toBe("klive");
    expect(settingsRowOptions(row("basicCompiler"), { isWindows: false }).map((o) => o.value)).toEqual(["klive", "boriel"]);
    expect(settingsRowDefault(row("basicCompiler"), stateOf({}))).toBe("klive");
  });

  it("offer no choice of BASIC compiler while Klive BASIC is switched off", () => {
    expect(SETTINGS_ROWS.some((r) => r.id === "basicCompiler")).toBe(false);
    expect(settingsRowMatches(row("borielBasic"), "basic")).toBe(true);
  });

  it("show where Boriel BASIC is installed, or nothing when it is not set up", () => {
    const boriel = row("borielBasic");
    expect(boriel.editor).toBe("file");
    expect(readSettingsRowValue(boriel, stateOf({}))).toBe("");
    expect(readSettingsRowValue(boriel, stateOf({ userSettings: { zxbasic: { root: "/Users/me/zxbasic2" } } }))).toBe("/Users/me/zxbasic2");
    // --- An explicit zxbc path wins, and names its folder
    const explicit = stateOf({ userSettings: { zxbasic: { root: "/a", executablePath: "C:\\tools\\zxb\\zxbc.exe" } } });
    expect(readSettingsRowValue(boriel, explicit)).toBe("C:\\tools\\zxb");
  });

  // --- KLIVE-BASIC-OFF: the compiler row is commented out (`dev/ai/klive-basic-switch.md`)
  it.skip("are found by the words a user would search for", () => {
    expect(settingsRowMatches(row("basicCompiler"), "compiler")).toBe(true);
    expect(settingsRowMatches(row("basicCompiler"), "basic")).toBe(true);
    expect(row("basicCompiler").page).toBe("integrations");
  });
});

describe("the automation rows (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D4, D7)", () => {
  it("read the user settings set -u writes, never a project's", () => {
    const on = stateOf({ userSettings: { automation: { enabled: "1", level: "full" } } });
    expect(readSettingsRowValue(row("automationEnabled"), on)).toBe(true);
    expect(readSettingsRowValue(row("automationLevel"), on)).toBe("full");
    const projectOnly = stateOf({ projectSettings: { automation: { enabled: "1", level: "full" } } });
    expect(readSettingsRowValue(row("automationEnabled"), projectOnly)).toBe(false);
    expect(readSettingsRowValue(row("automationLevel"), projectOnly)).toBe("control");
  });

  it("are found by the words a user would search for", () => {
    expect(settingsRowMatches(row("automationEnabled"), "automation")).toBe(true);
    expect(settingsRowMatches(row("automationEnabled"), "scripts")).toBe(true);
    expect(row("automationLevel").page).toBe("general");
  });
});

describe("the advanced-debugging row (`@common/features/advancedDebugging`)", () => {
  it("reads the user setting set -u writes, on while unset", () => {
    expect(readSettingsRowValue(row("advancedDebugging"), stateOf({}))).toBe(true);
    const off = stateOf({ userSettings: { features: { advancedDebugging: "0" } } });
    expect(readSettingsRowValue(row("advancedDebugging"), off)).toBe(false);
    const on = stateOf({ userSettings: { features: { advancedDebugging: "1" } } });
    expect(readSettingsRowValue(row("advancedDebugging"), on)).toBe(true);
  });

  it("shows everywhere, as a switch that defaults to on", () => {
    const r = row("advancedDebugging");
    expect(r.page).toBe("debugging");
    expect(r.editor).toBe("switch");
    expect(r.defaultValue).toBe(true);
    expect(isSettingsRowApplicable(r, stateOf({ emulatorState: { advancedDebugging: false } }))).toBe(true);
  });

  it("says a change waits for a restart", () => {
    const r = row("advancedDebugging");
    const startedOn = stateOf({ emulatorState: { advancedDebugging: true } });
    expect(r.describeValue?.(true, startedOn)).toBeUndefined();
    expect(r.describeValue?.(false, startedOn)).toMatch(/restart/i);
    const startedOff = stateOf({ emulatorState: { advancedDebugging: false } });
    expect(r.describeValue?.(true, startedOff)).toMatch(/restart/i);
  });

  it("is found by the words a user would search for", () => {
    expect(settingsRowMatches(row("advancedDebugging"), "advanced")).toBe(true);
    expect(settingsRowMatches(row("advancedDebugging"), "history")).toBe(true);
  });
});

describe("the debugging switches", () => {
  it("are all on by default", () => {
    const debuggingSwitches = SETTINGS_ROWS.filter(
      (r) =>
        r.editor === "switch" &&
        ["advancedDebugging", "reverseDebugging", "profileResetOnStart", "profileResetAfterInjection",
          "profileCounters", "coverageLineTint", "profilerInlays"].includes(r.id)
    );
    expect(debuggingSwitches).toHaveLength(7);
    for (const r of debuggingSwitches) expect(settingsRowDefault(r, undefined), r.id).toBe(true);
  });
});

describe("the ZX Spectrum Next's real-time clock rows (`dev/ai/zxnext-rtc.md`)", () => {
  const RTC_ROWS = ["nextRtcClock", "nextRtcKeep", "nextRtcKept"];

  it("show on the Machine page for the Next only, in one group after Sound", () => {
    for (const id of RTC_ROWS) {
      expect(isSettingsRowApplicable(row(id), running("zxnext", "ks2-30201")), id).toBe(true);
      expect(isSettingsRowApplicable(row(id), running("sp48")), id).toBe(false);
      expect(row(id).page).toBe("machine");
      expect(row(id).groupKey).toBe("settings.group.realTimeClock");
    }
    const machineRows = SETTINGS_ROWS.filter((r) => r.page === "machine").map((r) => r.id);
    const sound = machineRows.indexOf("nextAudioOutput");
    expect(machineRows.slice(sound + 1, sound + 4)).toEqual(RTC_ROWS);
  });

  it("default to the host's clock, kept", () => {
    expect(settingsRowDefault(row("nextRtcClock"), undefined)).toBe("host");
    expect(settingsRowDefault(row("nextRtcKeep"), undefined)).toBe(true);
    expect(settingsRowOptions(row("nextRtcClock"), { isWindows: false }).map((o) => o.value)).toEqual(["host", "emulated"]);
  });

  it("the Kept clock reads the running model's entry, aliases resolved", () => {
    const kept = { nextRtcKept: { "ks2-30201": { savedAt: 1 } } };
    expect(readSettingsRowValue(row("nextRtcKept"), stateOf({ ...kept, emulatorState: { machineId: "zxnext", modelId: "ks2-30201" } }))).toEqual({ savedAt: 1 });
    expect(readSettingsRowValue(row("nextRtcKept"), stateOf({ ...kept, emulatorState: { machineId: "zxnext", modelId: "ks2-30204" } }))).toBeUndefined();
    expect(readSettingsRowValue(row("nextRtcKept"), stateOf({ ...kept, emulatorState: { machineId: "sp48" } }))).toBeUndefined();
  });

  it("the Kept clock says when and for which model it was saved, or that none is kept", () => {
    const state = running("zxnext", "ks2-30201");
    const text = row("nextRtcKept").describeValue!({ savedAt: new Date(2026, 10, 3, 10, 42).getTime() }, state)!;
    expect(text).toMatch(/^Last saved .*2026.* · ZX Spectrum Next \(KS2, core 3\.02\.01\)$/);
    expect(row("nextRtcKept").describeValue!(undefined, state)).toBe("No clock kept yet");
  });

  it("Forget needs a kept clock; Set to host time does not", () => {
    const [host, forget] = row("nextRtcKept").buttons!;
    expect([host.action, host.needsValue]).toEqual(["rtc:next:host", undefined]);
    expect([forget.action, forget.needsValue]).toEqual(["rtc:next:forget", true]);
  });

  it("the search finds the group by RTC, date and time", () => {
    for (const query of ["RTC", "date", "time", "clock"]) {
      expect(RTC_ROWS.some((id) => settingsRowMatches(row(id), query)), query).toBe(true);
    }
  });
});
