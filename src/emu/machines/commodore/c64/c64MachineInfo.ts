import type { MachineModel } from "@common/machines/info-types";

/*
 * The C64's models and its constants on the host side (`dev/plans/commodore/C64.md` §2). Phase 3 has one
 * model, the PAL C64 with a 6569 VIC-II; the other profiles come with Phase 8.
 */

/** The PAL C64's CPU clock: 17.734475 MHz / 18 (C64_VIC_II.md §1.2), rounded to a whole hertz */
export const C64_PAL_CLOCK = 985_248;

/** The PAL frame: 312 lines of 63 cycles */
export const C64_PAL_CYCLES_PER_LINE = 63;
export const C64_PAL_LINES = 312;
export const C64_PAL_FRAME_CYCLES = C64_PAL_CYCLES_PER_LINE * C64_PAL_LINES;

/**
 * The TV window cut from the core's frame buffer (every cycle of every line, 504 x 312 on PAL): 384 x 272,
 * the 320 x 200 display window with 32 pixels of border left and right and lines 16-287 (VICE's "normal"
 * window, C64_VIC_II.md §1.3, a display choice). Buffer column 0 is X $18C (cycle 1 outputs the pixels 12
 * behind its X, `vic2.c` VIC2_PIXEL_DELAY); X $1F0 (the window's X 24 minus 32) is column 100.
 */
export const C64_SCREEN_WIDTH = 384;
export const C64_SCREEN_HEIGHT = 272;
export const C64_SCREEN_FIRST_COLUMN = 100;
export const C64_SCREEN_FIRST_LINE = 16;

/**
 * The PAL C64's pixel aspect: its pixel clock (8 × 985,248 Hz = 7.882 MHz) against a square-pixel PAL clock
 * (7.375 MHz), so a pixel is narrower than it is tall
 */
export const C64_PAL_PIXEL_ASPECT = 7_375_000 / (8 * C64_PAL_CLOCK);

/** The core's VIC-II chip numbers (`vic2.c`) */
export const C64_CHIP_6569 = 0;

export const C64_MODELS: MachineModel[] = [
  {
    modelId: "c64-pal",
    displayName: "Commodore 64 (PAL)",
    config: {}
  }
];
