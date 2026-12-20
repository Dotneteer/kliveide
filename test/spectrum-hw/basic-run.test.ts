import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { playInjectionFlow } from "@common/headless/frameRunner";
import { injectionFlowFor } from "@emu/machines/zxSpectrum/basicProgramFlow";
import { basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { MI_SPECTRUM_128, MI_SPECTRUM_48, MI_ZX81 } from "@common/machines/constants";
import { createSp48Session } from "../harness/sp48";
import { buildForTest } from "../sinclair-basic/sinclairBasicSupport";

/*
 * Run and Inject of a Sinclair BASIC listing on the 48K (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D2,
 * D6, §6): the listing built with the ROM's check, the program put at PROG by the machine's own flow,
 * RUN typed by its keys; the screen shows what the program printed.
 */

const PROGRAM = [
  '10 PRINT "HELLO"',
  "20 FOR i=1 TO 3: PRINT i: NEXT i",
  "30 DEF FN s(x)=x*x: PRINT FN s(0.5)"
].join("\n");

async function start(source: string, operation: "run" | "inject") {
  const output = await buildForTest(source);
  const plan = basicProgramToInject(MI_SPECTRUM_48, output, operation);
  if ("error" in plan) throw new Error(plan.error);
  const s = await createSp48Session();
  const code: CodeToInject = plan.code;
  playInjectionFlow(s.machine, injectionFlowFor(await s.machine.getCodeInjectionFlow(code.model), code), { code });
  s.runFrames(100);
  return { s, output };
}

const screen = (s: { screenLine(row: number): string }, rows: number) => Array.from({ length: rows }, (_, r) => s.screenLine(r));

describe("Sinclair BASIC: Run and Inject on the 48K", () => {
  it("Run puts the program in and RUNs it", async () => {
    const { s } = await start(PROGRAM, "run");
    expect(screen(s, 5)).toEqual(["HELLO", "1", "2", "3", "0.25"]);
    expect(s.screenLine(23)).toBe("0 OK, 30:2");
  });

  it("Run starts from the autostart line", async () => {
    const { s } = await start(`#!autostart 20\n${PROGRAM}`, "run");
    expect(screen(s, 4)).toEqual(["1", "2", "3", "0.25"]);
  });

  it("Inject leaves the program at the editor, where LIST shows it", async () => {
    const { s, output } = await start(PROGRAM, "inject");
    const prog = s.peekWord(0x5c53);
    expect(Array.from({ length: output.basicProgram.bytes.length }, (_, i) => s.peek(prog + i))).toEqual(output.basicProgram.bytes);
    expect(s.peekWord(0x5c4b)).toBe(prog + output.basicProgram.bytes.length);
    // --- Nothing ran: the copyright line is still there
    expect(s.screenLine(23)).toContain("1982 Sinclair Research Ltd");
    // --- LIST (K in K mode), ENTER
    s.typeKeys([["K"], ["Enter"]]).runFrames(50);
    // --- LIST puts the numbers right-aligned in four places
    expect(s.screenLine(0)).toBe('  10 PRINT "HELLO"');
    // --- 34 characters: the line goes on in the next row
    expect(s.screenLine(1)).toBe("  20 FOR i=1 TO 3: PRINT i: NEXT");
    expect(s.screenLine(2)).toBe(" i");
  });

  it("refuses Debug, a 128 BASIC listing on the 48K, and another machine", async () => {
    const output = await buildForTest(PROGRAM);
    expect(basicProgramToInject(MI_SPECTRUM_48, output, "debug")).toEqual({ error: expect.stringContaining("cannot be debugged") });
    expect(basicProgramToInject(MI_ZX81, output, "run")).toEqual({ error: expect.stringContaining("ZX Spectrum 48K, 128K") });
    const play = await buildForTest('#!model 128\n10 PLAY "c"');
    expect(basicProgramToInject(MI_SPECTRUM_48, play, "run")).toEqual({ error: expect.stringContaining("128 BASIC") });
    expect(basicProgramToInject(MI_SPECTRUM_128, play, "run")).toMatchObject({ code: { model: MI_SPECTRUM_128 } });
    // --- A listing built for 48 BASIC (the 48K's default) runs in 48 BASIC on the 128K, one built there in 128 BASIC
    expect(basicProgramToInject(MI_SPECTRUM_128, output, "run")).toMatchObject({ code: { model: "sp48" } });
    const built128 = await buildForTest(PROGRAM, 128);
    expect(basicProgramToInject(MI_SPECTRUM_128, built128, "run")).toMatchObject({ code: { model: MI_SPECTRUM_128 } });
  });
});
