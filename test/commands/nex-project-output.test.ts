import { beforeEach, describe, expect, it, vi } from "vitest";

import { MI_ZXNEXT } from "@common/machines/constants";
import {
  SETTING_IDE_NEX_OUTPUT_FOLDER,
  SETTING_IDE_NEX_TO_PROJECT
} from "@common/settings/setting-const";
import { KliveGlobalSettings } from "@common/settings/setting-definitions";
import {
  DEFAULT_NEX_OUTPUT_FOLDER,
  nexOutputFolderProblem,
  normalizeNexOutputFolder
} from "@common/utils/nex-output-folder";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";

/*
 * A ZX Spectrum Next build saves its .nex file in the project folder. The compiler is mocked: what is
 * under test is when the file is written, and where.
 */

const compiled: { result?: any; message?: string } = {};
vi.mock("@renderer/appIde/utils/compile-code", async (importOriginal) => {
  const original = await importOriginal<typeof import("@renderer/appIde/utils/compile-code")>();
  return { ...original, compileCode: vi.fn(async () => ({ ...compiled })) };
});

const { ExportCodeCommand, KliveBuildCommand, KliveCompileCommand, injectCode } = await import(
  "@renderer/appIde/commands/KliveCompilerCommands"
);
const { CompileCommand } = await import("@renderer/appIde/commands/CompilerCommand");

const NEX = [0x4e, 0x65, 0x78, 0x74];
const nextBuild = (filename?: string) => ({
  errors: [],
  modelType: SpectrumModelType.Next,
  nexConfig: { filename },
  prebuiltNex: NEX,
  injectOptions: {},
  sourceFileList: [],
  segments: [{ startAddress: 0x8000, emittedCode: [0xc9] }]
});

function contextFor(ideBehavior: Record<string, unknown> = {}) {
  const lines: string[] = [];
  let line = "";
  const saveBinaryFile = vi.fn(async (file: string, _data: Uint8Array, _resolveIn?: string) => file);
  const runCodeCommand = vi.fn().mockResolvedValue(undefined);
  const context: any = {
    store: {
      getState: () => ({
        emulatorState: { machineId: MI_ZXNEXT },
        project: { folderPath: "/projects/MyGame", isKliveProject: true },
        globalSettings: { ideBehavior }
      }),
      dispatch: vi.fn()
    },
    output: {
      write: (text: string) => (line += text),
      writeLine: (text = "") => {
        lines.push(line + text);
        line = "";
      },
      color: vi.fn(),
      bold: vi.fn(),
      severity: vi.fn(),
      resetStyle: vi.fn()
    },
    emuApi: {
      runCodeCommand,
      issueMachineCommand: vi.fn().mockResolvedValue(undefined),
      setSourceDebugInfo: vi.fn().mockResolvedValue(undefined)
    },
    mainApi: {
      saveBinaryFile,
      copyToSdCard: vi.fn().mockResolvedValue(undefined),
      focusEmuWindow: vi.fn().mockResolvedValue(undefined)
    },
    service: {
      projectService: { setLockedFiles: vi.fn() },
      ideCommandsService: { executeCommand: vi.fn() }
    }
  };
  /** The files written into the project; an export names a folder to resolve in */
  const saved = () => saveBinaryFile.mock.calls.filter((c) => c[2] === undefined).map((c) => c[0]);
  return { context, lines, saveBinaryFile, runCodeCommand, saved };
}

