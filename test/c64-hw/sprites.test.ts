import { describe, expect, it } from "vitest";

import { createTestRomSession, program, storeRoutine, stores, type C64Session } from "../harness/c64";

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
  function firstCollisionLine(x: number, data?: number[]): number {
    const c64 = spriteSession({ x, data, extra: [[0xd002, x & 0xff], [0xd003, 100], [0xd010, x >> 8 ? 0x03 : 0]], enable: 0x03 });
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
   * The display check in cycle 58 arms the X comparator from cycle 59, which outputs X $164 onwards (12 pixels
   * behind its X): a sprite at X $164 or more shows already in its Y line, Bauer's threshold (the testprogs'
   * sb_sprite_fetch; X $163 and $164 with sprites 3 and 4 below, since sprites 0 and 1 are blind there)
   */
  it("shows a sprite at X $164 or more already in its Y line (VIC-II §4.1)", () => {
    expect(firstCollisionLine(0x130)).toBe(101);
    expect(firstCollisionLine(0x180)).toBe(100);
  });

  /*
   * A sprite's own fetch cycles blank it, from pixel 7 of its p-access cycle to pixel 2 of the cycle after its
   * s-access, and its X match there is lost (the testprogs' spritegap): sprite 0 (fetched in cycles 58-59)
   * never starts at X $163-$16E, sprite 1 (60-61) at $173-$17E; both start at $17F
   */
  /*
   * Sprites 0 and 1 at X $150, row 0 empty, row 1 = $C0 00 00. Sprite 0 shifts row 0 out until X $167 (cycle
   * 59), while its next fetch writes row 1 (cycles 58-59): the fetches fill a buffer that the X match loads into
   * the shift register, so row 1 shows whole in line 102 and collides with sprite 1's (fetched after its own
   * shifting ended). The testprogs' spritex, "reuse of sprites after fetch".
   */
  it("keeps the fetched bytes apart from the shift register", () => {
    expect(firstCollisionLine(0x150, [0, 0, 0, 0xc0, ...new Array(59).fill(0)])).toBe(102);
  });

  it("blanks a sprite during its own fetch cycles", () => {
    expect(() => firstCollisionLine(0x168)).toThrow("no collision");
    expect(() => firstCollisionLine(0x174)).toThrow("no collision");
    expect(firstCollisionLine(0x17f)).toBe(100);
  });

  /*
   * Sprites 0 and 1 at X, only their rightmost pixel set in every row. Sprite 0 still shifting when its fetch
   * gap begins stops there and never shows the pixels after it (the testprogs' spritescan): at X $158 its last
   * pixel ($16F, just after the gap) is lost, so it never meets sprite 1's; at X $140 it ends before the gap.
   */
  it("stops a sprite still shifting when its own fetch cycles begin", () => {
    const lastPixel = Array.from({ length: 63 }, (_, i) => (i % 3 === 2 ? 0x01 : 0));
    expect(firstCollisionLine(0x140, lastPixel)).toBe(101);
    expect(() => firstCollisionLine(0x158, lastPixel)).toThrow("no collision");
  });

  /*
   * Sprites 3 and 4 (fetched in cycles 1-4) at X, Y = 100, only their 21st row set. The last fetch is in line
   * 121, the DMA ends in its cycle 16, but the display stays on until cycle 58 (rule 4) and the comparator sees
   * it go off from cycle 59: at X $163 the row shows, at X $164 nothing does (that sprite started in its Y line
   * with the bytes its fetch cycles latched, so it still shows 21 lines). LDA $D01E in line 121 clears the
   * latch of the lines before.
   */
  function collidesInLine121(x: number): boolean {
    const c64 = createTestRomSession(
      program(
        ...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd006, x & 0xff], [0xd007, 100], [0xd008, x & 0xff], [0xd009, 100], [0xd010, 0x18], [0xd015, 0x18])
      ),
      { extra: [storeRoutine([0xad, 0x1e, 0xd0])] } // --- LDA $D01E
    );
    c64.poke(0x07fb, [POINTER, POINTER]);
    c64.poke(DATA, [...new Array(60).fill(0), 0xff, 0xff, 0xff]);
    c64.runFrames(1);
    c64.storeIn(121, 30);
    expect(c64.peek(0xd01e)).toBe(0);
    while (c64.raster.line !== 122) c64.runCycles(1);
    return c64.peek(0xd01e) === 0x18;
  }

  it("shows the 21st row up to X $163 in the line after the last fetch", () => {
    expect(collidesInLine121(0x163)).toBe(true);
    expect(collidesInLine121(0x164)).toBe(false);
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

describe("Sprite enable and display (the testprogs' spriteenable)", () => {
  /*
   * Sprite 3 at Y = 100 (fetched at the start of the next line, so its DMA holds no CPU cycle before the
   * display check): its DMA starts in cycle 55 of line 100 and the display check is in cycle 58. STX $D015
   * (X = 0) clears the enable in the given cycle of line 100: the display check needs the enable bit too, so
   * a sprite cleared after its DMA started fetches (and steals the cycles) but never shows (spriteenable1,
   * spriteenable4)
   */
  function clearEnableInCycle(cycle: number): C64Session {
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x0b], [0xd018, 0x14], [0xd006, 100], [0xd007, 100], [0xd015, 0x08]), 0xa2, 0x00),
      { extra: [storeRoutine([0x8e, 0x15, 0xd0])] } // --- STX $D015
    );
    c64.poke(0x07fb, POINTER);
    c64.runFrames(1);
    c64.storeIn(100, cycle);
    while (!(c64.raster.line === 100 && c64.raster.cycle === 62)) c64.runCycles(1);
    return c64;
  }

  it("does not display a sprite whose enable is cleared between its DMA check and its display check", () => {
    expect(clearEnableInCycle(56).sprite(3)).toMatchObject({ dma: true, display: false });
  });

  it("displays it when the enable is cleared after the display check", () => {
    expect(clearEnableInCycle(59).sprite(3)).toMatchObject({ dma: true, display: true });
  });

  /*
   * Sprite 0 at X = 100, Y = 100, its data all 0. STX $D015 (X = 1) enables it in the given cycle of line 100.
   * Written in cycle 55, only the second DMA check (56) starts its DMA, so BA falls a cycle late and the first
   * s-access (phi2 of 58) comes while AEC is still high: the VIC's internal bus, pulled up to $FF because the
   * CPU (held by RDY, reading RAM) touches no VIC register, gives the first byte (spriteenable2)
   */
  function enableInCycle(cycle: number): number[] {
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd000, 100], [0xd001, 100], [0xd027, WHITE]), 0xa2, 0x01),
      { extra: [storeRoutine([0x8e, 0x15, 0xd0])] } // --- STX $D015
    );
    c64.poke(0x07f8, POINTER);
    c64.poke(DATA, new Array(63).fill(0x00));
    c64.runFrames(1);
    c64.storeIn(100, cycle);
    c64.runCycles(2 * 63);
    const frame = c64.frame();
    return [99, 100, 107, 108].map(x => c64.pixelAt(x, 101, frame));
  }

  it("fetches the first byte as $FF when the DMA starts at the second check", () => {
    expect(enableInCycle(55).map(colour => colour === WHITE)).toEqual([false, true, true, false]);
  });

  it("fetches the sprite's own byte when the DMA starts at the first check", () => {
    expect(enableInCycle(53)).not.toContain(WHITE);
  });
});

