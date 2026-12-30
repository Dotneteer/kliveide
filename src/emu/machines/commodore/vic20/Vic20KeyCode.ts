import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

/*
 * The VIC-20's keys, numbered `pb * 8 + pa`: the key joins VIA2 port B line `pb` (written to $9120) to port A line `pa`
 * (read from $9121), as the core's `vic20SetKey` takes them. The positions are the running KERNAL's own
 * (`test/vic20-hw/keyboard.test.ts`); the names are the C64's, whose keyboard is the same. RESTORE is not in the
 * matrix: it drives VIA1's CA1, and so /NMI; its code is `VIC20_RESTORE_CODE`.
 */

/** The code of RESTORE, outside the 64 matrix positions */
export const VIC20_RESTORE_CODE = 64;

export const Vic20KeyCode: KeyCodeSet = {
  // --- PB0
  N1: 0,
  N3: 1,
  N5: 2,
  N7: 3,
  N9: 4,
  Plus: 5,
  Pound: 6,
  Del: 7,
  // --- PB1
  LeftArrow: 8,
  W: 9,
  R: 10,
  Y: 11,
  I: 12,
  P: 13,
  Star: 14,
  Return: 15,
  // --- PB2
  Ctrl: 16,
  A: 17,
  D: 18,
  G: 19,
  J: 20,
  L: 21,
  Semicolon: 22,
  CrsrRight: 23,
  // --- PB3
  RunStop: 24,
  LShift: 25,
  X: 26,
  V: 27,
  N: 28,
  Comma: 29,
  Slash: 30,
  CrsrDown: 31,
  // --- PB4
  Space: 32,
  Z: 33,
  C: 34,
  B: 35,
  M: 36,
  Period: 37,
  RShift: 38,
  F1: 39,
  // --- PB5
  Cbm: 40,
  S: 41,
  F: 42,
  H: 43,
  K: 44,
  Colon: 45,
  Equal: 46,
  F3: 47,
  // --- PB6
  Q: 48,
  E: 49,
  T: 50,
  U: 51,
  O: 52,
  At: 53,
  UpArrow: 54,
  F5: 55,
  // --- PB7
  N2: 56,
  N4: 57,
  N6: 58,
  N8: 59,
  N0: 60,
  Minus: 61,
  Home: 62,
  F7: 63,
  // --- Outside the matrix
  Restore: VIC20_RESTORE_CODE
};