describe("saving the .nex file in the project folder", () => {
  beforeEach(() => {
    compiled.result = nextBuild("game.nex");
    compiled.message = undefined;
  });

  it("is on by default, with a folder that is itself valid", () => {
    expect(KliveGlobalSettings[SETTING_IDE_NEX_TO_PROJECT].defaultValue).toBe(true);
    expect(KliveGlobalSettings[SETTING_IDE_NEX_OUTPUT_FOLDER].defaultValue).toBe(DEFAULT_NEX_OUTPUT_FOLDER);
    expect(nexOutputFolderProblem(DEFAULT_NEX_OUTPUT_FOLDER)).toBeUndefined();
  });

  it("happens with every command that builds", async () => {
    for (const command of [new KliveBuildCommand(), new KliveCompileCommand(), new CompileCommand()]) {
      const { context, lines, saveBinaryFile } = contextFor();
      expect((await command.execute(context)).success, command.id).toBe(true);
      expect(saveBinaryFile.mock.calls, command.id).toEqual([
        ["/projects/MyGame/build/game.nex", new Uint8Array(NEX)]
      ]);
      expect(lines).toEqual(["NEX file saved in the project: build/game.nex"]);
    }
  });

  it("happens with Run and Debug, beside the export they load", async () => {
    for (const op of ["run", "debug"] as const) {
      const { context, saved, saveBinaryFile, runCodeCommand } = contextFor();
      expect((await injectCode(context, op)).success, op).toBe(true);
      expect(saved(), op).toEqual(["/projects/MyGame/build/game.nex"]);
      expect(saveBinaryFile).toHaveBeenCalledTimes(2);
      expect(runCodeCommand).toHaveBeenCalled();
    }
  });

  it("uses the folder set, and the project folder itself for an empty one", async () => {
    for (const [folder, file] of [
      ["out/next", "/projects/MyGame/out/next/game.nex"],
      [".\\out\\next\\", "/projects/MyGame/out/next/game.nex"],
      ["", "/projects/MyGame/game.nex"]
    ]) {
      const { context, saved } = contextFor({ nexOutputFolder: folder });
      await new KliveCompileCommand().execute(context);
      expect(saved(), folder).toEqual([file]);
    }
  });

  it("names the file after the project without a .savenex file, and ignores a path in one", async () => {
    for (const [filename, file] of [
      [undefined, "MyGame.nex"],
      ["../../elsewhere/game.nex", "game.nex"],
      ["C:\\out\\game.nex", "game.nex"]
    ]) {
      compiled.result = nextBuild(filename);
      const { context, saved } = contextFor();
      await new KliveCompileCommand().execute(context);
      expect(saved(), filename).toEqual([`/projects/MyGame/build/${file}`]);
    }
  });

  it("writes the NEX of an assembler build", async () => {
    const { NexConfiguration } = await import("@main/compiler-common/assembler-in-out");
    compiled.result = { ...nextBuild(), prebuiltNex: undefined, nexConfig: new NexConfiguration() };
    const { context, saveBinaryFile } = contextFor();
    await new KliveCompileCommand().execute(context);
    const data = saveBinaryFile.mock.calls[0][1];
    expect(String.fromCharCode(...data.slice(0, 8))).toBe("NextV1.2");
  });

  it("the export's summary names the palette only when the file has it", async () => {
    const { NexConfiguration } = await import("@main/compiler-common/assembler-in-out");
    const summary = async (type: string, size: number) => {
      const nexConfig = new NexConfiguration();
      nexConfig.screen = { type, filename: "screen.bin" } as any;
      nexConfig.paletteFile = "colors.nxp";
      const output: any = { ...nextBuild(), prebuiltNex: undefined, nexConfig };
      const { context } = contextFor();
      context.mainApi.readBinaryFile = vi.fn(async (f: string) => new Uint8Array(f.endsWith(".nxp") ? 512 : size));
      return (await new ExportCodeCommand().exportNexFile(context, output, { filename: "a.nex" } as any)).finalMessage;
    };
    expect(await summary("layer2", 49_152)).toContain("Palette: Yes");
    expect(await summary("ula", 6_912)).not.toContain("Palette");
  });

  describe("with .savenex append", () => {
    const EXTRA = Uint8Array.from({ length: 1883 }, (_, i) => (i * 7) & 0xff);

    async function buildWithExtraData() {
      const { NexConfiguration } = await import("@main/compiler-common/assembler-in-out");
      const nexConfig = new NexConfiguration();
      nexConfig.filename = "game.nex";
      nexConfig.appendFiles = ["data/day.bin"];
      compiled.result = { ...nextBuild(), prebuiltNex: undefined, nexConfig };
      const made = contextFor();
      made.context.mainApi.readBinaryFile = vi.fn(async (file: string) => {
        if (file !== "/projects/MyGame/data/day.bin") throw new Error(`ENOENT: ${file}`);
        return EXTRA;
      });
      return made;
    }

    it("every file written has the data: the project's, the export's, and the one Run and Debug load", async () => {
      const exportNex = async (context: any) =>
        new ExportCodeCommand().exportNexFile(context, compiled.result, { filename: "game.nex" } as any);
      const paths: [string, (context: any) => Promise<any>, number][] = [
        ["build", (c) => new KliveBuildCommand().execute(c), 1],
        ["export", exportNex, 1],
        ["run", (c) => injectCode(c, "run"), 2],
        ["debug", (c) => injectCode(c, "debug"), 2]
      ];
      for (const [name, run, files] of paths) {
        const { context, saveBinaryFile } = await buildWithExtraData();
        expect((await run(context)).success, name).toBe(true);
        expect(saveBinaryFile, name).toHaveBeenCalledTimes(files);
        for (const [file, data] of saveBinaryFile.mock.calls) {
          expect(Array.from(data.slice(-EXTRA.length)), `${name}: ${file}`).toEqual(Array.from(EXTRA));
        }
        // --- The SD card gets a copy of the exported file, not one of its own making
        const exported = saveBinaryFile.mock.calls.find((c) => c[2] !== undefined);
        if (exported) expect(context.mainApi.copyToSdCard, name).toHaveBeenCalledWith(exported[0], "_klive/game.nex");
      }
    });

    it("the export's summary names the size of the data, and only when there is any", async () => {
      const { context } = await buildWithExtraData();
      const args = { filename: "game.nex" } as any;
      const withData = await new ExportCodeCommand().exportNexFile(context, compiled.result, args);
      expect(withData.finalMessage).toContain("Extra data: 1,883 bytes");
      compiled.result.nexConfig.appendFiles = [];
      const without = await new ExportCodeCommand().exportNexFile(context, compiled.result, args);
      expect(without.finalMessage).not.toContain("Extra data");
    });

    it("a missing file fails the export, and is a warning when the project's file is saved", async () => {
      const { context, lines, saved } = await buildWithExtraData();
      compiled.result.nexConfig.appendFiles = ["data/none.bin"];
      const result = await new ExportCodeCommand().exportNexFile(context, compiled.result, {
        filename: "game.nex"
      } as any);
      expect(result.success).toBe(false);
      expect(result.finalMessage).toContain("ENOENT: /projects/MyGame/data/none.bin");
      expect((await new KliveCompileCommand().execute(context)).success).toBe(true);
      expect(saved()).toEqual([]);
      expect(lines.join()).toMatch(/not saved in the project folder: ENOENT/);
    });
  });

  it("does nothing when it is off, the build failed, or the build makes no .nex file", async () => {
    const off = contextFor({ saveNexToProject: false });
    await new KliveCompileCommand().execute(off.context);
    expect(off.saved()).toEqual([]);

    const failed = contextFor();
    compiled.message = "Compilation failed with 1 error.";
    expect((await new KliveCompileCommand().execute(failed.context)).success).toBe(false);
    expect(failed.saved()).toEqual([]);

    // --- Every assembler build has a NEX configuration; only a Next one writes the file
    compiled.message = undefined;
    compiled.result = { ...nextBuild("game.nex"), modelType: SpectrumModelType.Spectrum48 };
    const sp48 = contextFor();
    await new KliveCompileCommand().execute(sp48.context);
    expect(sp48.saved()).toEqual([]);
    expect(sp48.lines).toEqual([]);
  });

  it("warns and still builds when the stored folder is invalid or the file cannot be written", async () => {
    const bad = contextFor({ nexOutputFolder: "/tmp/out" });
    expect((await new KliveCompileCommand().execute(bad.context)).success).toBe(true);
    expect(bad.saved()).toEqual([]);
    expect(bad.lines.join()).toMatch(/not saved in the project folder: Use a path relative/);

    const readOnly = contextFor();
    readOnly.saveBinaryFile.mockRejectedValue(new Error("EACCES"));
    expect((await new KliveCompileCommand().execute(readOnly.context)).success).toBe(true);
    expect(readOnly.lines.join()).toMatch(/not saved in the project folder: EACCES/);
  });
});