describe("Sprite fetch cycles without DMA (the testprogs' sb_sprite_fetch)", () => {
  /*
   * Sprites 3 and 4 at X $164, their data all 0, $3FFF 0. Their fetch cycles at the start of their Y line
   * (1-4) come before their DMA starts, yet the VIC latches what its data lines see: its internal bus, $FF
   * with the CPU touching no VIC register, in phi2, and the idle byte at $3FFF in phi1. Displayed from X $164
   * in the Y line, those bytes collide; the sprites' own empty rows never do
   */
  function latchedBytesCollide(x: number): boolean {
    const c64 = spriteSession({ enable: 0x18, extra: [[0xd006, x & 0xff], [0xd007, 100], [0xd008, x & 0xff], [0xd009, 100], [0xd010, 0x18]], data: new Array(63).fill(0) });
    c64.poke(0x3fff, 0x00);
    while (c64.raster.line !== 99) c64.runCycles(1);
    expect(c64.peek(0xd01e)).toBe(0);
    while (c64.raster.line !== 101) c64.runCycles(1);
    return c64.peek(0xd01e) === 0x18;
  }

  it("shows the bytes latched in the fetch cycles before the DMA started", () => {
    expect(latchedBytesCollide(0x164)).toBe(true);
    // --- At X $163 the sprites start only in the next line, with their own (empty) data
    expect(latchedBytesCollide(0x163)).toBe(false);
  });
});

