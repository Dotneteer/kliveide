import { beforeEach, describe, expect, it, vi } from "vitest";

import { ExportBasicListingCommand, BASIC_LISTING_SETTINGS_ID } from "@renderer/appIde/commands/ExportBasicListingCommand";
import { BASIC_LISTING_MACHINES, freeListingName, isSinclairBasicFile, listingExtension, programInMemory } from "@renderer/appIde/utils/basic-listing-export";
import { readSinclairListing } from "@common/basic/sinclairListing";
import { createMockContext, createMockStore } from "./test-helpers/mock-context";

/*
 * `expbas`, the BASIC Listing panel's Save (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md, D8): the program
 * between PROG and VARS saved as a listing, into the project's `code/` folder under a free name (and
 * opened in the editor) or, with no project, where the save dialog says.
 */

const PROGRAM = Array.from(readSinclairListing('10 PRINT "HI"\n20 GO TO 10').program);

function memoryWith(program: number[], flags = 0): Uint8Array {
  const memory = new Uint8Array(0x10000);
  const prog = 23755;
  memory.set(program, prog);
  memory[0x5c53] = prog & 0xff;
  memory[0x5c54] = prog >> 8;
  const vars = prog + program.length;
  memory[0x5c4b] = vars & 0xff;
  memory[0x5c4c] = vars >> 8;
  memory[0x5c3b] = flags;
  return memory;
}

function contextFor(machineId: string, project?: string, memory = memoryWith(PROGRAM)) {
  const context = createMockContext({
    store: createMockStore({
      emulatorState: { machineId },
      ...(project ? { project: { folderPath: project, buildRoots: [] } } : {})
    } as any)
  }) as any;
  context.emuApi.getMemoryContents.mockResolvedValue({ memory, osInitialized: true });
  context.mainApi.saveTextFile = vi.fn(async (path: string) => path);
  context.mainApi.showSaveFileDialog = vi.fn(async (o: { defaultPath: string }) => o.defaultPath);
  context.mainApi.getDirectoryContent = vi.fn(async (folder: string) => ({
    name: folder,
    children:
      folder === "/proj"
        ? [{ name: "code" }, { name: "build.ksx" }]
        : folder === "/proj/code"
          ? [{ name: "program.sbas" }, { name: "main.kz80.asm" }]
          : []
  }));
  return context;
}

describe("expbas: the BASIC Listing panel's Save", () => {
  let command: ExportBasicListingCommand;
  beforeEach(() => {
    command = new ExportBasicListingCommand();
  });

  it("saves into the project's code folder under a free name and opens it", async () => {
    const context = contextFor("sp48", "/proj");
    const result = await command.execute(context, {});
    expect(result.success).toBe(true);
    expect(context.mainApi.showSaveFileDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: "/proj/code/program-2.sbas", settingsId: undefined })
    );
    const [path, text] = context.mainApi.saveTextFile.mock.calls[0];
    expect(path).toBe("/proj/code/program-2.sbas");
    expect(Array.from(readSinclairListing(text).program)).toEqual(PROGRAM);
    expect(text).toMatch(/^# Exported from the ZX Spectrum 48K/);
    expect(context.service.ideCommandsService.executeCommand).toHaveBeenCalledWith('nav "/proj/code/program-2.sbas"');
  });

  it("without a project, asks in the remembered folder and only writes the file", async () => {
    const context = contextFor("sp48");
    context.mainApi.showSaveFileDialog.mockResolvedValue("/elsewhere/listing.sbas");
    const result = await command.execute(context, {});
    expect(result.success).toBe(true);
    expect(context.mainApi.showSaveFileDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: "program.sbas", settingsId: BASIC_LISTING_SETTINGS_ID })
    );
    expect(context.mainApi.saveTextFile.mock.calls[0][0]).toBe("/elsewhere/listing.sbas");
    expect(context.service.ideCommandsService.executeCommand).not.toHaveBeenCalled();
  });

  it("takes a file name argument, relative to the project, with no dialog", async () => {
    const context = contextFor("sp48", "/proj");
    await command.execute(context, { filename: "code/mine.sbas" });
    expect(context.mainApi.showSaveFileDialog).not.toHaveBeenCalled();
    expect(context.mainApi.saveTextFile.mock.calls[0][0]).toBe("/proj/code/mine.sbas");
  });

  it("writes nothing when the dialog is cancelled", async () => {
    const context = contextFor("sp48");
    context.mainApi.showSaveFileDialog.mockResolvedValue(undefined);
    const result = await command.execute(context, {});
    expect(result.success).toBe(true);
    expect(context.mainApi.saveTextFile).not.toHaveBeenCalled();
  });

  it("refuses other machines and an empty program", async () => {
    expect((await command.execute(contextFor("zx81"), {})).success).toBe(false);
    expect((await command.execute(contextFor("sp48", undefined, memoryWith([])), {})).success).toBe(false);
  });

  it("writes #!model 128 for a 128 BASIC program on the 128K, not for 48 BASIC", async () => {
    const play = Array.from(readSinclairListing('10 PLAY "c"', { model: 128 }).program);
    for (const [flags, expected] of [
      [0x10, true],
      [0x00, false]
    ] as const) {
      const context = contextFor("sp128", undefined, memoryWith(play, flags));
      await command.execute(context, { filename: "/x.sbas" });
      expect(/^#!model 128$/m.test(context.mainApi.saveTextFile.mock.calls[0][1])).toBe(expected);
    }
  });
});

describe("BASIC listing export helpers", () => {
  it("covers the 48K, the 128K/+2 and the +2A/+3: the panel shows its Save button on these only", () => {
    expect(BASIC_LISTING_MACHINES).toEqual(["sp48", "sp128", "spp3e"]);
  });

  it("proposes program.sbas, then program-2.sbas, ...", () => {
    expect(freeListingName([], ".sbas")).toBe("program.sbas");
    expect(freeListingName(["Program.sbas", "program-2.sbas"], ".sbas")).toBe("program-3.sbas");
  });

  it("proposes .bas when the project maps it to Sinclair BASIC", () => {
    expect(listingExtension(undefined)).toBe(".sbas");
    expect(listingExtension({ sinclairbas: ".bas|.sbas" })).toBe(".bas");
    expect(listingExtension({ zxbas: ".bas" })).toBe(".sbas");
  });

  it("knows a listing by .sbas or by the project's languages setting", () => {
    expect(isSinclairBasicFile("code/program.sbas", undefined)).toBe(true);
    expect(isSinclairBasicFile("code/program.bas", undefined)).toBe(false);
    expect(isSinclairBasicFile("code/program.bas", { sinclairbas: ".bas" })).toBe(true);
    expect(isSinclairBasicFile("code/program.sbas", { zxbas: ".sbas" })).toBe(false);
  });

  it("reads 48 BASIC on a 48K whatever FLAGS says", () => {
    expect(programInMemory(memoryWith(PROGRAM, 0x10), "sp48").model).toBe(48);
    expect(programInMemory(memoryWith(PROGRAM, 0x10), "spp3e").model).toBe(128);
  });
});
