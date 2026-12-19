import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

import { Tec1KeyCode } from "../tec1/Tec1KeyCode";

/**
 * The TEC-1G's keys (`dev/plans/TEC1G_PLAN.md` §3.6):
 * - the hex keypad is the TEC-1's, the same 74C923 codes (RP §6.1); Fn is the TEC-1B's Shift, on D5 (RP §5.2), so it
 *   keeps that code;
 * - the matrix keyboard's keys are `TEC1G_FIRST_MATRIX_KEY` + row * 8 + column, row 0 being A8 and column 0 D0
 *   (RP §6.2), named `M_<legend>`;
 * - the joystick's are `TEC1G_FIRST_JOYSTICK_KEY` + its column bit (RP §6.3), named `J_<direction>`;
 * - a PC key is `TEC1G_FIRST_PC_KEY` + its index in `TEC1G_PC_KEYS`, named `PC_<code>`: the machine sends it to the
 *   hex pad, the matrix or the joystick as the board's switches say (`Tec1gKeyMappings.ts`).
 */

/** The matrix layout, row by row (A8-A15), column by column (D0-D7); undefined where no key is wired (RP §6.2) */
export const TEC1G_MATRIX_LAYOUT: readonly (readonly (string | undefined)[])[] = [
  ["Shift", "Ctrl", "Fn", "Up", "Down", "Left", "Right", "Caps"],
  ["Del", "Tab", "Enter", undefined, "Esc", "Space", "Quote", "Comma"],
  ["Minus", "Period", "Slash", "0", "1", "2", "3", "4"],
  ["5", "6", "7", "8", "9", undefined, "Semicolon", undefined],
  ["Equal", undefined, undefined, undefined, "A", "B", "C", "D"],
  ["E", "F", "G", "H", "I", "J", "K", "L"],
  ["M", "N", "O", "P", "Q", "R", "S", "T"],
  ["U", "V", "W", "X", "Y", "Z", undefined, "Backslash"]
];

/** The joystick's column bits (RP §6.3: pins 1-4 and 6 on D0-D4) */
export const TEC1G_JOYSTICK_BITS = { Up: 0, Down: 1, Left: 2, Right: 3, Fire: 4 } as const;

/** The first code that is not a key of the encoder (RESET, Fn) */
export const TEC1G_FIRST_SWITCH_KEY = 0x20;
/** The first matrix key's code */
export const TEC1G_FIRST_MATRIX_KEY = 0x40;
/** The first joystick key's code */
export const TEC1G_FIRST_JOYSTICK_KEY = 0x80;
/** The first PC key's code */
export const TEC1G_FIRST_PC_KEY = 0x100;

/** Where a PC key goes: the hex-pad key with CONFIG K off, the matrix key with K on, the joystick when plugged in */
export type Tec1gPcKey = { code: string; hex?: string; matrix?: string; joystick?: keyof typeof TEC1G_JOYSTICK_BITS };

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const digits = "0123456789".split("");
const hexOf = (ch: string) => (/^[0-9]$/.test(ch) ? `N${ch}` : /^[A-F]$/.test(ch) ? ch : undefined);
const NUMPAD_JOYSTICK: Record<string, Tec1gPcKey["joystick"]> = { "8": "Up", "2": "Down", "4": "Left", "6": "Right", "0": "Fire" };

/**
 * Every PC key the TEC-1G takes (plan §3.6, D12): with K off the TEC-1's mapping (0-9 and A-F, Enter or G is GO, Tab
 * is AD, `+`/`=` and `-`, Shift is Fn); with K on each key goes to the matrix key in its place (Backspace and Delete
 * are Del, Alt is Fn); the numeric keypad's 8 4 6 2 and 0 go to the joystick when one is plugged in, never the arrows.
 */
export const TEC1G_PC_KEYS: readonly Tec1gPcKey[] = [
  ...letters.map((l) => ({ code: `Key${l}`, hex: l === "G" ? "Go" : hexOf(l), matrix: `M_${l}` })),
  ...digits.map((d) => ({ code: `Digit${d}`, hex: hexOf(d), matrix: `M_${d}` })),
  ...digits.map((d) => ({ code: `Numpad${d}`, hex: hexOf(d), matrix: `M_${d}`, joystick: NUMPAD_JOYSTICK[d] })),
  { code: "Enter", hex: "Go", matrix: "M_Enter" },
  { code: "NumpadEnter", hex: "Go", matrix: "M_Enter" },
  { code: "Tab", hex: "Ad", matrix: "M_Tab" },
  { code: "Equal", hex: "Plus", matrix: "M_Equal" },
  { code: "NumpadAdd", hex: "Plus" },
  { code: "Minus", hex: "Minus", matrix: "M_Minus" },
  { code: "NumpadSubtract", hex: "Minus", matrix: "M_Minus" },
  { code: "ShiftLeft", hex: "Fn", matrix: "M_Shift" },
  { code: "ShiftRight", hex: "Fn", matrix: "M_Shift" },
  { code: "ControlLeft", matrix: "M_Ctrl" },
  { code: "ControlRight", matrix: "M_Ctrl" },
  { code: "AltLeft", matrix: "M_Fn" },
  { code: "AltRight", matrix: "M_Fn" },
  { code: "CapsLock", matrix: "M_Caps" },
  { code: "ArrowUp", matrix: "M_Up" },
  { code: "ArrowDown", matrix: "M_Down" },
  { code: "ArrowLeft", matrix: "M_Left" },
  { code: "ArrowRight", matrix: "M_Right" },
  { code: "Backspace", matrix: "M_Del" },
  { code: "Delete", matrix: "M_Del" },
  { code: "Escape", matrix: "M_Esc" },
  { code: "Space", matrix: "M_Space" },
  { code: "Quote", matrix: "M_Quote" },
  { code: "Comma", matrix: "M_Comma" },
  { code: "Period", matrix: "M_Period" },
  { code: "Slash", matrix: "M_Slash" },
  { code: "Semicolon", matrix: "M_Semicolon" },
  { code: "Backslash", matrix: "M_Backslash" }
];

function matrixCodes(): KeyCodeSet {
  const codes: KeyCodeSet = {};
  TEC1G_MATRIX_LAYOUT.forEach((row, r) =>
    row.forEach((name, c) => {
      if (name) codes[`M_${name}`] = TEC1G_FIRST_MATRIX_KEY + r * 8 + c;
    })
  );
  return codes;
}

export const Tec1gKeyCode: KeyCodeSet = {
  ...Tec1KeyCode,
  Fn: Tec1KeyCode.Shift,
  ...matrixCodes(),
  ...Object.fromEntries(Object.entries(TEC1G_JOYSTICK_BITS).map(([name, bit]) => [`J_${name}`, TEC1G_FIRST_JOYSTICK_KEY + bit])),
  ...Object.fromEntries(TEC1G_PC_KEYS.map((k, i) => [`PC_${k.code}`, TEC1G_FIRST_PC_KEY + i]))
};
