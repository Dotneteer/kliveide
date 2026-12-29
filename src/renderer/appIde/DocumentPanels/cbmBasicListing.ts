import { basicV2Keyword } from "@common/commodore/basicV2Tokens";
import type { CharDescriptor } from "@common/machines/info-types";
import { t } from "@common/i18n/i18n";
import { toHexa2 } from "../services/ide-commands";
import { BasicProgramBuffer, getMemoryWord } from "./BasicLine";
import type { BasicListing } from "./basicListing";

/*
 * Commodore BASIC V2's detokenizer (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h; the VIC-20's is the same): a program's bytes into the
 * lines the BASIC Listing view shows, the way the ROM's LIST prints them. Observed on the core
 * (`test/c64-hw/basic-listing.test.ts` and `test/vic20-hw/listings.test.ts` list programs both ways and compare):
 *
 * - The program starts at TXTTAB ($2B/$2C), $0801 on the C64, and $1001, $0401 or $1201 on the VIC-20 by its RAM. Each line is a little-endian link to the next line,
 *   a little-endian line number, the tokenised text and a 00h; a link whose high byte is 0 ends the program.
 * - LIST prints the line number in decimal and one space, then the text as stored, adding no spaces.
 * - Bytes 80h-CBh are keywords outside quotes, after REM too; inside quotes (a 22h toggles them) every byte is
 *   a character. FFh is π everywhere.
 * - Control codes (colours, cursor moves, CLR) print inside quotes as reversed characters on the screen; here
 *   they are `$NN` cells when codes are shown, like a byte CCh-FEh outside quotes, which is no keyword.
 */

/** Where the program starts: TXTTAB */
const TXTTAB = 0x2b;
/** The end of the program: VARTAB, the first byte after its terminator */
const VARTAB = 0x2d;

const QUOTE = 0x22;

export type CbmListingOptions = {
  /** The machine's character set (`PetsciiChars`) */
  charSet: Record<number, CharDescriptor>;
  /** Show the codes with no glyph as `$NN` cells */
  showCodes?: boolean;
  /** Reuse a buffer (BasicPanel keeps one for copying the listing) */
  buffer?: BasicProgramBuffer;
};

/** Where the program is in the machine's memory */
export function cbmProgramArea(memory: Uint8Array): { start: number; end: number } {
  return { start: getMemoryWord(memory, TXTTAB), end: getMemoryWord(memory, VARTAB) };
}

/**
 * Lists the BASIC program that starts at `start`.
 * @param memory The 64K of RAM (the program and BASIC's pointers are in RAM whatever is paged in)
 * @param start TXTTAB
 * @param end VARTAB; a line running past it means the program is corrupted
 */
export function decodeCbmProgram(
  memory: Uint8Array,
  start: number,
  end: number,
  { charSet, showCodes = false, buffer = new BasicProgramBuffer() }: CbmListingOptions
): BasicListing {
  buffer.clear();
  const limit = Math.min(end, memory.length);
  let corrupted = start > limit;
  let pos = start;
  let lineCount = 0;

  const codeCell = (code: number) => {
    if (!showCodes) return;
    buffer.paper("blue");
    buffer.ink("white");
    buffer.write(`$${toHexa2(code)}`);
    buffer.resetColor();
  };
  const character = (code: number) => {
    const glyph = charSet[code]?.v;
    if (glyph !== undefined) buffer.write(glyph);
    else codeCell(code);
  };

  while (!corrupted) {
    if (pos + 1 >= limit) {
      corrupted = true;
      break;
    }
    const link = getMemoryWord(memory, pos);
    if (link >> 8 === 0) break;
    // --- A link must move forward and stay inside the program
    if (link <= pos || link > limit || pos + 4 >= limit) {
      corrupted = true;
      break;
    }
    const lineNo = getMemoryWord(memory, pos + 2);
    let p = pos + 4;
    let inQuotes = false;
    lineCount++;

    buffer.resetColor();
    buffer.ink("cyan");
    buffer.write(lineNo.toString());
    buffer.resetColor();
    buffer.write("\xa0");

    while (p < limit && memory[p] !== 0) {
      const code = memory[p++];
      if (code === QUOTE) inQuotes = !inQuotes;
      if (inQuotes || code < 0x80 || code === 0xff) {
        character(code);
        continue;
      }
      const keyword = basicV2Keyword(code);
      if (keyword) buffer.write(keyword);
      else codeCell(code);
    }
    if (p >= limit) {
      corrupted = true;
      break;
    }
    buffer.writeLine();
    pos = link;
  }

  if (corrupted) {
    buffer.resetColor();
    buffer.writeLine();
    buffer.bright(true);
    buffer.paper("white");
    buffer.ink("red");
    buffer.inverse(true);
    buffer.writeLine(t("panels.doc.basic.corrupted"));
  }

  return { lines: buffer.getContents(), buffer, corrupted, lineCount };
}
