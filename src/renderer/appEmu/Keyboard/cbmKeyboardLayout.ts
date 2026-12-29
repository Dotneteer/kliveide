import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

/*
 * The keyboard the C64 and the VIC-20 share: every key with its place, what is printed on it, and what each printed
 * mark presses (`CbmKeyboard.tsx` draws it). The layout and legends are the C64's as the project author approved them
 * from a mockup (`dev/plans/commodore/IDE_INTEGRATION.md` step 7p, D-7.19); the VIC-20's caps carry the same
 * (`dev/plans/commodore/VIC20.md` step 9l). The shifted symbols and the front-face graphics come from each machine's own
 * KERNAL and character ROM (`c64KeyLegends.generated.ts`, `vic20KeyLegends.generated.ts`). The C= key carries the
 * Commodore logo and the function keys upper-case legends (the project author's review).
 */

/** A matrix key's characters (PETSCII) and the screen codes of its front-face graphics, if it has them */
export type CbmKeyLegend = {
  normal: number;
  shifted: number;
  cbm: number;
  cbmGlyph?: number;
  shiftGlyph?: number;
};

/** What a machine puts on the shared keyboard */
export type CbmKeyboardModel = {
  /** The machine's key codes; both machines name the keys alike */
  codes: KeyCodeSet;
  /** By key code: the KERNAL's tables */
  legends: readonly CbmKeyLegend[];
  /** The graphics' 8x8 bitmaps, by screen code */
  glyphs: Readonly<Record<number, readonly number[]>>;
  /** Main legends that differ from `CBM_KEYS`', by key name */
  main?: Readonly<Record<string, string>>;
  /** The digits that type nothing with CTRL, by key name: no colour name is printed on them */
  noColour?: readonly string[];
};

/** One key unit in the drawing */
export const U = 100;
/** The gap between two keys */
export const GAP = 8;
/** The well's padding around the keys */
export const PAD = 22;
/** The function keys' column */
const F_X = 16.75;
export const CBM_KEYBOARD_WIDTH = (F_X + 1.5) * U + PAD * 2;
export const CBM_KEYBOARD_HEIGHT = 5 * U + PAD * 2;

/** The colour names on the front of 1-0: CTRL with the key */
const COLOURS = ["BLK", "WHT", "RED", "CYN", "PUR", "GRN", "BLU", "YEL", "RVS ON", "RVS OFF"];

/** One key: its key code's name, the cap's legend (`|` breaks a line), its place and width in key units */
export type CbmKeyDef = {
  name: string;
  main: string;
  x: number;
  y: number;
  w: number;
  /** A word legend (CTRL, RETURN): smaller, centred */
  word?: boolean;
  /** A function key: light, its shifted function above */
  fkey?: string;
  /** The CTRL colour on the front of a number key */
  colour?: string;
  /** The Commodore key: the logo */
  logo?: boolean;
  /** SHIFT LOCK: latches the left SHIFT */
  lock?: boolean;
};

const k = (
  name: string,
  main: string,
  x: number,
  y: number,
  w = 1,
  more: Partial<CbmKeyDef> = {}
): CbmKeyDef => ({
  name,
  main,
  x,
  y,
  w,
  ...more
});
const word = (
  name: string,
  main: string,
  x: number,
  y: number,
  w = 1,
  more: Partial<CbmKeyDef> = {}
) => k(name, main, x, y, w, { word: true, ...more });

