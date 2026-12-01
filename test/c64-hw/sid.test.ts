import { describe, expect, it } from "vitest";

import { createTestRomSession } from "../harness/c64";

/*
 * The SID's digital part (`src/emu/machines/commodore/common/wasm/sid.c`; C64.md §6.1, SID.md §1-§5): what the
 * CPU reads back. The VICE testprogs' SID/ folder covers it in the slow tier; these pin a few basics.
 */

describe("The SID's digital part", () => {
  it("steps ENV3 every 9 cycles in an attack at rate 0", () => {
    // --- AD = SR = 0, gate off; a wait; gate on ($E015); JMP *
    const c64 = createTestRomSession([
      0xa9, 0x00, 0x8d, 0x13, 0xd4, 0x8d, 0x14, 0xd4, 0x8d, 0x12, 0xd4, 0xa2, 0x00, 0xa0, 0x10, 0xca, 0xd0, 0xfd, 0x88, 0xd0, 0xfa,
      0xa9, 0x01, 0x8d, 0x12, 0xd4, 0x4c, 0x1a, 0xe0
    ]);
    c64.runTo(0xe015).step(2);
    const changes: number[] = [];
    let last = c64.peek(0xd41c);
    for (let cycle = 0; cycle < 60; cycle++) {
      c64.runCycles(1);
      const env = c64.peek(0xd41c);
      if (env !== last) changes.push(cycle);
      last = env;
    }
    expect(changes.slice(1).map((c, i) => c - changes[i])).toEqual([9, 9, 9, 9, 9, 9]);
  });

  it("reads $FF from OSC3 for a ring-modulated triangle at frequency 0 (the testprogs' SID/ringmod)", () => {
    // --- Voice 3: TEST then triangle + RING ($14); LDA $D41B; STA $02; JMP *
    const c64 = createTestRomSession([0xa9, 0x08, 0x8d, 0x12, 0xd4, 0xa9, 0x14, 0x8d, 0x12, 0xd4, 0xad, 0x1b, 0xd4, 0x85, 0x02, 0x4c, 0x0f, 0xe0]);
    c64.runTo(0xe00f);
    expect(c64.ram[0x02]).toBe(0xff);
  });

  it("returns the last value written from a write-only register, until the bus fades", () => {
    // --- LDA #$5A; STA $D400; LDA $D401; STA $02; JMP *
    const c64 = createTestRomSession([0xa9, 0x5a, 0x8d, 0x00, 0xd4, 0xad, 0x01, 0xd4, 0x85, 0x02, 0x4c, 0x0a, 0xe0]);
    c64.runTo(0xe00a);
    expect(c64.ram[0x02]).toBe(0x5a);
    c64.runCycles(0x2000); // --- the 6581's bus holds about $1D00 cycles
    expect(c64.peek(0xd401)).toBe(0);
  });
});
