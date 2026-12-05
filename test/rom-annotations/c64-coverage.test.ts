import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PF_CODE, PF_EXECUTED, PF_READ } from "@common/profile/profileTypes";
import { CBM_ROMS } from "@common/commodore/cbmRoms";
import { c64ProgramDisk } from "@common/commodore/programFiles";
import { WasmProfileSource } from "@emu/machines/profile/WasmProfileSource";
import { C64_KEYS, createC64Session, type C64Session } from "../harness/c64";

/*
 * The ROM annotation tools' `coverage` for the C64 (`dev/plans/commodore/ROM_ANNOTATIONS.md` §3.5): runs the real
 * BASIC and KERNAL through BASIC statements, the screen editor and a disk's LOAD and SAVE with the access profile
 * on, and tells each chip's code from its data by what the CPU did to each byte: fetched as an opcode, or only
 * read. Observation, the provenance the sidecars may cite (D4).
 *
 * `npm run rom:annotations -- coverage c64` runs this with `ROM_COVERAGE_OUT` set to a folder, which gets one
 * byte map per chip (`coverage-c64-basic.json`, `coverage-c64-kernal.json`). Without it the test only checks
 * that the maps are sane. The 1541's DOS runs on the drive's CPU, which the access profile does not count: the core's
 * own drive coverage (`c64SetDriveCoverage`, the same flag bits) maps it (`coverage-c64-dos.json`), driven by the
 * disk scenarios and the DOS's commands (Phase 5).
 */

type Scenario = { name: string; run: (c64: C64Session) => void };

/** Types a line at READY and waits for READY again */
const line = (text: string) => (c64: C64Session) => {
  c64.typeText(`${text}\n`);
  c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 3000 }, `READY after ${text}`);
};

/** Types a line at READY and waits for READY again, for a disk command that takes long (a format, a validate) */
const longLine = (text: string) => (c64: C64Session) => {
  c64.typeText(`${text}\n`);
  c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 20000 }, `READY after ${text}`);
};

/** The DOS's commands, files and errors (the drive's coverage; every line fits BASIC's 80 columns) */
const DOS_SCENARIOS: Scenario[] = [
  { name: "dos-status", run: line("OPEN15,8,15:INPUT#15,A,B$,C,D:PRINT A;B$;C;D:CLOSE15") },
  { name: "dos-initialize", run: line('OPEN15,8,15,"I0":CLOSE15') },
  {
    name: "dos-seq-files",
    run: (c64) => {
      line('OPEN2,8,2,"DATA,S,W":PRINT#2,"HELLO";1:CLOSE2')(c64);
      line('OPEN2,8,2,"DATA,S,A":PRINT#2,"MORE":CLOSE2')(c64);
      line('OPEN2,8,2,"DATA,S,R":INPUT#2,A$,B$:CLOSE2:PRINT A$;B$')(c64);
      line('OPEN2,8,2,"@0:DATA,S,W":PRINT#2,"AGAIN":CLOSE2')(c64);
      line('OPEN2,8,2,"DATA,P,R":CLOSE2:OPEN15,8,15:INPUT#15,A,B$:CLOSE15')(c64);
    }
  },
  {
    name: "dos-rel-file",
    run: (c64) => {
      line('OPEN15,8,15:OPEN2,8,2,"REL,L,"+CHR$(20)')(c64);
      line('PRINT#15,"P"CHR$(98)CHR$(3)CHR$(0)CHR$(1):PRINT#2,"RECORD3"')(c64);
      line('PRINT#15,"P"CHR$(98)CHR$(3)CHR$(0)CHR$(1):INPUT#2,A$:PRINT A$')(c64);
      line("CLOSE2:CLOSE15")(c64);
    }
  },
  {
    name: "dos-commands",
    run: (c64) => {
      line('OPEN15,8,15,"R0:NEWNAME=DATA":CLOSE15')(c64);
      line('OPEN15,8,15,"C0:TWO=NEWNAME":CLOSE15')(c64);
      line('OPEN15,8,15,"C0:JOIN=TWO,NEWNAME":CLOSE15')(c64);
      line('OPEN15,8,15,"S0:TWO,JOIN":CLOSE15')(c64);
      line('OPEN15,8,15,"XYZ":INPUT#15,A,B$:CLOSE15:PRINT A;B$')(c64);
      line('LOAD"$0:N*",8')(c64);
      line('LOAD"NOPE",8')(c64);
    }
  },
  {
    name: "dos-blocks-memory",
    run: (c64) => {
      line('OPEN15,8,15:OPEN2,8,2,"#":PRINT#15,"U1 2 0 18 0":PRINT#15,"B-P 2 2"')(c64);
      line("GET#2,A$:PRINT ASC(A$+CHR$(0)):PRINT#15,\"U2 2 0 18 0\"")(c64);
      line('PRINT#15,"B-A 0 30 5":PRINT#15,"B-F 0 30 5":CLOSE2')(c64);
      line('PRINT#15,"M-R"CHR$(0)CHR$(3)CHR$(4):GET#15,A$:PRINT ASC(A$+CHR$(0))')(c64);
      line('PRINT#15,"M-W"CHR$(0)CHR$(5)CHR$(1)CHR$(96):PRINT#15,"M-E"CHR$(0)CHR$(5)')(c64);
      line("CLOSE15")(c64);
    }
  },
  { name: "dos-validate", run: longLine('OPEN15,8,15,"V0":CLOSE15') },
  { name: "dos-new", run: longLine('OPEN15,8,15,"N0:FRESH,01":CLOSE15') },
  { name: "dos-new-short", run: longLine('OPEN15,8,15,"N0:AGAIN":CLOSE15:LOAD"$",8') }
];

