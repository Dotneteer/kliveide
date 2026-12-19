import { ZxSpectrumChars } from "@common/machines/char-codes";

/*
 * Spectrum BASIC text to the tokenised form the ROM stores
 * (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, B4; dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md §5):
 * the inverse of `basicListing.ts`'s decoder, for putting a `.bas` file on a disk, for the disk
 * export's loader, and under the Sinclair BASIC listing reader (`sinclairListing.ts`).
 *
 * A line is its number (2 bytes, high first), the length of the rest (2 bytes, low first), the
 * tokenised text and ENTER ($0D). A keyword becomes its token (the token table is `char-codes.ts`'s
 * own); a number literal stays as its digits and is followed by $0E and the value in the ROM's 5-byte
 * form: the small-integer form (0, sign, low, high, 0) for whole numbers up to 65535, the floating
 * form (exponent + 128, 4 mantissa bytes with the sign in place of the always-set top bit)
 * otherwise. Text in quotes and after REM is copied as it is. Each parameter of a DEF FN is followed
 * by $0E and five bytes, the room the ROM keeps for the argument (zeros here).
 *
 * Keywords are matched case-insensitively, longest first, and only as whole words: `TOTAL` is a
 * variable, not `TO` + `TAL`. `GOTO`, `GOSUB`, `DEFFN` and `RANDOMISE` are accepted for `GO TO`,
 * `GO SUB`, `DEF FN` and `RANDOMIZE`.
 *
 * The core (`tokenizeUnits`) reads "units": a character code and whether it is raw. The listing
 * reader turns escapes (`\{17}`, `\a`, ...) into raw units, which are copied as they are and never
 * take part in a keyword, a number or a string's quotes. Every output byte records the unit it came
 * from, so a position in the bytes maps back to the source.
 *
 * Decimal fractions are converted exactly here; the ROM's own conversion can differ in the last
 * bits (0.5 is 7F 7F FF FF FF there). The listing's Build takes the ROM's bytes (plan §4.1).
 */

/** Why a line could not be tokenised */
export class BasicTokenizeError extends Error {
  constructor (
    readonly lineIndex: number,
    message: string,
    /** The listing reader's code for it (`compiler.sinclair.<code>`) and its parameters */
    readonly code?: string,
    readonly args?: Record<string, string>,
    /** The units it covers, when it came from `tokenizeUnits` */
    readonly unitStart?: number,
    readonly unitEnd?: number
  ) {
    super(message);
    this.name = "BasicTokenizeError";
  }
}

export type TokenizeOptions = {
  /** Accept the 128K/+3 keywords SPECTRUM ($A3) and PLAY ($A4) */
  plus128?: boolean;
  /**
   * Leave out the hidden 5-byte forms after number literals. The ROM adds them when it checks a
   * line's syntax, which stops at REM: text after a REM keeps its numbers as digits only - and
   * TR-DOS, which reads its command after `REM :`, reports "Nonsense in BASIC" on a $0E there.
   * DEF FN's parameter slots are left out too.
   */
  noHiddenNumbers?: boolean;
  /** Drop one space typed before a keyword, as the 128 BASIC editor does (plan §4.1.2) */
  dropSpaceBeforeKeyword?: boolean;
};

/** One character of a line: its Spectrum code, and whether an escape gave it (copied, never parsed) */
export type TokenUnit = { code: number; raw?: boolean };

/** A tokenised line body, each byte with the index of the unit it came from */
export type TokenizedUnits = { bytes: number[]; origins: number[] };

type Keyword = { text: string; token: number; alpha: boolean; pattern: RegExp };

let keywords48: Keyword[] | undefined;
let keywords128: Keyword[] | undefined;

function keyword (text: string, token: number): Keyword {
  // --- "OPEN #", "CLOSE #", "GO TO", "DEF FN": a space inside the keyword may be any run of spaces
  const source = text.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&").replace(/ /g, " *");
  return { text, token, alpha: /[A-Z]$/.test(text), pattern: new RegExp(`^${source}`) };
}

