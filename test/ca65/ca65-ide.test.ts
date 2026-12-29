import { describe, expect, it, vi } from "vitest";

import type { AppState } from "@common/state/AppState";
import { appStateFlagsReducer } from "@common/state/app-state-flags-reducer";
import { setCc65InfoAction } from "@common/state/actions";
import {
  ca65LinkerConfigText,
  cc65DescriptionText,
  cc65ValueText,
  isSettingsRowApplicable,
  readSettingsRowValue,
  SETTINGS_ROWS
} from "@common/settings/settings-pages";
import { MI_C64, MI_SPECTRUM_48, MI_VIC20 } from "@common/machines/constants";
import { parseCa65Version } from "@main/ca65-integration/cc65-resolver";
import { ca65LanguageProvider } from "@renderer/appIde/project/ca65LanguageProvider";
import { fileTypeRegistry } from "@renderer/registry";
import { createCompilerRegistry } from "@main/compiler-integration/compiler-registry";
import { createAddressSymbols } from "@renderer/appIde/annotations/symbolResolver";
import {
  getImportedLabels,
  importedLabelsFor,
  labelFilePaths,
  reloadImportedLabelFile,
  setImportedLabelFiles
} from "@renderer/appIde/annotations/importedLabels";
import { labelFileEntry, ViceLabelsCommand } from "@renderer/appIde/commands/ViceLabelsCommand";
import { cbmLabelFile } from "@renderer/appIde/utils/cbm-code";

/*
 * The ca65 integration in the IDE (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, 2/2, D-7.18): the `.s` language,
 * the two Settings rows (the cc65 found and a C64 project's linker configuration), the VICE label files a project
 * imports (`c64.labelFiles`, the resolver's "imported" source, `vice-labels`) and the `.lbl` export.
 */

const row = (id: string) => SETTINGS_ROWS.find((r) => r.id === id)!;
const appState = (partial: Partial<AppState>) => partial as AppState;

describe("ca65 language", () => {
  it("is the .s files' language, built by the Ca65Compiler, with breakpoints", () => {
    expect(ca65LanguageProvider).toMatchObject({ id: "ca65", extensions: [".s"], compiler: "Ca65Compiler", supportsBreakpoints: true });
    const def = ca65LanguageProvider.languageDef as any;
    expect(def.keywords).toEqual(expect.arrayContaining(["lda", "LDA", "rts"]));
    expect(def.undocumented).toEqual(expect.arrayContaining(["lax", "LAX"]));
    expect(def.keywords).not.toContain("lax");
  });

  it("makes a .s file a build root whose language the Ca65Compiler builds", () => {
    // --- The IDE sends a build root's file-type subType as its language; the compiler registry keys on it
    const entry = fileTypeRegistry.find((e) => e.matchType === "ends" && e.pattern === ".s");
    expect(entry).toMatchObject({ subType: "ca65", canBeBuildRoot: true });
    expect(createCompilerRegistry().getCompiler(entry!.subType!)?.id).toBe("Ca65Compiler");
    // --- No earlier entry takes a .s file
    const first = fileTypeRegistry.find((e) => e.matchType === "ends" && "code/main.s".endsWith(e.pattern));
    expect(first).toBe(entry);
  });
});

