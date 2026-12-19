import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { createTec1gSession, tec1gMon3Path } from "../harness/tec1g";

/*
 * MON3 on the TEC-1G (`dev/plans/TEC1G_PLAN.md` §3.8, milestone c): its splash screen on the LCD, its key loop and
 * Run's recipe (`src/common/tec1g/monitors.ts`). MON3 is the user's file (D2), so these run only when
 * `.local/tec1g/mon3.rom` or `TEC1G_MON3` is there.
 */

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

/** Stores 42h and its SP at entry + 80h, then loops */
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

describe.skipIf(!tec1gMon3Path())("TEC-1G MON3", () => {
  it("shows its splash screen on the LCD (M3 3617-3620)", async () => {
    const s = await createTec1gSession();
    s.runFrames(60);
    expect(s.lcdText()).toEqual([
      "<a5>------==<f4><f4>==------<a5>",
      "|   Open Source!   |",
      "| TEC-1G Computer  |",
      "<a5>------==<f4><f4>==------<a5>"
    ]);
  });

  it("reaches its key loop, mainLoop at C229h, with the edit address at 4000h", async () => {
    const s = await createTec1gSession();
    s.bootToPrompt();
    expect(s.machine.pc).toBe(0xc229);
    expect(s.peek(0x0886) | (s.peek(0x0887) << 8)).toBe(0x4000);
  });

  it("AD from the menu gives the data-entry view at the edit address", async () => {
    const s = await createTec1gSession();
    s.bootToPrompt().keysIn("AD");
    s.runFrames(20);
    expect(s.lcdText()[1].startsWith("4000:")).toBe(true);
    expect(s.litText().replace(/\./g, "")).toBe("400000");
  });

  for (const [name, entry, options] of [
    ["at 4000h", 0x4000, {}],
    ["at 1000h", 0x1000, {}],
    ["at 8000h in U9's RAM", 0x8000, { u9: "ram" }]
  ] as const) {
    it(`Run starts a program ${name} from the menu, with softBoot on the stack`, async () => {
      const s = await createTec1gSession(options);
      s.bootToPrompt().runFrames(10);
      const code = await build(program(entry));
      playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1g"), { code });
      s.runFrames(5);
      const marker = entry + 0x80;
      expect(s.peek(marker)).toBe(0x42);
      // --- GO pushes softBoot under STACK_TOP (0880h: MON_RAM + 80h, M3 87-89, 520-532)
      expect(s.peek(marker + 2) | (s.peek(marker + 3) << 8)).toBe(0x087e);
      expect(s.machine.pc).toBe(entry + 9);
      expect(s.lcdText()[3]).toContain(`Running at: ${entry.toString(16).toUpperCase().padStart(4, "0")}`);
    });
  }

  it("Run again from the data-entry view starts the new program", async () => {
    const s = await createTec1gSession();
    s.bootToPrompt().keysIn("AD").runFrames(10);
    s.bootToPrompt();
    const code = await build(program(0x5000));
    playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1g"), { code });
    s.runFrames(5);
    expect(s.peek(0x5080)).toBe(0x42);
    expect(s.machine.pc).toBe(0x5009);
  });
});
