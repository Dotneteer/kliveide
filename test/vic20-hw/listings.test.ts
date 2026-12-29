import { describe, expect, it } from "vitest";

import { BASIC_V2_KEYWORDS } from "@common/commodore/basicV2Tokens";
import { VIC20_KERNAL_JUMP_TABLE } from "@common/commodore/kernalJumpTable";
import { PetsciiChars } from "@common/machines/char-codes";
import { cbmProgramArea, decodeCbmProgram } from "@renderer/appIde/DocumentPanels/cbmBasicListing";

import { readCbmRom } from "../harness/commodore/roms";
import { createVic20Session, VIC20_KEYS, VIC20_RAM, type Vic20Session } from "../harness/vic20";
import { VIC20_MODELS } from "../harness/vic20/session";

/*
 * The names and listings the C64 and the VIC-20 share (`dev/plans/commodore/VIC20.md`, step 9l), against the VIC-20's own
 * ROMs: BASIC's keywords, a program as the ROM's LIST prints it at each of the three places BASIC may start, and the
 * KERNAL's jump table.
 */

/** A decoded glyph as `screenText` shows the same character */
const AS_SCREEN: Record<string, string> = { "£": "\\", "↑": "^", "←": "_", π: "^", "\xa0": " " };

function listingAsScreen(vic: Vic20Session): string[] {
  const memory = vic.ram.slice();
  const { start, end } = cbmProgramArea(memory);
  const { lines, corrupted } = decodeCbmProgram(memory, start, end, { charSet: PetsciiChars });
  expect(corrupted).toBe(false);
  return lines
    .filter((line) => line.spans.some((span) => span.text))
    .map((line) => [...line.spans.map((span) => span.text).join("")].map((ch) => AS_SCREEN[ch] ?? ch).join(""));
}

function listOnMachine(vic: Vic20Session): string[] {
  vic.pressKeys([VIC20_KEYS.LSHIFT, VIC20_KEYS.HOME]).typeText("LIST\n").runFrames(60);
  const text = vic.screenText().filter((line) => line !== "");
  return text.slice(text.indexOf("LIST") + 1, text.indexOf("READY."));
}

function typeLine(vic: Vic20Session, ...parts: (string | string[])[]): void {
  for (const part of parts) {
    if (typeof part === "string") vic.typeText(part);
    else vic.pressKeys(part.map((name) => VIC20_KEYS[name]));
  }
  vic.typeText("\n").runFrames(5);
}

describe("The VIC-20's BASIC listing", () => {
  it("has the keywords of its BASIC ROM", () => {
    const basic = readCbmRom("vic20-basic-901486-01");
    // --- The table at $C09E: each keyword's last character has bit 7 set; a 00h ends it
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

  // --- Lines no longer than the screen's 22 characters, which LIST does not wrap
  for (const [name, ram, start] of [
    ["unexpanded", VIC20_RAM.none, 0x1001],
    ["with 3K", VIC20_RAM.k3, 0x0401],
    ["with 8K", VIC20_RAM.blk1, 0x1201]
  ] as const) {
    it(`lists a program as LIST prints it, ${name}`, () => {
      const vic = createVic20Session("pal", ram).bootToBasic();
      typeLine(vic, '10 PRINT"HI";TAB(5)');
      typeLine(vic, "20 IF A>=B THEN 10");
      typeLine(vic, '30 A$="FOR":REM GOTO');
      typeLine(vic, "40 X=", ["LSHIFT", "UP_ARROW"], "*2", ["UP_ARROW"], "3");
      typeLine(vic, '50 PRINT"', ["POUND"], ["UP_ARROW"], ["LEFT_ARROW"], '"');
      typeLine(vic, "63999 DATA 1,2:END");
      expect(cbmProgramArea(vic.ram).start).toBe(start);
      const listing = listingAsScreen(vic);
      expect(listing).toHaveLength(6);
      expect(listing[0]).toBe('10 PRINT"HI";TAB(5)');
      expect(listing).toEqual(listOnMachine(vic));
    });
  }
});

describe("The VIC-20 KERNAL's jump table", () => {
  it("names a JMP at every entry of each KERNAL, and nothing before RESTOR", () => {
    for (const { kernal } of Object.values(VIC20_MODELS)) {
      const rom = readCbmRom(kernal);
      VIC20_KERNAL_JUMP_TABLE.forEach((entry, i) => {
        expect(entry.address).toBe(0xff8a + 3 * i);
        expect([0x4c, 0x6c], `${kernal} ${entry.name}`).toContain(rom[entry.address - 0xe000]);
      });
      expect(VIC20_KERNAL_JUMP_TABLE.at(-1)).toMatchObject({ name: "IOBASE", address: 0xfff3 });
      // --- Where the C64 has CINT, IOINIT and RAMTAS there is only fill: one byte's value, $FF or $AA
      expect(new Set(rom.subarray(0x1f85, 0x1f8a)).size).toBe(1);
      // --- CHROUT jumps through its RAM vector
      expect([...rom.subarray(0x1fd2, 0x1fd5)]).toEqual([0x6c, 0x26, 0x03]);
    }
  });
});
