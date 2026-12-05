import { useState } from "react";
import {
  Column,
  KeyboardButtonClickArgs,
  calculateKeyboardZoom,
  keyboardRootStyle
} from "./keyboard-common";
import { useAppServices } from "@appIde/services/AppServicesProvider";
import { useTheme } from "@renderer/theming/ThemeProvider";
import { KeyboardApi } from "./KeyboardPanel";
import { useKeyboard } from "./useKeyboard";
import { C64KeyCode } from "@emu/machines/commodore/c64/C64KeyCode";
import { C64_KEY_GLYPHS, C64_KEY_LEGENDS } from "./c64KeyLegends.generated";

/*
 * The C64 virtual keyboard (`dev/plans/commodore/IDE_INTEGRATION.md` step 7p, D-7.19): the breadbin C64's, its colours
 * from Evan-Amos's photo on Wikimedia Commons (File:Commodore-64-Computer-FL.jpg), its layout and legends as the
 * project author approved them from a mockup. The shifted symbols and the front-face graphics come from the machine:
 * the KERNAL's key tables and the character ROM (`c64KeyLegends.generated.ts`). The C= key carries the Commodore
 * logo and the function keys upper-case legends (the project author's review).
 *
 * Zones: the cap presses the key (the right button adds SHIFT); a shifted symbol above the main legend, and the right
 * graphic, press SHIFT with the key; the left graphic presses C= with it; a colour name on 1-0 presses CTRL with it.
 * SHIFT LOCK latches the left SHIFT until it is clicked again. RESTORE drives /NMI.
 */

/** One key unit in the drawing */
const U = 100;
/** The gap between two keys */
const GAP = 8;
/** The well's padding around the keys */
const PAD = 22;
/** The function keys' column */
const F_X = 16.75;
export const C64_KEYBOARD_WIDTH = (F_X + 1.5) * U + PAD * 2;
export const C64_KEYBOARD_HEIGHT = 5 * U + PAD * 2;

/** The colour names on the front of 1-0: CTRL with the key */
const COLOURS = ["BLK", "WHT", "RED", "CYN", "PUR", "GRN", "BLU", "YEL", "RVS ON", "RVS OFF"];