const SCENARIOS: Scenario[] = [
  { name: "arithmetic", run: line("PRINT 2+2;7/3;2*3-1;-5;1E10;.5") },
  { name: "functions", run: line("PRINT SQR(2);SIN(1);COS(1);TAN(1);ATN(1);LOG(10);EXP(1)") },
  { name: "integer-functions", run: line("PRINT INT(-3.7);ABS(-2);SGN(-4);RND(1)>=0;FRE(0)>0;POS(0)") },
  { name: "logic", run: line("PRINT 3>2;2=2 AND 1<0;NOT 0;5 OR 2;12 AND 10") },
  { name: "strings", run: line('A$="HELLO":PRINT LEFT$(A$,2);MID$(A$,2,3);RIGHT$(A$,1);LEN(A$);ASC(A$);CHR$(66)') },
  { name: "string-conversions", run: line('PRINT STR$(12.5);VAL("3.25")+1;"AB"+"CD";"A"<"B"') },
  { name: "memory", run: line("POKE 828,7:PRINT PEEK(828);PEEK(1)") },
  {
    name: "program",
    run: (c64) => {
      for (const text of [
        "10 DIM A(5),B$(2):DEF FN F(X)=X*X+1",
        "20 FOR I=1 TO 5 STEP 2:A(I)=FN F(I):NEXT I",
        "30 READ B$(0),N:DATA WORD,42",
        "40 IF A(3)=10 THEN GOSUB 100",
        "50 ON 2 GOTO 60,70",
        "60 END",
        '70 PRINT A(5);B$(0);N:REM DONE',
        "100 C%=A(1)+N:RETURN"
      ]) {
        c64.typeText(`${text}\n`);
        c64.runFrames(10);
      }
      line("LIST")(c64);
      line("RUN")(c64);
      line("PRINT C%;TI>0;ST")(c64);
      line("NEW")(c64);
    }
  },
  {
    name: "screen-editor",
    run: (c64) => {
      // --- Cursor movement, delete, home, then SHIFT+HOME (clear the screen)
      c64.typeText("PRINT 1");
      for (const name of ["DEL", "HOME", "DOWN", "RIGHT", "DOWN"]) c64.pressKeys([C64_KEYS[name]]);
      c64.pressKeys([C64_KEYS.LSHIFT, C64_KEYS.HOME]);
      c64.runFrames(10);
      line("PRINT 3")(c64);
    }
  },
  {
    name: "disk",
    run: (c64) => {
      line('LOAD"$",8')(c64);
      line("LIST")(c64);
      line('LOAD"*",8')(c64);
      line('SAVE"COPY",8')(c64);
      line("VERIFY\"COPY\",8")(c64);
    }
  }
];

