import { describe, expect, it } from "vitest";

import { CbmDosFileSystem, createFormattedD64 } from "@common/diskfs/cbmdos";
import { placeC64Code, type C64Placement } from "@common/commodore/codePlacement";
import {
  cbmDiskFileName,
  c64PrgImage,
  cbmProgramDisk,
  cbmRunsAsCartridge,
  cbmRunsFromDisk,
  isCbmPrgProblem,
  readCbmProgram
} from "@common/commodore/programFiles";
import { droppedFileAction, EMULATOR_FILE_EXTENSIONS } from "@common/utils/dropped-file-action";
import { cbmBlockPayload, decodeCbmTape, readTap, tapPulses, type TapImage } from "@emu/machines/commodore/TapFile";
import { c64ExportFile } from "@renderer/appIde/utils/c64-code";
import { cbmFormatProblem, cbmTargetOfBuild, cbmTargetOfMachine } from "@renderer/appIde/utils/cbm-code";
import { C64_FORMAT_OPTIONS, commandOf, formatOptionsFor } from "@renderer/appIde/dialogs/exportCode/ExportCodeModel";
import { selectViewModel } from "@renderer/appIde/dialogs/exportCode/ExportCodeViewModel";

import { aState, anEnv } from "../dialogs/exportCode/fakes";

/*
 * The C64's program files (`dev/plans/commodore/IDE_INTEGRATION.md` step 7l): the PRG and D64 exports, the program
 * disk Run from disk loads, the `.prg`/`.p00`/`.t64` readers, and where the Export dialog and a dropped file go.
 * The disk's LOAD through the true drive is `test/c64-hw/disk-workflow.test.ts`.
 */

function placed(...segments: [number, number[]][]): C64Placement {
  const placement = placeC64Code(
    segments.map(([startAddress, bytes]) => ({ startAddress, emittedCode: bytes })),
    undefined
  );
  if ("code" in placement) throw new Error(placement.code);
  return placement;
}

describe("C64 PRG image", () => {
  it("is the lowest address, then the bytes up to the end of the highest segment, gaps zero", () => {
    const prg = c64PrgImage(placed([0xc010, [4, 5]], [0xc000, [1, 2, 3]]));
    expect(isCbmPrgProblem(prg)).toBe(false);
    expect(Array.from(prg as Uint8Array)).toEqual([0x00, 0xc0, 1, 2, 3, ...new Array(13).fill(0), 4, 5]);
  });

  it("refuses a block that reaches $D000-$DFFF, where LOAD writes the I/O chips", () => {
    expect(c64PrgImage(placed([0xcfff, [1, 2]]))).toEqual({ code: "ioArea", from: 0xcfff, to: 0xd000 });
    expect(c64PrgImage(placed([0xc000, [1]], [0xe000, [2]]))).toEqual({ code: "ioArea", from: 0xc000, to: 0xe000 });
    expect(isCbmPrgProblem(c64PrgImage(placed([0xe000, [1, 2]])))).toBe(false);
    expect(isCbmPrgProblem(c64PrgImage(placed([0x0801, new Array(0xc7ff).fill(0)])))).toBe(false);
  });
});

describe("C64 program disk", () => {
  it("formats an empty 35-track disk as NEW does", () => {
    const fs = new CbmDosFileSystem(createFormattedD64("TEST DISK", "AB"));
    const info = fs.info();
    expect(info.label).toBe("TEST DISK,AB");
    expect(info.freeBytes / info.blockSize).toBe(664);
    expect(fs.list()).toEqual([]);
  });

  it("holds the PRG as its only file, under the program's name", () => {
    const prg = c64PrgImage(placed([0x0801, [1, 2, 3, 4]])) as Uint8Array;
    const fs = new CbmDosFileSystem(cbmProgramDisk(prg, "/projects/my game.k6502.asm"));
    const files = fs.list();
    expect(files.map((f) => [f.name, f.cbm?.type, f.cbm?.blocks])).toEqual([["MY GAME.K6502", "PRG", 1]]);
    expect(Array.from(fs.read("MY GAME.K6502"))).toEqual(Array.from(prg));
    expect(fs.info().label.startsWith("MY GAME.K6502,")).toBe(true);
  });

  it("names a file as a CBM directory can hold it", () => {
    expect(cbmDiskFileName("C:\\games\\hello.prg")).toBe("HELLO");
    expect(cbmDiskFileName("a*b?c")).toBe("A-B-C");
    expect(cbmDiskFileName("a-very-long-program-name")).toBe("A-VERY-LONG-PROG");
    expect(cbmDiskFileName(".prg")).toBe("PROGRAM");
  });
});

