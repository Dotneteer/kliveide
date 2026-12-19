import { HD44780_A00, hd44780Glyph } from "./hd44780Font";
import type {
  CharacterLcd,
  CharacterLcdState,
  DigitGroup,
  FrontPanel,
  LedBar,
  PanelKeyDef,
  PanelKeypad,
  PanelLed,
  SevenSegmentDigit
} from "./frontPanelTypes";

/*
 * The one definition of every front-panel shape (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4.1). The SVG view
 * and the rasterizer both draw from these functions, so the screenshot and the screen cannot drift apart.
 */

export type Point = readonly [number, number];

/** A seven-segment digit: 44 x 76 units, segments 7 thick, leaning 8 degrees */
export const DIGIT_WIDTH = 44;
export const DIGIT_HEIGHT = 76;
const THICKNESS = 7;
const SLANT = Math.tan((8 * Math.PI) / 180);
/** The decimal point, right of the digit's foot */
const POINT_RADIUS = 4;
const POINT_OFFSET_X = DIGIT_WIDTH + 8;

/** An LED's radius */
export const LED_RADIUS = 8;

/** The polygons of segments a-g, relative to the digit's top left */
function unitSegments(): Point[][] {
  const w = DIGIT_WIDTH;
  const t = THICKNESS;
  const half = DIGIT_HEIGHT / 2;
  const horizontal = (y: number): Point[] => [
    [t / 2, y], [t, y - t / 2], [w - t, y - t / 2], [w - t / 2, y], [w - t, y + t / 2], [t, y + t / 2]
  ];
  const vertical = (x: number, y: number): Point[] => [
    [x, y + t / 2], [x + t / 2, y + t], [x + t / 2, y + half - t], [x, y + half - t / 2], [x - t / 2, y + half - t], [x - t / 2, y + t]
  ];
  const lean = (pts: Point[]): Point[] => pts.map(([x, y]) => [x + (DIGIT_HEIGHT - y) * SLANT, y] as const);
  return [
    horizontal(0), // a
    vertical(w, 0), // b
    vertical(w, half), // c
    horizontal(DIGIT_HEIGHT), // d
    vertical(0, half), // e
    vertical(0, 0), // f
    horizontal(half) // g
  ].map(lean);
}
const UNIT_SEGMENTS = unitSegments();

export type DigitShapes = {
  /** Segments a-g, each a convex polygon in panel units */
  segments: Point[][];
  /** The decimal point */
  point: { cx: number; cy: number; r: number };
};

/** The shapes of a digit at its place on the panel */
export function digitShapes(digit: Pick<SevenSegmentDigit, "x" | "y">): DigitShapes {
  return {
    segments: UNIT_SEGMENTS.map((pts) => pts.map(([x, y]) => [x + digit.x, y + digit.y] as const)),
    point: { cx: digit.x + POINT_OFFSET_X, cy: digit.y + DIGIT_HEIGHT, r: POINT_RADIUS }
  };
}

/** Where a digit's legend is printed: centred over the digit, inside the filter */
export function digitLegendAt(digit: Pick<SevenSegmentDigit, "x" | "y">): { x: number; y: number } {
  return { x: digit.x + DIGIT_WIDTH / 2 + 6, y: digit.y - 24 };
}

/** Where a group's label goes: centred over its digits, above the filter */
export function groupLabelAt(group: DigitGroup, windowTop: number): { x: number; y: number } {
  const xs = group.digits.map((d) => d.x);
  return { x: (Math.min(...xs) + Math.max(...xs) + DIGIT_WIDTH) / 2, y: windowTop - 8 };
}

/** An LED's circle */
export function ledCircle(led: Pick<PanelLed, "x" | "y">): { cx: number; cy: number; r: number } {
  return { cx: led.x, cy: led.y, r: LED_RADIUS };
}

/** The LEDs of a bar, leftmost first: each one's light and rectangle */
export function ledBarRects(bar: LedBar): { light: number; x: number; y: number; width: number; height: number }[] {
  return bar.lights.map((light, i) => ({ light, x: bar.x + i * bar.pitch, y: bar.y, width: bar.ledWidth, height: bar.ledHeight }));
}

