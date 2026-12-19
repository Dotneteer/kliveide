import type { AssemblerErrorInfo, BasicProgramOutput, SimpleAssemblerOutput } from "@abstractions/CompilerInfo";
import type { RomSyntaxChecker } from "./romSyntaxCheck";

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
      const checked = await options.checker.checkLine(model, line.number, line.typed);
      if (checked.kind === "ok") {
        body = romBody(line, checked.bytes);
      } else if (checked.kind === "error") {
        const at = line.typedOrigins[checked.offset] ?? line.typedOrigins[line.typedOrigins.length - 1];
        const report = REPORT_CODES[checked.report] ?? String(checked.report);
        errors.push(errorInfo(filename, "S100", { report }, at.line, at.column, at.column + 1, false));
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
