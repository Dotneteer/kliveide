import { useState } from "react";
import { Column, calculateKeyboardZoom, keyboardRootStyle } from "./keyboard-common";
import { useAppServices } from "@appIde/services/AppServicesProvider";
import { useTheme } from "@renderer/theming/ThemeProvider";
import { KeyboardApi } from "./KeyboardPanel";
import { useKeyboard } from "./useKeyboard";
import {
  CBM_KEYBOARD_HEIGHT,
  CBM_KEYBOARD_WIDTH,
  CBM_KEYS,
  cbmColourName,
  cbmFrontGlyphs,
  cbmTopLegend,
  cbmZoneKeys,
  GAP,
  PAD,
  U,
  type CbmKeyboardModel,
  type CbmKeyZone
} from "./cbmKeyboardLayout";

/*
 * The virtual keyboard of the C64 and the VIC-20 (`cbmKeyboardLayout.ts` has the keys and legends; `C64Keyboard.tsx` and
 * `Vic20Keyboard.tsx` give the machine's own).
 *
 * Zones: the cap presses the key (the right button adds SHIFT); a shifted symbol above the main legend, and the right
 * graphic, press SHIFT with the key; the left graphic presses C= with it; a colour name on 1-0 presses CTRL with it.
 * SHIFT LOCK latches the left SHIFT until it is clicked again. RESTORE drives /NMI.
 */

const FONT = "Helvetica, Arial, sans-serif";

/** An 8x8 character ROM glyph at (x, y), `size` wide */
function Glyph({
  rows,
  x,
  y,
  size,
  fill
}: {
  rows: readonly number[];
  x: number;
  y: number;
  size: number;
  fill: string;
}) {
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

/**
 * The Commodore logo as the keycaps have it, in one colour, `size` across and centred at (cx, cy): a C whose opening is
 * cut straight down, and right of the cut two flags that reach past the C's circle, a notch between their ends
 */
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
  // --- Everything in parts of the C's outer radius; the flags end 1.14 from its centre
  const R = size / 2.14;
  const left = cx - size / 2 + R;
  const at = (x: number, y: number) => `${(left + x * R).toFixed(2)} ${(cy + y * R).toFixed(2)}`;
  const inner = 0.55;
  const cut = 0.28;
  const outerY = Math.sqrt(1 - cut * cut);
  const innerY = Math.sqrt(inner * inner - cut * cut);
  const ring =
    `M ${at(cut, -outerY)} A ${R} ${R} 0 1 0 ${at(cut, outerY)} L ${at(cut, innerY)} ` +
    `A ${inner * R} ${inner * R} 0 1 1 ${at(cut, -innerY)} Z`;
  /** A flag above (-1) or below (1) the middle: its long edge is the outer one */
  const flag = (side: 1 | -1) =>
    `M ${at(0.3, side * 0.055)} L ${at(0.75, side * 0.055)} L ${at(1.14, side * 0.44)} L ${at(0.3, side * 0.44)} Z`;
  return (
    <g fill={fill}>
      <path d={ring} />
      <path d={flag(-1)} />
      <path d={flag(1)} />
    </g>
  );
}

/** The machine whose colour tokens are used: `--bgcolor-key<suffix>` and the others (`componentAliases.ts`) */
export type CbmKeyboardColours = "c64" | "vic20";

type Props = {
  model: CbmKeyboardModel;
  colours: CbmKeyboardColours;
  width: number;
  height: number;
  apiLoaded?: (api: KeyboardApi) => void;
};

