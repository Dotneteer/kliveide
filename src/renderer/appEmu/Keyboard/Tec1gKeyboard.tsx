import { calculateKeyboardZoom, Column, keyboardRootStyle } from "./keyboard-common";
import { useAppServices } from "@appIde/services/AppServicesProvider";
import { KeyboardApi } from "./KeyboardPanel";
import { useKeyboard } from "./useKeyboard";
import { TEC1G_FIRST_MATRIX_KEY, TEC1G_MATRIX_LAYOUT } from "@emu/machines/tec1g/Tec1gKeyCode";

/*
 * The TEC-1G's matrix keyboard (`dev/plans/TEC1G_PLAN.md` §3.6, D12), shown in the keyboard split while CONFIG K
 * selects it. It is drawn as the matrix itself, RP §6.2's table: a row per address line (A8 top), a column per data
 * bit (D0 left), the legends of MON3's table and the keyboard schematics. A cell with no key stays empty. The colours
 * are the front panel's device colours, the keypad's faces: the keyboard plugs into the same board.
 *
 * The legends are the board's print (device legends), never translated, like the other virtual keyboards'.
 */

const LEGENDS: Record<string, string> = {
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
  Quote: "'",
  Comma: ",",
  Minus: "-",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Equal: "=",
  Backslash: "\\"
};
const FUNCTION_KEYS = new Set(["Shift", "Ctrl", "Fn", "Caps", "Del", "Tab", "Enter", "Esc", "Space"]);

const KEY = 64;
const GAP = 8;
const LABEL = 56;
const MARGIN = 16;
export const TEC1G_KEYBOARD_WIDTH = MARGIN * 2 + LABEL + 8 * KEY + 7 * GAP;
export const TEC1G_KEYBOARD_HEIGHT = MARGIN * 2 + 28 + 8 * KEY + 7 * GAP;

type Props = {
  width: number;
  height: number;
  apiLoaded?: (api: KeyboardApi) => void;
};

export const Tec1gKeyboard = ({ width, height, apiLoaded }: Props) => {
  const { machineService } = useAppServices();
  const zoom = calculateKeyboardZoom(width, height, TEC1G_KEYBOARD_WIDTH, TEC1G_KEYBOARD_HEIGHT);
  const { isPressed } = useKeyboard(apiLoaded);
  const appliedZoom = zoom <= 0 ? 0.05 : zoom;

  const press = (code: number, down: boolean) => {
    const m = machineService.getMachineController()?.machine;
    if (!m || m.getKeyQueueLength() > 0) return;
    m.setKeyStatus(code, down);
  };

  const top = MARGIN + 28;
  const left = MARGIN + LABEL;
  return (
    <Column width="auto" style={keyboardRootStyle}>
      <svg
        width={TEC1G_KEYBOARD_WIDTH * appliedZoom}
        height={TEC1G_KEYBOARD_HEIGHT * appliedZoom}
        viewBox={`0 0 ${TEC1G_KEYBOARD_WIDTH} ${TEC1G_KEYBOARD_HEIGHT}`}
        onContextMenu={(e) => e.preventDefault()}
        style={{ flexShrink: 0 }}
        data-tec1g-keyboard=""
      >
        <rect width="100%" height="100%" rx={12} fill="var(--device-front-panel)" stroke="var(--device-front-panel-edge)" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
          <text
            key={`d${c}`}
            x={left + c * (KEY + GAP) + KEY / 2}
            y={MARGIN + 16}
            fontSize={16}
            textAnchor="middle"
            fill="var(--device-front-panel-label)"
          >
            {`D${c}`}
          </text>
        ))}
        {TEC1G_MATRIX_LAYOUT.map((row, r) => (
          <g key={r}>
            <text
              x={MARGIN + LABEL - 12}
              y={top + r * (KEY + GAP) + KEY / 2}
              fontSize={16}
              textAnchor="end"
              dominantBaseline="central"
              fill="var(--device-front-panel-label)"
            >
              {`A${8 + r}`}
            </text>
            {row.map((name, c) => {
              if (!name) return null;
              const code = TEC1G_FIRST_MATRIX_KEY + r * 8 + c;
              const x = left + c * (KEY + GAP);
              const y = top + r * (KEY + GAP);
              const fn = FUNCTION_KEYS.has(name);
              const legend = LEGENDS[name] ?? name.toUpperCase();
              const face = isPressed(code)
                ? "var(--accent-device-pressed-front-panel)"
                : fn
                  ? "var(--device-front-panel-key-function)"
                  : "var(--device-front-panel-key-digit)";
              return (
                <g
                  key={name}
                  data-tec1g-key={name}
                  style={{ cursor: "pointer" }}
                  onMouseDown={(e) => e.button === 0 && press(code, true)}
                  onMouseUp={() => press(code, false)}
                  onMouseLeave={() => isPressed(code) && press(code, false)}
                >
                  <rect x={x} y={y} width={KEY} height={KEY} rx={7} fill={face} stroke="var(--device-front-panel-key-edge)" />
                  <text
                    x={x + KEY / 2}
                    y={y + KEY / 2}
                    fontSize={legend.length > 2 ? 15 : 24}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--device-front-panel-key-legend)"
                  >
                    {legend}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </Column>
  );
};
