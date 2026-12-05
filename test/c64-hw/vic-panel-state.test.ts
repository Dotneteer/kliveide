import { describe, expect, it } from "vitest";

import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The VIC-II panel's state (`dev/plans/commodore/IDE_INTEGRATION.md` step 7i, `C64DebugState.ts`): the mode,
 * the bank and pointers at READY, the sprites and interrupts a program sets up, and reads without side effects
 * (the collision latches stay set however often the panel reads them).
 */

/** Places `program` at $C000, followed by JMP *, and runs frames until the CPU loops there */
function run(m: C64WasmV2Machine, program: number[], frames = 2): void {
  const end = 0xc000 + program.length;
  [...program, 0x4c, end & 0xff, end >> 8].forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
  m.pc = 0xc000;
  for (let i = 0; i < frames; i++) m.executeMachineFrame();
  expect(m.pc).toBe(end);
}

describe("C64 VIC-II panel state", () => {
  it("shows the power-on text screen at READY", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const s = m.getC64VicState();
    expect(s.chipName).toBe("6569");
    expect([s.cyclesPerLine, s.linesPerFrame]).toEqual([63, 312]);
    expect(s.modeId).toBe("standardText");
    expect([s.den, s.rsel, s.csel, s.yscroll, s.xscroll]).toEqual([true, true, true, 3, 0]);
    expect([s.bank, s.screenAddress, s.charAddress, s.charRom]).toEqual([0, 0x0400, 0x1000, true]);
    // --- The KERNAL's light blue on blue
    expect([s.border, s.backgrounds[0]]).toEqual([14, 6]);
    expect(s.sprites.every((sprite) => !sprite.enabled && !sprite.dma)).toBe(true);
    expect(s.irqMask).toBe(0);
    expect(s.cycle).toBeGreaterThanOrEqual(1);
    expect(s.cycle).toBeLessThanOrEqual(63);
    expect(s.line).toBeLessThan(312);
    expect(s.paletteRgb).toHaveLength(16);
    // --- The register image is what a read returns: RASTER in $D012
    expect(s.registers[0x12]).toBe(s.line & 0xff);
  });

  it("shows the sprites and interrupts a program sets up, and leaves the collision latches set", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    run(m, [
      0x78, // SEI
      0xa9, 0xff, 0xa2, 0x3e, 0x9d, 0x40, 0x03, 0xca, 0x10, 0xfa, // fill $0340-$037E with $FF
      0xa9, 0x0d, 0x8d, 0xf8, 0x07, 0x8d, 0xf9, 0x07, // sprite pointers 0 and 1: $0D (data at $0340)
      0xa9, 0x64, 0x8d, 0x00, 0xd0, 0x8d, 0x01, 0xd0, // sprite 0 at (100, 100)
      0xa9, 0x6a, 0x8d, 0x02, 0xd0, 0x8d, 0x03, 0xd0, // sprite 1 at (106, 106): they overlap
      0xa9, 0x03, 0x8d, 0x15, 0xd0, // enable sprites 0 and 1
      0xa9, 0x01, 0x8d, 0x1c, 0xd0, // sprite 0 multicolour
      0xa9, 0x02, 0x8d, 0x17, 0xd0, // sprite 1 Y-expanded
      0xa9, 0x07, 0x8d, 0x27, 0xd0, // sprite 0's colour: yellow
      0xa9, 0x80, 0x8d, 0x12, 0xd0 // the raster compare's low byte: $80
    ]);
    const s = m.getC64VicState();
    const [s0, s1] = s.sprites;
    expect([s0.x, s0.y, s0.enabled, s0.multicolour, s0.expandY, s0.colour]).toEqual([100, 100, true, true, false, 7]);
    expect([s1.x, s1.y, s1.enabled, s1.multicolour, s1.expandY]).toEqual([106, 106, true, false, true]);
    expect([s0.pointer, s0.dataAddress, s1.pointer]).toEqual([0x0d, 0x0340, 0x0d]);
    expect(s.sprites.slice(2).every((sprite) => !sprite.enabled)).toBe(true);
    // --- The KERNAL left bit 7 of $D011 set ($9B): line $180
    expect(s.rasterCompare).toBe(0x180);
    // --- RST (from the KERNAL's compare, line 311) and MMC latched; nothing enabled, so /IRQ stays high
    expect(s.irqLatch & 0x05).toBe(0x05);
    expect(s.irq).toBe(false);
    // --- The panel reads $D01E without clearing it: every read finds the same latch
    expect(s.spriteCollisions & 0x03).toBe(0x03);
    expect(m.getC64VicState().spriteCollisions).toBe(s.spriteCollisions);
    expect(m.getC64VicState().spriteCollisions).toBe(s.spriteCollisions);
  });
});