describe("The cc65 Settings rows", () => {
  it("shows ca65's version and the folder it builds from, or what is wrong", () => {
    const found = appState({ cc65: { folder: "/opt/homebrew/bin", version: "V2.18" } });
    expect(readSettingsRowValue(row("cc65"), found)).toBe("/opt/homebrew/bin");
    expect(cc65ValueText(undefined, found)).toBe("ca65 V2.18");
    expect(cc65DescriptionText(undefined, found)).toContain("/opt/homebrew/bin");
    expect(cc65ValueText(undefined, appState({ cc65: {} }))).toBe("Not found");
    expect(cc65ValueText(undefined, appState({ cc65: { missing: "/gone" } }))).toBe("Not in that folder");
    expect(cc65DescriptionText(undefined, appState({ cc65: { missing: "/gone" } }))).toContain("/gone");
    expect(row("cc65").buttons?.map((b) => b.action)).toEqual(["cc65:select", "cc65:reset"]);
  });

  it("keeps what main found in the app state", () => {
    const state = appStateFlagsReducer({} as AppState, setCc65InfoAction({ folder: "/x", version: "V2.19" }));
    expect(state.cc65).toEqual({ folder: "/x", version: "V2.19" });
  });

  it("reads ca65's version line", () => {
    expect(parseCa65Version("ca65 V2.18 - N/A\n")).toBe("V2.18");
    expect(parseCa65Version("ca65 V2.19 - Git 1234abc")).toBe("V2.19");
    expect(parseCa65Version("command not found")).toBeUndefined();
  });

  it("shows the linker configuration row for a C64 or VIC-20 project only, with the project's file", () => {
    const c64Project = appState({
      project: { isKliveProject: true, folderPath: "/p" } as AppState["project"],
      emulatorState: { machineId: MI_C64 } as AppState["emulatorState"],
      projectSettings: { ca65: { linkerConfig: "cfg/raw.cfg" } }
    });
    expect(isSettingsRowApplicable(row("ca65LinkerConfig"), c64Project)).toBe(true);
    expect(readSettingsRowValue(row("ca65LinkerConfig"), c64Project)).toBe("cfg/raw.cfg");
    expect(ca65LinkerConfigText(undefined, c64Project)).toBeUndefined();
    const vic20Project = { ...c64Project, emulatorState: { machineId: MI_VIC20 } } as AppState;
    expect(isSettingsRowApplicable(row("ca65LinkerConfig"), vic20Project)).toBe(true);
    expect(ca65LinkerConfigText(undefined, vic20Project)).toContain("where BASIC starts");
    expect(
      isSettingsRowApplicable(row("ca65LinkerConfig"), { ...c64Project, emulatorState: { machineId: MI_SPECTRUM_48 } } as AppState)
    ).toBe(false);
    expect(isSettingsRowApplicable(row("ca65LinkerConfig"), { ...c64Project, project: undefined } as AppState)).toBe(false);
  });
});

describe("Imported VICE label files", () => {
  it("resolves the setting's entries against the project folder", () => {
    expect(labelFilePaths(["a.lbl", "/abs/b.lbl", "C:\\x\\c.lbl", "a.lbl", " "], "/p/")).toEqual([
      "/p/a.lbl",
      "/abs/b.lbl",
      "C:\\x\\c.lbl"
    ]);
    expect(labelFilePaths("one.lbl", "/p")).toEqual(["/p/one.lbl"]);
    expect(labelFilePaths(undefined, "/p")).toEqual([]);
  });

  it("reads each file, follows it, reads it again when it changes, and lets it go", async () => {
    const disk: Record<string, string> = { "/p/a.lbl": "al C:0801 .start\n", "/p/b.lbl": "al 00c000 .table\n" };
    const io = { read: vi.fn(async (f: string) => disk[f]), watch: vi.fn(), unwatch: vi.fn() };
    await setImportedLabelFiles(["/p/a.lbl", "/p/b.lbl"], io);
    expect(getImportedLabels()).toEqual([
      { name: "start", address: 0x0801, origin: "a.lbl" },
      { name: "table", address: 0xc000, origin: "b.lbl" }
    ]);
    expect(io.watch.mock.calls.map((c) => c[0])).toEqual(["/p/a.lbl", "/p/b.lbl"]);

    disk["/p/a.lbl"] = "al C:0810 .begin\n";
    await reloadImportedLabelFile("/p/a.lbl");
    await reloadImportedLabelFile("/p/other.lbl");
    expect(getImportedLabels().map((l) => l.name)).toEqual(["begin", "table"]);

    await setImportedLabelFiles(["/p/b.lbl"], io);
    expect(io.unwatch.mock.calls.map((c) => c[0])).toEqual(["/p/a.lbl"]);
    expect(getImportedLabels().map((l) => l.name)).toEqual(["table"]);
    expect(importedLabelsFor(MI_C64)).toHaveLength(1);
    expect(importedLabelsFor(MI_VIC20)).toHaveLength(1);
    expect(importedLabelsFor(MI_SPECTRUM_48)).toBeUndefined();

    await setImportedLabelFiles([], undefined);
    expect(getImportedLabels()).toEqual([]);
    expect(io.unwatch.mock.calls.map((c) => c[0])).toEqual(["/p/a.lbl", "/p/b.lbl"]);
  });

  it("names addresses below the build's labels and above the KERNAL's", () => {
    const symbols = createAddressSymbols({
      buildLabels: [{ name: "Mine", address: 0x0801 }],
      importedLabels: [
        { name: "start", address: 0x0801, origin: "game.lbl" },
        { name: "CHROUT_WRAP", address: 0xffd2, origin: "game.lbl" }
      ],
      machineLabels: [{ name: "CHROUT", address: 0xffd2, origin: "KERNAL" }]
    });
    expect(symbols.allAt(0x0801, undefined).map((h) => [h.name, h.source])).toEqual([
      ["Mine", "build"],
      ["start", "imported"]
    ]);
    expect(symbols.labelAt(0xffd2, undefined)).toEqual({ name: "CHROUT_WRAP", source: "imported", origin: "game.lbl" });
    expect(symbols.routineAt(0x0805, undefined)).toEqual({ name: "Mine", offset: 4, source: "build" });
    const importedOnly = createAddressSymbols({ importedLabels: [{ name: "start", address: 0x0801, origin: "g.lbl" }] });
    expect(importedOnly.empty).toBe(false);
    expect(importedOnly.routineAt(0x0803, undefined)).toEqual({ name: "start", offset: 2, source: "imported" });
  });
});