export type KeyRect = { x: number; y: number; width: number; height: number; key: PanelKeyDef };

/** The keys of a keypad, row by row, left to right */
export function keypadKeys(keypad: PanelKeypad): KeyRect[] {
  return keypad.rows.flatMap((row, r) =>
    row.map((key, c) => ({
      x: keypad.x + c * (keypad.keyWidth + keypad.gap),
      y: keypad.y + r * (keypad.keyHeight + keypad.gap),
      width: keypad.keyWidth,
      height: keypad.keyHeight,
      key
    }))
  );
}

/** Every digit of a panel, inside groups or alone */
export function panelDigits(panel: FrontPanel): SevenSegmentDigit[] {
  return panel.elements.flatMap((e) => (e.kind === "digitGroup" ? e.digits : e.kind === "sevenSegmentDigit" ? [e] : []));
}

/** Whether a point lies inside a convex polygon (either winding) */
export function insideConvex(polygon: readonly Point[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i];
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    const cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    if (cross !== 0) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

// --- Character LCDs

/** A character cell is 5 x 8 dots with one dot's gap to the right and below; the glass leaves 3 dots round them */
const LCD_CELL_COLUMNS = 6;
const LCD_CELL_ROWS = 9;
const LCD_GLASS_MARGIN = 3;
const LCD_BEZEL = 10;
/** A dot fills this much of its pitch */
const LCD_DOT_FILL = 0.86;

export type CharacterLcdGeometry = {
  bezel: { x: number; y: number; width: number; height: number };
  glass: { x: number; y: number; width: number; height: number };
  /** A dot's side */
  dotSize: number;
  /** The top left of dot (`row`, `column`) of cell `cell` (row by row) */
  dotAt(cell: number, row: number, column: number): Point;
};

/** Where a character LCD's bezel, glass and dots are */
export function characterLcdGeometry(lcd: CharacterLcd): CharacterLcdGeometry {
  const glassWidth = (lcd.columns * LCD_CELL_COLUMNS - 1 + 2 * LCD_GLASS_MARGIN) * lcd.dot;
  const glassHeight = (lcd.rows * LCD_CELL_ROWS - 1 + 2 * LCD_GLASS_MARGIN) * lcd.dot;
  const glass = { x: lcd.x + LCD_BEZEL, y: lcd.y + LCD_BEZEL, width: glassWidth, height: glassHeight };
  const dotSize = lcd.dot * LCD_DOT_FILL;
  const inset = (lcd.dot - dotSize) / 2;
  return {
    bezel: { x: lcd.x, y: lcd.y, width: glassWidth + 2 * LCD_BEZEL, height: glassHeight + 2 * LCD_BEZEL },
    glass,
    dotSize,
    dotAt(cell, row, column) {
      const cx = cell % lcd.columns;
      const cy = Math.floor(cell / lcd.columns);
      return [
        glass.x + (LCD_GLASS_MARGIN + cx * LCD_CELL_COLUMNS + column) * lcd.dot + inset,
        glass.y + (LCD_GLASS_MARGIN + cy * LCD_CELL_ROWS + row) * lcd.dot + inset
      ];
    }
  };
}

/**
 * The lit dots of one cell, eight rows with bit 4 the leftmost dot: the glyph (the A00 ROM, or CGRAM for 00h-0Fh),
 * the underline cursor on row 8, the blink cursor as the whole cell lit. Blinking is drawn steady: its period is not
 * in a cited source yet (`dev/research/tec-1g/README.md` Q8). A display switched off shows nothing.
 */
export function characterLcdCellRows(state: CharacterLcdState | undefined, cell: number): number[] {
  if (!state || !state.displayOn) return [0, 0, 0, 0, 0, 0, 0, 0];
  if (state.blinkOn && state.cursorCell === cell) return [0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f];
  const rows = hd44780Glyph(HD44780_A00, state.cells[cell] ?? 0x20, state.cgram);
  if (state.cursorOn && state.cursorCell === cell) rows[7] = 0x1f;
  return rows;
}