function keywordTable (plus128: boolean): Keyword[] {
  const build = () => {
    const list: Keyword[] = [];
    for (let code = 0xa5; code <= 0xff; code++) {
      const text = ZxSpectrumChars[code]?.t;
      if (text) list.push(keyword(text, code));
    }
    list.push(keyword("GOTO", 0xec));
    list.push(keyword("GOSUB", 0xed));
    list.push(keyword("DEFFN", 0xce));
    list.push(keyword("RANDOMISE", 0xf9));
    return list;
  };
  if (!keywords48) keywords48 = build().sort((a, b) => b.text.length - a.text.length);
  if (!plus128) return keywords48;
  if (!keywords128) {
    keywords128 = [...keywords48, keyword("SPECTRUM", 0xa3), keyword("PLAY", 0xa4)].sort(
      (a, b) => b.text.length - a.text.length
    );
  }
  return keywords128;
}

const isAlnumCode = (code: number | undefined) =>
  code !== undefined && ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a));
const isLetterCode = (code: number | undefined) =>
  code !== undefined && ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a));

/** A number in the ROM's 5-byte form */
export function basicNumberBytes (value: number): number[] {
  if (Number.isInteger(value) && Math.abs(value) <= 65535) {
    const magnitude = Math.abs(value);
    if (value >= 0) return [0x00, 0x00, magnitude & 0xff, magnitude >> 8, 0x00];
    // --- The small-integer form of a negative number holds it as 65536 + value
    const stored = (65536 + value) & 0xffff;
    return [0x00, 0xff, stored & 0xff, stored >> 8, 0x00];
  }
  if (value === 0) return [0, 0, 0, 0, 0];
  if (!Number.isFinite(value)) throw new RangeError(`${value} is out of the Spectrum's number range`);
  const negative = value < 0;
  let magnitude = Math.abs(value);
  let exponent = Math.floor(Math.log2(magnitude)) + 1;
  let mantissa = Math.round((magnitude / 2 ** exponent) * 2 ** 32);
  if (mantissa >= 2 ** 32) {
    exponent++;
    mantissa = Math.round((magnitude / 2 ** exponent) * 2 ** 32);
  }
  if (exponent + 128 > 255 || exponent + 128 < 1) {
    throw new RangeError(`${value} is out of the Spectrum's number range`);
  }
  magnitude = mantissa;
  const bytes = [(magnitude >>> 24) & 0xff, (magnitude >>> 16) & 0xff, (magnitude >>> 8) & 0xff, magnitude & 0xff];
  bytes[0] = negative ? bytes[0] | 0x80 : bytes[0] & 0x7f;
  return [exponent + 128, ...bytes];
}

/** The value a 5-byte form holds */
export function basicNumberValue (bytes: ArrayLike<number>): number {
  if (bytes[0] === 0) {
    const word = bytes[2] | (bytes[3] << 8);
    return bytes[1] === 0xff ? word - 65536 : word;
  }
  const mantissa = ((bytes[1] | 0x80) * 2 ** 24) + (bytes[2] << 16) + (bytes[3] << 8) + bytes[4];
  const value = (mantissa / 2 ** 32) * 2 ** (bytes[0] - 128);
  return bytes[1] & 0x80 ? -value : value;
}

/** The text of a unit run (non-raw, ASCII) from `at`, at most `max` characters */
function plainText (units: TokenUnit[], at: number, max: number): string {
  let text = "";
  for (let i = at; i < units.length && text.length < max; i++) {
    const unit = units[i];
    if (unit.raw || unit.code > 0x7f) break;
    text += String.fromCharCode(unit.code);
  }
  return text;
}

function matchKeyword (units: TokenUnit[], at: number, table: Keyword[]): { token: number; end: number } | undefined {
  const upper = plainText(units, at, 16).toUpperCase();
  if (!upper) return undefined;
  for (const kw of table) {
    const match = kw.pattern.exec(upper);
    if (!match) continue;
    const end = at + match[0].length;
    if (kw.alpha && isAlnumCode(units[end]?.code)) continue;
    return { token: kw.token, end };
  }
  return undefined;
}

