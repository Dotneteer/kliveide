import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { createTec1gSession, type Tec1gSessionOptions } from "../harness/tec1g";

/*
 * Run on the TEC-1G under the TEC-1's monitors (`dev/plans/TEC1G_PLAN.md` §3.8, D13, milestone a): the TEC-1's
 * recipes, unchanged, start the program with the stack the learner's keys give it (`test/tec1-hw/inject.test.ts`).
 * Code may go above the TEC-1's 2K too: 1000h-7FFFh is RAM on the 1G. MON3's Run is `mon3.test.ts`.
 */

function program(entry: number): string {
  const marker = entry + 0x80;
  return `
  .org ${entry}
Start:
  ld (${marker + 2}),sp
  ld a,$42
  ld (${marker}),a
  jr $
`;
}

async function build(source: string): Promise<CodeToInject> {
  const out = await new Z80Assembler().compile(source, new AssemblerOptions());
  const errors = out.errors.filter((e) => !e.isWarning);
  if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));
  return {
    model: "tec1g",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: out.injectOptions
  };
}

const CASES: [string, Tec1gSessionOptions, number, number][] = [
  ["MON-1B", { rom: "mon1b", nmi: "keypad" }, 0x0940, 0x0fd0],
  ["MON-1B, code at 4000h", { rom: "mon1b", nmi: "keypad" }, 0x4000, 0x0fd0],
  ["MON-2", { rom: "mon2", nmi: "keypad" }, 0x0940, 0x08c0]
];

describe("TEC-1G Run under the TEC-1's monitors", () => {
  for (const [name, options, entry, sp] of CASES) {
    it(`Run under ${name} starts the program with SP ${sp.toString(16)}h`, async () => {
      const s = await createTec1gSession(options);
      s.bootToPrompt().runFrames(100);
      const code = await build(program(entry));
      playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1g"), { code });
      s.runFrames(5);
      const marker = entry + 0x80;
      expect(s.peek(marker)).toBe(0x42);
      expect(s.peek(marker + 2) | (s.peek(marker + 3) << 8)).toBe(sp);
      expect(s.machine.pc).toBe(entry + 9);
    });
  }

  it("refuses Run without the user's MON3, naming the menu item that loads it", async () => {
    // --- The default chip with no MON3 file holds DIAGs only: what a new project shows until MON3 is loaded
    const s = await createTec1gSession({ mon3: false });
    await expect(s.machine.getCodeInjectionFlow("tec1g")).rejects.toThrow(/needs MON3.*Load MON3 ROM/);
  });

  it("refuses Run where no recipe is known (the DIAGs chip)", async () => {
    const s = await createTec1gSession({ rom: "diags" });
    await expect(s.machine.getCodeInjectionFlow("tec1g")).rejects.toThrow(/Run is not available/);
  });

  it("refuses code in the ROM window", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    const code = await build(program(0xc100));
    expect(() => s.machine.injectCodeToRun(code)).toThrow(/ROM/);
  });
});
