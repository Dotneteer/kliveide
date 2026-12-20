import { readSinclairListing, type SinclairBasicModel } from "@common/basic/sinclairListing";
import {
  basicNumberBytes,
  basicNumberValue,
  keywordAt,
  type TokenUnit
} from "@common/basic/spectrumBasicTokenizer";
import { ZxSpectrumChars } from "@common/machines/char-codes";

/*
 * The Sinclair BASIC listing writer (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D8): a program as the
 * ROM stores it, to the text of a listing that `readSinclairListing` reads back into the same bytes.
 *
 * - Keywords are written as the ROM lists them. The reader drops one space before a keyword and one
 *   after it, so a space the program really stores next to a keyword is written as two, and a
 *   separator is added where a keyword would run into a name.
 * - Printable ASCII is written as it is, the pound sign as a backquote, the copyright sign as `\*`,
 *   block graphics and UDGs as zmakebas's escapes, anything else (colour codes and their
 *   parameters, a token inside a string) as `\{n}`.
 * - A hidden number is left out when the digits give it (the same form for a whole number; the same
 *   value to the last bits for a fraction, which the ROM rounds its own way). Otherwise it is written
 *   out as `\{14}` and five bytes after the digits, which the reader keeps. DEF FN's parameter slots
 *   are left out: their contents only matter while FN runs.
 * - A run of letters that the reader would take for a keyword (a 48K variable called `to`), or digits
 *   with no hidden number after them, start with an escape, so they read back as letters and digits.
 *
 * What the reader cannot give back is written anyway and reported, never changed: a line number of 0
 * or above 9999, a line whose length does not end at its ENTER, a program that runs past its end,
 * lines out of order. Every line is read back as a check; a line that does not come back the same is
 * reported too.
 */

export type WriteListingOptions = {
  /** Whether $A3 and $A4 are SPECTRUM and PLAY (128 BASIC) or the UDGs T and U (48 BASIC) */
  model?: SinclairBasicModel;
  /** Comment lines for the top of the file (without the `#`), e.g. the machine and the time */
  headerComment?: string[];
  /** `#!name` */
  name?: string;
  /** `#!autostart` */
  autostart?: number;
};

/** Something the listing does not give back exactly: `compiler.sinclair.<code>` with `args` */
export type ListingWriteWarning = { code: string; args: Record<string, string> };

export type WrittenListing = {
  text: string;
  warnings: ListingWriteWarning[];
  /** How many hidden numbers were written out because their digits do not give them */
  keptNumbers: number;
  /** How many program lines were written */
  lineCount: number;
};

const isAlnum = (code: number | undefined) =>
  code !== undefined && ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a));
const isLetter = (code: number | undefined) =>
  code !== undefined && ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a));
const isDigit = (code: number | undefined) => code !== undefined && code >= 0x30 && code <= 0x39;

/** How many parameter bytes a control code takes (INK..OVER one, AT and TAB two) */
const controlParams = (code: number) => (code >= 0x10 && code <= 0x15 ? 1 : code === 0x16 || code === 0x17 ? 2 : 0);

/** A byte as listing text when it is not a keyword: printable ASCII, an escape */
function charText (code: number, model: SinclairBasicModel): string {
  if (code === 0x5c) return "\\\\";
  if (code === 0x60) return "`";
  if (code === 0x7f) return "\\*";
  if (code >= 0x20 && code < 0x7f) return String.fromCharCode(code);
  if (code >= 0x80 && code <= 0x8f) {
    const column = (top: number, bottom: number) =>
      code & top ? (code & bottom ? ":" : "'") : code & bottom ? "." : " ";
    return `\\${column(0x02, 0x08)}${column(0x01, 0x04)}`;
  }
  if (code >= 0x90 && (code <= 0xa2 || (model === 48 && code <= 0xa4))) return `\\${String.fromCharCode(0x61 + code - 0x90)}`;
  return `\\{${code}}`;
}

/** A program's bytes with the hidden 5-byte forms (outside strings and REM) left out */
function withoutHidden (bytes: ArrayLike<number>): number[] {
  const out: number[] = [];
  let inString = false;
  let inRem = false;
  let params = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (params > 0) {
      params--;
      out.push(b);
      continue;
    }
    if (!inRem && b === 0x22) inString = !inString;
    if (!inString && !inRem && b === 0xea) inRem = true;
    if (!inString && !inRem && b === 0x0e) {
      i += 5;
      continue;
    }
    params = controlParams(b);
    out.push(b);
  }
  return out;
}

