import { describe, expect, it } from "vitest";

import { createC64Session, createTestRomSession, program, storeRoutine, stores, type C64Session } from "../harness/c64";

/*
 * The VIC-II's skeleton (`dev/plans/commodore/C64.md` §4, Phase 3): the PAL frame, the raster interrupt,
 * badlines stealing the CPU's cycles, the display window. Run on Klive's test ROM.
 */

const irqLine = (c64: C64Session) => c64.x.c64GetCpuIrqLine();

/*
 * LDA #line; STA $D012; LDA #$1B; STA $D011; LDA #$0F; STA $D019; LDA #$01; STA $D01A; JMP *
 * The interrupt stays masked (I is set after reset): the test watches the CPU's /IRQ input.
 */
function rasterIrqProgram(line: number): number[] {
  return [0xa9, line, 0x8d, 0x12, 0xd0, 0xa9, 0x1b, 0x8d, 0x11, 0xd0, 0xa9, 0x0f, 0x8d, 0x19, 0xd0, 0xa9, 0x01, 0x8d, 0x1a, 0xd0, 0x4c, 0x14, 0xe0];
}

/** Runs single cycles until the CPU's /IRQ input is asserted; returns the raster position after that cycle */
function cycleOfIrq(c64: C64Session): { line: number; cycle: number } {
  for (let i = 0; i < 30_000; i++) {
    c64.runCycles(1);
    if (irqLine(c64)) return c64.raster;
  }
  throw new Error("no interrupt");
}

describe("The VIC-II (PAL 6569)", () => {
  it("has 312 lines of 63 cycles", () => {
    const c64 = createC64Session();
    expect(c64.x.c64GetFrameCycles()).toBe(19_656);
    const start = c64.cycles;
    c64.runFrames(1);
    const first = c64.cycles - start;
    c64.runFrames(1);
    expect(c64.cycles - start - first).toBe(19_656);
    expect(c64.frame().width).toBe(504);
    expect(c64.frame().height).toBe(312);
  });

  it("raises the raster interrupt in cycle 1 of the compare line", () => {
    const c64 = createTestRomSession(rasterIrqProgram(100));
    c64.runTo(0xe014);
    expect(irqLine(c64)).toBe(0);
    // --- The cycle that set the latch was cycle 1; the counter has moved on to cycle 2
    expect(cycleOfIrq(c64)).toEqual({ line: 100, cycle: 2 });
    expect(c64.peek(0xd019)).toBe(0xf1);
    expect(c64.peek(0xd012)).toBe(100);
  });

  it("raises the line 0 interrupt one cycle late, in cycle 2 (VIC-II §5.1)", () => {
    const c64 = createTestRomSession(rasterIrqProgram(0));
    c64.runTo(0xe014);
    expect(cycleOfIrq(c64)).toEqual({ line: 0, cycle: 3 });
  });

  /*
   * LDA #den; STA $D011; loop: INX; BNE loop; INY; JMP loop - five cycles an iteration while X counts,
   * so the iterations of one frame show the cycles the CPU got
   */
  function iterationsPerFrame(d011: number): number {
    const c64 = createTestRomSession([0xa9, d011, 0x8d, 0x11, 0xd0, 0xe8, 0xd0, 0xfd, 0xc8, 0x4c, 0x05, 0xe0]);
    c64.runFrames(2);
    const count = () => c64.registers.y * 256 + c64.registers.x;
    const before = count();
    c64.runFrames(1);
    return (count() - before + 0x10000) % 0x10000;
  }

  it("takes 40-43 cycles from the CPU in each of the 25 badlines (VIC-II §2.7)", () => {
    const withoutDisplay = iterationsPerFrame(0x0b); // --- DEN = 0: no badlines
    const withDisplay = iterationsPerFrame(0x1b);
    const stolen = (withoutDisplay - withDisplay) * 5;
    expect(stolen).toBeGreaterThanOrEqual(25 * 40 - 10);
    expect(stolen).toBeLessThanOrEqual(25 * 43 + 10);
  });

  it("draws the border, the display window and the text of the READY screen", () => {
    // --- One more frame: READY. reached the screen RAM after the raster had passed it
    const c64 = createC64Session().bootToBasic().runFrames(1);
    const { width, pixels } = c64.frame();
    const at = (x: number, y: number) => pixels[y * width + x];
    // --- Frame-buffer column of X: cycle 1 outputs X $18C-$193 (12 pixels behind its X); X wraps at $1F8
    const column = (x: number) => (x >= 0x18c ? x - 0x18c : x + (0x1f8 - 0x18c));
    expect(at(column(0), 100)).toBe(14); // --- the left border: light blue
    expect(at(column(23), 100)).toBe(14);
    expect(at(column(24), 100)).toBe(6); // --- the window: blue background
    expect(at(column(343), 100)).toBe(6);
    expect(at(column(344), 100)).toBe(14);
    expect(at(column(100), 50)).toBe(14); // --- the top border ends at line 51
    expect(at(column(100), 51)).toBe(6);
    expect(at(column(100), 250)).toBe(6);
    expect(at(column(100), 251)).toBe(14);
    // --- "READY." is on text row 5, lines 91-98: its first letter's pixels are light blue
    const row = [...Array(8)].map((_, x) => at(column(24 + x), 51 + 5 * 8 + 1));
    expect(row).toContain(14);
    expect(row).toContain(6);
  });
});

