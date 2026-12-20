import { describe, expect, it } from "vitest";

import { readSinclairListing, type SinclairListing } from "@common/basic/sinclairListing";
import { sinclairMessage } from "@common/basic/sinclairMessages";

/*
 * The Sinclair BASIC listing reader (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D3, D4.1, §5). Byte
 * expectations come from Phase 0 (§4.1): what the 128 editor stores for a typed line, and the
 * escape codes measured on zmakebas.
 */

const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
const body = (listing: SinclairListing, index = 0) => hex(listing.lines[index].bytes);
const typed = (listing: SinclairListing, index = 0) => hex(listing.lines[index].typed);
const codes = (listing: SinclairListing) => listing.diagnostics.map((d) => d.code);

describe("Sinclair BASIC listing reader", () => {
  describe("lines", () => {
    it("reads numbered lines as the ROM stores them", () => {
      const listing = readSinclairListing("10 PRINT 1\n20 GO TO 10\n");
      expect(listing.diagnostics).toEqual([]);
      expect(hex(listing.program)).toBe(
        "00 0a 09 00 f5 31 0e 00 00 01 00 00 0d 00 14 0a 00 ec 31 30 0e 00 00 0a 00 00 0d"
      );
    });

    it("drops the space before a keyword, as the 128 editor does (§4.1.2)", () => {
      // --- What 128 BASIC stored for these lines when they were typed
      expect(typed(readSinclairListing("10 FOR i=1 TO 3"))).toBe("eb 69 3d 31 cc 33 0d");
      expect(typed(readSinclairListing("30 IF a<>b AND c<=d OR e>=f THEN GO TO 100"))).toBe(
        "fa 61 c9 62 c6 63 c7 64 c5 65 c8 66 cb ec 31 30 30 0d"
      );
      expect(typed(readSinclairListing('70 PRINT AT 1,2; INK 2; "x": RANDOMIZE USR 32768'))).toBe(
        "f5 ac 31 2c 32 3b d9 32 3b 20 22 78 22 3a f9 c0 33 32 37 36 38 0d"
      );
    });

    it("keeps other spaces, and REM's text as typed", () => {
      expect(typed(readSinclairListing('10 PRINT "a";i, 2'))).toBe("f5 22 61 22 3b 69 2c 20 32 0d");
      expect(typed(readSinclairListing("10 REM   a  PRINT 1"))).toBe("ea 20 20 61 20 20 50 52 49 4e 54 20 31 0d");
    });

    it("gives every DEF FN parameter its slot (§4.1.2)", () => {
      expect(body(readSinclairListing("60 DEF FN a(x,y$)=x"))).toBe(
        "ce 61 28 78 0e 00 00 00 00 00 2c 79 24 0e 00 00 00 00 00 29 3d 78 0d"
      );
      // --- Not in what the ROM checks
      expect(typed(readSinclairListing("60 DEF FN a(x,y$)=x"))).toBe("ce 61 28 78 2c 79 24 29 3d 78 0d");
    });

    it("stores BIN 0x... as BIN with binary digits (§4.1.6)", () => {
      expect(body(readSinclairListing("10 POKE BIN 0x5c00,0"))).toBe(
        "f4 c4 31 30 31 31 31 30 30 30 30 30 30 30 30 30 30 0e 00 00 00 5c 00 2c 30 0e 00 00 00 00 00 0d"
      );
      const tooBig = readSinclairListing("10 POKE BIN 0x12345,0");
      expect(codes(tooBig)).toEqual(["S012"]);
      expect(tooBig.diagnostics[0]).toMatchObject({ line: 0, startColumn: 12, endColumn: 19 });
    });

    it("accepts GOTO, GOSUB, RANDOMISE and lower case", () => {
      expect(typed(readSinclairListing("10 goto 1: gosub 2: randomise"))).toBe("ec 31 3a ed 32 3a f9 0d");
    });

    it("makes SPECTRUM and PLAY keywords only with #!model 128", () => {
      expect(typed(readSinclairListing('#!model 128\n10 PLAY "a": SPECTRUM'))).toBe("a4 22 61 22 3a a3 0d");
      expect(readSinclairListing('10 PLAY "a"').lines[0].typed).not.toContain(0xa4);
      expect(readSinclairListing("10 PLAY", { model: 128 }).lines[0].typed[0]).toBe(0xa4);
    });

    it("joins continued lines, dropping the next line's indentation", () => {
      const listing = readSinclairListing('10 PRINT "a";\\\n    "b"\n20 STOP');
      expect(typed(listing)).toBe("f5 22 61 22 3b 22 62 22 0d");
      expect(listing.lines[0].typedOrigins[5]).toEqual({ line: 1, column: 4 });
    });

    it("skips blank lines and comments, and trims trailing spaces", () => {
      const listing = readSinclairListing("# a comment\n\n10 PRINT 1   \n   \n# another\n20 STOP");
      expect(listing.lines.map((l) => l.number)).toEqual([10, 20]);
      expect(typed(listing)).toBe("f5 31 0d");
    });

    it("sorts the lines and keeps the later of two with the same number", () => {
      const listing = readSinclairListing("20 PRINT 2\n10 PRINT 1\n20 PRINT 3");
      expect(listing.lines.map((l) => [l.number, l.typed[1]])).toEqual([
        [10, 0x31],
        [20, 0x33]
      ]);
      expect(listing.diagnostics.map((d) => [d.code, d.line, d.isWarning])).toEqual([
        ["S007", 1, true],
        ["S008", 2, true]
      ]);
      expect(listing.hasErrors).toBe(false);
    });

    it("makes those errors with #!strict", () => {
      const listing = readSinclairListing("#!strict\n20 PRINT 2\n10 PRINT 1");
      expect(listing.diagnostics.map((d) => [d.code, d.isWarning])).toEqual([["S007", false]]);
      expect(listing.hasErrors).toBe(true);
    });
  });

  describe("escapes and characters", () => {
    it("reads zmakebas's escapes with the codes measured on it (§4.1.6)", () => {
      // --- zmakebas: 22 90 91 a4 7f 86 8e 80 8f 11 02 60 22 for this string
      expect(typed(readSinclairListing('80 PRINT "\\a\\b\\u\\*\\\'.\\:.\\  \\::\\{17}\\{0x02}`"'))).toBe(
        "f5 22 90 91 a4 7f 86 8e 80 8f 11 02 60 22 0d"
      );
      expect(typed(readSinclairListing('120 PRINT "\\\\x\\@"'))).toBe("f5 22 5c 78 40 22 0d");
    });

    it("reads the Unicode pound, copyright and block characters", () => {
      expect(typed(readSinclairListing('10 PRINT "£©▘▚█"'))).toBe("f5 22 60 7f 82 86 8f 22 0d");
    });

    it("keeps an escaped block graphic of spaces at the end of a line", () => {
      expect(typed(readSinclairListing("10 REM x\\  "))).toBe("ea 78 80 0d");
    });

    it("never reads an escape's byte as part of a keyword or a string", () => {
      // --- \{34} is a quote character inside the string, not its end
      expect(typed(readSinclairListing('10 PRINT "a\\{34}b"'))).toBe("f5 22 61 22 62 22 0d");
      // --- \{116} is a "t": "to" after it is not TO
      expect(typed(readSinclairListing("10 LET \\{116}o=1"))).toBe("f1 74 6f 3d 31 0d");
    });

    it("keeps a hidden number written out after the digits", () => {
      const listing = readSinclairListing("10 PRINT 0\\{14}\\{0}\\{0}\\{0}\\{128}\\{0}");
      expect(body(listing)).toBe("f5 30 0e 00 00 00 80 00 0d");
      expect(listing.lines[0].kept).toEqual([{ at: 2, bytes: [0x0e, 0, 0, 0, 0x80, 0] }]);
      expect(typed(listing)).toBe("f5 30 0d");
    });

    it("refuses \\t and \\u in 128 BASIC, where their codes are keywords", () => {
      const listing = readSinclairListing('#!model 128\n10 PRINT "\\t"');
      expect(codes(listing)).toEqual(["S013"]);
      expect(listing.diagnostics[0]).toMatchObject({ line: 1, startColumn: 10, endColumn: 12 });
    });

    it("reports bad escapes and characters where they are", () => {
      expect(readSinclairListing('10 PRINT "\\v"').diagnostics[0]).toMatchObject({ code: "S003", startColumn: 10, endColumn: 12 });
      expect(readSinclairListing('10 PRINT "\\{300}"').diagnostics[0]).toMatchObject({ code: "S004", startColumn: 10, endColumn: 16 });
      expect(readSinclairListing('10 PRINT "é"').diagnostics[0]).toMatchObject({ code: "S002", startColumn: 10, args: { char: "é" } });
    });
  });

  describe("labels", () => {
    const source = [
      "#!labels",
      "@start:",
      '  PRINT "@start"; @start',
      "@loop: GO TO @loop:PRINT 1",
      "GO TO @loop)",
      "GO SUB @start,1",
      "@a-b.c: PRINT @a-b.c",
      '9000+5 PRINT "\\@x"',
      "STOP"
    ].join("\n");

    it("numbers the lines and replaces the labels, as zmakebas does", () => {
      const listing = readSinclairListing(source);
      expect(listing.diagnostics).toEqual([]);
      expect(listing.lines.map((l) => l.number)).toEqual([10, 12, 14, 16, 18, 9000, 9005]);
      // --- zmakebas: 22 31 30 22 3b 31 30 (in a string too; it also drops the space Klive keeps, §4.1.6),
      // --- ec 31 32 (a label ends where a defined one does)
      expect(typed(listing, 0)).toBe("f5 22 31 30 22 3b 20 31 30 0d");
      expect(typed(listing, 1)).toBe("ec 31 32 3a f5 31 0d");
      expect(typed(listing, 2)).toBe("ec 31 32 29 0d");
      expect(typed(listing, 3)).toBe("ed 31 30 2c 31 0d");
      expect(typed(listing, 4)).toBe("f5 31 38 0d");
      expect(typed(listing, 5)).toBe("f5 22 40 78 22 0d");
      expect(Object.fromEntries(listing.labels)).toEqual({ start: 10, loop: 12, "a-b.c": 18 });
    });

    it("takes start and step from #!labels", () => {
      const listing = readSinclairListing("#!labels start=100 step=10\nPRINT 1\nPRINT 2");
      expect(listing.lines.map((l) => l.number)).toEqual([100, 110]);
    });

    it("reports undefined, repeated and dangling labels", () => {
      expect(codes(readSinclairListing("#!labels\nPRINT @nope"))).toEqual(["S009"]);
      expect(readSinclairListing("#!labels\nPRINT @nope").diagnostics[0]).toMatchObject({ line: 1, startColumn: 6, endColumn: 11 });
      expect(codes(readSinclairListing("#!labels\n@a:\nPRINT 1\n@a:\nPRINT 2"))).toEqual(["S010"]);
      expect(codes(readSinclairListing("#!labels\nPRINT 1\n@end:"))).toEqual(["S018"]);
    });

    it("leaves @ alone in a numbered listing", () => {
      expect(typed(readSinclairListing('10 PRINT "a@b"; @x'))).toBe("f5 22 61 40 62 22 3b 20 40 78 0d");
    });
  });

  describe("directives", () => {
    it("reads the name, the autostart line and the model", () => {
      const listing = readSinclairListing('#!name "GAME"\n#!autostart 20\n#!model 128\n10 STOP\n20 STOP');
      expect(listing.header).toMatchObject({ name: "GAME", autostart: 20, model: 128, strict: false, labelMode: false });
    });

    it("takes the autostart line from a label", () => {
      expect(readSinclairListing("#!labels\n#!autostart @go\nSTOP\n@go: STOP").header.autostart).toBe(12);
      expect(codes(readSinclairListing("#!labels\n#!autostart @no\nSTOP"))).toEqual(["S017"]);
    });

    it("reports bad directives", () => {
      expect(codes(readSinclairListing('#!name "ELEVENCHARS"\n10 STOP'))).toEqual(["S016"]);
      expect(codes(readSinclairListing("#!model 64\n10 STOP"))).toEqual(["S015"]);
      const unknown = readSinclairListing("#!colour red\n10 STOP");
      expect(unknown.diagnostics.map((d) => [d.code, d.isWarning])).toEqual([["S014", true]]);
    });
  });

  describe("errors", () => {
    it("reports a missing or out-of-range line number", () => {
      expect(readSinclairListing("PRINT 1").diagnostics[0]).toMatchObject({ code: "S005", line: 0 });
      expect(readSinclairListing("10000 STOP").diagnostics[0]).toMatchObject({ code: "S006", startColumn: 0, endColumn: 5 });
      expect(codes(readSinclairListing("10"))).toEqual(["S021"]);
    });

    it("reports an unclosed string, a number out of range and a dangling continuation", () => {
      expect(readSinclairListing('10 PRINT "abc').diagnostics[0]).toMatchObject({ code: "S001", startColumn: 9, endColumn: 13 });
      expect(readSinclairListing("10 PRINT 1e40").diagnostics[0]).toMatchObject({ code: "S011", startColumn: 9, endColumn: 13 });
      expect(codes(readSinclairListing("10 PRINT 1\\"))).toEqual(["S019"]);
    });

    it("keeps going after a line with an error", () => {
      const listing = readSinclairListing('10 PRINT "a\n20 STOP');
      expect(listing.hasErrors).toBe(true);
      expect(listing.lines.map((l) => l.number)).toEqual([20]);
    });

    it("has a message for every code", () => {
      for (const code of ["S001", "S002", "S003", "S004", "S005", "S006", "S007", "S008", "S009", "S010", "S011", "S012", "S013", "S014", "S015", "S016", "S017", "S018", "S019", "S021", "W001", "W002", "W003", "W004", "W005"]) {
        expect(sinclairMessage(code)).not.toBe(code);
      }
      expect(sinclairMessage("S009", { name: "x" })).toBe("Undefined label: @x");
    });
  });

  describe("blocks", () => {
    const source = ["#!name \"X\"", "", "# the start", "10 PRINT 1:\\", "  PRINT 2", "", "30 STOP", "# before 20", "20 GO TO 10"].join("\n");

    it("groups each line with its continuation and the comments right above it", () => {
      const listing = readSinclairListing(source);
      expect(listing.header.endLine).toBe(2);
      expect(listing.blocks).toEqual([
        { number: 10, numberSpan: { line: 3, startColumn: 0, endColumn: 2 }, firstLine: 2, startLine: 3, endLine: 4 },
        { number: 30, numberSpan: { line: 6, startColumn: 0, endColumn: 2 }, firstLine: 6, startLine: 6, endLine: 6 },
        { number: 20, numberSpan: { line: 8, startColumn: 0, endColumn: 2 }, firstLine: 7, startLine: 7 + 1, endLine: 8 }
      ]);
    });

    it("gives the same program when the blocks are reordered by number", () => {
      const listing = readSinclairListing(source);
      const lines = source.split("\n");
      const header = lines.slice(0, listing.header.endLine);
      const moved = [...listing.blocks]
        .sort((a, b) => a.number! - b.number!)
        .flatMap((b) => lines.slice(b.firstLine, b.endLine + 1));
      const sorted = readSinclairListing([...header, ...moved].join("\n"));
      expect(sorted.diagnostics).toEqual([]);
      expect(hex(sorted.program)).toBe(hex(listing.program));
    });

    it("puts a lone label's line in the next line's block", () => {
      const listing = readSinclairListing("#!labels\n# loop\n@loop:\nGO TO @loop");
      expect(listing.blocks).toEqual([{ number: 10, firstLine: 1, startLine: 3, endLine: 3 }]);
    });
  });
});
