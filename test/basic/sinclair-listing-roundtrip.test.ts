import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { readSinclairListing, type SinclairBasicModel } from "@common/basic/sinclairListing";
import { writeSinclairListing } from "@common/basic/sinclairListingWriter";
import { basicNumberValue } from "@common/basic/spectrumBasicTokenizer";
import { TapeFileSystem } from "@common/diskfs/tapefs";

/*
 * The listing writer against the reader (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D8, §5): a program
 * written as a listing reads back into the same bytes. Programs Klive's reader made come back byte
 * for byte; programs the ROM made (Phase 0's bytes, tape files) come back the same but for the two
 * things the plan leaves to Build: the ROM's rounding of fractions, and DEF FN's slot contents.
 */

const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");

/** A program of one line with this body (hex, ENTER included) */
function line (number: number, bodyHex: string): number[] {
  const body = bodyHex.split(" ").map((b) => parseInt(b, 16));
  return [number >> 8, number & 0xff, body.length & 0xff, body.length >> 8, ...body];
}

/** Writes and reads back */
function roundTrip (program: ArrayLike<number>, model: SinclairBasicModel = 48) {
  const written = writeSinclairListing(program, { model });
  const back = readSinclairListing(written.text);
  return { written, back };
}

/**
 * Whether two programs are the same but for a fraction's last bits and DEF FN's slot contents: byte
 * for byte, except inside the hidden forms, where floating forms must hold values equal to 2^-30
 * and a DEF FN parameter's slot may hold anything.
 */
function sameProgram (a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  let inString = false;
  let inRem = false;
  let lineEnd = 0;
  for (let i = 0; i < a.length; i++) {
    if (i === lineEnd) {
      // --- A line's number and length
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) return false;
      lineEnd = i + 4 + (a[i + 2] | (a[i + 3] << 8));
      inString = inRem = false;
      i += 3;
      continue;
    }
    if (a[i] !== b[i]) return false;
    if (!inRem && a[i] === 0x22) inString = !inString;
    if (!inString && a[i] === 0xea) inRem = true;
    if (!inString && !inRem && a[i] === 0x0e) {
      const x = Array.from({ length: 5 }, (_, k) => a[i + 1 + k]);
      const y = Array.from({ length: 5 }, (_, k) => b[i + 1 + k]);
      const prev = a[i - 1];
      const isParameter = (prev >= 0x41 && prev <= 0x5a) || (prev >= 0x61 && prev <= 0x7a) || prev === 0x24;
      if (!isParameter && x.join() !== y.join()) {
        if (x[0] === 0 || y[0] === 0) return false;
        const vx = basicNumberValue(x);
        const vy = basicNumberValue(y);
        if (Math.abs(vx - vy) > Math.abs(vx) * 2 ** -30) return false;
      }
      i += 5;
    }
  }
  return true;
}

