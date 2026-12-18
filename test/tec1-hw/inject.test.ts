import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { MC_TEC1_JMON_FILE } from "@common/machines/constants";
import { describeTec1StackAreaUse, isTec1PlacementProblem, placeTec1Code } from "@common/tec1/codePlacement";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { createTec1Session, type Tec1SessionOptions, type Tec1TestSession } from "../harness/tec1";

/*
 * Run, Debug and Inject on the TEC-1 (`dev/plans/TEC1_PLAN.md` §3.6, D9): for each monitor, the flow played as the
 * command line plays it reaches the program with the stack a learner's own keystrokes give it; the placement rules
 * refuse what would break the monitor.
 *
 * The keystrokes that start a program by hand were found by typing them on the core: MON-1 `AD addr GO GO`, MON-2
 * `AD addr GO`, SCM 1.8 `AD addr GO 0` (its Fn 0), JMON `AD addr AD GO`. The program starts with the stack its
 * monitor leaves: 0FF0h under MON-1, 0FD0h under MON-1A and 1B, 08C0h under MON-2, 3BFCh under SCM, 081Eh under JMON.
 */

/** JMON is the user's file (D2): the tests that need it run when TEC1_JMON names an image, and are skipped otherwise */
const JMON = process.env.TEC1_JMON;
const hasJmon = !!JMON && existsSync(JMON);