/** Whether the 6 units from `at` are a hidden number written out with escapes ($0E and 5 bytes) */
function isKeptHiddenNumber (units: TokenUnit[], at: number): boolean {
  if (at + 6 > units.length || units[at].code !== 0x0e) return false;
  for (let k = at; k < at + 6; k++) if (!units[k].raw) return false;
  return true;
}

/** Whether the reader would read a keyword at `at` of `units` (for the listing writer) */
export function keywordAt (units: TokenUnit[], at: number, plus128 = false): boolean {
  if (isAlnumCode(units[at - 1]?.code)) return false;
  return !!matchKeyword(units, at, keywordTable(plus128));
}

/** A line body's units, tokenised (without the ENTER) */
export function tokenizeUnits (units: TokenUnit[], options: TokenizeOptions = {}, lineIndex = 0): TokenizedUnits {
  const table = keywordTable(!!options.plus128);
  const bytes: number[] = [];
  const origins: number[] = [];
  const push = (code: number, origin: number) => {
    bytes.push(code & 0xff);
    origins.push(origin);
  };
  const fail = (code: string, message: string, start: number, end: number, args: Record<string, string> = {}) => {
    throw new BasicTokenizeError(lineIndex, message, code, args, start, end);
  };
  const hidden = (value: number, origin: number, start: number) => {
    let form: number[] = [];
    try {
      form = basicNumberBytes(value);
    } catch {
      fail("S011", `${value} is out of the Spectrum's number range`, start, origin + 1, {
        number: plainText(units, start, origin + 1 - start)
      });
    }
    push(0x0e, origin);
    for (const b of form) push(b, origin);
  };

  let i = 0;
  let afterBin = false;
  // --- DEF FN: 1 = after the keyword (the function's name), 2 = in its parameter list
  let defFn = 0;
  while (i < units.length) {
    const unit = units[i];
    const ch = unit.code;

    // --- An escape's byte, copied as it is
    if (unit.raw) {
      push(ch, i);
      i++;
      afterBin = false;
      continue;
    }

    if (ch > 0xff) fail("S002", `"${String.fromCharCode(ch)}" is not a Spectrum character`, i, i + 1, { char: String.fromCharCode(ch) });

    // --- A string: copied to its closing quote ("" stands for one quote)
    if (ch === 0x22) {
      let j = i + 1;
      const isQuote = (k: number) => units[k] && !units[k].raw && units[k].code === 0x22;
      while (j < units.length && !(isQuote(j) && !isQuote(j + 1))) j += isQuote(j) ? 2 : 1;
      if (j >= units.length) fail("S001", "A string is not closed", i, units.length);
      for (let k = i; k <= j; k++) push(units[k].code, k);
      i = j + 1;
      afterBin = false;
      continue;
    }

    // --- A keyword, as a whole word
    if (!isAlnumCode(units[i - 1]?.code) || !isLetterCode(ch)) {
      const kw = matchKeyword(units, i, table);
      if (kw) {
        // --- The space typed before it, which the 128 editor does not store
        if (
          options.dropSpaceBeforeKeyword &&
          bytes.length > 0 &&
          bytes[bytes.length - 1] === 0x20 &&
          !units[origins[origins.length - 1]].raw
        ) {
          bytes.pop();
          origins.pop();
        }
        push(kw.token, i);
        i = kw.end;
        // --- The listing puts a space after a keyword; the one typed is not stored
        if (units[i] && !units[i].raw && units[i].code === 0x20) i++;
        if (kw.token === 0xea) {
          // --- REM: the rest of the line as it is
          for (; i < units.length; i++) push(units[i].code, i);
        }
        afterBin = kw.token === 0xc4;
        defFn = kw.token === 0xce ? 1 : defFn === 2 ? 2 : 0;
        continue;
      }
    }

    // --- A number literal (not part of a name such as A1)
    if ((/[0-9]/.test(String.fromCharCode(ch)) || (ch === 0x2e && /[0-9]/.test(String.fromCharCode(units[i + 1]?.code ?? 0)))) && !isAlnumCode(units[i - 1]?.code)) {
      const text = plainText(units, i, 64);
      // --- BIN 0x...: what typing could store, BIN with the value's binary digits (plan §4.1.6)
      const hex = afterBin ? /^0x([0-9a-f]+)/i.exec(text) : null;
      if (hex) {
        const value = parseInt(hex[1], 16);
        const end = i + hex[0].length;
        if (value > 0xffff) fail("S012", `BIN ${hex[0]} does not fit in 16 bits`, i, end, { number: hex[0] });
        const digits = value.toString(2);
        for (const c of digits) push(c.charCodeAt(0), end - 1);
        if (!options.noHiddenNumbers && !isKeptHiddenNumber(units, end)) hidden(value, end - 1, i);
        i = end;
        afterBin = false;
        continue;
      }
      const match = afterBin ? /^[01]+/.exec(text) : /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/i.exec(text);
      if (match) {
        const literal = match[0];
        for (let k = 0; k < literal.length; k++) push(literal.charCodeAt(k), i + k);
        const end = i + literal.length;
        if (!options.noHiddenNumbers && !isKeptHiddenNumber(units, end)) {
          hidden(afterBin ? parseInt(literal, 2) : parseFloat(literal), end - 1, i);
        }
        i = end;
        afterBin = false;
        continue;
      }
    }

    afterBin = false;
    push(ch, i);
    i++;

    // --- DEF FN's parameters: each letter (and its $) gets the room for its argument
    if (defFn === 1) {
      if (ch === 0x28) defFn = 2;
      else if (!isLetterCode(ch) && ch !== 0x24 && ch !== 0x20) defFn = 0;
    } else if (defFn === 2) {
      if (ch === 0x29 || ch === 0x3a) defFn = 0;
      else if (isLetterCode(ch)) {
        if (units[i] && !units[i].raw && units[i].code === 0x24) {
          push(0x24, i);
          i++;
        }
        if (!options.noHiddenNumbers && !isKeptHiddenNumber(units, i)) {
          push(0x0e, i - 1);
          for (let k = 0; k < 5; k++) push(0, i - 1);
        }
      }
    }
  }
  return { bytes, origins };
}