/** Every key, row by row as the machine has them */
export const CBM_KEYS: CbmKeyDef[] = [
  // --- Row 0: the left arrow, the digits, + - £, CLR/HOME, INST/DEL
  k("LeftArrow", "←", 0, 0),
  ...["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "N0"].map((n, i) =>
    k(n, n.slice(1), 1 + i, 0, 1, { colour: COLOURS[i] })
  ),
  k("Plus", "+", 11, 0),
  k("Minus", "−", 12, 0),
  k("Pound", "£", 13, 0),
  word("Home", "CLR|HOME", 14, 0),
  word("Del", "INST|DEL", 15, 0),
  // --- Row 1: CTRL, QWERTYUIOP, @ * ↑, RESTORE
  word("Ctrl", "CTRL", 0, 1, 1.5),
  ..."QWERTYUIOP".split("").map((c, i) => k(c, c, 1.5 + i, 1)),
  k("At", "@", 11.5, 1),
  k("Star", "*", 12.5, 1),
  k("UpArrow", "↑", 13.5, 1),
  word("Restore", "RESTORE", 14.5, 1, 1.5),
  // --- Row 2: RUN/STOP, SHIFT LOCK, ASDFGHJKL, : ; =, RETURN
  word("RunStop", "RUN|STOP", 0, 2),
  word("LShift", "SHIFT|LOCK", 1, 2, 1, { lock: true }),
  ..."ASDFGHJKL".split("").map((c, i) => k(c, c, 2 + i, 2)),
  k("Colon", ":", 11, 2),
  k("Semicolon", ";", 12, 2),
  k("Equal", "=", 13, 2),
  word("Return", "RETURN", 14, 2, 2),
  // --- Row 3: C=, SHIFT, ZXCVBNM , . /, SHIFT, the cursor keys
  k("Cbm", "", 0, 3, 1, { logo: true }),
  word("LShift", "SHIFT", 1, 3, 1.5),
  ..."ZXCVBNM".split("").map((c, i) => k(c, c, 2.5 + i, 3)),
  k("Comma", ",", 9.5, 3),
  k("Period", ".", 10.5, 3),
  k("Slash", "/", 11.5, 3),
  word("RShift", "SHIFT", 12.5, 3, 1.5),
  word("CrsrDown", "CRSR|↑↓", 14, 3),
  word("CrsrRight", "CRSR|←→", 15, 3),
  // --- Row 4: the space bar
  k("Space", "", 3, 4, 9),
  // --- The function keys: F1 and SHIFT for F2, and so on
  ...[
    ["F1", "F2"],
    ["F3", "F4"],
    ["F5", "F6"],
    ["F7", "F8"]
  ].map(([f, shifted], i) => k(f, f, F_X, i, 1.5, { fkey: shifted }))
];

/** The symbol printed above the main legend: the KERNAL's SHIFT character, and the caps' own for : ; ↑ */
export function cbmTopLegend(model: CbmKeyboardModel, def: CbmKeyDef): string | undefined {
  if (def.word || def.logo || def.fkey || def.name === "Space") return undefined;
  if (def.name === "Colon") return "[";
  if (def.name === "Semicolon") return "]";
  if (def.name === "UpArrow") return "π";
  const legend = model.legends[model.codes[def.name]];
  const s = legend?.shifted;
  return s !== undefined && s >= 0x21 && s < 0x40 && s !== legend.normal
    ? String.fromCharCode(s)
    : undefined;
}

/** The name on a digit's front, if CTRL does something with it on this machine */
export function cbmColourName(model: CbmKeyboardModel, def: CbmKeyDef): string | undefined {
  return model.noColour?.includes(def.name) ? undefined : def.colour;
}

/** The screen codes of the front-face graphics: C= on the left, SHIFT on the right */
export function cbmFrontGlyphs(
  model: CbmKeyboardModel,
  def: CbmKeyDef
): { cbm?: number; shift?: number } {
  if (
    def.word ||
    def.logo ||
    def.fkey ||
    def.colour ||
    def.name === "Space" ||
    def.name === "UpArrow"
  )
    return {};
  const legend = model.legends[model.codes[def.name]];
  return { cbm: legend?.cbmGlyph, shift: legend?.shiftGlyph };
}

/** A printed mark's place on a cap: the main legend, the one above it or on the right, the left graphic, the colour */
export type CbmKeyZone = "main" | "shift" | "cbm" | "ctrl";

/** The keys a mark presses, by name: its own key, and SHIFT, C= or CTRL with it */
export function cbmZoneKeys(name: string, zone: CbmKeyZone): string[] {
  const modifier = { main: undefined, shift: "LShift", cbm: "Cbm", ctrl: "Ctrl" }[zone];
  return modifier ? [name, modifier] : [name];
}
