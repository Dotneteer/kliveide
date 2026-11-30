import { describe, expect, it } from "vitest";

import { createTestRomSession, VIC2_CHIPS } from "../harness/c64/session";

/*
 * The glue logic between CIA2's PA0-PA1 and the VIC's bank (the core README; VICE `c64gluelogic.c`, read for
 * facts only, D1). The breadbin's discrete logic follows the port at once; the C64C's custom IC switches
 * between banks 1 and 2 through bank 3 for a cycle, and a DDR write that lowers the bank lands a cycle late.
 */

/*
 * LDA #$97; STA $DD00; LDA #$3F; STA $DD02   (bank 0, PA0-PA5 outputs)
 * LDA #$96; STA $DD00                        (bank 1)            -> $E00F
 * LDA #$95; STA $DD00                        (bank 2)            -> $E014
 * LDA #$3D; STA $DD02                        (PA1 an input: PA = %11, bank 0) -> $E019
 * JMP *
 */
const PROGRAM = [
  0xa9, 0x97, 0x8d, 0x00, 0xdd, 0xa9, 0x3f, 0x8d, 0x02, 0xdd, 0xa9, 0x96, 0x8d, 0x00, 0xdd, 0xa9, 0x95, 0x8d, 0x00,
  0xdd, 0xa9, 0x3d, 0x8d, 0x02, 0xdd, 0x4c, 0x19, 0xe0
];

/** The VIC's bank after each of the next `cycles` cycles */
function banks(chip: number, stop: number, cycles: number): number[] {
  const c64 = createTestRomSession(PROGRAM, { chip });
  c64.runTo(stop);
  const seen = [c64.x.c64GetVicBank()];
  for (let i = 0; i < cycles; i++) {
    c64.runCycles(1);
    seen.push(c64.x.c64GetVicBank());
  }
  return seen;
}

describe("the glue logic", () => {
  it("discrete (6569): every switch lands at once", () => {
    expect(banks(VIC2_CHIPS["6569"], 0xe00f, 1)).toEqual([1, 1]);
    expect(banks(VIC2_CHIPS["6569"], 0xe014, 1)).toEqual([2, 2]);
    expect(banks(VIC2_CHIPS["6569"], 0xe019, 1)).toEqual([0, 0]);
  });

  it("custom IC (8565): 1 -> 2 passes through bank 3 for a cycle", () => {
    expect(banks(VIC2_CHIPS["8565"], 0xe00f, 1)).toEqual([1, 1]);
    expect(banks(VIC2_CHIPS["8565"], 0xe014, 2)).toEqual([3, 2, 2]);
  });

  it("custom IC (8565): a DDR write that lowers the bank lands a cycle late", () => {
    expect(banks(VIC2_CHIPS["8565"], 0xe019, 2)).toEqual([2, 0, 0]);
  });

  it("c64SetGlueLogic overrides the chip's default", () => {
    const c64 = createTestRomSession(PROGRAM, { chip: VIC2_CHIPS["8565"] });
    c64.x.c64SetGlueLogic(0);
    c64.runTo(0xe014);
    expect(c64.x.c64GetVicBank()).toBe(2);
  });
});