/** Saves SP at `marker + 2`, stores 42h at `marker`, and loops */
function program(entry: number): string {
  const marker = entry + 0x80;
  return `
  .model TEC1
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
    model: "tec1",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: out.injectOptions
  };
}

type Case = { name: string; options: Tec1SessionOptions; entry: number; byHand: string; sp: number };

const CASES: Case[] = [
  { name: "MON-1", options: { model: "tec1", monitor: "mon1" }, entry: 0x0940, byHand: "AD 0 9 4 0 GO GO", sp: 0x0ff0 },
  { name: "MON-1A", options: { model: "tec1", monitor: "mon1a" }, entry: 0x0940, byHand: "AD 0 9 4 0 GO GO", sp: 0x0fd0 },
  { name: "MON-1B", options: { model: "tec1b", monitor: "mon1b" }, entry: 0x0940, byHand: "AD 0 9 4 0 GO GO", sp: 0x0fd0 },
  { name: "MON-2", options: { model: "tec1b", monitor: "mon2" }, entry: 0x0940, byHand: "AD 0 9 4 0 GO", sp: 0x08c0 },
  {
    name: "the 2732's MON-1B",
    options: { model: "tec1d", monitor: "mon1b2" },
    entry: 0x0940,
    byHand: "AD 0 9 4 0 GO GO",
    sp: 0x0fd0
  },
  {
    name: "the 2732's MON-2 (MON SELECT low)",
    options: { model: "tec1d", monitor: "mon1b2", monSelect: false },
    entry: 0x0940,
    byHand: "AD 0 9 4 0 GO",
    sp: 0x08c0
  },
  { name: "SCM 1.8", options: { model: "tec1f", monitor: "scm18" }, entry: 0x2100, byHand: "AD 2 1 0 0 GO 0", sp: 0x3bfc }
];

const JMON_CASE: Case = {
  name: "JMON",
  options: { model: "tec1d", monitor: "jmon", config: { [MC_TEC1_JMON_FILE]: JMON } },
  entry: 0x0940,
  byHand: "AD 0 9 4 0 AD GO",
  sp: 0x081e
};

async function booted(options: Tec1SessionOptions): Promise<Tec1TestSession> {
  const s = await createTec1Session(options);
  // --- JMON blanks the display for a while after RESET; every monitor is idle well within 100 frames
  s.bootToPrompt().runFrames(100);
  return s;
}

function ran(s: Tec1TestSession, entry: number): { stored: number; sp: number } {
  const marker = entry + 0x80;
  return { stored: s.peek(marker), sp: s.peek(marker + 2) | (s.peek(marker + 3) << 8) };
}

function checkRun(c: Case) {
  return async () => {
    // --- By hand: the bytes poked in, the learner's keys
    const hand = await booted(c.options);
    const code = await build(program(c.entry));
    code.segments[0].emittedCode.forEach((b, i) => hand.poke(c.entry + i, b));
    hand.keysIn(c.byHand).runFrames(5);
    expect(ran(hand, c.entry)).toEqual({ stored: 0x42, sp: c.sp });

    // --- Run: the flow
    const s = await booted(c.options);
    playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("tec1"), { code });
    s.runFrames(5);
    expect(ran(s, c.entry)).toEqual({ stored: 0x42, sp: c.sp });
    expect(s.machine.pc).toBe(c.entry + 9);
  };
}

describe("TEC-1 Run, Debug and Inject", () => {
  for (const c of CASES) {
    it(`Run under ${c.name} starts the program as the keys do, with SP ${c.sp.toString(16)}h`, checkRun(c));
  }

  it.skipIf(!hasJmon)("Run under JMON (the user's image, TEC1_JMON) starts the program as the keys do", checkRun(JMON_CASE));

  it("follows MON SELECT as it was at the last RESET, not as the switch is now", async () => {
    const s = await booted({ model: "tec1d", monitor: "mon1b2" });
    await s.machine.executeCustomCommand("monSelect:0");
    expect(s.machine.activeMonitorId).toBe("mon1b");
    await s.machine.hardReset();
    expect(s.machine.activeMonitorId).toBe("mon2");
  });

  it("writes MON-2's address as four nibbles, the display buffer's form", async () => {
    const s = await booted({ model: "tec1", monitor: "mon2" });
    s.machine.injectCodeToRun(await build(program(0x0a5c)));
    expect([0x08d8, 0x08d9, 0x08da, 0x08db].map((a) => s.peek(a))).toEqual([0x0, 0xa, 0x5, 0xc]);
  });

  it("refuses code in the ROM, in the monitor's RAM, or beyond the RAM, per monitor", async () => {
    const refuse = async (options: Tec1SessionOptions, org: string, message: RegExp) => {
      const s = await createTec1Session(options);
      const code = await build(`.model TEC1\n .org ${org}\n nop`);
      expect(() => s.machine.placeCode(code)).toThrow(message);
    };
    await refuse({ model: "tec1", monitor: "mon1" }, "$0100", /monitor ROM/);
    await refuse({ model: "tec1", monitor: "mon1" }, "$0FE0", /variables and stack/);
    await refuse({ model: "tec1", monitor: "mon1" }, "$1000", /outside/);
    await refuse({ model: "tec1", monitor: "mon2" }, "$0800", /variables and stack/);
    await refuse({ model: "tec1d", monitor: "mon1b2", monSelect: false }, "$0800", /variables and stack/);
    await refuse({ model: "tec1f", monitor: "scm18" }, "$1000", /monitor ROM/);
    await refuse({ model: "tec1f", monitor: "scm18" }, "$3D00", /variables and stack/);
  });

  it("takes code in the expansion RAM only when it is fitted", async () => {
    const code = await build(".model TEC1\n .org $1000\n nop");
    const without = await createTec1Session({ model: "tec1", monitor: "mon1" });
    expect(() => without.machine.placeCode(code)).toThrow(/outside/);
    const fitted = await createTec1Session({ model: "tec1", monitor: "mon1", expansionRam: true });
    expect(fitted.machine.placeCode(code).entry).toBe(0x1000);
    fitted.machine.injectCodeToRun(code);
    expect(fitted.peek(0x1000)).toBe(0x00);
  });

  it("warns about code just below MON-1's stack", () => {
    const placement = placeTec1Code({ monitor: "mon1" }, [{ startAddress: 0x0fc4, emittedCode: [0] }], 0x0fc4);
    expect(isTec1PlacementProblem(placement)).toBe(false);
    if (isTec1PlacementProblem(placement)) return;
    expect(describeTec1StackAreaUse(placement)).toMatch(/\$0FC4.*\$0FC0-\$0FCF/);
  });

  it("assembles code with no .org to 0800h, MON-1's first RAM address", async () => {
    const code = await build(".model TEC1\n nop");
    expect(code.segments[0].startAddress).toBe(0x0800);
  });

  it("refuses another machine's code", async () => {
    const s = await createTec1Session();
    await expect(s.machine.getCodeInjectionFlow("sp48")).rejects.toThrow(/cannot run/);
  });
});

