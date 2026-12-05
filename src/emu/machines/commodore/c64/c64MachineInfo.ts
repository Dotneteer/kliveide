/*
 * The C64's constants on the host side (`dev/plans/commodore/C64.md` §2): the PAL figures and the timing of each video
 * standard. The models themselves are profiles (`c64Profiles.ts`, Phase 8b).
 */

/** The PAL C64's CPU clock: 17.734475 MHz / 18 (C64_VIC_II.md §1.2), rounded down to a whole hertz (Phase 3) */
export const C64_PAL_CLOCK = 985_248;

/**
 * The TV window cut from the core's frame buffer (every cycle of every line: 504 wide on PAL, 520 on NTSC and PAL-N,
 * 512 on the 6567R56A): 384 wide, the 320-pixel display window with 32 pixels of border left and right. Buffer column
 * 0 is 12 pixels behind cycle 1's X (`vic2.c` VIC2_PIXEL_DELAY); the display window's first pixel (X 24) is column
 * 132 on every chip (measured on each, 8b), so the window starts at column 100. Its lines are the timing's
 * (`C64_TIMINGS`).
 */
export const C64_SCREEN_WIDTH = 384;
export const C64_SCREEN_FIRST_COLUMN = 100;

/** The core's VIC-II chip numbers (`vic2.c`, `c64Init`) */
export const C64_CHIP_6569 = 0;
export const C64_CHIP_6567R8 = 1;
export const C64_CHIP_6567R56A = 2;
export const C64_CHIP_8565 = 3;
export const C64_CHIP_8562 = 4;
export const C64_CHIP_6569R1 = 5;
export const C64_CHIP_6572 = 6;

/** A video standard's timing and the TV window cut from its frame (C64.md §11, 8b) */
export type C64Timing = {
  /** The CPU clock, a whole number of hertz (as the core's `c64CpuHz`, except PAL's, kept from Phase 3) */
  clockHz: number;
  cyclesPerLine: number;
  lines: number;
  /** The first raster line and the number of lines of the TV window (384 wide from column 100 on every chip) */
  firstLine: number;
  height: number;
  /** A pixel's width against its height */
  pixelAspect: number;
};

/** A square pixel's clock on a 625-line (PAL, PAL-N) and a 525-line (NTSC) progressive picture */
const SQUARE_625 = 7_375_000;
const SQUARE_525 = 135_000_000 / 22;

/**
 * The video standards (C64_VIC_II.md §1.3). The window is the display choice of 8b (the author's, 2026-12-05): PAL and
 * PAL-N show lines 16-287; NTSC shows raster 41 to the frame's last line, one frame (Bauer's visible area continues
 * with lines 0-12 of the next frame, left out), so the 6567R56A, whose frame ends at 261, has a line fewer.
 */
export const C64_TIMINGS = {
  pal: { clockHz: C64_PAL_CLOCK, cyclesPerLine: 63, lines: 312, firstLine: 16, height: 272, pixelAspect: SQUARE_625 / (8 * C64_PAL_CLOCK) },
  ntsc: { clockHz: 1_022_727, cyclesPerLine: 65, lines: 263, firstLine: 41, height: 222, pixelAspect: SQUARE_525 / (8 * 1_022_727) },
  ntscOld: { clockHz: 1_022_727, cyclesPerLine: 64, lines: 262, firstLine: 41, height: 221, pixelAspect: SQUARE_525 / (8 * 1_022_727) },
  palN: { clockHz: 1_023_445, cyclesPerLine: 65, lines: 312, firstLine: 16, height: 272, pixelAspect: SQUARE_625 / (8 * 1_023_445) }
} as const satisfies Record<string, C64Timing>;

export type C64TimingId = keyof typeof C64_TIMINGS;