describe("The vertical border (VIC-II §3.5)", () => {
  /*
   * DEN is cleared (STA $D011 with $0B) in the given cycle of the given line. The top comparison is made in
   * cycle 1 of line 51 as well as in cycle 63, so DEN cleared after cycle 1 of line 51 still opens the
   * border, which then stays open (no DEN for the next frame's top): the testprogs' denrsel-1/2
   */
  function clearDenIn(line: number, cycle: number): number {
    const c64 = createTestRomSession(program(...stores([0xd020, 14], [0xd021, 6], [0xd011, 0x1b]), 0xa9, 0x0b), {
      extra: [storeRoutine([0x8d, 0x11, 0xd0])] // --- STA $D011
    });
    c64.runFrames(1);
    c64.storeIn(line, cycle);
    c64.runFrames(1);
    const { width, pixels } = c64.frame();
    return pixels[100 * width + (0x1f8 - 0x18c) + 100];
  }

  it("stays closed when DEN is cleared before line 51", () => {
    expect(clearDenIn(50, 40)).toBe(14);
  });

  it("opens when DEN is cleared after cycle 1 of line 51", () => {
    expect(clearDenIn(51, 8)).not.toBe(14);
  });
  /*
   * RSEL is cleared for four cycles of line 247 (STA $D011 with $13, then STX $D011 with $1B) from the given
   * cycle (storeIn's numbering). From cycle 17 it is seen at the left edge (X 24) and closes the border in line
   * 247 itself; from cycle 18 the left edge has passed, but the bottom comparison is made in every cycle: the
   * border closes from line 248, and line 247 keeps its graphics (the testprogs' vborder2-35/36)
   */
  function narrowRselIn(cycle: number): [number, number] {
    const c64 = createTestRomSession(program(...stores([0xd020, 14], [0xd021, 6], [0xd011, 0x1b]), 0xa9, 0x13, 0xa2, 0x1b), {
      extra: [storeRoutine([0x8d, 0x11, 0xd0, 0x8e, 0x11, 0xd0])] // --- STA $D011; STX $D011
    });
    c64.runFrames(1);
    c64.storeIn(247, cycle);
    while (c64.raster.line !== 260) c64.runCycles(1);
    const { width, pixels } = c64.frame();
    const x = 0x1f8 - 0x18c + 100;
    return [pixels[247 * width + x], pixels[248 * width + x]];
  }

  it("closes at the left edge of line 247 when RSEL is cleared before it", () => {
    expect(narrowRselIn(17)).toEqual([14, 14]);
  });

  it("closes from line 248 when RSEL is cleared in line 247 after the left edge", () => {
    const [line247, line248] = narrowRselIn(18);
    expect(line247).not.toBe(14);
    expect(line248).toBe(14);
  });
});
