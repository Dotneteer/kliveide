import { describe, expect, it } from "vitest";

import { createTestRomSession, program, stores, type C64Session } from "../harness/c64";

/*
 * The VIC-II's sprites (`dev/plans/commodore/C64.md` §4, Phase 4a; VIC-II §4): DMA and display, the 21
 * lines, X and Y expansion, multicolour, priority, both collisions and their interrupts, the cycles the
 * sprite DMA steals, crunching. Run on Klive's test ROM, PAL 6569.
 *
 * The VIC sees bank 0: the screen at $0400 ($D018 = $14, so the character ROM is at $1000), the sprite
 * pointers at $07F8, sprite data at $0340 (pointer 13).
 */

const POINTER = 13;
const DATA = POINTER * 64;
const BORDER = 14;
const BACKGROUND = 6;
const WHITE = 1;

type SpriteSetup = {
  x?: number;
  y?: number;
  d011?: number;
  extra?: [number, number][];
  data?: number[];
  screen?: number;
  /** $D015 */
  enable?: number;
};

/** One sprite (0) at (x, y), solid unless `data` says otherwise, plus `extra` register stores */
function spriteSession({ x = 100, y = 100, d011 = 0x1b, extra = [], data, screen = 0x20, enable = 0x01 }: SpriteSetup = {}): C64Session {
  const c64 = createTestRomSession(
    program(
      ...stores(
        [0xd011, d011],
        [0xd018, 0x14],
        [0xd020, BORDER],
        [0xd021, BACKGROUND],
        [0xd000, x & 0xff],
        [0xd010, x >> 8],
        [0xd001, y],
        [0xd027, WHITE],
        ...extra,
        [0xd015, enable]
      ),
      0xa2,
      0x00 // --- LDX #0: the crunch test's STX stores zero
    )
  );
  c64.poke(0x0400, new Array(1000).fill(screen));
  c64.poke(0x07f8, new Array(8).fill(POINTER));
  c64.poke(DATA, data ?? new Array(63).fill(0xff));
  return c64;
}

/** The lines on which sprite pixels of `colour` show at X */
function linesShowing(c64: C64Session, x: number, colour: number): number[] {
  const frame = c64.frame();
  const lines: number[] = [];
  for (let line = 0; line < 312; line++) if (c64.pixelAt(x, line, frame) === colour) lines.push(line);
  return lines;
}

const range = (from: number, to: number) => [...Array(to - from + 1)].map((_, i) => from + i);

