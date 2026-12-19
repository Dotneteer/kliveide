import type { FrontPanel, FrontPanelElement, SevenSegmentDigit } from "@common/frontPanel/frontPanelTypes";
import { tecKeypadElements } from "../tec1/tec1FrontPanel";

/*
 * The TEC-1G's front panel (`dev/plans/TEC1G_PLAN.md` §5.5), laid out as the board lays it out (SCH v1.22; RP §6-§7):
 * - the 20x4 LCD on top (milestone c);
 * - the six digits, the four address digits and the two data digits, as on the TEC-1, and the two "disco" RGB LEDs
 *   to their right (milestone d);
 * - the STATUS bar (the system latch's eight bits, bit 0 rightmost) with the HALT and speaker LEDs (milestone d);
 * - the TEC-1's keypad (G2) with Fn above RESET.
 *
 * Light numbers are `tec1g-display.c`'s. The LCD is a `characterLcd` (G5) fed by `getCharacterLcdState`, not lights;
 * the STATUS bar is an `ledBar` (G5), bit 7 leftmost.
 */

export const TEC1G_FRONT_PANEL_ID = "tec1g";

/** The light numbers (`tec1g-display.c`) */
export const TEC1G_LIGHT_DISCO = 48;
export const TEC1G_LIGHT_BAR = 54;
export const TEC1G_LIGHT_HALT = 62;
export const TEC1G_LIGHT_SPEAKER = 63;
export const TEC1G_LIGHT_COUNT = 64;

/** The LCD module: 20 characters x 4 lines (RP §7.2) */
export const TEC1G_LCD_COLUMNS = 20;
export const TEC1G_LCD_ROWS = 4;

const WIDTH = 700;
const DISPLAY_TOP = 214;
const DIGIT_PITCH = 78;
const GROUP_GAP = 26;
const DIGITS_LEFT = 70;

/** The digit shown in place `i` from the left (digit latch bit 5 is the leftmost, RP §5.2) */
function digit(i: number): SevenSegmentDigit {
  return {
    kind: "sevenSegmentDigit",
    x: DIGITS_LEFT + i * DIGIT_PITCH + (i >= 4 ? GROUP_GAP : 0),
    y: DISPLAY_TOP + 36,
    firstLight: (5 - i) * 8,
    colour: "red"
  };
}

/** An RGB LED as three lights drawn in one place, lit together they mix (light, light + 1, light + 2: R, G, B) */
function discoLed(x: number, light: number, dy = 0): FrontPanelElement[] {
  const y = DISPLAY_TOP + 60 + dy;
  return (["red", "green", "blue"] as const).map((colour, i) => ({ kind: "led", x, y, light: light + i, colour }));
}

function tec1gPanel(): FrontPanel {
  const elements: FrontPanelElement[] = [
    // --- The LCD, centred above the digits: 20 x 4 cells on a 4.2-unit dot pitch are 545 x 192 units with the bezel
    { kind: "characterLcd", x: 78, y: 14, columns: TEC1G_LCD_COLUMNS, rows: TEC1G_LCD_ROWS, dot: 4.2 },
    { kind: "displayWindow", x: 40, y: DISPLAY_TOP, width: WIDTH - 80, height: 150 },
    ...[0, 1, 2, 3, 4, 5].map(digit),
    // --- The disco LEDs L4 and L5 right of the digits, each three lights at one place (red, green, blue: RP §5.2)
    ...discoLed(DIGITS_LEFT + 6 * DIGIT_PITCH + GROUP_GAP + 40, TEC1G_LIGHT_DISCO),
    ...discoLed(DIGITS_LEFT + 6 * DIGIT_PITCH + GROUP_GAP + 40, TEC1G_LIGHT_DISCO + 3, 40),
    // --- The STATUS bar: the system latch's bits, bit 7 leftmost (RP §4.2)
    { kind: "label", x: 330, y: 392, text: "STATUS", size: 13 },
    {
      kind: "ledBar",
      x: 410,
      y: 380,
      lights: [7, 6, 5, 4, 3, 2, 1, 0].map((bit) => TEC1G_LIGHT_BAR + bit),
      colour: "amber",
      ledWidth: 22,
      ledHeight: 14,
      pitch: 30
    },
    { kind: "led", x: 60, y: 400, light: TEC1G_LIGHT_HALT, colour: "red", label: "HALT" },
    { kind: "led", x: 160, y: 400, light: TEC1G_LIGHT_SPEAKER, colour: "green", label: "SPEAKER" },
    ...tecKeypadElements(330, 440, "Fn")
  ];
  return {
    id: TEC1G_FRONT_PANEL_ID,
    width: WIDTH,
    height: 720,
    lightCount: TEC1G_LIGHT_COUNT,
    raster: { x: 30, y: 14, width: WIDTH - 60, height: 410 },
    elements
  };
}

export const TEC1G_FRONT_PANEL: FrontPanel = tec1gPanel();
