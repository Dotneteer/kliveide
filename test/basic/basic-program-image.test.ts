import { describe, expect, it } from "vitest";

import {
  BASIC_SYSVARS,
  BasicProgramTooLargeError,
  basicProgramImage,
  installBasicProgram
} from "@common/basic/basicProgramImage";
import { PRINT_42 } from "../diskfs/fixtures";

/*
 * A program where LOAD puts one (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D2, §4.1.1). On the real
 * cores it runs through the Interface 1 tests' `installProgram`, which uses it.
 */

describe("BASIC program image", () => {
  it("puts the program at PROG and ends the variables and the edit line after it", () => {
    const image = basicProgramImage(PRINT_42, 23755);
    expect(image.address).toBe(23755);
    expect(Array.from(image.bytes)).toEqual([...PRINT_42, 0x80, 0x0d, 0x80]);
    const vars = 23755 + PRINT_42.length;
    expect(image.words).toEqual([
      { address: BASIC_SYSVARS.VARS, value: vars },
      { address: BASIC_SYSVARS.E_LINE, value: vars + 1 },
      { address: BASIC_SYSVARS.K_CUR, value: vars + 1 },
      { address: BASIC_SYSVARS.WORKSP, value: vars + 3 },
      { address: BASIC_SYSVARS.STKBOT, value: vars + 3 },
      { address: BASIC_SYSVARS.STKEND, value: vars + 3 }
    ]);
  });

  it("refuses a program that does not fit below RAMTOP", () => {
    expect(() => basicProgramImage(new Uint8Array(0x8000), 23755, 0x7fff)).toThrow(BasicProgramTooLargeError);
    expect(() => basicProgramImage(new Uint8Array(1000), 23755, 0x7fff)).not.toThrow();
  });

  it("reads PROG and RAMTOP from the machine and writes the words little-endian", () => {
    const memory = new Uint8Array(0x10000);
    memory.set([0xcb, 0x5c], BASIC_SYSVARS.PROG);
    memory.set([0x57, 0xff], BASIC_SYSVARS.RAMTOP);
    installBasicProgram(
      {
        peekWord: (a) => memory[a] | (memory[a + 1] << 8),
        poke: (a, bytes) => memory.set(typeof bytes === "number" ? [bytes] : Array.from(bytes), a)
      },
      PRINT_42
    );
    expect(Array.from(memory.subarray(23755, 23755 + PRINT_42.length))).toEqual(Array.from(PRINT_42));
    const vars = 23755 + PRINT_42.length;
    expect(memory[BASIC_SYSVARS.VARS] | (memory[BASIC_SYSVARS.VARS + 1] << 8)).toBe(vars);
    expect(memory[vars]).toBe(0x80);
  });
});