describe("vice-labels", () => {
  function context(projectSettings: Record<string, unknown> = {}, files: Record<string, string> = {}) {
    const applyProjectSettings = vi.fn(async () => undefined);
    const lines: string[] = [];
    const ctx: any = {
      store: { getState: () => ({ project: { isKliveProject: true, folderPath: "/p" }, projectSettings }) },
      mainApi: {
        applyProjectSettings,
        readTextFile: vi.fn(async (f: string) => {
          if (f in files) return files[f];
          throw new Error("missing");
        })
      },
      output: { write: (t: string) => lines.push(t), writeLine: (t = "") => lines.push(t), color: vi.fn(), resetStyle: vi.fn(), bold: vi.fn() }
    };
    return { ctx, applyProjectSettings, lines };
  }

  it("keeps a file inside the project relative", () => {
    expect(labelFileEntry("/p/out/game.lbl", "/p")).toBe("out/game.lbl");
    expect(labelFileEntry("/elsewhere/game.lbl", "/p")).toBe("/elsewhere/game.lbl");
  });

  it("adds a file with labels, refuses one without, removes one, and lists them", async () => {
    const command = new ViceLabelsCommand();
    const { ctx, applyProjectSettings } = context({ c64: { labelFiles: ["old.lbl"] } }, { "/p/game.lbl": "al C:0801 .start\n", "/p/empty.lbl": "" });
    const added = await command.execute(ctx, { file: "game.lbl" });
    expect(added.success).toBe(true);
    expect(applyProjectSettings).toHaveBeenLastCalledWith("c64.labelFiles", ["old.lbl", "game.lbl"]);
    expect((await command.execute(ctx, { file: "empty.lbl" })).success).toBe(false);
    expect((await command.execute(ctx, { file: "nosuch.lbl" })).success).toBe(false);
    expect((await command.execute(ctx, { file: "old.lbl", "-r": true })).success).toBe(true);
    expect(applyProjectSettings).toHaveBeenLastCalledWith("c64.labelFiles", undefined);
    expect((await command.execute(ctx, { file: "nope.lbl", "-r": true })).success).toBe(false);
  });

  it("needs a Klive project", async () => {
    const { ctx } = context();
    ctx.store.getState = () => ({ project: undefined });
    expect((await new ViceLabelsCommand().execute(ctx, {})).success).toBe(false);
  });
});

describe("The .lbl export", () => {
  it("writes the build's labels in VICE's form, and refuses a build without labels", () => {
    expect(cbmLabelFile([{ name: "start", address: 0x0801 }, { name: "done", address: 0x080e }])).toEqual({
      text: "al C:0801 .start\nal C:080E .done\n"
    });
    expect("error" in cbmLabelFile([])).toBe(true);
  });
});
