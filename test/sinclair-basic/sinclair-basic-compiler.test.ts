import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import type { AppState } from "@common/state/AppState";
import { SinclairBasicCompiler, defaultSinclairModel } from "@main/sinclair-basic/SinclairBasicCompiler";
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
    // --- 48 BASIC has no PLAY: the line starts with a name, which the ROM refuses
    compiler.setAppState({ emulatorState: { machineId: MI_SPECTRUM_48 } } as AppState);
    expect((await compiler.compileFile(file)).errors).toEqual([expect.objectContaining({ errorCode: "S100", filename: file })]);
  });

  it("takes no breakpoints and defaults to the machine's BASIC", async () => {
    expect(await new SinclairBasicCompiler(() => testChecker).lineCanHaveBreakpoint()).toBe(false);
    expect([MI_SPECTRUM_48, MI_SPECTRUM_128, MI_SPECTRUM_3E, "zxnext", undefined].map(defaultSinclairModel)).toEqual([48, 128, 128, 48, 48]);
  });
});
