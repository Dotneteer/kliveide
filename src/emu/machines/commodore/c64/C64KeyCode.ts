import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

/*
 * The C64's keys (`dev/research/commodore/C64_SYSTEM.md` §4.1), numbered `pa * 8 + pb`: the key joins CIA1
 * port A line `pa` (written to $DC00) to port B line `pb` (read from $DC01), as the core's `c64SetKey`
 * takes them. RESTORE is not in the matrix: it drives /NMI (§4.3), code `C64_RESTORE_CODE`.
 */

/** The code of RESTORE, outside the 64 matrix positions */
export const C64_RESTORE_CODE = 64;

export const C64KeyCode: KeyCodeSet = {
  // --- PA0
  Del: 0,
  Return: 1,
  CrsrRight: 2,
  F7: 3,
  F1: 4,
  F3: 5,
  F5: 6,
  CrsrDown: 7,
  // --- PA1
  N3: 8,
  W: 9,
  A: 10,
  N4: 11,
  Z: 12,
  S: 13,
  E: 14,
  LShift: 15,
  // --- PA2
  N5: 16,
  R: 17,
  D: 18,
  N6: 19,
  C: 20,
  F: 21,
  T: 22,
  X: 23,
  // --- PA3
  N7: 24,
  Y: 25,
  G: 26,
  N8: 27,
  B: 28,
  H: 29,
  U: 30,
  V: 31,
  // --- PA4
  N9: 32,
  I: 33,
  J: 34,
  N0: 35,
  M: 36,
  K: 37,
  O: 38,
  N: 39,
  // --- PA5
  Plus: 40,
  P: 41,
  L: 42,
  Minus: 43,
  Period: 44,
  Colon: 45,
  At: 46,
  Comma: 47,
  // --- PA6
  Pound: 48,
  Star: 49,
  Semicolon: 50,
  Home: 51,
  RShift: 52,
  Equal: 53,
  UpArrow: 54,
  Slash: 55,
  // --- PA7
  N1: 56,
  LeftArrow: 57,
  Ctrl: 58,
  N2: 59,
  Space: 60,
  Cbm: 61,
  Q: 62,
  RunStop: 63,
  // --- Outside the matrix
  Restore: C64_RESTORE_CODE
};