/** Plain text as units; anything outside 7-bit ASCII is refused */
function textUnits (text: string, lineIndex: number): TokenUnit[] {
  return Array.from(text, (ch) => {
    const code = ch.codePointAt(0)!;
    if (code > 0x7f) throw new BasicTokenizeError(lineIndex, `"${ch}" is not a Spectrum character`, "S002", { char: ch });
    return { code };
  });
}

/** One line's text after its number, tokenised (without the ENTER) */
export function tokenizeStatementText (text: string, options: TokenizeOptions = {}, lineIndex = 0): number[] {
  try {
    return tokenizeUnits(textUnits(text, lineIndex), options, lineIndex).bytes;
  } catch (err) {
    // --- The callers of the text form show the message with the text it was about
    if (err instanceof BasicTokenizeError && err.code === "S001") {
      throw new BasicTokenizeError(lineIndex, `A string is not closed: ${text}`, err.code, err.args);
    }
    throw err;
  }
}

/**
 * A program's text (one statement line per text line, each starting with its number) tokenised as
 * the ROM stores the program
 */
export function tokenizeBasicProgram (source: string, options: TokenizeOptions = {}): Uint8Array {
  const out: number[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const match = /^(\d+)\s*(.*)$/.exec(line);
    if (!match) throw new BasicTokenizeError(index, `A program line must start with its number: ${line}`);
    const number = parseInt(match[1], 10);
    if (number < 1 || number > 9999) throw new BasicTokenizeError(index, `Line number ${number} is out of 1..9999`);
    const body = [...tokenizeStatementText(match[2], options, index), 0x0d];
    out.push(number >> 8, number & 0xff, body.length & 0xff, body.length >> 8, ...body);
  });
  return new Uint8Array(out);
}
