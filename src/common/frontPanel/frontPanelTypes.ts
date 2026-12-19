import type { FrontPanelKeyFace, FrontPanelLedColour } from "./frontPanelColours";

/*
 * A front panel, as data (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4, `dev/ai/front-panel-machines.md`): what a
 * machine with no screen shows instead of one. A machine describes its panel and exports the brightness
 * of its lights (`common/wasm/indicators.c`); it writes no rendering code. The interactive view
 * (`FrontPanelView.tsx`) and the rasterizer (`frontPanelRaster.ts`) both draw from this description and
 * the shapes in `frontPanelGeometry.ts`.
 *
 * Coordinates are panel units; the view scales the whole panel to fit. Texts on the panel are the
 * board's own print (ADDRESS, HALT, key legends): device legends, shown verbatim like the legends of
 * the virtual keyboards, never translated.
 *
 * Named extension points, not built yet: `ledMatrix`, `toggleSwitch`, `slideSwitch`. A new kind is a type here, a
 * geometry function, a view component and a raster case.
 */

/** A seven-segment digit: lights `firstLight` .. `firstLight + 7` are a, b, c, d, e, f, g, dp */
export type SevenSegmentDigit = {
  kind: "sevenSegmentDigit";
  x: number;
  y: number;
  firstLight: number;
  colour: FrontPanelLedColour;
  /** Printed above the digit on the display's filter (the bits it shows) */
  legend?: string;
};

/** The dark filter the digits sit behind */
export type DisplayWindow = { kind: "displayWindow"; x: number; y: number; width: number; height: number };

/** A label over a group of digits (ADDRESS, DATA), centred over them */
export type DigitGroup = { kind: "digitGroup"; label: string; digits: SevenSegmentDigit[] };

/** A single LED with its label to the right */
export type PanelLed = {
  kind: "led";
  x: number;
  y: number;
  light: number;
  colour: FrontPanelLedColour;
  label?: string;
};

/** A key: its machine key code (`setKeyStatus`), its legend and its face */
export type PanelKeyDef = { code: number; legend: string; face: FrontPanelKeyFace };

/** A grid of keys, row by row */
export type PanelKeypad = {
  kind: "keypad";
  x: number;
  y: number;
  keyWidth: number;
  keyHeight: number;
  gap: number;
  rows: PanelKeyDef[][];
};

/** A key apart from the grid */
export type PanelKey = PanelKeyDef & { kind: "key"; x: number; y: number; width: number; height: number };

/** Panel text */
export type PanelLabel = { kind: "label"; x: number; y: number; text: string; size: number };

/** A row of rectangular LEDs side by side (a bar-graph module), `lights` leftmost first */
export type LedBar = {
  kind: "ledBar";
  x: number;
  y: number;
  lights: number[];
  colour: FrontPanelLedColour;
  /** One LED's size and the distance from one LED's left edge to the next one's */
  ledWidth: number;
  ledHeight: number;
  pitch: number;
};

/**
 * A character LCD (an HD44780 module, `dev/plans/TEC1G_PLAN.md` §3.5): `columns` x `rows` cells of 5 x 8 dots on a
 * `dot` pitch, in a bezel. What it shows is not lights but the controller's state (`CharacterLcdState`), which the
 * machine hands over beside the indicator buffer.
 */
export type CharacterLcd = { kind: "characterLcd"; x: number; y: number; columns: number; rows: number; dot: number };

/** What a character LCD shows: the visible cells' codes and the controller's display flags */
export type CharacterLcdState = {
  /** The visible window, row by row, `columns * rows` character codes */
  cells: ArrayLike<number>;
  /** The 64 CGRAM bytes (codes 00h-07h, repeated at 08h-0Fh) */
  cgram: ArrayLike<number>;
  displayOn: boolean;
  /** The cell the cursor is in, -1 when it is outside the window */
  cursorCell: number;
  cursorOn: boolean;
  blinkOn: boolean;
};

export type FrontPanelElement =
  | DisplayWindow
  | DigitGroup
  | SevenSegmentDigit
  | PanelLed
  | PanelKeypad
  | PanelKey
  | PanelLabel
  | LedBar
  | CharacterLcd;

export type FrontPanel = {
  /** The registry id (`MachineInfo.frontPanel`) */
  id: string;
  width: number;
  height: number;
  /** The number of lights, the indicator buffer's length */
  lightCount: number;
  /**
   * The part the rasterizer draws for screenshots, recordings and thumbnails: the display and its LEDs,
   * in panel units. The pixel image is this rectangle at one pixel per unit.
   */
  raster: { x: number; y: number; width: number; height: number };
  elements: FrontPanelElement[];
};