describe("the .nex output folder's path", () => {
  const problem = (path: string) => nexOutputFolderProblem(path)?.split(".").pop();

  it("may be empty or relative, with either separator", () => {
    for (const path of ["", "  ", "build", "out/next", "out\\next", "./build/", ".", ".out", "~temp", "my build"]) {
      expect(problem(path), path).toBeUndefined();
    }
  });

  it("may not be absolute, on any platform", () => {
    for (const path of ["/", "/out", " /out", "\\out", "\\\\server\\share", "C:\\out", "c:/out", "C:out", "~", "~/out"]) {
      expect(problem(path), path).toBe("absolute");
    }
  });

  it("may not leave the project folder", () => {
    for (const path of ["..", "../out", "out/../../x", "out\\..\\x"]) expect(problem(path), path).toBe("outside");
  });

  it("may not have a name that folders cannot have", () => {
    for (const path of ["out?", "a/b*c", "out:x", "a|b", "con", "out/NUL.txt", "out.", "x".repeat(256)]) {
      expect(problem(path), path).toBe("invalid");
    }
  });

  it("is stored with forward slashes and without empty parts", () => {
    expect(normalizeNexOutputFolder(" .\\out//next/ ")).toBe("out/next");
    expect(normalizeNexOutputFolder("./")).toBe("");
  });
});
