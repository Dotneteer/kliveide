import { describe, expect, it } from "vitest";

import { kernalTap, readTap, tapPulses, type TapImage } from "@emu/machines/commodore/TapFile";

import { createC64Session } from "../harness/c64";
import { BASIC, load, screen } from "./tape-helpers";

/*
 * The C64's Datasette playing on the real core (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16;
 * `cbm-tape.c`): an exported TAP loads through the real KERNAL with LOAD; the sense line, the motor and the counter.
 * Recording is `tape-save.test.ts`.
 */

describe("C64 Datasette", () => {
  it("LOAD with an empty deck asks for PLAY: the sense line is high", () => {
    const c64 = createC64Session().bootToBasic();
    c64.typeText("LOAD\n");
    c64.runFrames(60);
    expect(screen(c64)).toContain("PRESS PLAY ON TAPE");
    expect(c64.tape.mode).toBe(0);
  });

  it("an exported TAP of a BASIC program loads through the KERNAL and runs; the motor, the counter, rewind", () => {
    const c64 = createC64Session().bootToBasic();
    const tap = kernalTap(Uint8Array.from(BASIC), "hello");
    c64.insertTap(tap);
    expect(c64.tape.mode).toBe(1);
    expect(c64.tape.motor).toBe(false);
    load(c64);
    // --- The KERNAL stops the motor once the data's repeat is read: the counter stands near the tape's end
    expect(c64.tape.motor).toBe(false);
    const image = readTap(tap) as TapImage;
    const length = tapPulses(image.data, 1).reduce((sum, cycles) => sum + cycles, 0);
    expect(c64.tape.cycles).toBeGreaterThan(length * 0.95);
    const text = screen(c64);
    expect(text).toContain("FOUND HELLO");
    expect(text).not.toContain("ERROR");
    expect(Array.from(c64.ram.subarray(0x0801, 0x0801 + BASIC.length - 2))).toEqual(BASIC.slice(2));
    expect(c64.peekWord(0x2d)).toBe(0x0801 + BASIC.length - 2);
    c64.typeText("RUN\n");
    c64.runUntil(() => /^HI/m.test(screen(c64)), { maxFrames: 100 }, "HI");
    c64.x.c64TapeRewind();
    expect(c64.tape.cycles).toBe(0);
    c64.ejectTape();
    expect(c64.tape.mode).toBe(0);
  });

  it("an exported TAP of machine code loads to its own address and starts with SYS", () => {
    // --- LDA #7 / STA $C000 / RTS at $C100
    const prg = Uint8Array.from([0x00, 0xc1, 0xa9, 0x07, 0x8d, 0x00, 0xc0, 0x60]);
    const c64 = createC64Session().bootToBasic();
    c64.insertTap(kernalTap(prg, "CODE"));
    load(c64);
    expect(screen(c64)).toContain("FOUND CODE");
    expect(Array.from(c64.ram.subarray(0xc100, 0xc106))).toEqual(Array.from(prg.subarray(2)));
    c64.typeText("SYS49408\n");
    c64.runUntil(() => c64.peek(0xc000) === 7, { maxFrames: 100 }, "the program's write");
  });
});
