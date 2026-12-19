import { describe, expect, it } from "vitest";
import { join } from "node:path";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { isTec1gPlacementProblem, placeTec1gCode } from "@common/tec1g/codePlacement";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { createTec1gSession, tec1gMon3Path } from "../harness/tec1g";

/**
 * The TEC-1G project template (`dev/plans/TEC1G_PLAN.md` milestone c) assembles for `.model TEC1G` and does what its
 * comments say, run as the IDE runs it under MON3: a greeting on the LCD, C0FFEE on the digits, and a key back to MON3.
 */
const TEMPLATE = join(__dirname, "../../src/public/project-templates/tec1g/default/code/code.kz80.asm");

/** The segments each digit lights (bit 0 a ... bit 6 g, bit 7 dp), leftmost first, read from the panel's lights */
function litPatterns(machine: { getIndicatorBuffer(kind?: string): Uint8Array }): number[] {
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
    model: "tec1g",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: {}
  };
}

describe("TEC-1G project template", () => {
  it("assembles for .model TEC1G to 4000h, inside MON3's program area", async () => {
    const out = await new Z80Assembler().compileFile(TEMPLATE);
    expect(out.errors).toEqual([]);
    expect(out.modelType).toBe(SpectrumModelType.TEC1G);
    expect(out.segments.map((s) => s.startAddress)).toEqual([0x4000]);
    expect(isTec1gPlacementProblem(placeTec1gCode({ monitor: "mon3" }, out.segments, out.entryAddress))).toBe(false);
  });

  it("a source with no .org under .model TEC1G starts at 4000h", async () => {
    const out = await new Z80Assembler().compile(" .model TEC1G\n nop\n");
    expect(out.errors).toEqual([]);
    expect(out.segments[0].startAddress).toBe(0x4000);
  });

  it.skipIf(!tec1gMon3Path())("Run under MON3 greets on the LCD and shows C0FFEE until a key returns to MON3", async () => {
    const code = await templateCode();
    const s = await createTec1gSession();
    playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1g"), { code });
    s.runFrames(30);
    expect(s.machine.pc).toBeGreaterThanOrEqual(0x4000);
    expect(s.machine.pc).toBeLessThan(0x4100);
    expect(s.lcdText()[1]).toBe("    Hello, TEC-1G!  ");
    expect(litPatterns(s.machine)).toEqual([0x39, 0x3f, 0x71, 0x71, 0x79, 0x79]);
    s.machine.setKeyStatus(Tec1gKeyCode.Go, true);
    s.runFrames(5);
    s.machine.setKeyStatus(Tec1gKeyCode.Go, false);
    s.bootToPrompt({ maxFrames: 50 });
    expect(s.machine.pc).toBe(0xc229);
  });
});