describe("C64 export", () => {
  const build = { segments: [{ startAddress: 0xc000, emittedCode: [0x60] }] };

  it("is for the build's model, or for the running machine when the build has none", () => {
    expect(cbmTargetOfBuild(101, undefined)?.machine).toBe("c64");
    expect(cbmTargetOfBuild(undefined, "c64")?.machine).toBe("c64");
    expect(cbmTargetOfBuild(undefined, "sp48")).toBeUndefined();
    expect(cbmTargetOfBuild(102, "c64")?.machine).toBe("vic20");
    // --- A Spectrum model
    expect(cbmTargetOfBuild(1, "c64")).toBeUndefined();
  });

  it("writes the PRG, or a D64 with it", () => {
    expect(c64ExportFile("prg", build, "x")).toEqual({ data: new Uint8Array([0x00, 0xc0, 0x60]) });
    const disk = c64ExportFile("d64", build, "x") as { data: Uint8Array };
    expect(Array.from(new CbmDosFileSystem(disk.data).read("X"))).toEqual([0x00, 0xc0, 0x60]);
  });

  it("writes a TAP the KERNAL loads: the header names the program, the data block is the PRG's bytes", () => {
    const tape = c64ExportFile("tap", build, "x") as { data: Uint8Array };
    const tap = readTap(tape.data) as TapImage;
    expect(tap.version).toBe(1);
    const payloads = decodeCbmTape(tapPulses(tap.data, tap.version)).map((block) => cbmBlockPayload(block));
    // --- The header (type 3: not a BASIC program at $0801), then its repeat, the data and its repeat
    expect(payloads).toHaveLength(4);
    const header = payloads[0]!;
    expect(header.slice(0, 5)).toEqual([3, 0x00, 0xc0, 0x01, 0xc0]);
    expect(String.fromCharCode(...header.slice(5, 21)).trimEnd()).toBe("X");
    expect(payloads[2]).toEqual([0x60]);
    expect(payloads[3]).toEqual([0x60]);
  });

  it("reports what Run's rules refuse, and the I/O range", () => {
    expect(c64ExportFile("prg", { segments: [{ startAddress: 0, emittedCode: [1] }] }, "x")).toHaveProperty("error");
    expect(c64ExportFile("d64", { segments: [{ startAddress: 0xd000, emittedCode: [1] }] }, "x")).toHaveProperty("error");
  });

  it("refuses another machine's format but takes HEX", () => {
    const c64 = cbmTargetOfMachine("c64")!;
    expect(cbmFormatProblem(c64, "tzx")).toBeDefined();
    expect(cbmFormatProblem(c64, "hex")).toBeUndefined();
    expect(cbmFormatProblem(c64, "d64")).toBeUndefined();
    expect(cbmFormatProblem(c64, "tap")).toBeUndefined();
    expect(cbmFormatProblem(c64, "crt")).toBeUndefined();
    expect(cbmFormatProblem(c64, "lbl")).toBeUndefined();
  });

  it("offers .prg, .d64, .tap and HEX in the dialog, with none of the Spectrum's loader options", () => {
    expect(formatOptionsFor("c64").map((o) => o.value)).toEqual(["prg", "d64", "c64tap", "crt", "lbl", "hex"]);
    const state = (settings: Record<string, unknown>) =>
      aState({ settings: { exportName: "game", ...settings } }, anEnv({ formats: C64_FORMAT_OPTIONS }));
    const vm = selectViewModel(state({ formatId: "tzx", startBlock: true }));
    expect(vm.format.value).toBe("prg");
    expect(vm.loader.kind).toBe("hidden");
    expect(vm.startup.kind).toBe("hidden");
    expect(commandOf(state({ formatId: "d64", programName: "HELLO" })).command).toBe('expc "game.d64" -n HELLO -f d64');
    // --- The C64's tape is a .tap, built by `-f tap` on a C64 build (the Spectrum's .tap is `tap` in the dialog)
    expect(commandOf(state({ formatId: "c64tap", programName: "HELLO", startBlock: true })).command).toBe(
      'expc "game.tap" -n HELLO -f tap'
    );
    // --- The cartridge (step 7n): `-f crt`, the module's name as the cartridge's
    expect(commandOf(state({ formatId: "crt", programName: "HELLO" })).command).toBe('expc "game.crt" -n HELLO -f crt');
    // --- The build's labels for VICE (step 7o): `-f lbl`, no loader options
    expect(commandOf(state({ formatId: "lbl", programName: "HELLO", startBlock: true })).command).toBe(
      'expc "game.lbl" -n HELLO -f lbl'
    );
    expect(selectViewModel(state({ formatId: "lbl" })).loader.kind).toBe("hidden");
  });
});