type ChipCoverage = {
  rom: string;
  scenarios: string[];
  /** Offsets fetched as an opcode at least once */
  code: number[];
  /** Offsets read as data and never fetched */
  dataOnly: number[];
};

/** A chip's byte map from its region of the C64's profile (`profile/layouts/c64.ts`) */
function chipCoverage(flags: Uint8Array, rom: string): ChipCoverage {
  const code: number[] = [];
  const dataOnly: number[] = [];
  flags.forEach((f, offset) => {
    if (f & (PF_EXECUTED | PF_CODE)) code.push(offset);
    else if (f & PF_READ) dataOnly.push(offset);
  });
  return { rom, scenarios: SCENARIOS.map((s) => s.name), code, dataOnly };
}

describe("ROM coverage (the C64)", () => {
  it("tells BASIC's and the KERNAL's code from their data by what the CPU did to each byte", () => {
    // --- A disk with one small BASIC program on it: `10 PRINT 1`
    const program = new Uint8Array([0x01, 0x08, 0x0b, 0x08, 0x0a, 0x00, 0x99, 0x20, 0x31, 0x00, 0x00, 0x00]);
    const c64 = createC64Session().mountD64(c64ProgramDisk(program, "PROG"));
    const profile = new WasmProfileSource(() => c64.x, () => "c64", "cycles");
    profile.setEnabled(true, false);
    profile.reset();
    const driveFlags = () => new Uint8Array(c64.x.memory.buffer, c64.x.c64DriveCoveragePtr(), 0x10000);
    c64.x.c64SetDriveCoverage(1);
    c64.bootToBasic({ maxFrames: 400 });
    // --- The drive reads its whole ROM while it starts up: keep the boot's code marks, and take the data reads
    // --- from the scenarios only (stopping and starting again clears the flags)
    const bootCode = driveFlags().map((f) => f & (PF_EXECUTED | PF_CODE));
    c64.x.c64SetDriveCoverage(0);
    c64.x.c64SetDriveCoverage(1);
    for (const scenario of [...SCENARIOS, ...DOS_SCENARIOS]) scenario.run(c64);

    const basic = chipCoverage(profile.flags(0x10000, 0x2000)!, `commodore/${CBM_ROMS["c64-basic-901226-01"].file}`);
    const kernal = chipCoverage(profile.flags(0x12000, 0x2000)!, `commodore/${CBM_ROMS["c64-kernal-901227-03"].file}`);
    // --- Drive 8's coverage: one byte per drive address, the DOS at $C000-$FFFF
    const drive = driveFlags().map((f, address) => f | bootCode[address]);
    const dos = chipCoverage(drive.slice(0xc000), `commodore/${CBM_ROMS["1541-dos-325302-01-901229-05"].file}`);
    dos.scenarios.push(...DOS_SCENARIOS.map((s) => s.name));

    // --- Both chips ran a good part of their code
    expect(kernal.code.length).toBeGreaterThan(0x400);
    expect(basic.code.length).toBeGreaterThan(0x400);
    expect(dos.code.length).toBeGreaterThan(0x1000);
    expect(dos.dataOnly.length).toBeGreaterThan(0);
    expect(dos.code.some((offset) => dos.dataOnly.includes(offset))).toBe(false);
    // --- Both chips hold bytes read as data and never run (tables, vectors, texts)
    expect(basic.dataOnly.length).toBeGreaterThan(0);
    expect(kernal.dataOnly.length).toBeGreaterThan(0);
    // --- A byte is never both
    expect(basic.code.some((offset) => basic.dataOnly.includes(offset))).toBe(false);

    const out = process.env.ROM_COVERAGE_OUT;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, "coverage-c64-basic.json"), `${JSON.stringify(basic)}\n`);
      writeFileSync(join(out, "coverage-c64-kernal.json"), `${JSON.stringify(kernal)}\n`);
      writeFileSync(join(out, "coverage-c64-dos.json"), `${JSON.stringify(dos)}\n`);
    }
  }, 300_000);
});
