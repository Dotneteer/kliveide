import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { SC_MON_ADRESS, SC_MON_KEY_POLL } from "@emu/machines/southernCross/scMachineInfo";
import { createScSession, type ScTestSession } from "../harness/southernCross";

/*
 * Run, Debug and Inject on the Southern Cross (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5, D11): the flow,
 * played as the command line plays it, on the real SCM 1.8 monitor.
 */

/** Stores 42h at 2100h, puts "12" in the two data digits' buffer and returns to the monitor */
const STORE = `
  .model SouthernCross
  .org $2000
Start:
  ld a,$42
  ld ($2100),a
  ret
`;

async function build(source: string): Promise<CodeToInject> {
  const out = await new Z80Assembler().compile(source, new AssemblerOptions());
  const errors = out.errors.filter((e) => !e.isWarning);
  if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));
  return {
    model: "scross",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: out.injectOptions
  };
}

async function run(source: string): Promise<ScTestSession> {
  const s = await createScSession();
  const code = await build(source);
  playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("scross"), { code });
  return s;
}

describe("Southern Cross code injection", () => {
  it("waits in SKEYIN, the monitor's key read (system call 9)", async () => {
    const s = await createScSession();
    expect(s.systemCall(9)).toBe(SC_MON_KEY_POLL);
  });

  it("writes the code and ADRESS, presses Fn 0, and the program's RET goes back to the monitor", async () => {
    const s = await run(STORE);
    expect(s.peek(0x2000)).toBe(0x3e);
    expect(s.peek(SC_MON_ADRESS) | (s.peek(SC_MON_ADRESS + 1) << 8)).toBe(0x2000);
    s.runUntil(() => s.peek(0x2100) === 0x42, { maxFrames: 100 }, "the program to store 42h");
    // --- Back in the monitor: it waits for a key again
    s.runTo(SC_MON_KEY_POLL);
    expect(s.machine.pc).toBe(SC_MON_KEY_POLL);
  });

  it("assembles code with no .org to 2000h", async () => {
    const code = await build(".model SouthernCross\n nop");
    expect(code.segments[0].startAddress).toBe(0x2000);
  });

  it("refuses code in the ROM, in the monitor's RAM, or beyond the RAM", async () => {
    const s = await createScSession();
    const flow = await s.machine.getCodeInjectionFlow("scross");
    for (const [org, message] of [
      ["$1000", /ROM/],
      ["$3F00", /display buffer/],
      ["$4000", /beyond/]
    ] as const) {
      const code = await build(`.model SouthernCross\n .org ${org}\n nop`);
      expect(() => playInjectionFlow(s.machine as unknown as FrameMachine, flow, { code })).toThrow(message);
    }
  });

  it("refuses another machine's code", async () => {
    const s = await createScSession();
    await expect(s.machine.getCodeInjectionFlow("sp48")).rejects.toThrow(/cannot run/);
  });
});
