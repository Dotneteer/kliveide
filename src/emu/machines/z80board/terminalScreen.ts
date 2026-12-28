/*
 * The screen of a board whose screen is a serial terminal (`common/wasm/vt-terminal.c`): what the host, the menus and the
 * renderer share about it. The Z80-MBC2 and the RC2014 have one.
 */

/** 80 columns by 24 rows of 8x16 cells, a VT100; 30 rows fill a VGA screen */
export const TERMINAL_COLUMNS = 80;
export const TERMINAL_ROWS = 24;
export const TERMINAL_ROWS_TALL = 30;
export const TERMINAL_CELL_WIDTH = 8;
export const TERMINAL_CELL_HEIGHT = 16;
export const TERMINAL_SCREEN_WIDTH = TERMINAL_COLUMNS * TERMINAL_CELL_WIDTH;
export const TERMINAL_SCREEN_HEIGHT = TERMINAL_ROWS * TERMINAL_CELL_HEIGHT;

/** What a tube glows in: normal and bold text, ABGR words as the pixel buffer has them */
export type TerminalColor = "green" | "amber" | "white";
export const TERMINAL_COLORS: Record<TerminalColor, { normal: number; bold: number }> = {
  green: { normal: 0xff4fc83a, bold: 0xff9cff8a },
  amber: { normal: 0xff20a0e8, bold: 0xff78d8ff },
  white: { normal: 0xffc4c4c4, bold: 0xffffffff }
};
export const TERMINAL_PAPER = 0xff100c0c;
