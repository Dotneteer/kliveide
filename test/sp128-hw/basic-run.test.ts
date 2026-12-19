import { describe, expect, it } from "vitest";

import { injectionFlowFor } from "@emu/machines/zxSpectrum/basicProgramFlow";
import { basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { MI_SPECTRUM_128, MI_SPECTRUM_3E } from "@common/machines/constants";
import { createSp128Session, type Sp128SessionModel } from "../harness/sp128";
import { buildForTest } from "../sinclair-basic/sinclairBasicSupport";

/*
 * Run and Inject of a Sinclair BASIC listing on the 128K and the +3 (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md
 * D2, D6, §6): 128 BASIC (+3 BASIC) for a listing built for it, 48 BASIC for a 48 BASIC listing; RUN
 * typed letter by letter in the 128 editor, as its keyword key in 48 BASIC.
 */

const PROGRAM = ['10 PRINT "HELLO"', "20 FOR i=1 TO 3: PRINT i: NEXT i", "30 PRINT FN s(0.5)", "40 DEF FN s(x)=x*x"].join("\n");

async function start(model: Sp128SessionModel, machineId: string, source: string, dialect: 48 | 128, operation: "run" | "inject") {
  const output = await buildForTest(source, dialect);
  const plan = basicProgramToInject(machineId, output, operation);
  if ("error" in plan) throw new Error(plan.error);
  const s = await createSp128Session(model);
  s.runFlow(injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
  s.runFrames(100);
  return { s, output, flowModel: plan.code.model };
}

const rows = (s: { screenLine(row: number): string }, count: number) => Array.from({ length: count }, (_, r) => s.screenLine(r));

const MACHINES: [Sp128SessionModel, string][] = [
  ["sp128", MI_SPECTRUM_128],
  ["fdd1", MI_SPECTRUM_3E]
];

describe("Sinclair BASIC: Run and Inject on the 128K and +3", () => {
  for (const [model, machineId] of MACHINES) {
    it(`${model}: Run in 128 BASIC`, async () => {
      const { s, flowModel } = await start(model, machineId, PROGRAM, 128, "run");
      expect(flowModel).toBe(machineId);
      expect(rows(s, 5)).toEqual(["HELLO", "1", "2", "3", "0.25"]);
    });

    it(`${model}: Run from the autostart line, PLAY included`, async () => {
      const { s } = await start(model, machineId, `#!model 128\n#!autostart 20\n${PROGRAM}\n5 PLAY "c"`, 128, "run");
      expect(rows(s, 4)).toEqual(["1", "2", "3", "0.25"]);
    });

    it(`${model}: Run in 48 BASIC`, async () => {
      const { s, flowModel } = await start(model, machineId, PROGRAM, 48, "run");
      expect(flowModel).toBe("sp48");
      expect(rows(s, 5)).toEqual(["HELLO", "1", "2", "3", "0.25"]);
      expect(s.screenLine(23)).toBe("0 OK, 40:1");
    });

    it(`${model}: Inject in 128 BASIC leaves the program in memory`, async () => {
      const { s, output } = await start(model, machineId, PROGRAM, 128, "inject");
      const prog = s.peekWord(0x5c53);
      expect(Array.from({ length: output.basicProgram.bytes.length }, (_, i) => s.peek(prog + i))).toEqual(output.basicProgram.bytes);
      // --- Nothing ran; then the program runs when RUN is typed
      expect(s.screenLine(0)).not.toBe("HELLO");
      s.typeText("run\n").runFrames(100);
      expect(rows(s, 2)).toEqual(["HELLO", "1"]);
    });
  }
});
