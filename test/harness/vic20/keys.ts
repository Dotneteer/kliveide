/*
 * The VIC-20 keyboard matrix: a key joins VIA2 port B line `pb` (written to $9120) to port A line `pa` (read from
 * $9121). The positions are the running KERNAL's own: each was pressed at the READY prompt and named by the PETSCII
 * code the KERNAL put into its keyboard buffer, or by the bit it set in $028D for SHIFT, CBM and CTRL
 * (`test/vic20-hw/keyboard.test.ts` repeats it).
 */
export type Vic20Key = { pb: number; pa: number };

const MATRIX: string[][] = [
  ["1", "3", "5", "7", "9", "+", "POUND", "DEL"],
  ["LEFT_ARROW", "W", "R", "Y", "I", "P", "*", "RETURN"],
  ["CTRL", "A", "D", "G", "J", "L", ";", "RIGHT"],
  ["STOP", "LSHIFT", "X", "V", "N", ",", "/", "DOWN"],
  [" ", "Z", "C", "B", "M", ".", "RSHIFT", "F1"],
  ["CBM", "S", "F", "H", "K", ":", "=", "F3"],
  ["Q", "E", "T", "U", "O", "@", "UP_ARROW", "F5"],
  ["2", "4", "6", "8", "0", "-", "HOME", "F7"]
];

/** Every key by name: letters and digits as themselves, the rest as in `MATRIX` */
export const VIC20_KEYS: Record<string, Vic20Key> = {};
MATRIX.forEach((row, pb) => row.forEach((name, pa) => (VIC20_KEYS[name] = { pb, pa })));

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

/** The keys that type `char` in upper-case/graphics mode: letters in either case type the capital; "\n" is RETURN */
export function keysForChar(char: string): Vic20Key[] {
  if (char === "\n") return [VIC20_KEYS.RETURN];
  const upper = char.toUpperCase();
  if (upper.length === 1 && VIC20_KEYS[upper]) return [VIC20_KEYS[upper]];
  const base = SHIFTED[char];
  if (base) return [VIC20_KEYS.LSHIFT, VIC20_KEYS[base]];
  throw new Error(`No VIC-20 key types '${char}'`);
}
