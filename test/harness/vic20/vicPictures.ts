import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { VICE_TESTPROGS } from "../c64/viceTestprogs";
import { createVic20Session, VIC20_RAM, Vic20Session } from "./session";
import { probeRom, VIC_FRAME, type FrameWrite, type Probe, type VicChip } from "./vicProbes";

/*
 * The VIC's reference pictures (`dev/plans/commodore/VIC20.md` step 9e, D-9.6): Klive's own probes and VICE's testprogs that
 * only draw, whose pictures on xvic 3.9 `dev/scripts/vic20-picture-oracle.ts` recorded into
 * `test/vic20-hw/xvic-references/`. Read the README there: what is compared, and what xvic does not settle.
 */

export const XVIC_REFERENCES = join(__dirname, "../../vic20-hw/xvic-references");

export type PictureCase = {
  id: string;
  chip: VicChip;
  /** Klive's own probe, or a testprog's file below `vice-testprogs/` */
  probe?: Probe;
  program?: string;
};

const seq = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** The registers as the KERNALs set them, with the characters in RAM at $1C00 and a border of another colour */
export const probeRegisters = (chip: VicChip): Record<number, number> => ({
  0: chip === "pal" ? 12 : 5,
  1: chip === "pal" ? 38 : 25,
  2: 0x96,
  3: 0x2e,
  5: 0xff,
  0xe: 0x70,
  0xf: 0x1b
});

/** Characters and codes that differ everywhere, so a picture shows what was fetched. No character is empty */
const CHARACTERS = seq(256, i => {
  const v = (i * 167 + ((i * i) >> 3) * 29 + (i >> 5) * 91) & 0xff;
  return v === 0 || v === 0xff ? (0x5a ^ i) & 0x7f : v;
});
const MATRIX = seq(256, i => (i * 7 + (i >> 3) * 3 + (i >> 5) * 5) & 31);

/**
 * A write by the picture's line and the VIC's horizontal counter, which `$9000` is compared with: its 0 is cycle 0 of the
 * raster register's line on PAL and cycle 37 on NTSC
 */
export function at(chip: VicChip, row: number, h: number, register: number, value: number): FrameWrite {
  const { cycles } = VIC_FRAME[chip];
  let cycle = h + (chip === "pal" ? 0 : 37);
  let line = row;
  if (cycle >= cycles) {
    cycle -= cycles;
    line++;
  }
  return { line, cycle, address: 0x9000 + register, value };
}

/** The probes of one chip. Each writes the same registers in every frame, at exact cycles */
export function vicProbes(chip: VicChip): Probe[] {
  const { cycles } = VIC_FRAME[chip];
  const x = chip === "pal" ? 12 : 5;
  const y = chip === "pal" ? 38 : 25;
  const top = 2 * y;
  const probe = (name: string, writes: FrameWrite[] = [], registers: Record<number, number> = {}, colors = [6]): Probe => ({
    name: `${name}-${chip}`,
    chip,
    registers: { ...probeRegisters(chip), ...registers },
    matrix: MATRIX,
    colors,
    characters: CHARACTERS,
    writes
  });
  const w = (...writes: [row: number, h: number, register: number, value: number][]) =>
    writes.map(([row, h, register, value]) => at(chip, row, h, register, value));
  /** Every second line, three cycles later each time: a value for 17 cycles, then the old one */
  const stair = (register: number, value: number, back: number) =>
    seq(60, i => i).flatMap(i => w([80 + i * 2, (i * 3) % cycles, register, value], [80 + i * 2, ((i * 3) % cycles) + 17, register, back]));
  /** Every fourth line, one cycle later each time: a value for a line, then the old one */
  const steps = (register: number, value: number, back: number, first = 0) =>
    seq(20, i => i).flatMap(i => w([80 + i * 4, first + i, register, value], [81 + i * 4, 40, register, back]));
  const mixed = [6, 14, 2];
  return [
    probe("colours", [], {}, seq(16, i => i)),
    probe("tall", [], { 3: 0x19 }, mixed),
    // --- The colours and the pointers in mid-line
    probe("write-background-border", stair(0xf, 0x5d, 0x1b), {}, mixed),
    probe("write-reverse", stair(0xf, 0x13, 0x1b), {}, mixed),
    probe("write-auxiliary", stair(0xe, 0x20, 0x70), {}, mixed),
    probe("write-characters", stair(5, 0xf0, 0xff), {}, mixed),
    probe("write-matrix", stair(5, 0xef, 0xff), {}, mixed),
    probe("write-matrix-bit", stair(2, 0x16, 0x96), {}, mixed),
    // --- The window's left edge, around the cycle where `$9000` is compared
    probe("write-left-later", steps(0, x + 4, x)),
    probe("write-left-earlier", steps(0, 1, x)),
    probe("left-1", [], { 0: 1 }),
    probe("left-missed", w([top + 4, 30, 0, x], [top + 7, 30, 0, 100], [top + 17, 30, 0, x], [280 % VIC_FRAME[chip].lines, 30, 0, 100]), { 0: 100 }),
    probe("left-once-a-line", w([120, 30, 0, cycles - 20], [121, 30, 0, x], [123, 30, 0, cycles - 20], [131, 30, 0, x]), { 2: 0x84 }),
    // --- The window's top, and that it opens once a field
    ...([["before-line", 120, 0], ["in-line", 121, 0], ["late-in-line", 121, x], ["next-line", 121, 40]] as const).map(([name, row, h]) =>
      probe(`write-top-${name}`, w([row, h, 1, 60], [200, 30, 1, 200]), { 1: 200 })
    ),
    probe("top-twice", w([130, 20, 1, 70], [10, 20, 1, y]), { 3: 0x0a }),
    // --- Columns are taken at each line's start, rows at the field's
    probe("write-columns", steps(2, 0x90, 0x96)),
    probe("write-more-columns", steps(2, 0x99, 0x96)),
    probe("no-columns", [], { 2: 0x80 }),
    probe("write-rows", w([120, 20, 3, 0x0a], [130, 20, 3, 0x2e])),
    probe("rows-in-line-0", w([0, 1, 3, 0x0a], [100, 20, 3, 0x2e])),
    probe("rows-after-line-0", w([0, 2, 3, 0x0a], [100, 20, 3, 0x2e])),
    probe("no-rows", [], { 3: 0 }),
    // --- 8 to 16 lines a character, inside a row and at its end
    probe("write-tall", w([top + 8, 20, 3, 0x2f], [top + 24, 20, 3, 0x2e])),
    probe("write-tall-at-the-end", w([top + 7, cycles - 2, 3, 0x2f], [top + 24, 20, 3, 0x2e]))
  ];
}

