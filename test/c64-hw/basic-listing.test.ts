import { describe, expect, it } from "vitest";

import { BASIC_V2_KEYWORDS } from "@common/commodore/basicV2Tokens";
import { C64_PARTITION_BASIC } from "@common/commodore/c64Partitions";
import { PetsciiChars } from "@common/machines/char-codes";
import { c64ProgramArea, decodeC64Program } from "@renderer/appIde/DocumentPanels/c64BasicListing";

import { C64_KEYS, createC64Session, type C64Session } from "../harness/c64";
import { createC64Machine } from "../harness/c64/machine";

/*
 * The BASIC Listing view's C64 decoder against the ROM's own LIST (`dev/plans/commodore/IDE_INTEGRATION.md`
 * step 7h): a program is typed, LISTed on the machine, and decoded from the same RAM; both must give the same
 * lines. The screen is read as `screenText` writes it (screen codes to ASCII), so the decoder's £, ↑, ← and π
 * are compared as the characters those screen codes map to.
 */

/** A decoded glyph as `screenText` shows the same character */
const AS_SCREEN: Record<string, string> = { "£": "\\", "↑": "^", "←": "_", π: "^", "\xa0": " " };

function listingAsScreen(c64: C64Session): string[] {
  const memory = c64.ram.slice();
  const { start, end } = c64ProgramArea(memory);
  const { lines, corrupted } = decodeC64Program(memory, start, end, { charSet: PetsciiChars });
  expect(corrupted).toBe(false);
  // --- The buffer ends with the empty line after the last one
  return lines
    .filter((line) => line.spans.some((span) => span.text))
    .map((line) => [...line.spans.map((span) => span.text).join("")].map((ch) => AS_SCREEN[ch] ?? ch).join(""));
}

function listOnMachine(c64: C64Session): string[] {
  c64.pressKeys([C64_KEYS.LSHIFT, C64_KEYS.HOME]).typeText("LIST\n").runFrames(30);
  const text = c64.screenText().filter((line) => line !== "");
  return text.slice(text.indexOf("LIST") + 1, text.indexOf("READY."));
}

function typeLine(c64: C64Session, ...parts: (string | (keyof typeof C64_KEYS)[])[]): void {
  for (const part of parts) {
    if (typeof part === "string") c64.typeText(part);
    else c64.pressKeys(part.map((name) => C64_KEYS[name]));
  }
  c64.typeText("\n").runFrames(5);
}

describe("C64 BASIC listing", () => {
  it("pins the keyword table to the BASIC ROM's own", async () => {
    const basic = (await createC64Machine()).getMemoryPartition(C64_PARTITION_BASIC);
    // --- The ROM's table at $A09E: each keyword's last character has bit 7 set; a 00h ends it
    const words: string[] = [];
    let word = "";
    for (let p = 0x9e; basic[p] !== 0; p++) {
      const code = basic[p] & 0x7f;
      word += code === 0x5e ? "↑" : String.fromCharCode(code);
      if (basic[p] & 0x80) {
        words.push(word);
        word = "";
      }
    }
    expect(words).toEqual(BASIC_V2_KEYWORDS);
  });

  it("lists keywords, quotes, REM and the special characters as LIST prints them", () => {
    const c64 = createC64Session().bootToBasic();
    typeLine(c64, '10 PRINT "HELLO";TAB(5);CHR$(65)');
    typeLine(c64, "20 IF A>=B THEN 10");
    typeLine(c64, '30 A$="GOTO FOR":REM PRINT GOTO');
    typeLine(c64, "40 X=", ["LSHIFT", "UP_ARROW"], "*2", ["UP_ARROW"], "3");
    typeLine(c64, '50 PRINT"', ["POUND", "UP_ARROW", "LEFT_ARROW"], '"');
    typeLine(c64, "63999 DATA 1,2,3:END");
    const listing = listingAsScreen(c64);
    expect(listing).toHaveLength(6);
    expect(listing[0]).toBe('10 PRINT "HELLO";TAB(5);CHR$(65)');
    expect(listing).toEqual(listOnMachine(c64));
  });

  it("reports a broken link chain as corrupted", () => {
    const memory = new Uint8Array(0x10000);
    // --- $0801: a link pointing backwards
    memory.set([0x01, 0x08, 0x0a, 0x00, 0x99, 0x00], 0x0801);
    const { corrupted, lineCount } = decodeC64Program(memory, 0x0801, 0x0900, { charSet: PetsciiChars });
    expect(corrupted).toBe(true);
    expect(lineCount).toBe(0);
  });
});
