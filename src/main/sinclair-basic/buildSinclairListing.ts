import type { AssemblerErrorInfo, BasicProgramOutput, SimpleAssemblerOutput } from "@abstractions/CompilerInfo";
import type { RomSyntaxChecker } from "./romSyntaxCheck";
import type { P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";

import { readSinclairListing, type ListingLine, type SinclairBasicModel } from "@common/basic/sinclairListing";
import { sinclairMessage } from "@common/basic/sinclairMessages";

/*
 * Building a Sinclair BASIC listing (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D4, D5, §6): the
 * listing reader's errors (level 1), then every line through the ROM's own syntax check (level 2),
 * whose bytes become the program. Kept hidden numbers (`\{14}...`) replace the ROM's, and DEF FN's
 * parameter slots are zeroed, so the program does not depend on what follows a parameter.
 */

/** The ROM's reports by number: 0-9, then A-R */
const REPORT_CODES = "0123456789ABCDEFGHIJKLMNOPQR";

export type BuildListingOptions = {
  /** The dialect when the listing has no `#!model` (the machine's own BASIC) */
  model?: SinclairBasicModel;
  /** The ROM's check; without it only the listing's own errors are found (level 1) */
  checker?: RomSyntaxChecker;
  /** On the +2A/+3: its ROM set, whose own ROM checks 128 BASIC lines (+3 BASIC) */
  p3RomSet?: P3RomSetId;
};

/**
 * Builds a listing
 * @param source The listing's text
 * @param filename Its file, for the errors
 */
export async function buildSinclairListing (
  source: string,
  filename: string,
  options: BuildListingOptions = {}
): Promise<BasicProgramOutput | SimpleAssemblerOutput> {
  const listing = readSinclairListing(source, { model: options.model });
  const errors: AssemblerErrorInfo[] = listing.diagnostics.map((d) =>
    errorInfo(filename, d.code, d.args, d.line, d.startColumn, d.endColumn, d.isWarning)
  );
  if (listing.hasErrors) return { errors };

  const model = listing.header.model;
  const program: number[] = [];
  for (const line of listing.lines) {
    let body = line.bytes;
    if (options.checker) {
      const checked = await options.checker.checkLine(model, line.number, line.typed, options.p3RomSet);
      if (checked.kind === "ok") {
        body = romBody(line, checked.bytes);
      } else if (checked.kind === "error") {
        const at = line.typedOrigins[checked.offset] ?? line.typedOrigins[line.typedOrigins.length - 1];
        const report = REPORT_CODES[checked.report] ?? String(checked.report);
        // --- 48 BASIC stopping at PLAY or SPECTRUM: say which word, and that it is 128 BASIC
        const word = model === 48 ? keyword128At(line.typed, checked.offset) : undefined;
        if (word) {
          const from = line.typedOrigins[word.start];
          const to = line.typedOrigins[word.end - 1];
          const endColumn = to.line === from.line ? to.column + 1 : from.column + 1;
          errors.push(errorInfo(filename, "S102", { keyword: word.keyword }, from.line, from.column, endColumn, false));
        } else {
          errors.push(errorInfo(filename, "S100", { report }, at.line, at.column, at.column + 1, false));
        }
        continue;
      } else {
        const where = line.typedOrigins[0];
        errors.push(errorInfo(filename, "S101", { number: String(line.number) }, where.line, 0, 1, true));
      }
    }
    program.push(line.number >> 8, line.number & 0xff, body.length & 0xff, body.length >> 8, ...body);
  }
  if (errors.some((e) => !e.isWarning)) return { errors };
  return {
    errors,
    compilerName: "Sinclair BASIC",
    basicProgram: {
      model,
      bytes: program,
      lineCount: listing.lines.length,
      ...(listing.header.autostart === undefined ? {} : { autostart: listing.header.autostart }),
      ...(listing.header.name === undefined ? {} : { name: listing.header.name })
    }
  };
}

/** The keywords 128 BASIC adds to 48 BASIC's */
const KEYWORDS_128 = ["PLAY", "SPECTRUM"];

/**
 * The 128 BASIC keyword the 48 ROM's check stopped in or right after, written as letters (48 BASIC
 * has no token for it). The ROM's X_PTR is past the start of the word (on PLAY's L), so the word
 * around the offset, or the one just before it, is taken.
 * @param typed The line's typed bytes
 * @param offset Where the ROM stopped
 * @returns The keyword and its typed bytes [start, end), or undefined
 */
export function keyword128At (
  typed: number[],
  offset: number
): { keyword: string; start: number; end: number } | undefined {
  const isLetter = (b: number | undefined) => b !== undefined && ((b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a));
  let at = Math.min(offset, typed.length - 1);
  while (at > 0 && !isLetter(typed[at]) && (typed[at] === 0x20 || at === offset)) at--;
  if (!isLetter(typed[at])) return undefined;
  let start = at;
  while (start > 0 && isLetter(typed[start - 1])) start--;
  let end = at + 1;
  while (isLetter(typed[end])) end++;
  // --- A name such as "player" is not the keyword; a digit before it would make it part of a name
  const before = typed[start - 1];
  if (before !== undefined && before >= 0x30 && before <= 0x39) return undefined;
  const word = String.fromCharCode(...typed.slice(start, end)).toUpperCase();
  return KEYWORDS_128.includes(word) ? { keyword: word, start, end } : undefined;
}

/**
 * The ROM's bytes for a line with the listing's kept hidden numbers in place of the ROM's, and DEF
 * FN's parameter slots zeroed. The ROM's bytes are the typed ones with hidden numbers inserted.
 */
export function romBody (line: Pick<ListingLine, "typed" | "kept">, rom: number[]): number[] {
  const out: number[] = [];
  const kept = new Map(line.kept.map((k) => [k.at, k.bytes]));
  const { typed } = line;
  let i = 0;
  let j = 0;
  const isNameEnd = (b: number | undefined) =>
    b !== undefined && ((b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || b === 0x24);
  while (j < rom.length || i < typed.length) {
    const keep = kept.get(i);
    if (keep) {
      kept.delete(i);
      out.push(...keep);
      // --- The ROM's own hidden number for the same digits gives way
      if (rom[j] === 0x0e && typed[i] !== 0x0e) j += 6;
      continue;
    }
    if (j >= rom.length) break;
    if (rom[j] === 0x0e && typed[i] !== 0x0e) {
      // --- A hidden form the ROM inserted: a DEF FN parameter's slot after a name, a number's otherwise
      out.push(0x0e, ...(isNameEnd(out[out.length - 1]) ? [0, 0, 0, 0, 0] : rom.slice(j + 1, j + 6)));
      j += 6;
      continue;
    }
    out.push(rom[j]);
    i++;
    j++;
  }
  return out;
}

function errorInfo (
  filename: string,
  code: string,
  args: Record<string, string> | undefined,
  line: number,
  startColumn: number,
  endColumn: number,
  isWarning: boolean
): AssemblerErrorInfo {
  return {
    errorCode: code,
    filename,
    line: line + 1,
    startPosition: 0,
    endPosition: 0,
    startColumn,
    endColumn,
    message: sinclairMessage(code, args),
    isWarning
  };
}
