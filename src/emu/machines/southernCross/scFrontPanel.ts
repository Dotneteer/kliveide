import type { FrontPanel, PanelKeyDef, SevenSegmentDigit } from "@common/frontPanel/frontPanelTypes";
import { ScKeyCode } from "./ScKeyCode";

/*
 * The Southern Cross's front panel (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4), laid out after the assembled
 * board (`SouthernCrossSBC_PCB_R33/SC33Assembled.jpg`, research pack §6-§7) and the approved mockup
 * (`dev/plans/southern-cross/front-panel-mockup.html`, version A):
 * - six digits behind one filter, ADDRESS over LD1-LD4 and DATA over LD5-LD6, each with the bits it shows;
 * - the HALT LED (LED2) under the display;
 * - the keypad in four rows of five, the function keys in the left column, and RESET apart.
 *
 * Light numbers are `sc-display.c`'s: digit d (0 = the rightmost, scan bit 0) has lights d*8 .. d*8+7
 * (a-g, dp), and the HALT LED is light 48. The texts are the board's print, shown verbatim.
 */

export const SC_FRONT_PANEL_ID = "southernCross";

/** The HALT LED's light (`SC_LIGHT_HALT` in `sc-display.c`) */
export const SC_LIGHT_HALT = 48;

const DIGIT_PITCH = 78;
const GROUP_GAP = 26;
const DIGITS_LEFT = 70;
const DIGITS_TOP = 80;
const LEGENDS = ["A15-A12", "A11-A8", "A7-A4", "A3-A0", "D7-D4", "D3-D0"];

/** The digit shown in place `i` from the left */
function digit(i: number): SevenSegmentDigit {
  return {
    kind: "sevenSegmentDigit",
    x: DIGITS_LEFT + i * DIGIT_PITCH + (i >= 4 ? GROUP_GAP : 0),
    y: DIGITS_TOP,
    firstLight: (5 - i) * 8,
    colour: "red",
    legend: LEGENDS[i]
  };
}

const fn = (code: number, legend: string): PanelKeyDef => ({ code, legend, face: "function" });
const hex = (code: number): PanelKeyDef => ({ code, legend: code.toString(16).toUpperCase(), face: "digit" });

export const SC_FRONT_PANEL: FrontPanel = {
  id: SC_FRONT_PANEL_ID,
  width: 660,
  height: 520,
  lightCount: 49,
  raster: { x: 30, y: 24, width: 600, height: 208 },
  elements: [
    { kind: "displayWindow", x: 40, y: 34, width: 580, height: 150 },
    { kind: "digitGroup", label: "ADDRESS", digits: [0, 1, 2, 3].map(digit) },
    { kind: "digitGroup", label: "DATA", digits: [4, 5].map(digit) },
    { kind: "led", x: 58, y: 214, light: SC_LIGHT_HALT, colour: "red", label: "HALT" },
    {
      kind: "keypad",
      x: 250,
      y: 250,
      keyWidth: 64,
      keyHeight: 54,
      gap: 10,
      rows: [
        [fn(ScKeyCode.Fn, "Fn"), hex(0x0), hex(0x1), hex(0x2), hex(0x3)],
        [{ code: ScKeyCode.Ad, legend: "AD", face: "address" }, hex(0x4), hex(0x5), hex(0x6), hex(0x7)],
        [fn(ScKeyCode.Plus, "+"), hex(0x8), hex(0x9), hex(0xa), hex(0xb)],
        [fn(ScKeyCode.Minus, "\u2212"), hex(0xc), hex(0xd), hex(0xe), hex(0xf)]
      ]
    },
    { kind: "key", x: 146, y: 442, width: 64, height: 54, code: ScKeyCode.Reset, legend: "RESET", face: "reset" }
  ]
};
