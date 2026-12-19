import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CharacterLcd,
  CharacterLcdState,
  FrontPanel,
  FrontPanelElement,
  PanelKeyDef
} from "@common/frontPanel/frontPanelTypes";
import type { FrontPanelKeyFace, FrontPanelLedColour } from "@common/frontPanel/frontPanelColours";
import {
  characterLcdCellRows,
  characterLcdGeometry,
  digitLegendAt,
  digitShapes,
  groupLabelAt,
  keypadKeys,
  ledBarRects,
  ledCircle,
  type Point
} from "@common/frontPanel/frontPanelGeometry";
import styles from "./FrontPanelView.module.scss";

/*
 * A machine's front panel, drawn in place of the screen (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4,
 * `dev/ai/front-panel-machines.md`): one SVG scaled to the emulator area, its shapes from
 * `frontPanelGeometry.ts`.
 *
 * React renders the panel once. Each frame, `update()` writes every light's opacity straight into its SVG
 * element through refs, so 50 frames a second cause no re-render (§4.2). A key re-renders only when its
 * pressed state changes. A character LCD is one path of lit dots per cell, rewritten only when that cell's dots
 * change.
 */

/** What the emulator panel drives */
export type FrontPanelApi = {
  /** Shows the lights at the brightness the indicator buffer gives (0-255 per light), and the LCD's state */
  update(brightness: ArrayLike<number>, lcd?: CharacterLcdState): void;
  /** A key went down or up from the PC keyboard: the panel shows it pressed */
  signKeyStatus(code: number, down: boolean): void;
};

type Props = {
  panel: FrontPanel;
  /** A key clicked on the panel went down or up */
  onKey: (code: number, down: boolean) => void;
  apiLoaded?: (api: FrontPanelApi) => void;
};

const ledOn = (c: FrontPanelLedColour) => `var(--indicator-led-${c}-on)`;
const ledOff = (c: FrontPanelLedColour) => `var(--indicator-led-${c}-off)`;
const keyFill = (face: FrontPanelKeyFace) => `var(--device-front-panel-key-${face})`;
const points = (pts: readonly Point[]) => pts.map(([x, y]) => `${x},${y}`).join(" ");

/** The path of a cell's dots whose bits are set in `rows` (bit 4 the leftmost) */
function lcdDotsPath(lcd: CharacterLcd, cell: number, rows: readonly number[]): string {
  const g = characterLcdGeometry(lcd);
  const s = g.dotSize.toFixed(2);
  let d = "";
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 5; column++) {
      if (!(rows[row] & (0x10 >> column))) continue;
      const [x, y] = g.dotAt(cell, row, column);
      d += `M${x.toFixed(2)} ${y.toFixed(2)}h${s}v${s}h-${s}z`;
    }
  }
  return d;
}
const ALL_DOTS = [0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f];