/** Whether a hidden form is what the reader makes of the digits before it */
function digitsGive (literal: string, binary: boolean, hidden: number[]): boolean {
  const value = binary ? parseInt(literal, 2) : parseFloat(literal);
  let expected: number[];
  try {
    expected = basicNumberBytes(value);
  } catch {
    return false;
  }
  if (expected.every((b, i) => b === hidden[i])) return true;
  // --- A fraction: the ROM rounds its conversion its own way; the same value to the last bits
  if (expected[0] === 0 || hidden[0] === 0) return false;
  const stored = basicNumberValue(hidden);
  return Math.abs(stored - value) <= Math.abs(value) * 2 ** -30;
}

/** One line's body (without its ENTER) as listing text */
function lineText (body: number[], model: SinclairBasicModel): { text: string; kept: number } {
  type Piece = { text: string; kind: "stored" | "sep" };
  const pieces: Piece[] = [];
  const emit = (text: string, kind: Piece["kind"] = "stored") => pieces.push({ text, kind });
  const lastChar = () => {
    for (let p = pieces.length - 1; p >= 0; p--) if (pieces[p].text) return pieces[p].text[pieces[p].text.length - 1];
    return undefined;
  };
  const isKeyword = (b: number) => b >= 0xa5 || (model === 128 && (b === 0xa3 || b === 0xa4));

  // --- The body as the reader would see its units: keywords as non-letters, escapes as raw
  const units: TokenUnit[] = body.map((b) => (isKeyword(b) || b > 0x7f || b < 0x20 ? { code: 0x01, raw: true } : { code: b }));

  let kept = 0;
  let inString = false;
  let afterBin = false;
  // --- DEF FN: 1 = after the keyword, 2 = in its parameter list
  let defFn = 0;
  let literalStart = -1;
  for (let i = 0; i < body.length; i++) {
    const b = body[i];

    // --- REM: the rest as it is
    if (!inString && b === 0xea) {
      if (pieces.length && body[i - 1] === 0x20) emit(" ", "sep");
      else if (pieces.length && lastChar() !== " ") emit(" ", "sep");
      emit("REM");
      emit(" ", "sep");
      for (i++; i < body.length; i++) emit(charText(body[i], model));
      break;
    }

    // --- In a string: everything but its quotes as characters
    if (inString) {
      if (b === 0x22) inString = false;
      emit(b === 0x22 ? '"' : isKeyword(b) ? `\\{${b}}` : charText(b, model));
      continue;
    }

    // --- A hidden number
    if (b === 0x0e && i + 6 <= body.length) {
      const hidden = body.slice(i + 1, i + 6);
      const literal = literalStart >= 0 ? String.fromCharCode(...body.slice(literalStart, i)) : "";
      const isParameter = defFn === 2 && (isLetter(body[i - 1]) || body[i - 1] === 0x24);
      if (isParameter || (literal && digitsGive(literal, afterBin, hidden))) {
        // --- The reader makes it again
      } else {
        emit([0x0e, ...hidden].map((c) => `\\{${c}}`).join(""));
        kept++;
      }
      i += 5;
      literalStart = -1;
      afterBin = false;
      continue;
    }

    // --- A keyword
    if (isKeyword(b)) {
      const text = b === 0xa3 ? "SPECTRUM" : b === 0xa4 ? "PLAY" : (ZxSpectrumChars[b]?.t ?? "").toUpperCase();
      const alpha = /[A-Z]$/.test(text);
      const previous = lastChar();
      if (body[i - 1] === 0x20) emit(" ", "sep");
      else if (alpha && previous !== undefined && !/[ (]/.test(previous)) emit(" ", "sep");
      emit(text);
      const next = body[i + 1];
      if (next !== undefined && (alpha || next === 0x20)) emit(" ", "sep");
      afterBin = b === 0xc4;
      defFn = b === 0xce ? 1 : 0;
      literalStart = -1;
      continue;
    }

    // --- A control code and its parameters, all as bytes
    const params = controlParams(b);
    if (b < 0x20 || b > 0x7e) {
      emit(charText(b, model));
      for (let k = 0; k < params && i + 1 < body.length; k++) emit(`\\{${body[++i]}}`);
      literalStart = -1;
      continue;
    }

    // --- A number literal starts where the reader would start one
    const startsNumber = literalStart < 0 && !isAlnum(body[i - 1]) && (isDigit(b) || (b === 0x2e && isDigit(body[i + 1])));
    if (startsNumber) {
      const rest = String.fromCharCode(...body.slice(i, i + 64).filter((c) => c < 0x80));
      const match = afterBin ? /^[01]+/.exec(rest) : /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/i.exec(rest);
      const end = i + (match?.[0].length ?? 0);
      if (match && body[end] === 0x0e) {
        literalStart = i;
      } else {
        // --- Digits the ROM did not give a hidden number: the first as an escape keeps it so
        emit(`\\{${b}}`);
        literalStart = -1;
        continue;
      }
    } else if (!isDigit(b) && b !== 0x2e && !(literalStart >= 0 && /[eE+-]/.test(String.fromCharCode(b)))) {
      literalStart = -1;
    }

    // --- Letters the reader would take for a keyword
    if (isLetter(b) && !isAlnum(body[i - 1]) && keywordAt(units, i, model === 128)) {
      emit(`\\{${b}}`);
      continue;
    }

    if (b === 0x22) inString = true;
    emit(charText(b, model));
    if (defFn === 1 && b === 0x28) defFn = 2;
    else if (defFn === 2 && (b === 0x29 || b === 0x3a)) defFn = 0;
    else if (defFn === 1 && !isLetter(b) && b !== 0x24 && b !== 0x20) defFn = 0;
    if (!isDigit(b) && b !== 0x2e && b !== 0x20) afterBin = false;
  }

  // --- The reader drops the spaces at the end and the start of a line: stored ones become escapes
  while (pieces.length && pieces[pieces.length - 1].kind === "sep") pieces.pop();
  for (let p = pieces.length - 1; p >= 0 && (pieces[p].text === " " || pieces[p].text === "\\{32}"); p--) {
    if (pieces[p].kind === "stored") pieces[p].text = "\\{32}";
  }
  for (let p = 0; p < pieces.length && pieces[p].text === " "; p++) {
    if (pieces[p].kind === "sep") pieces[p].text = "";
    else pieces[p].text = "\\{32}";
  }
  return { text: pieces.map((p) => p.text).join(""), kept };
}

/**
 * Writes a program as a listing
 * @param program The program's bytes (PROG to VARS, or a tape block's program part)
 */
export function writeSinclairListing (program: ArrayLike<number>, options: WriteListingOptions = {}): WrittenListing {
  const model = options.model ?? 48;
  const warnings: ListingWriteWarning[] = [];
  const out: string[] = [];
  for (const line of options.headerComment ?? []) out.push(`# ${line}`);
  if (options.name !== undefined) out.push(`#!name "${options.name}"`);
  if (options.autostart !== undefined && options.autostart < 10000) out.push(`#!autostart ${options.autostart}`);

  // --- The lines
  const lines: string[] = [];
  let plus128Keywords = false;
  let keptNumbers = 0;
  let previous = -1;
  let pos = 0;
  while (pos + 4 <= program.length) {
    const number = (program[pos] << 8) | program[pos + 1];
    const length = program[pos + 2] | (program[pos + 3] << 8);
    const start = pos + 4;
    let end = start + length;
    if (end > program.length) {
      warnings.push({ code: "W003", args: { number: String(number) } });
      end = program.length;
    }
    const body = Array.from({ length: end - start }, (_, k) => program[start + k]);
    if (body[body.length - 1] === 0x0d) body.pop();
    else warnings.push({ code: "W002", args: { number: String(number) } });
    if (number < 1 || number > 9999) warnings.push({ code: "W001", args: { number: String(number) } });
    if (number <= previous) warnings.push({ code: "W004", args: { number: String(number) } });
    previous = Math.max(previous, number);
    if (model === 128 && withoutHidden(body).some((b) => b === 0xa3 || b === 0xa4)) plus128Keywords = true;

    const { text, kept } = lineText(body, model);
    keptNumbers += kept;
    const listingLine = text ? `${number} ${text}` : `${number}`;
    lines.push(listingLine);

    // --- The check: the line read back
    const back = readSinclairListing(listingLine, { model });
    const backLine = back.lines[0];
    const same =
      !back.hasErrors &&
      backLine !== undefined &&
      backLine.kept.length === kept &&
      withoutHidden(backLine.bytes).join() === withoutHidden([...body, 0x0d]).join();
    if (!same && number >= 1 && number <= 9999) warnings.push({ code: "W005", args: { number: String(number) } });
    pos = end;
  }
  if (plus128Keywords) out.push("#!model 128");
  if (out.length) out.push("");
  out.push(...lines);
  return { text: out.join("\n") + "\n", warnings, keptNumbers, lineCount: lines.length };
}
