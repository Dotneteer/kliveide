/*
 * The C64 keyboard matrix (`dev/research/commodore/C64_SYSTEM.md` §4.1): a key joins CIA1 port A line `pa`
 * (written to $DC00) to port B line `pb` (read from $DC01).
 */
export type C64Key = { pa: number; pb: number };

const MATRIX: string[][] = [
  ["DEL", "RETURN", "RIGHT", "F7", "F1", "F3", "F5", "DOWN"],
  ["3", "W", "A", "4", "Z", "S", "E", "LSHIFT"],
  ["5", "R", "D", "6", "C", "F", "T", "X"],
  ["7", "Y", "G", "8", "B", "H", "U", "V"],
  ["9", "I", "J", "0", "M", "K", "O", "N"],
  ["+", "P", "L", "-", ".", ":", "@", ","],
  ["POUND", "*", ";", "HOME", "RSHIFT", "=", "UP_ARROW", "/"],
  ["1", "LEFT_ARROW", "CTRL", "2", " ", "CBM", "Q", "STOP"]
];

/** Every key by name: letters and digits as themselves, the rest as in `MATRIX` */
export const C64_KEYS: Record<string, C64Key> = {};
MATRIX.forEach((row, pa) => row.forEach((name, pb) => (C64_KEYS[name] = { pa, pb })));

/** The characters SHIFT plus a key types (the keycaps' upper legends) */
const SHIFTED: Record<string, string> = {
  "!": "1",
  '"': "2",
  "#": "3",
  $: "4",
  "%": "5",
  "&": "6",
  "'": "7",
  "(": "8",
  ")": "9",
  "<": ",",
  ">": ".",
  "?": "/",
  "[": ":",
  "]": ";"
};

/**
 * The keys that type `char` in the C64's upper-case/graphics mode: letters in either case type the
 * capital; "\n" is RETURN
 */
export function keysForChar(char: string): C64Key[] {
  if (char === "\n") return [C64_KEYS.RETURN];
  const upper = char.toUpperCase();
  if (C64_KEYS[upper] && upper.length === 1) return [C64_KEYS[upper]];
  const base = SHIFTED[char];
  if (base) return [C64_KEYS.LSHIFT, C64_KEYS[base]];
  throw new Error(`No C64 key types '${char}'`);
}
