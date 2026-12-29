/*
 * The VIC-20's constants on the host side (`dev/plans/commodore/VIC20.md`): the timing of the two VIC chips, the TV
 * window cut from the core's frame buffer, and the RAM expansion.
 */

/** The core's VIC chip numbers (`vic6561.c`, `vic20Init`) */
export const VIC20_CHIP_6560 = 0;
export const VIC20_CHIP_6561 = 1;

/** The VIC draws four dots in a CPU cycle */
const DOTS_PER_CYCLE = 4;

/** A VIC's timing and the TV window cut from its frame */
export type Vic20Timing = {
  /** The CPU clock, a whole number of hertz (the core's `vic20GetCpuHz`) */
  clockHz: number;
  cyclesPerLine: number;
  lines: number;
  /** The TV window: the KERNAL's 176 × 184 text area with the same border on both sides */
  firstColumn: number;
  width: number;
  firstLine: number;
  height: number;
  /** A dot's width against its height */
  pixelAspect: number;
};

/** A square pixel's clock on a 625-line (PAL) and a 525-line (NTSC) progressive picture */
const SQUARE_625 = 7_375_000;
const SQUARE_525 = 135_000_000 / 22;

/**
 * The two video standards (VIC20 §2.1). The KERNAL puts the text at dot 56, line 76 on PAL and dot 28, line 50 on
 * NTSC (`$9000`, `$9001`; measured on the core, step 9c). A PAL television shows about 230 dots of a line, an NTSC one
 * about 215, so the windows are 28 and 26 columns of characters wide.
 */
export const VIC20_TIMINGS = {
  pal: {
    clockHz: 1_108_405,
    cyclesPerLine: 71,
    lines: 312,
    firstColumn: 32,
    width: 224,
    firstLine: 32,
    height: 272,
    pixelAspect: SQUARE_625 / (DOTS_PER_CYCLE * 1_108_405)
  },
  ntsc: {
    clockHz: 1_022_727,
    cyclesPerLine: 65,
    lines: 261,
    firstColumn: 12,
    width: 208,
    firstLine: 30,
    height: 224,
    pixelAspect: SQUARE_525 / (DOTS_PER_CYCLE * 1_022_727)
  }
} as const satisfies Record<string, Vic20Timing>;

export type Vic20TimingId = keyof typeof VIC20_TIMINGS;

/** The RAM expansion's blocks (`vic20-memory.c`, `VIC20_RAM_*`) */
export const VIC20_RAM_3K = 0x01; // --- $0400-$0FFF
export const VIC20_RAM_BLK1 = 0x02; // --- $2000-$3FFF
export const VIC20_RAM_BLK2 = 0x04; // --- $4000-$5FFF
export const VIC20_RAM_BLK3 = 0x08; // --- $6000-$7FFF
export const VIC20_RAM_BLK5 = 0x10; // --- $A000-$BFFF
const VIC20_RAM_ALL = 0x1f;

/** The expansions Machine › RAM Expansion offers (D-9.2): the memory expansion cartridges as sold, and everything */
export const VIC20_RAM_PRESETS = [
  { id: "none", blocks: 0 },
  { id: "3k", blocks: VIC20_RAM_3K },
  { id: "8k", blocks: VIC20_RAM_BLK1 },
  { id: "16k", blocks: VIC20_RAM_BLK1 | VIC20_RAM_BLK2 },
  { id: "24k", blocks: VIC20_RAM_BLK1 | VIC20_RAM_BLK2 | VIC20_RAM_BLK3 },
  { id: "all", blocks: VIC20_RAM_ALL }
] as const;

/** The blocks a machine configuration fits (`MC_VIC20_RAM`): any combination; absent or not a number, none */
export function vic20RamBlocks(value: unknown): number {
  const blocks = Number(value ?? 0);
  return Number.isInteger(blocks) && blocks >= 0 ? blocks & VIC20_RAM_ALL : 0;
}
