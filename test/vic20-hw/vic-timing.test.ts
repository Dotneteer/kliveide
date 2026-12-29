import { describe, expect, it } from "vitest";

import { createTestRomSession, createVic20Session, program, stores, VIC20_RAM, type Vic20Model, type Vic20Session } from "../harness/vic20";
import { probeRegisters, vicProbes } from "../harness/vic20/vicPictures";
import { probeRom, type VicChip } from "../harness/vic20/vicProbes";
import { Vic20Session as Session } from "../harness/vic20/session";

/*
 * The VIC's raster register, its fields, the two buses, the `$9000-$93FF` decode and the light pen
 * (`dev/plans/commodore/VIC20.md` step 9e: V1, V4, V7). The facts come from scans of real machines, which
 * `vice-testprogs.test.ts` compares byte for byte where the material was fetched; here each has a test of its own.
 */

/** The lengths of the raster register's lines, from the next field's start on, for `fields` fields */
function fields(vic: Vic20Session, count: number): { line: number; cycles: number }[][] {
  const result: { line: number; cycles: number }[][] = [];
  const line = () => (vic.peek(0x9004) << 1) | (vic.peek(0x9003) >> 7);
  while (line() !== 100) vic.runCycles(1);
  while (line() !== 0) vic.runCycles(1);
  for (let field = 0; field < count; field++) {
    const lines: { line: number; cycles: number }[] = [];
    do {
      const from = line();
      let cycles = 0;
      while (line() === from) {
        vic.runCycles(1);
        cycles++;
      }
      lines.push({ line: from, cycles });
    } while (line() !== 0);
    result.push(lines);
  }
  return result;
}

const summary = (lines: { line: number; cycles: number }[]) => ({
  first: lines[0].cycles,
  last: [lines[lines.length - 1].line, lines[lines.length - 1].cycles],
  between: [...new Set(lines.slice(1, -1).map(l => l.cycles))]
});

const idle = (model: Vic20Model, ...pokes: [number, number][]) => createTestRomSession(program(...stores(...pokes)), { model }).runFrames(2);

describe("The raster register", () => {
  it("PAL: 312 lines of 71 cycles, and bit 7 of $9000 changes nothing", () => {
    for (const value of [0x0c, 0x8c]) {
      const [field] = fields(idle("pal", [0x9000, value]), 1);
      expect(summary(field)).toEqual({ first: 71, last: [311, 71], between: [71] });
    }
  });

  it("NTSC: a field ends 33 cycles into line 261, so line 0 has 32", () => {
    const both = fields(idle("ntsc", [0x9000, 0x05]), 2);
    for (const field of both) expect(summary(field)).toEqual({ first: 32, last: [261, 33], between: [65] });
  });

  it("NTSC interlaced: the fields take turns, 525 lines in two", () => {
    const two = fields(idle("ntsc", [0x9000, 0x85]), 4).slice(2).map(summary);
    const top = { first: 32, last: [262, 65], between: [65] };
    const bottom = { first: 65, last: [262, 33], between: [65] };
    expect(two[0].first === 32 ? two : [two[1], two[0]]).toEqual([top, bottom]);
  });
});

describe("The window", () => {
  /** The bytes the VIC would show for a line of `columns` characters from `start` */
  const row = (s: Session, start: number, line: number, columns: number) =>
    Array.from({ length: columns }, (_, c) => s.ram[0x1c00 + s.ram[0x1e00 + start + c] * 8 + line]);
  const shown = (s: Session, y: number, dot: number, columns: number) => {
    const { width, pixels } = s.frame();
    return Array.from({ length: columns }, (_, c) =>
      Array.from({ length: 8 }, (_, b) => (pixels[y * width + dot + c * 8 + b] === 6 ? 0x80 >> b : 0)).reduce((a, b) => a + b)
    );
  };
  const run = (chip: VicChip, registers: Record<number, number>) => {
    const plain = vicProbes(chip).find(p => p.name === `left-1-${chip}`)!;
    return new Session(chip, VIC20_RAM.none, probeRom({ ...plain, registers: { ...probeRegisters(chip), ...registers } })).runFrames(12);
  };

  it("a line the end cuts off moves the next row by what was fetched: vic_9000test on a real PAL machine", () => {
    // --- `$9000` = 24 is the last place where 22 columns fit. 25 loses half a character a row, 26 one: rounded up
    for (const [left, starts] of [[24, [22, 44, 66]], [25, [22, 43, 65]], [26, [21, 42, 63]], [29, [20, 39, 59]]] as const) {
      const s = run("pal", { 0: left });
      starts.forEach((start, i) => {
        const y = 76 + 8 * (i + 1);
        expect(shown(s, y, left * 4 + 11, 16), `$9000 = ${left}, row ${i + 1}`).toEqual(row(s, start, 0, 16));
      });
    }
  });

  it("a window that reaches past the frame repeats its row's first line in line 0 (vic_vert0)", () => {
    // --- 23 rows from line 200: line 311 is the last of row 13, and row 13 starts at 286
    const s = run("pal", { 1: 100 });
    expect(shown(s, 311, 59, 16)).toEqual(row(s, 286, 7, 16));
    expect(shown(s, 0, 59, 16)).toEqual(row(s, 286, 0, 16));
    expect(shown(s, 1, 59, 16)).toEqual(new Array(16).fill(0));
  });
});

