import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import type { AppState } from "@common/state/AppState";
import { SinclairBasicCompiler, defaultSinclairModel, sinclairCheckRomSet } from "@main/sinclair-basic/SinclairBasicCompiler";
import { createCompilerRegistry } from "@main/compiler-integration/compiler-registry";
import { MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { testChecker } from "./sinclairBasicSupport";

/*
 * The `sinclairbas` compiler (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D1, D5, D7): registered, builds
 * a `.sbas` file with the ROM's check, takes its dialect from the emulated machine, takes no breakpoints.
 */

function listingFile(text: string): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-sbas-"));
  const file = path.join(folder, "program.sbas");
  fs.writeFileSync(file, text);
  return file;
}

describe("Sinclair BASIC compiler", () => {
  it("is registered for the sinclairbas language", () => {
    expect(createCompilerRegistry().getCompiler("sinclairbas")).toBeInstanceOf(SinclairBasicCompiler);
  });

  it("builds a listing for the emulated machine's BASIC", async () => {
    const compiler = new SinclairBasicCompiler(() => testChecker);
    const file = listingFile('10 PLAY "c"\n');
    compiler.setAppState({ emulatorState: { machineId: MI_SPECTRUM_128 } } as AppState);
    expect(await compiler.compileFile(file)).toMatchObject({ basicProgram: { model: 128, lineCount: 1 }, errors: [] });
    // --- 48 BASIC has no PLAY: the ROM refuses the line, and the error names PLAY
    compiler.setAppState({ emulatorState: { machineId: MI_SPECTRUM_48 } } as AppState);
    expect((await compiler.compileFile(file)).errors).toEqual([expect.objectContaining({ errorCode: "S102", filename: file })]);
  });

  it("checks a +2A/+3's lines with its own ROM set", async () => {
    const compiler = new SinclairBasicCompiler(() => testChecker);
    const file = listingFile('10 CAT "a:"\n');
    compiler.setAppState({ emulatorState: { machineId: MI_SPECTRUM_3E, modelId: "plus3-fdd1" } } as AppState);
    expect(await compiler.compileFile(file)).toMatchObject({ basicProgram: { model: 128, lineCount: 1 }, errors: [] });
    // --- The 128K's ROM does not know the +3's CAT
    compiler.setAppState({ emulatorState: { machineId: MI_SPECTRUM_128 } } as AppState);
    expect((await compiler.compileFile(file)).errors).toEqual([expect.objectContaining({ errorCode: "S100" })]);
    expect([
      sinclairCheckRomSet(MI_SPECTRUM_3E, "plus3-fdd1"),
      sinclairCheckRomSet(MI_SPECTRUM_3E, "plus3-v40-fdd1"),
      sinclairCheckRomSet(MI_SPECTRUM_3E, "plus2a-es"),
      sinclairCheckRomSet(MI_SPECTRUM_3E, undefined),
      sinclairCheckRomSet(MI_SPECTRUM_3E, "fdd1", { sp3RomSet: "amstrad41" }),
      sinclairCheckRomSet(MI_SPECTRUM_128, "plus3-fdd1")
    ]).toEqual(["amstrad41", "amstrad40", "amstrad41es", "plus3e", "amstrad41", undefined]);
  });

  it("takes no breakpoints and defaults to the machine's BASIC", async () => {
    expect(await new SinclairBasicCompiler(() => testChecker).lineCanHaveBreakpoint()).toBe(false);
    expect([MI_SPECTRUM_48, MI_SPECTRUM_128, MI_SPECTRUM_3E, "zxnext", undefined].map(defaultSinclairModel)).toEqual([48, 128, 128, 48, 48]);
  });
});
