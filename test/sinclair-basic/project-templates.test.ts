import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { injectionFlowFor } from "@emu/machines/zxSpectrum/basicProgramFlow";
import { basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { playInjectionFlow } from "@common/headless/frameRunner";
import { createSp48Session } from "../harness/sp48";
import { createSp128Session } from "../harness/sp128";
import { buildForTest } from "./sinclairBasicSupport";

/*
 * The Sinclair BASIC project templates (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md §7): each builds with
 * the ROM's check and runs on its machine; build.ksx has no Debug (D7).
 */

const TEMPLATES = join(__dirname, "../../src/public/project-templates");
const program = (machine: string) => readFileSync(join(TEMPLATES, machine, "sinclair-basic/code/program.sbas"), "utf8");

describe("Sinclair BASIC project templates", () => {
  for (const machine of ["sp48", "sp128", "spp3e"]) {
    it(`${machine}: the project names the listing as its build root, and build.ksx has no Debug`, () => {
      const folder = join(TEMPLATES, machine, "sinclair-basic");
      expect(JSON.parse(readFileSync(join(folder, "__$klive.project"), "utf8")).builder.roots).toEqual(["code/program.sbas"]);
      expect(existsSync(join(folder, "code/program.sbas"))).toBe(true);
      const ksx = readFileSync(join(folder, "build.ksx"), "utf8");
      for (const fn of ["buildCode", "injectCode", "runCode", "exportCode"]) expect(ksx).toContain(`export function ${fn}()`);
      expect(ksx).not.toContain("debugCode");
    });
  }

  it("sp48: builds and runs", async () => {
    const output = await buildForTest(program("sp48"));
    expect(output.errors ?? []).toEqual([]); // --- no warnings either: every line was checked by the ROM
    const plan = basicProgramToInject(MI_SPECTRUM_48, output, "run");
    if ("error" in plan) throw new Error(plan.error);
    const s = await createSp48Session();
    playInjectionFlow(s.machine, injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
    s.runFrames(150);
    expect(s.screenLine(10)).toBe("        Hello from Klive!");
  });

  for (const [machine, model, machineId] of [
    ["sp128", "sp128", MI_SPECTRUM_128],
    ["spp3e", "fdd1", MI_SPECTRUM_3E]
  ] as const) {
    it(`${machine}: builds as 128 BASIC and runs`, async () => {
      const output = await buildForTest(program(machine), 128);
      expect(output.errors ?? []).toEqual([]); // --- no warnings either: every line was checked by the ROM
      expect(output.basicProgram.model).toBe(128);
      const plan = basicProgramToInject(machineId, output, "run");
      if ("error" in plan) throw new Error(plan.error);
      const s = await createSp128Session(model);
      s.runFlow(injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
      s.runFrames(150);
      expect(s.screenLine(10)).toBe("        Hello from Klive!");
    });
  }
});