export const CbmKeyboard = ({ model, colours, width, height, apiLoaded }: Props) => {
  const { machineService } = useAppServices();
  const theme = useTheme();
  const zoom = calculateKeyboardZoom(width, height, CBM_KEYBOARD_WIDTH, CBM_KEYBOARD_HEIGHT);
  const { isPressed } = useKeyboard(apiLoaded);
  const [hover, setHover] = useState<string | undefined>();
  const [shiftLocked, setShiftLocked] = useState(false);

  const color = (token: string) => theme.getThemeProperty(token);
  const caseColor = color(`--bgcolor-keyboard${colours}`);
  const well = color(`--bgcolor-keyboard${colours}-well`);
  const lookOf = (kind: "" | "-f") => ({
    face: color(`--bgcolor-key${colours}${kind}`),
    edge: color(`--color-key${colours}${kind}-edge`),
    pressed: color(`--bgcolor-hilited${colours}${kind}`),
    ink: color(`--color-key${colours}${kind}-main`),
    highlight: color(`--color-key${colours}${kind}-highlight`)
  });
  const characterKey = lookOf("");
  const functionKey = lookOf("-f");
  const { codes } = model;

  const machine = () => machineService.getMachineController()?.machine;
  const appliedZoom = zoom <= 0 ? 0.05 : zoom;

  /** Mouse handlers of a zone of the key `name` */
  const zoneProps = (id: string, name: string, zone: CbmKeyZone) => ({
    "data-zone": zone,
    style: { cursor: "pointer" },
    onMouseEnter: () => setHover(`${id}:${zone}`),
    onMouseLeave: () => setHover(undefined),
    onMouseDown: (e: React.MouseEvent) => press(name, zone, e.button, true),
    onMouseUp: (e: React.MouseEvent) => press(name, zone, e.button, false)
  });

  const keys = CBM_KEYS.map((def) => {
    const look = def.fkey ? functionKey : characterKey;
    const w = def.w * U - GAP;
    const h = U - GAP;
    const code = codes[def.name];
    const id = `${def.name}-${def.x}-${def.y}`;
    // --- SHIFT LOCK shows its latch; the SHIFT key beside it only its own presses
    const down = def.lock
      ? shiftLocked
      : isPressed(code) && !(def.name === "LShift" && shiftLocked);
    const ink = (z: CbmKeyZone) => (hover === `${id}:${z}` ? look.highlight : look.ink);
    const cx = w / 2;
    const mainLegend = model.main?.[def.name] ?? def.main;
    const top = cbmTopLegend(model, def);
    const colourName = cbmColourName(model, def);
    const { cbm, shift } = cbmFrontGlyphs(model, def);

    let label: JSX.Element | null = null;
    if (def.logo) {
      label = <CommodoreLogo cx={cx} cy={40} size={40} fill={ink("main")} />;
    } else if (def.fkey) {
      label = (
        <text x={18} y={62} fontSize={26} fontWeight={600} fill={ink("main")}>
          {mainLegend}
        </text>
      );
    } else if (def.word) {
      const lines = mainLegend.split("|");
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
    } else if (mainLegend) {
      label = (
        <text
          x={top ? w - 30 : cx}
          y={top ? 52 : 44}
          fontSize={30}
          fontWeight={600}
          textAnchor="middle"
          fill={ink("main")}
        >
          {mainLegend}
        </text>
      );
    }

    return (
      <g
        key={id}
        transform={`translate(${(PAD + def.x * U + GAP / 2).toFixed(1)} ${(PAD + def.y * U + GAP / 2).toFixed(1)})`}
        data-cbm-key={def.name}
      >
        <g {...(def.lock ? lockProps(id) : zoneProps(id, def.name, "main"))}>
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
          <g {...zoneProps(id, def.name, "shift")}>
            <rect x={12} y={8} width={30} height={28} fill="transparent" />
            <text x={24} y={30} fontSize={21} textAnchor="middle" fill={ink("shift")}>
              {top}
            </text>
          </g>
        )}
        {def.fkey && (
          <g {...zoneProps(id, def.name, "shift")}>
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
        {colourName && (
          <g {...zoneProps(id, def.name, "ctrl")}>
            <rect x={8} y={h - 30} width={w - 16} height={22} fill="transparent" />
            <text
              x={cx}
              y={h - 16}
              fontSize={12}
              textAnchor="middle"
              letterSpacing={0.5}
              fill={ink("ctrl")}
            >
              {colourName}
            </text>
          </g>
        )}
        {cbm !== undefined && (
          <g {...zoneProps(id, def.name, "cbm")}>
            <rect x={10} y={h - 40} width={30} height={30} fill="transparent" />
            <Glyph rows={model.glyphs[cbm]} x={14} y={h - 36} size={22} fill={ink("cbm")} />
          </g>
        )}
        {shift !== undefined && (
          <g {...zoneProps(id, def.name, "shift")}>
            <rect x={w - 40} y={h - 40} width={30} height={30} fill="transparent" />
            <Glyph rows={model.glyphs[shift]} x={w - 36} y={h - 36} size={22} fill={ink("shift")} />
          </g>
        )}
      </g>
    );
  });

  return (
    <Column width="auto" style={keyboardRootStyle}>
      <svg
        width={CBM_KEYBOARD_WIDTH * appliedZoom}
        height={CBM_KEYBOARD_HEIGHT * appliedZoom}
        viewBox={`0 0 ${CBM_KEYBOARD_WIDTH.toFixed(0)} ${CBM_KEYBOARD_HEIGHT.toFixed(0)}`}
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
        m.setKeyStatus(codes.LShift, latched);
        setShiftLocked(latched);
      }
    };
  }

  /**
   * A click on a zone: the cap holds the key (and SHIFT on the right button); a shifted legend or graphic holds SHIFT
   * with it, a C= graphic C=, a colour name CTRL. A latched SHIFT LOCK keeps the left SHIFT down.
   */
  function press(name: string, zone: CbmKeyZone, button: number, down: boolean): void {
    const m = machine();
    if (!m || m.getKeyQueueLength() > 0) return;
    const shifted = zone === "main" && button !== 0 && name !== "LShift" && name !== "RShift";
    for (const key of cbmZoneKeys(name, shifted ? "shift" : zone)) {
      if (!down && key === "LShift" && shiftLocked) continue;
      m.setKeyStatus(codes[key], down);
    }
  }
};