export const FrontPanelView = ({ panel, onKey, apiLoaded }: Props) => {
  // --- The lit shape(s) of every light, by light number; a light may have several shapes
  const lightRefs = useRef<SVGElement[][]>([]);
  const lastShown = useRef<Int16Array>(new Int16Array(panel.lightCount).fill(-1));
  // --- The LCD's lit-dot path per cell, and the dots each one shows now
  const lcd = panel.elements.find((e): e is CharacterLcd => e.kind === "characterLcd");
  const lcdCellRefs = useRef<SVGPathElement[]>([]);
  const lcdShown = useRef<string[]>([]);
  const [pressed, setPressed] = useState<ReadonlySet<number>>(new Set());
  // --- Keys held by the pointer, released when it leaves or lifts
  const pointerKey = useRef<number | undefined>(undefined);

  const api = useMemo<FrontPanelApi>(
    () => ({
      update(brightness, lcdState) {
        if (lcd) {
          const cellShown = lcdShown.current;
          for (let cell = 0; cell < lcd.columns * lcd.rows; cell++) {
            const rows = characterLcdCellRows(lcdState, cell);
            const key = rows.join(",");
            if (cellShown[cell] === key) continue;
            cellShown[cell] = key;
            lcdCellRefs.current[cell]?.setAttribute("d", lcdDotsPath(lcd, cell, rows));
          }
        }
        const shown = lastShown.current;
        const refs = lightRefs.current;
        for (let i = 0; i < shown.length; i++) {
          const b = brightness[i] ?? 0;
          if (shown[i] === b) continue;
          shown[i] = b;
          const opacity = (b / 255).toFixed(3);
          refs[i]?.forEach((el) => el.setAttribute("opacity", opacity));
        }
      },
      signKeyStatus(code, down) {
        setPressed((prev) => {
          if (prev.has(code) === down) return prev;
          const next = new Set(prev);
          if (down) next.add(code);
          else next.delete(code);
          return next;
        });
      }
    }),
    [lcd]
  );

  useEffect(() => {
    lastShown.current = new Int16Array(panel.lightCount).fill(-1);
    lcdShown.current = [];
    apiLoaded?.(api);
  }, [api, apiLoaded, panel]);

  const registerLight = (light: number) => (el: SVGElement | null) => {
    if (!el) return;
    const list = (lightRefs.current[light] ??= []);
    if (!list.includes(el)) list.push(el);
  };

  const press = (code: number, down: boolean) => {
    if (down) pointerKey.current = code;
    else if (pointerKey.current === code) pointerKey.current = undefined;
    else return;
    api.signKeyStatus(code, down);
    onKey(code, down);
  };

  const renderKey = (key: PanelKeyDef, x: number, y: number, width: number, height: number) => (
    <g
      key={`key-${key.code}`}
      data-key-code={key.code}
      className={pressed.has(key.code) ? `${styles.key} ${styles.pressed}` : styles.key}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // --- Captured, so a key lifts even when the pointer leaves it; a pointer already gone cannot be
        try {
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        } catch {
          // --- Released by pointerup instead
        }
        press(key.code, true);
      }}
      onPointerUp={() => press(key.code, false)}
      onPointerCancel={() => press(key.code, false)}
      onLostPointerCapture={() => press(key.code, false)}
    >
      <rect className={styles.keyFace} x={x} y={y} width={width} height={height} rx={7} fill={keyFill(key.face)} />
      <text
        className={styles.keyLegend}
        x={x + width / 2}
        y={y + height / 2}
        dominantBaseline="central"
        textAnchor="middle"
        fontSize={key.legend.length > 2 ? 13 : 20}
      >
        {key.legend}
      </text>
    </g>
  );

  const renderDigit = (d: Extract<FrontPanelElement, { kind: "sevenSegmentDigit" }>) => {
    const shapes = digitShapes(d);
    const legend = d.legend ? digitLegendAt(d) : undefined;
    return (
      <g key={`digit-${d.firstLight}`}>
        {legend && (
          <text className={styles.windowLegend} x={legend.x} y={legend.y} fontSize={10} textAnchor="middle">
            {d.legend}
          </text>
        )}
        {shapes.segments.map((pts, s) => (
          <g key={s}>
            <polygon points={points(pts)} fill={ledOff(d.colour)} />
            <polygon ref={registerLight(d.firstLight + s)} points={points(pts)} fill={ledOn(d.colour)} opacity={0} />
          </g>
        ))}
        <circle cx={shapes.point.cx} cy={shapes.point.cy} r={shapes.point.r} fill={ledOff(d.colour)} />
        <circle
          ref={registerLight(d.firstLight + 7)}
          cx={shapes.point.cx}
          cy={shapes.point.cy}
          r={shapes.point.r}
          fill={ledOn(d.colour)}
          opacity={0}
        />
      </g>
    );
  };

  // --- The filter's top, for the group labels above it
  const windowTop = panel.elements.find((e) => e.kind === "displayWindow")?.y ?? 0;

  const renderElement = (e: FrontPanelElement, i: number) => {
    switch (e.kind) {
      case "displayWindow":
        return (
          <rect key={i} x={e.x} y={e.y} width={e.width} height={e.height} rx={6} fill="var(--device-front-panel-window)" />
        );
      case "digitGroup": {
        const at = groupLabelAt(e, windowTop);
        return (
          <g key={i}>
            <text className={styles.panelLabel} x={at.x} y={at.y} fontSize={13} textAnchor="middle">
              {e.label}
            </text>
            {e.digits.map(renderDigit)}
          </g>
        );
      }
      case "sevenSegmentDigit":
        return renderDigit(e);
      case "led": {
        const c = ledCircle(e);
        return (
          <g key={i}>
            <circle cx={c.cx} cy={c.cy} r={c.r} fill={ledOff(e.colour)} stroke="var(--device-front-panel-edge)" />
            <circle ref={registerLight(e.light)} cx={c.cx} cy={c.cy} r={c.r} fill={ledOn(e.colour)} opacity={0} />
            {e.label && (
              <text className={styles.panelLabel} x={c.cx + c.r + 8} y={c.cy} dominantBaseline="central" fontSize={13}>
                {e.label}
              </text>
            )}
          </g>
        );
      }
      case "ledBar":
        return (
          <g key={i}>
            {ledBarRects(e).map((r) => (
              <g key={r.light}>
                <rect x={r.x} y={r.y} width={r.width} height={r.height} rx={1.5} fill={ledOff(e.colour)} stroke="var(--device-front-panel-edge)" />
                <rect ref={registerLight(r.light)} x={r.x} y={r.y} width={r.width} height={r.height} rx={1.5} fill={ledOn(e.colour)} opacity={0} />
              </g>
            ))}
          </g>
        );
      case "keypad":
        return <g key={i}>{keypadKeys(e).map((k) => renderKey(k.key, k.x, k.y, k.width, k.height))}</g>;
      case "key":
        return renderKey(e, e.x, e.y, e.width, e.height);
      case "characterLcd": {
        const g = characterLcdGeometry(e);
        const cells = Array.from({ length: e.columns * e.rows }, (_, cell) => cell);
        return (
          <g key={i} data-character-lcd>
            <rect x={g.bezel.x} y={g.bezel.y} width={g.bezel.width} height={g.bezel.height} rx={6} fill="var(--device-lcd-bezel)" />
            <rect x={g.glass.x} y={g.glass.y} width={g.glass.width} height={g.glass.height} fill="var(--device-lcd-glass)" />
            <path d={cells.map((cell) => lcdDotsPath(e, cell, ALL_DOTS)).join("")} fill="var(--device-lcd-dot-off)" />
            {cells.map((cell) => (
              <path
                key={cell}
                ref={(el) => {
                  if (el) lcdCellRefs.current[cell] = el;
                }}
                d=""
                fill="var(--device-lcd-dot-on)"
              />
            ))}
          </g>
        );
      }
      case "label":
        return (
          <text key={i} className={styles.panelLabel} x={e.x} y={e.y} fontSize={e.size}>
            {e.text}
          </text>
        );
    }
  };

  return (
    <div className={styles.host}>
      <svg
        className={styles.panel}
        data-front-panel={panel.id}
        viewBox={`0 0 ${panel.width} ${panel.height}`}
        preserveAspectRatio="xMidYMid meet"
        onContextMenu={(e) => e.preventDefault()}
      >
        <rect
          x={1}
          y={1}
          width={panel.width - 2}
          height={panel.height - 2}
          rx={12}
          fill="var(--device-front-panel)"
          stroke="var(--device-front-panel-edge)"
        />
        {panel.elements.map(renderElement)}
      </svg>
    </div>
  );
};
