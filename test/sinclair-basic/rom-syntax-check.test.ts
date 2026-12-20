import { describe, expect, it } from "vitest";

import { readSinclairListing } from "@common/basic/sinclairListing";
import { buildSinclairListing, keyword128At, romBody } from "@main/sinclair-basic/buildSinclairListing";
import { SP128_ENTER_HANDLER, SP128_LINE_ENTER, SP48_CHECK_LINE_CALL, SP48_CHECK_LINE_DONE } from "@main/sinclair-basic/romSyntaxCheck";
import { readFileSync } from "fs";
import { P3_ROM_SETS, type P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { buildForTest, hex, testChecker } from "./sinclairBasicSupport";

/*
 * The ROM's own syntax check of a listing's lines (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D4.2,
 * §4.1.3, §4.1.5), on the production 48K and 128K cores: what it accepts, the bytes it stores, the
 * errors it finds and where in the source they are.
 */

const lineOf = (text: string, model: 48 | 128 = 48) => readSinclairListing(text, { model }).lines[0];
const check = async (text: string, model: 48 | 128 = 48, p3RomSet?: P3RomSetId) => {
  const line = lineOf(text, model);
  return testChecker.checkLine(model, line.number, line.typed, p3RomSet);
};

/** The labels a shipped ROM's annotations name */
function romLabels (file: string): Map<string, number> {
  const labels = new Map<string, number>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") {
      const { name, value } = node as { name?: unknown; value?: unknown };
      if (typeof name === "string" && typeof value === "number") labels.set(name, value);
      Object.values(node).forEach(visit);
    }
  };
  visit(JSON.parse(readFileSync(file, "utf8")));
  return labels;
}

describe("Sinclair BASIC: the ROM's line check", () => {
  it("names the entry points the shipped ROMs have", () => {
    // --- MAIN's CALL CHECK_LINE ($1B17) and the instruction after it, in the 48K ROM
    const sp48 = readFileSync("src/public/roms/sp48.rom");
    expect([sp48[SP48_CHECK_LINE_CALL], sp48[SP48_CHECK_LINE_CALL + 1], sp48[SP48_CHECK_LINE_CALL + 2]]).toEqual([0xcd, 0x17, 0x1b]);
    expect(SP48_CHECK_LINE_DONE).toBe(SP48_CHECK_LINE_CALL + 3);
    // --- The 128K's ROM 0 annotations name LINE_ENTER and ENTER_HANDLER at these addresses
    const labels = romLabels("src/public/roms/sp128-0.rom.dis");
    expect(labels.get("LINE_ENTER")).toBe(SP128_LINE_ENTER);
    expect(labels.get("ENTER_HANDLER")).toBe(SP128_ENTER_HANDLER);
    // --- Every +3 ROM set's: in its ROM 1, the syntax ROM
    for (const set of Object.values(P3_ROM_SETS)) {
      const p3 = romLabels(`src/public/roms/${set.romId}-1.rom.dis`);
      expect([set.id, p3.get("LINE_ENTER"), p3.get("ENTER_HANDLER")]).toEqual([set.id, set.lineEnter, set.enterHandler]);
    }
  });

  it("stores the ROM's own hidden numbers and DEF FN slots (48 BASIC)", async () => {
    const r = await check('20 PRINT "a";i, 0.5;-1;65536;1e3');
    expect(r.kind).toBe("ok");
    expect(hex((r as { bytes: number[] }).bytes)).toBe(
      "f5 22 61 22 3b 69 2c 20 30 2e 35 0e 7f 7f ff ff ff 3b 2d 31 0e 00 00 01 00 00 3b 36 35 35 33 36 0e 91 00 00 00 00 3b 31 65 33 0e 00 00 e8 03 00 0d"
    );
    const fn = await check("60 DEF FN a(x,y)=x*y");
    expect(fn.kind).toBe("ok");
    expect((fn as { bytes: number[] }).bytes.filter((b) => b === 0x0e)).toHaveLength(2);
  });

  it("refuses what typing would refuse, where the ROM stops", async () => {
    expect(await check("10 PRINT AT 1;")).toEqual({ kind: "error", report: 12, offset: 3 });
    expect(await check('10 GO TO "a"')).toMatchObject({ kind: "error", report: 12 });
    expect(await check("10 PRINT 1 2")).toMatchObject({ kind: "error", report: 12 });
    // --- A 48 BASIC ROM does not know PLAY: $A4 is the UDG U there
    expect(await check('10 PRINT "\\u"')).toMatchObject({ kind: "ok" });
  });

  it("knows SPECTRUM and PLAY in 128 BASIC", async () => {
    const r = await check('10 PLAY "abc": SPECTRUM', 128);
    expect(r.kind).toBe("ok");
    expect(hex((r as { bytes: number[] }).bytes)).toBe("a4 22 61 62 63 22 3a a3 0d");
    expect(await check("10 PLAY 1", 128)).toMatchObject({ kind: "error", report: 12 });
    // --- The rest is the 48K's
    const r2 = await check('20 PRINT "a";i, 0.5', 128);
    expect(hex((r2 as { bytes: number[] }).bytes)).toBe("f5 22 61 22 3b 69 2c 20 30 2e 35 0e 7f 7f ff ff ff 0d");
  });

  it("checks +3 BASIC with the +3's own ROM: its disk commands, on every ROM set", async () => {
    const disk = ['10 CAT "a:"', "10 CAT", '10 FORMAT "a:"', '10 ERASE "a:old"', '10 MOVE "a:x" TO "a:y"', '10 COPY "a:x" TO "m:"'];
    // --- The 128K's ROM refuses them: the reason the +3 has its own check
    for (const line of disk) expect(await check(line, 128)).toMatchObject({ kind: "error", report: 12 });
    for (const set of Object.keys(P3_ROM_SETS) as P3RomSetId[]) {
      for (const line of disk) expect([set, line, (await check(line, 128, set)).kind]).toEqual([set, line, "ok"]);
      expect(await check('10 PLAY "abc": SPECTRUM', 128, set)).toMatchObject({ kind: "ok" });
      expect(await check("10 PRINT 1 2", 128, set)).toEqual({ kind: "error", report: 12, offset: 3 });
    }
    const cat = await check('10 CAT "a:"', 128, "plus3e");
    expect(hex((cat as { bytes: number[] }).bytes)).toBe("cf 22 61 3a 22 0d");
  });
});

