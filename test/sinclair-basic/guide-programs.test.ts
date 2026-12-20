import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { injectionFlowFor } from "@emu/machines/zxSpectrum/basicProgramFlow";
import { basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { playInjectionFlow } from "@common/headless/frameRunner";
import { createSp48Session } from "../harness/sp48";
import { createSp128Session } from "../harness/sp128";
import type { P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { buildForTest } from "./sinclairBasicSupport";

/*
 * The programs of the "Sinclair BASIC on the 48K, 128K and +3" guide
 * (`docs/content/en/guides/languages/sinclair-basic-machines.mdx`) build with the ROM's check and run
 * on their machines; the page's code blocks are these files (R5 of `dev/ai/docs-site.md`). The doc-shots
 * recipe `guides-sinclair-basic-machines.cjs` opens the same files.
 */

const REPO = join(__dirname, "../..");
const FIXTURES = join(REPO, "dev/scripts/doc-shots/fixtures/guides/sinclair-basic");
const PAGE = join(REPO, "docs/content/en/guides/languages/sinclair-basic-machines.mdx");
const fixture = (name: string) => readFileSync(join(FIXTURES, name), "utf8");

async function runOn128(source: string, machineId: string, sessionModel: string, model?: 48 | 128, p3RomSet?: P3RomSetId) {
  const output = await buildForTest(source, model, p3RomSet);
  expect(output.errors ?? []).toEqual([]);
  const plan = basicProgramToInject(machineId, output, "run");
  if ("error" in plan) throw new Error(plan.error);
  const s = await createSp128Session(sessionModel);
  s.runFlow(injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
  return s;
}

describe("The Sinclair BASIC machines guide's programs", () => {
  it("shows every fixture in the page, unchanged", () => {
    const page = readFileSync(PAGE, "utf8");
    const blocks = [...page.matchAll(/```\w+[^\n]*fixture="([^"]+)"[^\n]*\n([\s\S]*?)```/g)];
    expect(blocks.map((m) => m[1]).sort()).toEqual(["invaders.sbas", "plus3.sbas", "tune.sbas"]);
    for (const [, name, code] of blocks) expect(code).toBe(fixture(name));
  });

  it("invaders.sbas: 48 BASIC on the 48K, the UDG defined from DATA", async () => {
    const output = await buildForTest(fixture("invaders.sbas"), 48);
    expect(output.errors ?? []).toEqual([]);
    const plan = basicProgramToInject(MI_SPECTRUM_48, output, "run");
    if ("error" in plan) throw new Error(plan.error);
    const s = await createSp48Session();
    playInjectionFlow(s.machine, injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
    s.runFrames(400);
    expect(s.screenLine(1)).toBe("         UDG invaders");
    expect(s.screenLine(21)).toBe("Press a key");
    // --- USR "a" is 65368 on the 48K
    expect(Array.from({ length: 8 }, (_, i) => s.peek(65368 + i))).toEqual([0x18, 0x3c, 0x7e, 0xdb, 0xff, 0x24, 0x5a, 0xa5]);
  });

  it("invaders.sbas with #!model 48 runs in the 128K's 48 BASIC", async () => {
    const s = await runOn128("#!model 48\n" + fixture("invaders.sbas"), MI_SPECTRUM_128, "sp128");
    s.runFrames(400);
    expect(s.screenLine(1)).toBe("         UDG invaders");
    expect(s.screenLine(21)).toBe("Press a key");
  });

  it("a 128 BASIC listing is refused on the 48K", async () => {
    const output = await buildForTest(fixture("tune.sbas"));
    expect(basicProgramToInject(MI_SPECTRUM_48, output, "run")).toEqual({
      error: "This listing is for 128 BASIC (#!model 128), which the ZX Spectrum 48K does not have."
    });
  });

  it("tune.sbas: PLAY and the RAM disk on the 128K", async () => {
    const s = await runOn128(fixture("tune.sbas"), MI_SPECTRUM_128, "sp128");
    s.runFrames(1500);
    expect(s.screenLine(2)).toBe("    Three voices on the AY chip");
    expect(s.screenLine(6)).toBe("    From the RAM disk:");
    expect([7, 8, 9, 10, 11].map((r) => s.screenLine(r).trim())).toEqual(["1", "4", "9", "16", "25"]);
  });

  it("plus3.sbas: a screen saved to M:, loaded back and listed on the +3", async () => {
    const s = await runOn128(fixture("plus3.sbas"), MI_SPECTRUM_3E, "fdd1", undefined, "plus3e");
    // --- CIRCLE is slow: wait for the program's message, not a fixed time
    for (let i = 0; i < 40 && !s.screenLine(10).includes("Saved"); i++) s.runFrames(50);
    expect(s.screenLine(10)).toBe("      Saved to M:, press a key");
    s.typeText(" ");
    for (let i = 0; i < 40 && !s.screenLine(0).startsWith("Loaded"); i++) s.runFrames(50);
    expect(s.screenLine(0)).toBe("Loaded back from M:");
    expect(s.screenLine(10)).not.toContain("Saved");
    // --- CAT "m:" lists the screen file, built with the +3's own check
    for (let i = 0; i < 40 && !s.screenText().includes("0 OK"); i++) s.runFrames(50);
    expect(s.screenLine(1)).toMatch(/^RINGS\s+\.\s+7K/);
  });
});
