import { describe, expect, it } from "vitest";

import { createTestRomSession, createVic20Session, program, stores, VIC20_KEYS } from "../harness/vic20";

/* The keyboard matrix on VIA2 (`dev/plans/commodore/VIC20.md` step 9c, VIC20 §4.1): port B drives, port A reads */

/** The PETSCII codes of the keys that are not their own character */
const PETSCII: Record<string, number> = {
  POUND: 0x5c, DEL: 0x14, LEFT_ARROW: 0x5f, RETURN: 0x0d, RIGHT: 0x1d, STOP: 0x03, DOWN: 0x11, F1: 0x85, F3: 0x86,
  F5: 0x87, F7: 0x88, UP_ARROW: 0x5e, HOME: 0x13
};
/** The modifiers' bits in $028D */
const MODIFIERS: Record<string, number> = { LSHIFT: 1, RSHIFT: 1, CBM: 2, CTRL: 4 };

describe("The VIC-20's keyboard", () => {
  it("every key gives the KERNAL its code", () => {
    const vic = createVic20Session().bootToBasic();
    // --- CLI and JMP * in the tape buffer: the jiffy IRQ scans the keys, and BASIC takes none out of the buffer
    vic.poke(0x033c, [0x58, 0x4c, 0x3d, 0x03]);
    while (!vic.x.vic20GetCpuAtFetch(0)) vic.step();
    vic.jump(0x033c);
    for (const [name, key] of Object.entries(VIC20_KEYS)) {
      vic.poke(0xc6, 0).keyDown(key).runFrames(3);
      if (MODIFIERS[name]) {
        expect(vic.peek(0x028d), name).toBe(MODIFIERS[name]);
      } else {
        expect(vic.peek(0xc6), name).toBe(1);
        expect(vic.peek(0x0277), name).toBe(PETSCII[name] ?? name.charCodeAt(0));
      }
      vic.keyUp(key).runFrames(3);
    }
  });

  /** VIA2 with port B as outputs driving `drive` */
  const matrix = (drive: number) => createTestRomSession(program(...stores([0x9122, 0xff], [0x9120, drive]))).runFrames(1);

  it("a pressed key pulls its port A line low while its port B line is low", () => {
    const { pb, pa } = VIC20_KEYS.G;
    const vic = matrix(~(1 << pb) & 0xff);
    expect(vic.peek(0x9121)).toBe(0xff);
    vic.keyDown(VIC20_KEYS.G);
    expect(vic.peek(0x9121)).toBe(~(1 << pa) & 0xff);
    vic.keyUp(VIC20_KEYS.G);
    expect(vic.peek(0x9121)).toBe(0xff);
    const other = matrix(~(1 << ((pb + 1) & 7)) & 0xff).keyDown(VIC20_KEYS.G);
    expect(other.peek(0x9121)).toBe(0xff);
  });

  it("three keys at a rectangle's corners read as four", () => {
    // --- (0,0), (0,1) and (1,0) held: driving PB1 low reaches PA0, through it PB0, and so PA1
    const vic = matrix(0xfd).keyDown({ pb: 0, pa: 0 }, { pb: 0, pa: 1 }, { pb: 1, pa: 0 });
    expect(vic.peek(0x9121)).toBe(0xfc);
    vic.x.vic20ReleaseAllKeys();
    expect(vic.peek(0x9121)).toBe(0xff);
  });
});