/** The programs that stand still on both chips, and those that write in mid-line by the PAL machine's cycles */
const STILL_PROGRAMS = ["test36864", "test36865-1", "test36865-2", "test36865-3", "test36867-1", "test36867-2"];
const PAL_PROGRAMS = ["test36866-1", "test36866-2", "testback", "testcharheigh-1", "testcharheigh-2", "testmemfetch-1", "testmemfetch-2"];

export const PICTURE_CASES: PictureCase[] = (["pal", "ntsc"] as const).flatMap(chip => [
  ...vicProbes(chip).map(probe => ({ id: `probes/${probe.name}`, chip, probe })),
  ...(chip === "pal" ? [...STILL_PROGRAMS, ...PAL_PROGRAMS] : STILL_PROGRAMS).map(name => ({ id: `vic6561/${name}-${chip}`, chip, program: `VIC20/vic6561/${name}.prg` }))
]);

/** The frames a probe runs, and a program after it was started: every picture stands still by then */
export const PROBE_FRAMES = 12;
export const PROGRAM_FRAMES = 1500;
/** Klive starts them at READY, and their pictures stand still: it needs fewer */
const KLIVE_PROGRAM_FRAMES = 200;

/** The KERNAL's cursor changes every 20 jiffies: one of this many frames in a row shows it as the reference does */
const CURSOR_FRAMES = 42;

/**
 * Klive's picture of a case, or undefined when its testprog was not fetched. Some programs end at READY with a blinking
 * cursor: with a `reference`, the frame that comes closest to it
 */
export function klivePicture(c: PictureCase, reference?: Uint8Array): { width: number; height: number; pixels: Uint8Array } | undefined {
  if (c.probe) return new Vic20Session(c.chip, VIC20_RAM.none, probeRom(c.probe)).runFrames(PROBE_FRAMES).frame();
  const file = join(VICE_TESTPROGS, c.program!);
  if (!existsSync(file)) return undefined;
  const s = createVic20Session(c.chip).bootToBasic().autostartPrg(readFileSync(file)).runFrames(KLIVE_PROGRAM_FRAMES);
  let best = s.frame();
  if (!reference) return best;
  let fewest = pictureDifferences(c.chip, best.width, best.pixels, reference).count;
  for (let i = 0; i < CURSOR_FRAMES && fewest > 0; i++) {
    const frame = s.runFrames(1).frame();
    const { count } = pictureDifferences(c.chip, frame.width, frame.pixels, reference);
    if (count < fewest) [best, fewest] = [frame, count];
  }
  return best;
}

/** Dots of a line that are compared: what xvic draws outside them is its own (README.md of the references) */
export const COMPARED_DOTS = { pal: { from: 11, to: 272 }, ntsc: { from: 11, to: 248 } } as const;

/** The dots that differ, and the first of them */
export function pictureDifferences(chip: VicChip, width: number, ours: Uint8Array, reference: Uint8Array): { count: number; first?: string } {
  const { from, to } = COMPARED_DOTS[chip];
  let count = 0;
  let first: string | undefined;
  for (let i = 0; i < ours.length; i++) {
    const dot = i % width;
    if (dot < from || dot >= to || ours[i] === reference[i]) continue;
    first ??= `line ${Math.floor(i / width)}, dot ${dot}: ${ours[i]} for ${reference[i]}`;
    count++;
  }
  return { count, first };
}

/** A reference as colour indices: each is a grey of 17 times its index */
export async function readReference(id: string): Promise<Uint8Array | undefined> {
  const file = join(XVIC_REFERENCES, `${id}.png`);
  if (!existsSync(file)) return undefined;
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return Uint8Array.from({ length: info.width * info.height }, (_, i) => data[i * info.channels] / 17);
}
