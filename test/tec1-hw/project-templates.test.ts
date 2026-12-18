import { describe, expect, it } from "vitest";
import { join } from "node:path";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { placeTec1Code, isTec1PlacementProblem } from "@common/tec1/codePlacement";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { createTec1Session } from "../harness/tec1";

/**
 * The TEC-1 project template (`dev/plans/TEC1_PLAN.md` milestone f) assembles for `.model TEC1` and does what its
 * comments say, run as the IDE runs it: C0FFEE on the digits, lit by the program's own scan, until a key restarts
 * the monitor.
 */
const TEMPLATE = join(__dirname, "../../src/public/project-templates/tec1/default/code/code.kz80.asm");

/** The segments each digit lights (bit 0 a ... bit 6 g, bit 7 dp), leftmost first, read from the panel's lights */
export function litPatterns(machine: { getIndicatorBuffer(kind?: string): Uint8Array }): number[] {
  const lights = machine.getIndicatorBuffer();
  return [5, 4, 3, 2, 1, 0].map((d) => {
    let pattern = 0;
    for (let seg = 0; seg < 8; seg++) if (lights[d * 8 + seg] > 128) pattern |= 1 << seg;
    return pattern;
  });
}

async function templateCode(): Promise<CodeToInject> {
  const out = await new Z80Assembler().compileFile(TEMPLATE);
  expect(out.errors).toEqual([]);
  return {
    model: "tec1",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: {}
  };
}

describe("TEC-1 project template", () => {
  it("assembles for .model TEC1 to 0800h, inside MON-1's program area", async () => {
    const out = await new Z80Assembler().compileFile(TEMPLATE);
    expect(out.errors).toEqual([]);
    expect(out.modelType).toBe(SpectrumModelType.TEC1);
    expect(out.segments.map((s) => s.startAddress)).toEqual([0x0800]);
    const placement = placeTec1Code({ monitor: "mon1b", expansionRam: false }, out.segments, out.entryAddress);
    expect(isTec1PlacementProblem(placement)).toBe(false);
  });

  for (const [model, monitor] of [
    ["tec1", "mon1"],
    ["tec1d", "mon1b2"]
  ] as const) {
    it(`Run on the ${model} (${monitor}) shows C0FFEE until a key, then the monitor is back`, async () => {
      const code = await templateCode();
      const s = await createTec1Session({ model, monitor });
      playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1"), { code });
      s.runFrames(30);
      expect(s.machine.pc).toBeGreaterThanOrEqual(0x0800);
      expect(litPatterns(s.machine)).toEqual([0x39, 0x3f, 0x71, 0x71, 0x79, 0x79]);
      // --- A key ends the program; the monitor restarts and waits for keys again
      s.press(Tec1KeyCode.N5);
      s.bootToPrompt();
      expect(s.machine.pc).toBe(0x0131);
    });
  }
});