describe("The VIC-II's sprites (PAL 6569)", () => {
  it("shows a sprite 24 pixels wide from the line after its Y, for 21 lines", () => {
    const c64 = spriteSession().runFrames(2);
    expect(linesShowing(c64, 110, WHITE)).toEqual(range(101, 121));
    const frame = c64.frame();
    expect(c64.pixelAt(99, 110, frame)).toBe(BACKGROUND);
    expect(c64.pixelAt(100, 110, frame)).toBe(WHITE);
    expect(c64.pixelAt(123, 110, frame)).toBe(WHITE);
    expect(c64.pixelAt(124, 110, frame)).toBe(BACKGROUND);
    // --- DMA ended with MCBASE at 63 (rule 8)
    expect(c64.sprite(0)).toMatchObject({ dma: false, display: false, mcbase: 63 });
  });

  /*
   * Sprites 0 and 1 on top of each other at X; the border hides them right of 344, but their collision is
   * still detected there (VIC-II §4.3), so the latch says in which line they first showed
   */
  function firstCollisionLine(x: number): number {
    const c64 = spriteSession({ x, extra: [[0xd002, x & 0xff], [0xd003, 100], [0xd010, x >> 8 ? 0x03 : 0]], enable: 0x03 });
    c64.poke(0x07f9, POINTER);
    // --- The first frame: the setup is done in line 0, and nothing has collided yet
    while (c64.raster.line !== 99) c64.runCycles(1);
    expect(c64.peek(0xd01e)).toBe(0); // --- (peek does not clear the latch)
    for (let i = 0; i < 10 * 63; i++) {
      c64.runCycles(1);
      if (c64.peek(0xd01e) !== 0) return c64.raster.line;
    }
    throw new Error("no collision");
  }

  /*
   * Bauer puts the threshold at X $164 (sprite 0's p-access); here it follows the s-accesses of sprites 0
   * and 1 (cycles 58-61), so X $190 is right of it. The exact threshold depends on the pixel delays of
   * slice 4b (VIC-II §3.7).
   */
  it("shows a sprite fetched left of its X already in its Y line (VIC-II §4.1)", () => {
    expect(firstCollisionLine(0x130)).toBe(101);
    expect(firstCollisionLine(0x190)).toBe(100);
  });

  it("doubles the width and the height with MxXE and MxYE", () => {
    const c64 = spriteSession({ extra: [[0xd01d, 0x01], [0xd017, 0x01]] }).runFrames(2);
    expect(linesShowing(c64, 110, WHITE)).toEqual(range(101, 142));
    const frame = c64.frame();
    expect(c64.pixelAt(147, 120, frame)).toBe(WHITE);
    expect(c64.pixelAt(148, 120, frame)).toBe(BACKGROUND);
  });

  it("draws multicolour pairs from MM0, the sprite colour and MM1", () => {
    // --- %01 10 11 00: MM0, sprite colour, MM1, transparent; each pair is two pixels wide
    const c64 = spriteSession({ extra: [[0xd01c, 0x01], [0xd025, 2], [0xd026, 5]], data: new Array(63).fill(0x6c) }).runFrames(2);
    const frame = c64.frame();
    const row = range(100, 109).map(x => c64.pixelAt(x, 110, frame));
    expect(row).toEqual([2, 2, WHITE, WHITE, 5, 5, BACKGROUND, BACKGROUND, 2, 2]);
  });

  it("gives sprite 0 priority over sprite 1 and latches the sprite-sprite collision", () => {
    const both = createTestRomSession(
      program(
        ...stores(
          [0xd011, 0x1b],
          [0xd018, 0x14],
          [0xd021, BACKGROUND],
          [0xd000, 100],
          [0xd001, 100],
          [0xd002, 110],
          [0xd003, 100],
          [0xd027, WHITE],
          [0xd028, 7],
          [0xd01a, 0x04],
          [0xd015, 0x03]
        )
      )
    );
    both.poke(0x0400, new Array(1000).fill(0x20));
    both.poke(0x07f8, [POINTER, POINTER]);
    both.poke(DATA, new Array(63).fill(0xff));
    both.runFrames(2);
    const frame = both.frame();
    expect(both.pixelAt(105, 110, frame)).toBe(WHITE);
    expect(both.pixelAt(115, 110, frame)).toBe(WHITE); // --- the overlap: sprite 0 in front
    expect(both.pixelAt(130, 110, frame)).toBe(7);
    expect(both.peek(0xd019) & 0x04).toBe(0x04);
    expect(both.x.c64GetCpuIrqLine()).toBe(1);
    expect(both.peek(0xd01e)).toBe(0x03);
    expect(both.peek(0xd01f)).toBe(0x00);
  });

  it("latches the sprite-background collision and puts an MxDP sprite behind the foreground", () => {
    // --- The screen is reverse spaces ($A0): every graphics pixel is foreground, in colour RAM's colour 0
    const front = spriteSession({ screen: 0xa0, extra: [[0xd01a, 0x02]] });
    front.colorRam.fill(0);
    front.runFrames(2);
    expect(front.pixelAt(110, 110)).toBe(WHITE);
    expect(front.peek(0xd019) & 0x02).toBe(0x02);
    expect(front.peek(0xd01f)).toBe(0x01);
    const behind = spriteSession({ screen: 0xa0, extra: [[0xd01b, 0x01]] });
    behind.colorRam.fill(0);
    behind.runFrames(2);
    expect(behind.pixelAt(110, 110)).toBe(0);
    expect(behind.peek(0xd01f)).toBe(0x01);
  });

  it("clears a collision latch when it is read", () => {
    // --- Sprite 0 on reverse spaces; the CPU reads $D01F at $E100 below the screen, then waits
    const readLatch = [0xad, 0x1f, 0xd0, 0x85, 0x02, 0x4c, 0x05, 0xe1]; // --- LDA $D01F; STA $02; JMP *
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd000, 100], [0xd001, 100], [0xd015, 0x01])),
      { extra: [{ address: 0xe100, bytes: readLatch }] }
    );
    c64.poke(0x0400, new Array(1000).fill(0xa0));
    c64.poke(0x07f8, POINTER);
    c64.poke(DATA, new Array(63).fill(0xff));
    c64.runFrames(2);
    while (c64.raster.line !== 200) c64.runCycles(1);
    expect(c64.peek(0xd01f)).toBe(0x01);
    c64.step(1).jump(0xe100).step(2);
    expect(c64.ram[0x02]).toBe(0x01);
    expect(c64.peek(0xd01f)).toBe(0x00);
  });

  /*
   * INX; BNE back; INY; JMP back - every cycle a read, so each cycle of BA low costs the CPU one; DEN = 0,
   * so there are no badlines
   */
  function iterationsPerFrame(enabled: number): number {
    const loopAt = 0xe000 + 5 * 6;
    const c64 = createTestRomSession([
      ...stores([0xd011, 0x0b], [0xd018, 0x14], [0xd001, 100], [0xd003, 150], [0xd005, 200], [0xd015, enabled], [0xd017, 0]),
      0xe8,
      0xd0,
      0xfd,
      0xc8,
      0x4c,
      loopAt & 0xff,
      loopAt >> 8
    ]);
    c64.runFrames(2);
    const count = () => c64.registers.y * 256 + c64.registers.x;
    const before = count();
    c64.runFrames(1);
    return (count() - before + 0x10000) % 0x10000;
  }

  it("takes five cycles a line from a reading CPU for each sprite with DMA (VIC-II §2.7)", () => {
    const none = iterationsPerFrame(0);
    const one = iterationsPerFrame(0x01);
    const three = iterationsPerFrame(0x07);
    // --- 21 DMA lines of 5 cycles each; an iteration is 5 cycles
    expect(Math.abs((none - one) * 5 - 21 * 5)).toBeLessThanOrEqual(5);
    expect(Math.abs((none - three) * 5 - 3 * 21 * 5)).toBeLessThanOrEqual(10);
  });
});

