import type { TypedKey } from "@common/input/typedKey";

/*
 * What the keyboard of a board's terminal sends (`dev/plans/Z80_MBC2_PLAN.md` §3.2): the character the user typed, on any host layout, and the VT100's
 * sequences for the cursor keys and PF1-PF4 (VT100 User Guide, chapter 3, "Keyboard").
 */

/** The terminal's modes the keyboard depends on, as `vt-terminal.c` numbers them */
export const VT_MODE_NEWLINE = 0x002;
export const VT_MODE_CURSOR_KEYS = 0x004;

const CURSOR_KEYS: Record<string, string> = { ArrowUp: "A", ArrowDown: "B", ArrowRight: "C", ArrowLeft: "D" };
/** F1-F4 stand for the VT100's four function keys */
const FUNCTION_KEYS: Record<string, string> = { F1: "P", F2: "Q", F3: "R", F4: "S" };
const NAMED_KEYS: Record<string, number> = { Tab: 0x09, Escape: 0x1b, Delete: 0x7f };

const bytesOf = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

/**
 * The bytes a key press sends; undefined when the terminal has nothing for it (a modifier alone, F5, `é`)
 * @param modes The terminal's modes
 * @param backspaceDeletes Backspace sends DEL (7Fh) instead of BS (08h)
 */
export function bytesOfTypedKey(typed: TypedKey, modes = 0, backspaceDeletes = false): number[] | undefined {
  const { key, ctrl, alt } = typed;
  if (key === "Enter") return modes & VT_MODE_NEWLINE ? [0x0d, 0x0a] : [0x0d];
  if (key === "Backspace") return [backspaceDeletes ? 0x7f : 0x08];
  if (Object.hasOwn(NAMED_KEYS, key)) return [NAMED_KEYS[key]];
  if (Object.hasOwn(CURSOR_KEYS, key)) return bytesOf(`\x1b${modes & VT_MODE_CURSOR_KEYS ? "O" : "["}${CURSOR_KEYS[key]}`);
  if (Object.hasOwn(FUNCTION_KEYS, key)) return bytesOf(`\x1bO${FUNCTION_KEYS[key]}`);
  if (key.length !== 1) return undefined;
  const code = key.charCodeAt(0);
  if (code < 0x20 || code > 0x7e) return undefined;
  // --- AltGr is Ctrl+Alt on Windows: what it types is a character, not a control code
  if (!ctrl || alt) return [code];
  // --- Ctrl+@, A-Z, [, \, ], ^ and _; Ctrl+Space is NUL, as on the VT100
  if (key === " ") return [0x00];
  const upper = key.toUpperCase().charCodeAt(0);
  return upper >= 0x40 && upper <= 0x5f ? [upper & 0x1f] : undefined;
}

/** The bytes a pasted text sends: a line's end is Enter's CR; what is not ASCII is left out */
export function bytesOfPastedText(text: string): number[] {
  return bytesOf(text.replace(/\r\n|\n/g, "\r")).filter((b) => (b >= 0x20 && b <= 0x7e) || b === 0x0d || b === 0x09);
}
