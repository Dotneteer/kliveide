import { describe, expect, it } from "vitest";
import { join } from "node:path";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { SC_MON_KEY_POLL } from "@emu/machines/southernCross/scMachineInfo";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";
import { scExportFormatOf, scPlacementProblem } from "@renderer/appIde/utils/sc-code";
import { createScSession } from "../harness/southernCross";

/**
 * The Southern Cross project template (`dev/plans/SOUTHERN_CROSS_PLAN.md` milestone e) assembles with the
 * monitor's include file and does what its comments say, run as the IDE runs it: C0FFEE on the digits,
 * lit by the monitor's own scan, until a key goes back to the monitor.
 */
const TEMPLATE = join(__dirname, "../../src/public/project-templates/scross/default/code/code.kz80.asm");

/** The segments each digit lights, leftmost first, read from the front panel's lights */
function litPatterns(machine: { getIndicatorBuffer(kind?: string): Uint8Array }): number[] {
  const lights = machine.getIndicatorBuffer();
  return [5, 4, 3, 2, 1, 0].map((d) => {
    let pattern = 0;
    for (let seg = 0; seg < 8; seg++) if (lights[d * 8 + seg] > 128) pattern |= 1 << seg;
    return pattern;
  });
}

describe("Southern Cross project template", () => {
  it("assembles to 2000h with no bytes in the monitor's RAM, and exports as Intel HEX", async () => {
    const out = await new Z80Assembler().compileFile(TEMPLATE);
    expect(out.errors).toEqual([]);
    expect(out.segments.map((s) => s.startAddress)).toEqual([0x2000]);
    expect(scExportFormatOf(out.modelType, undefined)).toBe("hex");
    expect(scPlacementProblem({ segments: out.segments, entryAddress: out.entryAddress })).toBeUndefined();
  });

  it("Run shows C0FFEE until a key, then the monitor is back", async () => {
    const out = await new Z80Assembler().compileFile(TEMPLATE);
    const code: CodeToInject = {
      model: "scross",
      entryAddress: out.entryAddress,
      segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
      options: {}
    };
    const s = await createScSession();
    playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("scross"), { code });
    s.runFrames(30);
    expect(s.displayText()).toBe("C0FFEE");
    expect(litPatterns(s.machine)).toEqual([0x39, 0x3f, 0x71, 0x71, 0x79, 0x79]);
    // --- A key ends the program; the monitor waits for keys again
    s.press(ScKeyCode.N5);
    s.runTo(SC_MON_KEY_POLL);
    s.runFrames(10);
    expect(s.machine.pc).toBeLessThan(0x2000);
  });
});