/** One key: its `C64KeyCode` name, the cap's legend (`|` breaks a line), its place and width in key units */
export type C64KeyDef = {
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
  more: Partial<C64KeyDef> = {}
): C64KeyDef => ({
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
  more: Partial<C64KeyDef> = {}
) => k(name, main, x, y, w, { word: true, ...more });

/** Every key, row by row as the machine has them */
export const C64_KEYS: C64KeyDef[] = [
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
export function c64TopLegend(def: C64KeyDef): string | undefined {
  if (def.word || def.logo || def.fkey || def.name === "Space") return undefined;
  if (def.name === "Colon") return "[";
  if (def.name === "Semicolon") return "]";
  if (def.name === "UpArrow") return "π";
  const legend = C64_KEY_LEGENDS[C64KeyCode[def.name]];
  const s = legend?.shifted;
  return s !== undefined && s >= 0x21 && s < 0x40 && s !== legend.normal
    ? String.fromCharCode(s)
    : undefined;
}

/** The screen codes of the front-face graphics: C= on the left, SHIFT on the right */
export function c64FrontGlyphs(def: C64KeyDef): { cbm?: number; shift?: number } {
  if (
    def.word ||
    def.logo ||
    def.fkey ||
    def.colour ||
    def.name === "Space" ||
    def.name === "UpArrow"
  )
    return {};
  const legend = C64_KEY_LEGENDS[C64KeyCode[def.name]];
  return { cbm: legend?.cbmGlyph, shift: legend?.shiftGlyph };
}

const FONT = "Helvetica, Arial, sans-serif";

type Zone = "main" | "shift" | "cbm" | "ctrl";

/** An 8x8 character ROM glyph at (x, y), `size` wide */
function Glyph({
  code,
  x,
  y,
  size,
  fill
}: {
  code: number;
  x: number;
  y: number;
  size: number;
  fill: string;
}) {
  const rows = C64_KEY_GLYPHS[code] ?? [];
  const px = size / 8;
  const cells: JSX.Element[] = [];
  rows.forEach((bits, r) => {
    for (let c = 0; c < 8; c++) {
      if (bits & (0x80 >> c))
        cells.push(<rect key={`${r}-${c}`} x={x + c * px} y={y + r * px} width={px} height={px} />);
    }
  });
  return <g fill={fill}>{cells}</g>;
}

/** The Commodore logo: the open C and its two flags, `size` across, centred at (cx, cy) */
function CommodoreLogo({
  cx,
  cy,
  size,
  fill
}: {
  cx: number;
  cy: number;
  size: number;
  fill: string;
}) {
  const R = size / 2;
  const r = R * 0.56;
  const a = (deg: number) => (deg * Math.PI) / 180;
  const pt = (rad: number, deg: number) =>
    `${(cx + rad * Math.cos(a(deg))).toFixed(2)} ${(cy - rad * Math.sin(a(deg))).toFixed(2)}`;
  // --- The C: a thick ring open to the right between 32° and -32°
  const ring = `M ${pt(R, 32)} A ${R} ${R} 0 1 0 ${pt(R, -32)} L ${pt(r, -32)} A ${r} ${r} 0 1 1 ${pt(r, 32)} Z`;
  // --- The flags: right of the C's centre, the upper one cut square, the lower one with a slanted end
  const fx = cx + r * 0.15;
  const fw = R * 0.95;
  const fh = R * 0.4;
  const g = R * 0.07;
  const upper = `M ${fx} ${cy - g - fh} H ${fx + fw} L ${fx + fw - fh} ${cy - g} H ${fx} Z`;
  const lower = `M ${fx} ${cy + g} H ${fx + fw - fh} L ${fx + fw} ${cy + g + fh} H ${fx} Z`;
  return (
    <g fill={fill}>
      <path d={ring} />
      <path d={upper} />
      <path d={lower} />
    </g>
  );
}

type Props = {
  width: number;
  height: number;
  apiLoaded?: (api: KeyboardApi) => void;
};

export const C64Keyboard = ({ width, height, apiLoaded }: Props) => {
  const { machineService } = useAppServices();
  const theme = useTheme();
  const zoom = calculateKeyboardZoom(width, height, C64_KEYBOARD_WIDTH, C64_KEYBOARD_HEIGHT);
  const { isPressed } = useKeyboard(apiLoaded);
  const [hover, setHover] = useState<string | undefined>();
  const [shiftLocked, setShiftLocked] = useState(false);

  const color = (token: string) => theme.getThemeProperty(token);
  const caseColor = color("--bgcolor-keyboardc64");
  const well = color("--bgcolor-keyboardc64-well");
  const brown = {
    face: color("--bgcolor-keyc64"),
    edge: color("--color-keyc64-edge"),
    pressed: color("--bgcolor-hilitedc64"),
    ink: color("--color-keyc64-main"),
    highlight: color("--color-keyc64-highlight")
  };
  const light = {
    face: color("--bgcolor-keyc64-f"),
    edge: color("--color-keyc64-f-edge"),
    pressed: color("--bgcolor-hilitedc64-f"),
    ink: color("--color-keyc64-f-main"),
    highlight: color("--color-keyc64-f-highlight")
  };

  const machine = () => machineService.getMachineController()?.machine;
  const appliedZoom = zoom <= 0 ? 0.05 : zoom;

  /** Mouse handlers of a zone that presses `code` */
  const zoneProps = (id: string, code: number, zone: Zone) => ({
    "data-zone": zone,
    style: { cursor: "pointer" },
    onMouseEnter: () => setHover(`${id}:${zone}`),
    onMouseLeave: () => setHover(undefined),
    onMouseDown: (e: React.MouseEvent) =>
      handleClick({ code, keyCategory: zone, button: e.button, down: true }),
    onMouseUp: (e: React.MouseEvent) =>
      handleClick({ code, keyCategory: zone, button: e.button, down: false })
  });

  const keys = C64_KEYS.map((def) => {
    const look = def.fkey ? light : brown;
    const w = def.w * U - GAP;
    const h = U - GAP;
    const code = C64KeyCode[def.name];
    const id = `${def.name}-${def.x}-${def.y}`;
    // --- SHIFT LOCK shows its latch; the SHIFT key beside it only its own presses
    const down = def.lock
      ? shiftLocked
      : isPressed(code) && !(def.name === "LShift" && shiftLocked);
    const ink = (z: Zone) => (hover === `${id}:${z}` ? look.highlight : look.ink);
    const cx = w / 2;
    const top = c64TopLegend(def);
    const { cbm, shift } = c64FrontGlyphs(def);

    let label: JSX.Element | null = null;
    if (def.logo) {
      label = <CommodoreLogo cx={cx} cy={40} size={40} fill={ink("main")} />;
    } else if (def.fkey) {
      label = (
        <text x={18} y={62} fontSize={26} fontWeight={600} fill={ink("main")}>
          {def.main}
        </text>
      );
    } else if (def.word) {
      const lines = def.main.split("|");
      label = (
        <text
          x={cx}
          y={lines.length > 1 ? 30 : 40}
          fontSize={16}
          fontWeight={600}
          textAnchor="middle"
          letterSpacing={0.5}
          fill={ink("main")}
        >
          {lines.map((l, i) => (
            <tspan key={i} x={cx} dy={i ? 19 : 0}>
              {l}
            </tspan>
          ))}
        </text>
      );
    } else if (def.main) {
      label = (
        <text
          x={top ? w - 30 : cx}
          y={top ? 52 : 44}
          fontSize={30}
          fontWeight={600}
          textAnchor="middle"
          fill={ink("main")}
        >
          {def.main}
        </text>
      );
    }

    return (
      <g
        key={id}
        transform={`translate(${(PAD + def.x * U + GAP / 2).toFixed(1)} ${(PAD + def.y * U + GAP / 2).toFixed(1)})`}
        data-c64-key={def.name}
      >
        <g {...(def.lock ? lockProps(id) : zoneProps(id, code, "main"))}>
          <rect width={w} height={h} rx={9} fill={look.edge} />
          <rect
            x={7}
            y={4}
            width={w - 14}
            height={h - 12}
            rx={7}
            fill={down ? look.pressed : look.face}
          />
          {label}
        </g>
        {top && (
          <g {...zoneProps(id, code, "shift")}>
            <rect x={12} y={8} width={30} height={28} fill="transparent" />
            <text x={24} y={30} fontSize={21} textAnchor="middle" fill={ink("shift")}>
              {top}
            </text>
          </g>
        )}
        {def.fkey && (
          <g {...zoneProps(id, code, "shift")}>
            <rect x={w - 56} y={6} width={48} height={32} fill="transparent" />
            <text
              x={w - 18}
              y={32}
              fontSize={20}
              fontWeight={600}
              textAnchor="end"
              fill={ink("shift")}
            >
              {def.fkey}
            </text>
          </g>
        )}
        {def.colour && (
          <g {...zoneProps(id, code, "ctrl")}>
            <rect x={8} y={h - 30} width={w - 16} height={22} fill="transparent" />
            <text
              x={cx}
              y={h - 16}
              fontSize={12}
              textAnchor="middle"
              letterSpacing={0.5}
              fill={ink("ctrl")}
            >
              {def.colour}
            </text>
          </g>
        )}
        {cbm !== undefined && (
          <g {...zoneProps(id, code, "cbm")}>
            <rect x={10} y={h - 40} width={30} height={30} fill="transparent" />
            <Glyph code={cbm} x={14} y={h - 36} size={22} fill={ink("cbm")} />
          </g>
        )}
        {shift !== undefined && (
          <g {...zoneProps(id, code, "shift")}>
            <rect x={w - 40} y={h - 40} width={30} height={30} fill="transparent" />
            <Glyph code={shift} x={w - 36} y={h - 36} size={22} fill={ink("shift")} />
          </g>
        )}
      </g>
    );
  });

  return (
    <Column width="auto" style={keyboardRootStyle}>
      <svg
        width={C64_KEYBOARD_WIDTH * appliedZoom}
        height={C64_KEYBOARD_HEIGHT * appliedZoom}
        viewBox={`0 0 ${C64_KEYBOARD_WIDTH.toFixed(0)} ${C64_KEYBOARD_HEIGHT.toFixed(0)}`}
        fontFamily={FONT}
        onContextMenu={(e) => e.preventDefault()}
        style={{ flexShrink: 0 }}
      >
        <rect width="100%" height="100%" rx={12} fill={well} stroke={caseColor} strokeWidth={4} />
        {keys}
      </svg>
    </Column>
  );

  /** SHIFT LOCK: a click latches the left SHIFT, the next one lets it go */
  function lockProps(id: string) {
    return {
      "data-zone": "lock",
      style: { cursor: "pointer" },
      onMouseEnter: () => setHover(`${id}:main`),
      onMouseLeave: () => setHover(undefined),
      onMouseDown: () => {
        const m = machine();
        if (!m) return;
        const latched = !shiftLocked;
        m.setKeyStatus(C64KeyCode.LShift, latched);
        setShiftLocked(latched);
      }
    };
  }

  /**
   * A click on a zone: the cap holds the key (and SHIFT on the right button); a shifted legend or graphic holds SHIFT
   * with it, a C= graphic C=, a colour name CTRL. A latched SHIFT LOCK keeps the left SHIFT down.
   */
  function handleClick(e: KeyboardButtonClickArgs): void {
    const m = machine();
    if (!m || m.getKeyQueueLength() > 0) return;
    const setKeys = (down: boolean, ...codes: number[]) =>
      codes.forEach((c) => {
        if (!down && c === C64KeyCode.LShift && shiftLocked) return;
        m.setKeyStatus(c, down);
      });
    const zone = e.keyCategory as Zone;
    if (zone === "shift") setKeys(e.down, e.code, C64KeyCode.LShift);
    else if (zone === "cbm") setKeys(e.down, e.code, C64KeyCode.Cbm);
    else if (zone === "ctrl") setKeys(e.down, e.code, C64KeyCode.Ctrl);
    else if (e.code === C64KeyCode.LShift || e.code === C64KeyCode.RShift || e.button === 0)
      setKeys(e.down, e.code);
    else setKeys(e.down, e.code, C64KeyCode.LShift);
  }
};