describe("Sprite crunching (VIC-II §4.2)", () => {
  /*
   * Sprite 0, Y-expanded, Y = 100, no badlines. In line 101 the expansion flip-flop is reset (the first line
   * of a doubled pair), MC = 3 and MCBASE = 0. STX $D017 (X = 0) writes in the given cycle of line 101.
   */
  function clearYeInCycle(cycle: number): C64Session {
    const routine = [0xea, 0xea, 0x8e, 0x17, 0xd0, 0x4c, 0x05, 0xe1]; // --- NOP NOP STX $D017; JMP *
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x0b], [0xd018, 0x14], [0xd000, 100], [0xd001, 100], [0xd017, 0x01], [0xd015, 0x01]), 0xa2, 0x00),
      { extra: [{ address: 0xe100, bytes: routine }] }
    );
    c64.poke(0x07f8, POINTER);
    c64.runFrames(1);
    while (!(c64.raster.line === 101 && c64.raster.cycle === 2)) c64.runCycles(1);
    // --- An instruction boundary whose next cycle lets one of the entries write in `cycle`
    for (;;) {
      c64.step(1);
      const next = c64.raster.cycle;
      const nops = (cycle - 3 - next) / 2;
      if (c64.raster.line === 101 && Number.isInteger(nops) && nops >= 0 && nops <= 2) {
        c64.jump(0xe102 - nops);
        break;
      }
      if (c64.raster.line !== 101 || next > cycle) throw new Error("missed the cycle");
    }
    expect(c64.sprite(0)).toMatchObject({ dma: true, expFlop: false, mc: 3, mcbase: 0 });
    while (!(c64.raster.line === 101 && c64.raster.cycle === 17)) c64.runCycles(1);
    return c64;
  }

  it("mixes MC and MCBASE when MxYE is cleared in cycle 15", () => {
    // --- ((3 | 0) & $15) | ((3 & 0) & $2A) = 1
    expect(clearYeInCycle(15).sprite(0)).toMatchObject({ dma: true, expFlop: true, mcbase: 1 });
  });

  it("advances MCBASE normally when MxYE is cleared in cycle 14", () => {
    expect(clearYeInCycle(14).sprite(0)).toMatchObject({ dma: true, expFlop: true, mcbase: 3 });
  });
});