describe("Sinclair BASIC: building a listing", () => {
  it("puts the ROM's bytes in the program, DEF FN's slots zeroed", async () => {
    const output = await buildForTest("10 DEF FN a(x)=x*0.5\n20 PRINT FN a(3)");
    const bytes = output.basicProgram.bytes;
    // --- Line 10: DEF FN a(x <0E 00 00 00 00 00>)=x*0.5 <the ROM's 0.5>
    expect(hex(bytes.slice(0, 4 + 0x18))).toBe(
      "00 0a 18 00 ce 61 28 78 0e 00 00 00 00 00 29 3d 78 2a 30 2e 35 0e 7f 7f ff ff ff 0d"
    );
    expect(output.basicProgram).toMatchObject({ model: 48, lineCount: 2 });
  });

  it("keeps a hidden number the listing writes out", async () => {
    const output = await buildForTest("10 LET a=0\\{14}\\{0}\\{0}\\{0}\\{128}\\{0}");
    expect(hex(output.basicProgram.bytes)).toBe("00 0a 0b 00 f1 61 3d 30 0e 00 00 00 80 00 0d");
  });

  it("reports the ROM's error at its column in the source", async () => {
    const output = await buildSinclairListing("10 PRINT \"ok\"\n# a comment\n20 PRINT AT 1;: PRINT", "x.sbas", { checker: testChecker });
    expect("basicProgram" in output).toBe(false);
    expect(output.errors).toEqual([
      expect.objectContaining({ errorCode: "S100", line: 3, startColumn: 13, endColumn: 14, isWarning: false, filename: "x.sbas" })
    ]);
    expect(output.errors![0].message).toContain("report C");
  });

  it("names PLAY and SPECTRUM when 48 BASIC stops at them", async () => {
    // --- The listing from the 128K template with its #!model changed to 48
    const source = [
      "# This one is 128 BASIC, so PLAY is a keyword.",
      "#!model 48",
      "#!name hello",
      "",
      "10 BORDER 1: PAPER 1: INK 7: CLS",
      '30 PLAY "O5cdefgab"',
      "40 PRINT 1: spectrum"
    ].join("\n");
    const output = await buildSinclairListing(source, "x.sbas", { model: 128, checker: testChecker });
    expect(output.errors).toEqual([
      expect.objectContaining({ errorCode: "S102", line: 6, startColumn: 3, endColumn: 7, isWarning: false }),
      expect.objectContaining({ errorCode: "S102", line: 7, startColumn: 12, endColumn: 20, isWarning: false })
    ]);
    expect(output.errors![0].message).toBe(
      "PLAY is a 128 BASIC keyword, and this listing is 48 BASIC: write #!model 128 at its top to use PLAY (on a 128K, +2, +2A or +3)"
    );
    expect(output.errors![1].message).toContain("SPECTRUM is a 128 BASIC keyword");
  });

  it("keeps the ROM's report for other 48 BASIC errors near a name", async () => {
    const output = await buildSinclairListing("10 player 1", "x.sbas", { model: 48, checker: testChecker });
    expect(output.errors).toEqual([expect.objectContaining({ errorCode: "S100" })]);
    expect(keyword128At(Array.from("PRINT 1 2", (c) => c.charCodeAt(0)), 8)).toBeUndefined();
    expect(keyword128At(Array.from("PLAY", (c) => c.charCodeAt(0)), 1)).toEqual({ keyword: "PLAY", start: 0, end: 4 });
  });

  it("finds the listing's own errors without the ROM", async () => {
    const output = await buildSinclairListing('10 PRINT "open', "x.sbas", { checker: testChecker });
    expect(output.errors).toEqual([expect.objectContaining({ errorCode: "S001", line: 1 })]);
  });

  it("takes the dialect from #!model, or the machine's BASIC", async () => {
    expect((await buildForTest('10 PLAY "c"', 128)).basicProgram.model).toBe(128);
    expect((await buildForTest('#!model 128\n10 PLAY "c"', 48)).basicProgram.model).toBe(128);
    expect((await buildForTest('10 PRINT "\\u"', 48)).basicProgram.model).toBe(48);
  });

  it("matches the listing reader's bytes but for the ROM's fractions and DEF FN slots", async () => {
    const source = "10 FOR i=1 TO 10 STEP 2: PRINT i;\" \";i*i: NEXT i\n20 IF INKEY$=\"\" THEN GO TO 20\n30 RANDOMIZE USR 32768";
    expect(hex((await buildForTest(source)).basicProgram.bytes)).toBe(hex(readSinclairListing(source).program));
  });
});

describe("Sinclair BASIC: the ROM's bytes with the listing's", () => {
  it("puts a kept hidden number in place of the ROM's", () => {
    const typed = [0xf1, 0x61, 0x3d, 0x30, 0x0d];
    const rom = [0xf1, 0x61, 0x3d, 0x30, 0x0e, 0, 0, 0, 0, 0, 0x0d];
    const kept = [{ at: 4, bytes: [0x0e, 0, 0, 0, 0x80, 0] }];
    expect(hex(romBody({ typed, kept }, rom))).toBe("f1 61 3d 30 0e 00 00 00 80 00 0d");
  });

  it("zeroes the slot after a DEF FN parameter, keeps a number's", () => {
    const typed = [0xce, 0x61, 0x28, 0x78, 0x29, 0x3d, 0x31, 0x0d];
    const rom = [0xce, 0x61, 0x28, 0x78, 0x0e, 1, 2, 3, 4, 5, 0x29, 0x3d, 0x31, 0x0e, 0, 0, 1, 0, 0, 0x0d];
    expect(hex(romBody({ typed, kept: [] }, rom))).toBe("ce 61 28 78 0e 00 00 00 00 00 29 3d 31 0e 00 00 01 00 00 0d");
  });
});
