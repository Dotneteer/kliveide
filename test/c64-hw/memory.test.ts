import { describe, expect, it } from "vitest";

import { createTestRomSession } from "../harness/c64";

/*
 * The C64's memory (`dev/plans/commodore/C64.md` §3; C64_SYSTEM.md §2): the PLA's banking from the CPU
 * port, writes under ROM and I/O, colour RAM. Run on Klive's test ROM.
 */

const RAM = 0;
const BASIC = 1;
const KERNAL = 2;
const CHAR = 3;
const IO = 4;

/*
 * $E000: LDA $02; STA $01; LDA #$2F; STA $00; JMP $E008. $01 first, as the KERNAL does: the port's data
 * latch is 0 after reset, so making the bits outputs first would bank everything out. The same JMP is in
 * RAM at $E008, so the loop goes on when the KERNAL is banked out.
 */
const SET_PORT = [0xa5, 0x02, 0x85, 0x01, 0xa9, 0x2f, 0x85, 0x00, 0x4c, 0x08, 0xe0];

describe("The C64's banking (the PLA, no cartridge)", () => {
  // --- LORAM HIRAM CHAREN -> $A000, $D000, $E000 (C64_SYSTEM.md §2.2, modes 24-31)
  it.each([
    [7, BASIC, IO, KERNAL],
    [6, RAM, IO, KERNAL],
    [5, RAM, IO, RAM],
    [4, RAM, RAM, RAM],
    [3, BASIC, CHAR, KERNAL],
    [2, RAM, CHAR, KERNAL],
    [1, RAM, CHAR, RAM],
    [0, RAM, RAM, RAM]
  ])("port value %i maps the BASIC, I/O and KERNAL areas", (port, a000, d000, e000) => {
    const c64 = createTestRomSession(SET_PORT);
    c64.poke(0x02, port).poke(0xe008, [0x4c, 0x08, 0xe0]);
    c64.runTo(0xe008);
    const map = (page: number) => c64.x.c64GetReadMap(page);
    expect([map(0xa), map(0xb)]).toEqual([a000, a000]);
    expect(map(0xd)).toBe(d000);
    expect([map(0xe), map(0xf)]).toEqual([e000, e000]);
    for (const page of [0, 1, 4, 8, 9, 0xc]) expect(map(page)).toBe(RAM);
  });

  it("shows ROM and I/O to reads and writes RAM under ROM, not under I/O", () => {
    // --- LDA #$55; STA $A000; STA $E100; STA $D020; LDA #$FF; STA $D800; JMP *
    const c64 = createTestRomSession([
      0xa9, 0x55, 0x8d, 0x00, 0xa0, 0x8d, 0x00, 0xe1, 0x8d, 0x20, 0xd0, 0xa9, 0xff, 0x8d, 0x00, 0xd8, 0x4c, 0x10, 0xe0
    ]);
    const underIo = c64.ram[0xd020];
    c64.runTo(0xe010);
    expect(c64.ram[0xa000]).toBe(0x55);
    expect(c64.peek(0xa000)).toBe(0x94); // --- BASIC's first byte (its cold start vector, $E394)
    expect(c64.ram[0xe100]).toBe(0x55);
    expect(c64.peek(0xe100)).toBe(0); // --- the test ROM is zero there
    expect(c64.ram[0xd020]).toBe(underIo);
    expect(c64.peek(0xd020)).toBe(0xf5);
    // --- Colour RAM keeps the low nibble only
    expect(c64.colorRam[0]).toBe(0x0f);
  });

  it("reads the character ROM through $D000 with CHAREN low", () => {
    const c64 = createTestRomSession(SET_PORT);
    c64.poke(0x02, 0x33).poke(0xe008, [0x4c, 0x08, 0xe0]).runTo(0xe008);
    // --- The first character of the ROM is "@": $3C $66 $6E ...
    expect([c64.peek(0xd000), c64.peek(0xd001), c64.peek(0xd002)]).toEqual([0x3c, 0x66, 0x6e]);
  });
});

describe("The 6510's port on the C64 board", () => {
  /*
   * LDA #$FF; STA $01; STA $00; LDA #$00; STA $00; LDA $01; STA $02      (inputs after $FF; the latch is
   *                                                                       written first, so the ROM stays in)
   * LDA #$00; STA $01; LDA #$F8; STA $00; LDA #$00; STA $00; LDA $01; STA $03; JMP *
   *                                     (inputs after $00 on P3-P7; P0-P2 stay inputs, pulled up)
   */
  it("reads P5 low, P0-P2 and P4 high, and P3, P6, P7 as last driven (Lorenz's CPUPORT)", () => {
    const c64 = createTestRomSession([
      0xa9, 0xff, 0x85, 0x01, 0x85, 0x00, 0xa9, 0x00, 0x85, 0x00, 0xa5, 0x01, 0x85, 0x02,
      0xa9, 0x00, 0x85, 0x01, 0xa9, 0xf8, 0x85, 0x00, 0xa9, 0x00, 0x85, 0x00, 0xa5, 0x01, 0x85, 0x03, 0x4c, 0x20, 0xe0
    ]);
    c64.runTo(0xe020);
    expect(c64.ram[0x02].toString(16)).toBe("df");
    expect(c64.ram[0x03].toString(16)).toBe("17");
  });
});