describe("C64 program files", () => {
  const prg = [0x01, 0x08, 0xaa, 0xbb];

  it("reads a PRG: its load address, then its bytes", () => {
    const program = readCbmProgram(new Uint8Array(prg), "PRG");
    expect(program).toEqual({ address: 0x0801, data: new Uint8Array([0xaa, 0xbb]), name: undefined });
  });

  it("refuses a PRG too short or loading to the processor port", () => {
    expect(typeof readCbmProgram(new Uint8Array([1, 8]), "prg")).toBe("string");
    expect(typeof readCbmProgram(new Uint8Array([1, 0, 9]), "prg")).toBe("string");
  });

  it("reads a P00: the PC64 header with the C64 name, then the PRG", () => {
    const header = [..."C64File"].map((c) => c.charCodeAt(0)).concat([0], [..."HELLO"].map((c) => c.charCodeAt(0)));
    const bytes = new Uint8Array(26 + prg.length);
    bytes.set(header);
    bytes.set(prg, 26);
    expect(readCbmProgram(bytes, "p00")).toEqual({ address: 0x0801, data: new Uint8Array([0xaa, 0xbb]), name: "HELLO" });
    expect(typeof readCbmProgram(new Uint8Array(30), "p00")).toBe("string");
  });

  /** A T64 with one directory slot used: `start`/`end` as its entry states them, the data at 96 */
  function t64(start: number, end: number, data: number[]): Uint8Array {
    const bytes = new Uint8Array(96 + data.length);
    bytes.set([..."C64S tape image file"].map((c) => c.charCodeAt(0)));
    bytes.set([1, 0, 1, 0], 0x22);
    bytes.set([1, 0x82, start & 0xff, start >> 8, end & 0xff, end >> 8, 0, 0, 96, 0, 0, 0], 64);
    bytes.set([..."DEMO".padEnd(16, " ")].map((c) => c.charCodeAt(0)), 64 + 16);
    bytes.set(data, 96);
    return bytes;
  }

  it("reads a T64's first program, ending at the file's end when its stated end lies past it", () => {
    expect(readCbmProgram(t64(0xc000, 0xc002, [1, 2]), "t64")).toEqual({
      address: 0xc000,
      data: new Uint8Array([1, 2]),
      name: "DEMO"
    });
    expect(readCbmProgram(t64(0xc000, 0xc3c6, [1, 2, 3]), "T64")).toEqual({
      address: 0xc000,
      data: new Uint8Array([1, 2, 3]),
      name: "DEMO"
    });
    expect(typeof readCbmProgram(new Uint8Array(64), "t64")).toBe("string");
  });
});

describe("C64 files opened in the emulator", () => {
  it("are programs (.prg, .p00 and the other .pNN, .t64) or drive 8's disks (.d64, .g64)", () => {
    expect(droppedFileAction("/g/GAME.PRG")).toEqual({ kind: "cbmProgram", ext: "prg" });
    expect(droppedFileAction("/g/game.p00")).toEqual({ kind: "cbmProgram", ext: "p00" });
    expect(droppedFileAction("/g/game.p01")).toEqual({ kind: "cbmProgram", ext: "p01" });
    expect(droppedFileAction("/g/games.t64")).toEqual({ kind: "cbmProgram", ext: "t64" });
    expect(droppedFileAction("/g/disk.D64")).toEqual({ kind: "cbmDisk" });
    expect(droppedFileAction("/g/disk.g64")).toEqual({ kind: "cbmDisk" });
    expect(droppedFileAction("/g/GAME.CRT")).toEqual({ kind: "cbmCartridge" });
    expect(EMULATOR_FILE_EXTENSIONS).toEqual(expect.arrayContaining(["prg", "p00", "t64", "d64", "g64", "crt"]));
  });

  it("leave .tap to the tape route (on a C64, the Datasette)", () => {
    expect(droppedFileAction("/g/game.tap")).toEqual({ kind: "tape" });
  });
});

describe("C64 Run from disk setting", () => {
  it("is the project's c64.runFromDisk, stored nested", () => {
    expect(cbmRunsFromDisk("c64", undefined)).toBe(false);
    expect(cbmRunsFromDisk("c64", { c64: { runFromDisk: true } })).toBe(true);
    expect(cbmRunsFromDisk("c64", { c64: { runFromDisk: false } })).toBe(false);
  });
});

describe("C64 Run as cartridge setting", () => {
  it("is the project's c64.runAsCartridge, stored nested", () => {
    expect(cbmRunsAsCartridge("c64", undefined)).toBe(false);
    expect(cbmRunsAsCartridge("c64", { c64: { runAsCartridge: true } })).toBe(true);
    expect(cbmRunsAsCartridge("c64", { c64: { runFromDisk: true } })).toBe(false);
  });
});
