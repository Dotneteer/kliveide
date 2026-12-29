import { describe, expect, it } from "vitest";

import { createTestRomSession, createVic20Session, program, stores, VIC20_RAM, type Vic20Model } from "../harness/vic20";

/*
 * The VIC's text picture and its frame (`dev/plans/commodore/VIC20.md` step 9c, VIC20 §2). What a mid-line write does is
 * `vic-pictures.test.ts`', the raster register's and the buses' details `vic-timing.test.ts`'.
 */

/** The dots of the window's character at `row`, `col`: 8 rows of 8 colour indices */
function character(vic: ReturnType<typeof createVic20Session>, row: number, col: number): number[][] {
  const { width, pixels } = vic.frame();
  const left = (vic.vic(0) & 0x7f) * 4 + 11; // --- `$9000`, and 11 dots from the matrix fetch to the first dot (V10)
  const top = vic.vic(1) * 2;
  return Array.from({ length: 8 }, (_, y) => {
    const at = (top + row * 8 + y) * width + left + col * 8;
    return [...pixels.slice(at, at + 8)];
  });
}

describe("The VIC's frame", () => {
  it.each([
    ["pal", 71, 312],
    ["ntsc", 65, 261],
    ["vic1001", 65, 261]
  ] as [Vic20Model, number, number][])("%s: %i cycles by %i lines", (model, cycles, lines) => {
    const vic = createVic20Session(model).runFrames(1);
    // --- The 6560's line 0 starts in the middle of a line (V7)
    expect(vic.raster).toEqual({ line: 0, cycle: model === "pal" ? 0 : 33 });
    const from = vic.cycles;
    vic.runFrames(1);
    expect(vic.cycles - from).toBe(cycles * lines);
    const { width, height } = vic.frame();
    expect([width, height]).toEqual([cycles * 4, lines]);
  });

  it("reads the raster line from $9004, with bit 0 in $9003", () => {
    const vic = createVic20Session().bootToBasic();
    for (const line of [0, 1, 37, 255, 256, 311]) {
      while (vic.raster.line !== line) vic.runCycles(1);
      expect((vic.peek(0x9004) << 1) | (vic.peek(0x9003) >> 7)).toBe(line);
      expect(vic.peek(0x9003) & 0x7f).toBe(0x2e);
    }
  });
});

describe("The VIC's text picture", () => {
  it.each([
    ["pal", 0],
    ["pal", VIC20_RAM.blk1],
    ["ntsc", 0],
    ["vic1001", 0]
  ] as [Vic20Model, number][])("%s, RAM blocks %i: the whole boot screen, from the character ROM", (model, ram) => {
    // --- The cursor blinks on the line below READY.
    const vic = createVic20Session(model, ram).bootToBasic().runFrames(1);
    const [border, background] = [vic.vic(0xf) & 7, vic.vic(0xf) >> 4];
    expect([border, background]).toEqual([3, 1]);
    for (let row = 0; row < 23; row++) {
      if (row === 5) continue;
      for (let col = 0; col < 22; col++) {
        const at = row * 22 + col;
        const code = vic.ram[vic.screenBase + at];
        const ink = vic.colorRam[((vic.screenBase & 0x200) | at) & 0x3ff] & 7;
        const expected = Array.from({ length: 8 }, (_, y) =>
          Array.from({ length: 8 }, (_, x) => (vic.chargen[code * 8 + y] & (0x80 >> x) ? ink : background))
        );
        expect(character(vic, row, col), `row ${row}, column ${col}`).toEqual(expected);
      }
    }
  });

  it("shows the border around a 176 by 184 window", () => {
    const vic = createVic20Session().bootToBasic().runFrames(1);
    const { width, height, pixels } = vic.frame();
    const left = 0x0c * 4 + 11;
    const top = 0x26 * 2;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inside = x >= left && x < left + 176 && y >= top && y < top + 184;
        if (!inside && pixels[y * width + x] !== 3) throw new Error(`dot ${x},${y} is ${pixels[y * width + x]}, not border`);
        if (inside && pixels[y * width + x] === 3) throw new Error(`dot ${x},${y} is border inside the window`);
      }
    }
  });

  it("does not see the RAM expansion: the bus keeps its last byte (VIC20.md V2)", () => {
    // --- One 8x8 character of code 0 at $1E00, the character set at $1400 of the VIC's space ($0400, the 3K block)
    const setup = program(...stores([0x9000, 0x0c], [0x9001, 0x26], [0x9002, 0x81], [0x9003, 0x02], [0x9005, 0xf9], [0x900f, 0x18]));
    const vic = createTestRomSession(setup, { ram: VIC20_RAM.k3 });
    vic.ram.fill(0x00, 0x1e00, 0x2000);
    vic.ram.fill(0xaa, 0x0400, 0x1000);
    vic.runFrames(3);
    // --- $2400 in the VIC's space: the character fetch gets the matrix byte it read before, 0
    expect(character(vic, 0, 0).flat()).toEqual(new Array(64).fill(1));
  });
});