describe("The buses", () => {
  /** Runs `code` after the KERNAL's place was taken by it and returns what it left at $00 */
  const read = (code: number[], ram = VIC20_RAM.none) => {
    const vic = createTestRomSession(program(...stores([0x9000, 0x0c], [0x9002, 0x00], [0x9003, 0x00]), ...code, 0x85, 0x00), { ram });
    return vic.runFrames(1).ram[0x00];
  };
  const lda = (address: number) => [0xad, address & 0xff, address >> 8];

  it("an address on the expansion port that nothing answers reads the CPU's last byte: the operand's high byte", () => {
    for (const address of [0x2300, 0x4000, 0x7f00, 0x9912, 0x9d34, 0xa000]) expect(read(lda(address)), address.toString(16)).toBe(address >> 8);
  });

  it("$0400 and $9100 read the bus of the internal memory, which idles on the CPU's last byte there", () => {
    // --- The VIC is told to fetch nothing. The code runs in ROM, so that bus keeps what the CPU last did on it
    expect(read([0xa9, 0x3c, 0x85, 0x10, ...lda(0x9100)])).toBe(0x3c);
    expect(read([0xa9, 0x3c, 0x85, 0x10, ...lda(0x0400)])).toBe(0x3c);
  });

  it("colour RAM has four bits: the upper ones are that bus's", () => {
    expect(read([0xa9, 0x05, 0x8d, 0x00, 0x94, 0xa9, 0xc7, 0x85, 0x10, ...lda(0x9400)])).toBe(0xc5);
  });

  it("with the 3K fitted, $0400 is RAM", () => {
    expect(read([0xa9, 0x5a, 0x8d, 0x00, 0x04, 0xa9, 0x3c, 0x85, 0x10, ...lda(0x0400)], VIC20_RAM.k3)).toBe(0x5a);
  });
});

describe("$9000-$93FF (V4)", () => {
  const setup: [number, number][] = [[0x9002, 0x96], [0x9112, 0x55], [0x9122, 0x0f]];

  it("A8 and A9 low select the VIC, A4 VIA1, A5 VIA2: a read ANDs whoever answers", () => {
    const vic = idle("pal", ...setup);
    const read = (address: number) => vic.peek(address).toString(16);
    expect([0x9002, 0x9042, 0x9082, 0x90c2].map(read)).toEqual(["96", "96", "96", "96"]);
    expect([0x9012, 0x9022, 0x9032].map(read)).toEqual(["14", "6", "4"]);
    expect([0x9112, 0x9152, 0x9212, 0x9312].map(read)).toEqual(["55", "55", "55", "55"]);
    expect([0x9122, 0x91a2, 0x9222, 0x9322].map(read)).toEqual(["f", "f", "f", "f"]);
    expect([0x9132, 0x9232, 0x9332].map(read)).toEqual(["5", "5", "5"]);
  });

  it("a write reaches every chip that is selected", () => {
    const after = (address: number) => {
      const vic = idle("pal", ...setup, [address, 0x23]);
      return [vic.vic(2), vic.peek(0x9112), vic.peek(0x9122)];
    };
    expect(after(0x9042)).toEqual([0x23, 0x55, 0x0f]);
    expect(after(0x9012)).toEqual([0x23, 0x23, 0x0f]);
    expect(after(0x9032)).toEqual([0x23, 0x23, 0x23]);
    expect(after(0x9102)).toEqual([0x96, 0x55, 0x0f]);
    expect(after(0x9202)).toEqual([0x96, 0x55, 0x0f]);
    expect(after(0x9232)).toEqual([0x96, 0x23, 0x23]);
  });
});

describe("The light pen", () => {
  const goTo = (vic: Vic20Session, line: number, cycle: number) => {
    while (!(vic.raster.line === line && vic.raster.cycle === cycle)) vic.runCycles(1);
    return vic;
  };
  const place = (vic: Vic20Session) => [vic.peek(0x9006), vic.peek(0x9007)];

  it.each([["pal", 0], ["ntsc", 37]] as [Vic20Model, number][])("%s: latches half cycles and line pairs, once a field", (model, offset) => {
    const vic = idle(model);
    const cycles = model === "pal" ? 71 : 65;
    goTo(vic, 101, 39);
    vic.setLightPen(true).runCycles(1);
    // --- The line is seen in the next cycle, 40; the counter reads one more
    const first = [2 * ((40 - offset + cycles + 1) % cycles) + 1, 50];
    expect(place(vic)).toEqual(first);
    goTo(vic, 150, 0);
    vic.setLightPen(false).runCycles(10);
    vic.setLightPen(true).runCycles(10);
    expect(place(vic)).toEqual(first);
    vic.setLightPen(false);
    goTo(vic, 0, 40);
    goTo(vic, 120, 9);
    vic.setLightPen(true).runCycles(1);
    expect(place(vic)[1]).toBe(60);
  });

  it.each([["pal", 0, 7], ["ntsc", 33, 0x81]] as [Vic20Model, number, number][])("%s: a line held low latches right after the vertical reset", (model, reset, x) => {
    const vic = idle(model);
    vic.setLightPen(true);
    goTo(vic, 200, 0);
    goTo(vic, 0, reset + 2);
    expect(place(vic)).toEqual([x & ~1, 0]);
    vic.runCycles(1);
    expect(place(vic)).toEqual([x, 0]);
  });

  it("is VIA1's PA5: the program can pull it low itself, and reads the pen on it", () => {
    const vic = createVic20Session().bootToBasic();
    expect(vic.peek(0x9111) & 0x20).toBe(0x20);
    vic.setLightPen(true);
    expect(vic.peek(0x9111) & 0x20).toBe(0);
    const own = idle("pal", [0x9113, 0x20], [0x9111, 0x00]);
    expect(own.peek(0x9006)).toBe(7);
  });
});
