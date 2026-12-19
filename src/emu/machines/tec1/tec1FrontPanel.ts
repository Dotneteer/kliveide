import type { FrontPanel, FrontPanelElement, PanelKeyDef, SevenSegmentDigit } from "@common/frontPanel/frontPanelTypes";
import { Tec1KeyCode } from "./Tec1KeyCode";

/*
 * The TEC-1's front panel (`dev/plans/TEC1_PLAN.md` §5.5), laid out after the board (TE10 p66 schematic, the
 * keypad's wiring; RP §6-§7):
 * - six digits, the four address digits on the left and the two data digits on the right, with a gap between
 *   (MON-1 shows the address in digits 5-2 and the data in 1-0);
 * - the keypad in the board's four rows of five, the function keys in the left column: AD 3 7 B F / GO 2 6 A E /
 *   - 1 5 9 D / + 0 4 8 C (TE10 p66);
 * - RESET apart, and Shift on the TEC-1B and later (TE14 p10).
 *
 * The board prints no legends on its display, so the digits have none. Light numbers are `tec1-display.c`'s:
 * digit d (0 = the rightmost, digit-latch bit 0) has lights d*8 .. d*8+7 (a-g, dp). Key texts are the keys'
 * own legends, shown verbatim.
 */

export const TEC1_FRONT_PANEL_ID = "tec1";
export const TEC1B_FRONT_PANEL_ID = "tec1b";

const DIGIT_PITCH = 78;
const GROUP_GAP = 26;
const DIGITS_LEFT = 70;
const DIGITS_TOP = 70;

/** The digit shown in place `i` from the left */
function digit(i: number): SevenSegmentDigit {
  return {
    kind: "sevenSegmentDigit",
    x: DIGITS_LEFT + i * DIGIT_PITCH + (i >= 4 ? GROUP_GAP : 0),
    y: DIGITS_TOP,
    firstLight: (5 - i) * 8,
    colour: "red"
  };
}

const fn = (code: number, legend: string): PanelKeyDef => ({ code, legend, face: "function" });
const hex = (code: number): PanelKeyDef => ({ code, legend: code.toString(16).toUpperCase(), face: "digit" });

function tec1Panel(id: string, withShift: boolean): FrontPanel {
  return {
    id,
    width: 660,
    height: 500,
    lightCount: 48,
    raster: { x: 30, y: 24, width: 600, height: 186 },
    elements: [
      { kind: "displayWindow", x: 40, y: 34, width: 580, height: 150 },
      ...[0, 1, 2, 3, 4, 5].map(digit),
      ...tecKeypadElements(250, 220, withShift ? "SHIFT" : undefined)
    ]
  };
}

/**
 * The TEC family's keypad (`dev/plans/TEC1G_PLAN.md` §4.2 G2): the four rows of five with the function keys on the
 * left (TE10 p66; the TEC-1G keeps them, 1G RP §6.1), RESET below the left column's keys, and the shift key (the
 * TEC-1B's SHIFT, the TEC-1G's Fn) above RESET when the board has one. `x`, `y` is the grid's top left corner.
 */
export function tecKeypadElements(x: number, y: number, shiftLegend?: string): FrontPanelElement[] {
  return [
    {
      kind: "keypad",
      x,
      y,
      keyWidth: 64,
      keyHeight: 54,
      gap: 10,
      rows: [
        [{ code: Tec1KeyCode.Ad, legend: "AD", face: "address" }, hex(0x3), hex(0x7), hex(0xb), hex(0xf)],
        [fn(Tec1KeyCode.Go, "GO"), hex(0x2), hex(0x6), hex(0xa), hex(0xe)],
        [fn(Tec1KeyCode.Minus, "\u2212"), hex(0x1), hex(0x5), hex(0x9), hex(0xd)],
        [fn(Tec1KeyCode.Plus, "+"), hex(0x0), hex(0x4), hex(0x8), hex(0xc)]
      ]
    },
    { kind: "key", x: x - 104, y: y + 192, width: 64, height: 54, code: Tec1KeyCode.Reset, legend: "RESET", face: "reset" },
    ...(shiftLegend
      ? [
          {
            kind: "key" as const,
            x: x - 104,
            y: y + 118,
            width: 64,
            height: 54,
            code: Tec1KeyCode.Shift,
            legend: shiftLegend,
            face: "function" as const
          }
        ]
      : [])
  ];
}

/** The TEC-1 and TEC-1A: no Shift key */
export const TEC1_FRONT_PANEL: FrontPanel = tec1Panel(TEC1_FRONT_PANEL_ID, false);
/** The TEC-1B and later: Shift beside the keypad */
export const TEC1B_FRONT_PANEL: FrontPanel = tec1Panel(TEC1B_FRONT_PANEL_ID, true);

/** The panel of a model */
export function tec1FrontPanelOf(modelId: string | undefined): FrontPanel {
  return modelId === "tec1" ? TEC1_FRONT_PANEL : TEC1B_FRONT_PANEL;
}