describe("Sinclair BASIC listing writer", () => {
  describe("programs Klive's reader made come back byte for byte", () => {
    const listing = [
      '10 REM a "quoted" line: PRINT is not a token here',
      '20 LET total=10: FOR i=1 TO total STEP 2: PRINT AT 1,i;"x": NEXT i',
      '30 IF INKEY$<>"" THEN GO TO 20',
      '40 RANDOMIZE USR 32768: LOAD "game"CODE 24000',
      "50 DEF FN f(x,y$)=x*2.5: PRINT FN f(3,\"a\"), BIN 1010",
      '60 OPEN #4,"s": CLOSE #4: PRINT "\\a\\b\\*\\\'.\\::`\\{16}\\{2}x"',
      "70 PRINT 1e-5;2e10;123456789;-65535;.5;3.14159",
      "80 IF a<=b OR c>=d THEN PRINT a$(1 TO 2); TAB 3; INK 2; NOT a",
      "90 POKE BIN 0x5c00,0: PRINT \"\\\\\";PI;SCREEN$ (1,2)",
      "100 REM   trailing   ",
      '110 PRINT "@x";a1;tox;attr1;ATTR (1,1)'
    ].join("\n");

    it("in 48 BASIC", () => {
      const original = readSinclairListing(listing);
      expect(original.diagnostics).toEqual([]);
      const { written, back } = roundTrip(original.program);
      expect(written.warnings).toEqual([]);
      expect(written.keptNumbers).toBe(0);
      expect(back.diagnostics).toEqual([]);
      expect(hex(back.program)).toBe(hex(original.program));
    });

    it("in 128 BASIC, with SPECTRUM and PLAY", () => {
      const original = readSinclairListing('#!model 128\n10 PLAY "abc": SPECTRUM\n20 LET play=1: PRINT "\\{163}"');
      expect(original.diagnostics).toEqual([]);
      const { written, back } = roundTrip(original.program, 128);
      expect(written.text).toContain("#!model 128\n");
      expect(written.text).toContain('10 PLAY "abc": SPECTRUM');
      expect(written.warnings).toEqual([]);
      expect(hex(back.program)).toBe(hex(original.program));
    });

    it("writes readable text", () => {
      const program = readSinclairListing('10 FOR i=1 TO 3: PRINT "a";i, 0.5: NEXT i\n20 IF a<>b THEN GO TO 10').program;
      expect(writeSinclairListing(program).text).toBe(
        '10 FOR i=1 TO 3: PRINT "a";i, 0.5: NEXT i\n20 IF a<>b THEN GO TO 10\n'
      );
    });
  });

  describe("programs the ROM made", () => {
    it("drops the ROM's own hidden forms of fractions and DEF FN's slots (Phase 0's bytes)", () => {
      // --- What the 128K's ROM 0 check stored for these lines (plan §4.1.5)
      const program = [
        ...line(20, "f5 22 61 22 3b 69 2c 20 30 2e 35 0e 7f 7f ff ff ff 3b 2d 31 0e 00 00 01 00 00 3b 36 35 35 33 36 0e 91 00 00 00 00 3b 31 65 33 0e 00 00 e8 03 00 0d"),
        ...line(30, "fa 61 c9 62 c6 63 c7 64 c5 65 c8 66 cb ec 31 30 30 0e 00 00 64 00 00 0d"),
        ...line(60, "ce 61 28 78 0e 79 29 3d 78 78 2c 79 0e 3d 78 2a 79 79 29 3d 78 2a 79 0d")
      ];
      const { written, back } = roundTrip(program);
      expect(written.text).toBe('20 PRINT "a";i, 0.5;-1;65536;1e3\n30 IF a<>b AND c<=d OR e>=f THEN GO TO 100\n60 DEF FN a(x,y)=x*y\n');
      expect(written.keptNumbers).toBe(0);
      expect(written.warnings).toEqual([]);
      expect(sameProgram(back.program, program)).toBe(true);
    });

    it("writes out a hidden number its digits do not give (the 0 that holds 32768)", () => {
      const program = line(10, "f1 61 3d 30 0e 00 00 00 80 00 0d");
      const { written, back } = roundTrip(program);
      expect(written.text).toBe("10 LET a=0\\{14}\\{0}\\{0}\\{0}\\{128}\\{0}\n");
      expect(written.keptNumbers).toBe(1);
      expect(hex(back.program)).toBe(hex(program));
    });

    it("escapes what the reader would read otherwise", () => {
      const cases: [string, string][] = [
        // --- A 48K variable called "to", typed in L mode
        ["f1 74 6f 3d 31 0e 00 00 01 00 00 0d", "10 LET \\{116}o=1"],
        // --- A space stored before a keyword: two, as the reader drops one
        ["f5 61 3b 20 d9 32 0e 00 00 02 00 00 0d", "10 PRINT a;  INK 2"],
        // --- A colour code and its parameter in a string, the UDGs T and U in 48 BASIC
        ["f5 22 10 02 41 a3 a4 22 0d", '10 PRINT "\\{16}\\{2}A\\t\\u"'],
        // --- Digits without a hidden number
        ["f5 31 32 0d", "10 PRINT \\{49}2"],
        // --- REM: tokens in it, and spaces at both ends
        ["ea 20 f5 61 20 0d", "10 REM  \\{245}a\\{32}"],
        // --- A space before the first statement
        ["20 f5 31 0e 00 00 01 00 00 0d", "10 \\{32}PRINT 1"],
        // --- AT's parameters as bytes, whatever they are
        ["f5 22 16 0e 31 22 0d", '10 PRINT "\\{22}\\{14}1"'],
        ["f5 16 30 0e 22 22 0d", '10 PRINT \\{22}\\{48}\\{14}""']
      ];
      for (const [body, text] of cases) {
        const program = line(10, body);
        const { written, back } = roundTrip(program);
        expect(written.text).toBe(`${text}\n`);
        expect(written.warnings).toEqual([]);
        expect(hex(back.program)).toBe(hex(program));
      }
    });

    it("reports what does not come back, and writes it anyway", () => {
      expect(writeSinclairListing(line(0, "f5 0d")).warnings).toEqual([{ code: "W001", args: { number: "0" } }]);
      expect(writeSinclairListing([...line(20, "f5 0d"), ...line(10, "f5 0d")]).warnings).toEqual([
        { code: "W004", args: { number: "10" } }
      ]);
      // --- The length says 3, the ENTER is not the third byte
      expect(writeSinclairListing([0, 10, 3, 0, 0xf5, 0x31, 0x32]).warnings[0]).toEqual({ code: "W002", args: { number: "10" } });
      // --- The length runs past the end
      expect(writeSinclairListing([0, 10, 9, 0, 0xf5, 0x0d]).warnings[0]).toEqual({ code: "W003", args: { number: "10" } });
    });

    it("writes the header: comments, name, autostart", () => {
      const program = line(10, "f5 0d");
      const { text } = writeSinclairListing(program, { headerComment: ["From the ZX Spectrum 48K"], name: "GAME", autostart: 10 });
      expect(text).toBe('# From the ZX Spectrum 48K\n#!name "GAME"\n#!autostart 10\n\n10 PRINT\n');
      const back = readSinclairListing(text);
      expect(back.header).toMatchObject({ name: "GAME", autostart: 10 });
    });
  });

  describe("programs from tape files", () => {
    const taps = [
      "test/testfiles/floatspy.tap",
      ...fs
        .readdirSync("test/z88dk/fixtures")
        .map((dir) => path.join("test/z88dk/fixtures", dir, "program.tap"))
        .filter((file) => fs.existsSync(file))
    ];

    it.each(taps)("%s", (file) => {
      const tape = new TapeFileSystem(new Uint8Array(fs.readFileSync(file)), "tap");
      const programs = tape.list().filter((entry) => entry.kind === "basic");
      expect(programs.length).toBeGreaterThan(0);
      for (const entry of programs) {
        let program = tape.read(entry.name).subarray(0, entry.variablesOffset);
        const { written, back } = roundTrip(program);
        if (program[0] === 0 && program[1] === 0) {
          // --- Float Spy's line 0, which cannot be typed or edited: written, reported, refused on reading
          expect(written.warnings).toEqual([{ code: "W001", args: { number: "0" } }]);
          expect(back.diagnostics.map((d) => [d.code, d.line])).toEqual([["S006", 0]]);
          program = program.subarray(4 + (program[2] | (program[3] << 8)));
        } else {
          expect(written.warnings).toEqual([]);
          expect(back.diagnostics).toEqual([]);
        }
        expect(sameProgram(back.program, program)).toBe(true);
      }
    });
  });
});
