/*
 * Text as the Commodore machines encode it: PETSCII, the codes CHROUT, BASIC strings and the keyboard use, and
 * screen codes, the ones screen memory holds. The 6502 assembler's `petscii()` and `scrcode()` functions use it.
 *
 * Letters follow the lower/upper-case character set, as ca65's C64 target does: `a`-`z` are $41-$5A and `A`-`Z`
 * $C1-$DA. In the start-up upper-case/graphics set the former show as capitals, the latter as graphics.
 */

/** The ASCII characters whose PETSCII code differs, but for the letters (the codes observed from ca65 2.19's output) */
const SPECIAL_CODES: Record<string, number> = {
  // --- PETSCII has no line feed: a new line is RETURN
  "\n": 0x0d,
  "\\": 0xbf,
  _: 0xa4,
  "`": 0xad,
  "{": 0xb3,
  "|": 0xdd,
  "}": 0xab,
  "~": 0xb1,
  // --- PETSCII's own characters outside Latin-1
  "↑": 0x5e,
  "←": 0x5f,
  π: 0xff
};

/**
 * The PETSCII code of a character. The codes $00-$1F (but the line feed) and $7F-$FF stay as they are, so a string
 * can hold control codes (`\x93` clears the screen).
 * @returns The code, or undefined for a character PETSCII has not
 */
export function charToPetscii(char: string): number | undefined {
  const special = SPECIAL_CODES[char];
  if (special !== undefined) return special;
  const code = char.charCodeAt(0);
  if (code > 0xff) return undefined;
  if (code >= 0x61 && code <= 0x7a) return code - 0x20;
  if (code >= 0x41 && code <= 0x5a) return code + 0x80;
  return code;
}

/**
 * The screen code that shows a PETSCII code's character
 * @returns The screen code, or undefined for a control code ($00-$1F, $80-$9F), which has no character
 */
export function petsciiToScreenCode(petscii: number): number | undefined {
  if (petscii < 0x20 || (petscii >= 0x80 && petscii < 0xa0)) return undefined;
  if (petscii < 0x40) return petscii;
  if (petscii < 0x60) return petscii - 0x40;
  if (petscii < 0x80) return petscii - 0x20;
  if (petscii < 0xc0) return petscii - 0x40;
  // --- $FF is π's second code: the character of $DE
  return petscii === 0xff ? 0x5e : petscii - 0x80;
}
