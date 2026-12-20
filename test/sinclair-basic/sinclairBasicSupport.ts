import { RomSyntaxChecker, type RomCheckMachine } from "@main/sinclair-basic/romSyntaxCheck";
import { buildSinclairListing } from "@main/sinclair-basic/buildSinclairListing";
import type { BasicProgramOutput } from "@abstractions/CompilerInfo";
import { MC_SP3_ROM_SET, MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { P3_MODELS, type P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { createTestMachine } from "../unit-tests/unitTestSupport";

/*
 * Shared by the Sinclair BASIC listing tests that run the cores (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md
 * §6): the ROM checker on the production 48K, 128K and +2A/+3 cores (the +3 by the model of its ROM
 * set), booted once per test file.
 */

export const testChecker = new RomSyntaxChecker(async (id, p3RomSet) => {
  if (id === "spp3e") {
    const model = P3_MODELS.find((m) => m.config?.[MC_SP3_ROM_SET] === p3RomSet);
    return (await createTestMachine(MI_SPECTRUM_3E, model?.modelId)) as unknown as RomCheckMachine;
  }
  return (await createTestMachine(id === "sp48" ? MI_SPECTRUM_48 : MI_SPECTRUM_128)) as unknown as RomCheckMachine;
});

/** Builds a listing with the ROM's check; fails the test on an error */
export async function buildForTest(source: string, model?: 48 | 128, p3RomSet?: P3RomSetId): Promise<BasicProgramOutput> {
  const output = await buildSinclairListing(source, "test.sbas", { checker: testChecker, model, p3RomSet });
  const errors = (output.errors ?? []).filter((e) => !e.isWarning);
  if (errors.length || !("basicProgram" in output)) {
    throw new Error(errors.map((e) => `${e.line}:${e.startColumn} ${e.errorCode} ${e.message}`).join("\n") || "no program");
  }
  return output;
}

export const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