describe("Sprite X writes (the testprogs' ss-xpos)", () => {
  /*
   * Sprite 0 at X = 116, Y = 100 (line 105 is no badline). STA $D000 writes X = 150 in the cycle before the
   * one that draws X 116: the comparator still sees 116 for that whole write group, so the sprite starts at
   * 116 and has shifted its data out before X 150
   */
  it("matches X against the value from before a write in the cycle before the match", () => {
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd000, 116], [0xd001, 100], [0xd027, WHITE], [0xd015, 0x01]), 0xa9, 150),
      { extra: [storeRoutine([0x8d, 0x00, 0xd0])] } // --- STA $D000
    );
    c64.poke(0x07f8, POINTER);
    c64.poke(DATA, new Array(63).fill(0xff));
    c64.runFrames(1);
    c64.storeIn(105, 28);
    c64.runCycles(63);
    const frame = c64.frame();
    expect(c64.pixelAt(120, 105, frame)).toBe(WHITE);
    expect(c64.pixelAt(160, 105, frame)).not.toBe(WHITE);
  });
});

describe("The Y-expansion toggle (the testprogs' spritecrunch2)", () => {
  /*
   * Sprite 0 at Y = 100, $D017 = 0 (the flip-flop held set, MCBASE advancing every line). STX $D017 (X = 1)
   * in the given cycle of line 105: the toggle samples MxYE at the end of cycle 55, so a write in 55 flips the
   * flip-flop and MCBASE stays put in cycle 16 of line 106; a write in 56 is too late and it advances
   */
  function mcbaseStep(cycle: number): number {
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd000, 100], [0xd001, 100], [0xd017, 0x00], [0xd015, 0x01]), 0xa2, 0x01),
      { extra: [storeRoutine([0x8e, 0x17, 0xd0])] } // --- STX $D017
    );
    c64.poke(0x07f8, POINTER);
    c64.runFrames(1);
    c64.storeIn(105, cycle);
    while (!(c64.raster.line === 106 && c64.raster.cycle === 10)) c64.runCycles(1);
    const before = c64.sprite(0).mcbase;
    while (!(c64.raster.line === 106 && c64.raster.cycle === 20)) c64.runCycles(1);
    return c64.sprite(0).mcbase - before;
  }

  it("counts a write to $D017 in cycle 55 but not one in cycle 56", () => {
    expect(mcbaseStep(55)).toBe(0);
    expect(mcbaseStep(56)).toBe(3);
  });
});

describe("Sprite crunching (VIC-II §4.2)", () => {
  /*
   * Sprite 0, Y-expanded, Y = 100, no badlines. In line 101 the expansion flip-flop is reset (the first line
   * of a doubled pair), MC = 3 and MCBASE = 0. STX $D017 (X = 0) writes in the given cycle of line 101.
   */
  function clearYeInCycle(cycle: number): C64Session {
    const c64 = createTestRomSession(
      program(...stores([0xd011, 0x0b], [0xd018, 0x14], [0xd000, 100], [0xd001, 100], [0xd017, 0x01], [0xd015, 0x01]), 0xa2, 0x00),
      { extra: [storeRoutine([0x8e, 0x17, 0xd0])] } // --- STX $D017
    );
    c64.poke(0x07f8, POINTER);
    c64.runFrames(1);
    // --- The state the store meets: checked in cycle 2 of line 101, before anything changes it
    const at = (line: number, cycle: number) => c64.raster.line === line && c64.raster.cycle === cycle;
    while (!at(101, 2)) c64.runCycles(1);
    expect(c64.sprite(0)).toMatchObject({ dma: true, expFlop: false, mc: 3, mcbase: 0 });
    c64.storeIn(101, cycle);
    while (!at(101, 17)) c64.runCycles(1);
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
