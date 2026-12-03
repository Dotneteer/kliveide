import { describe, expect, it } from "vitest";

import { CbmDosFileSystem } from "../../src/common/diskfs/cbmdos";
import { gcrToD64, sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { createC64Session } from "../harness/c64";
import { errorChannel, testDisk, untilDriveIdle } from "./test-disk";

/*
 * `cbmdos.ts` against the real 1541 DOS (DRIVE_1541.md step 6f): the DOS loads what Klive wrote, its VALIDATE rebuilds
 * the same BAM Klive kept, and Klive reads what the DOS saved.
 */

/** The test disk with track 18 free but for the BAM and the first directory sector, as the DOS formats it */
function formattedTestDisk(): Uint8Array {
  const disk = testDisk();
  const bits = ((1 << 19) - 1) & ~3;
  disk.set([17, bits & 0xff, (bits >> 8) & 0xff, bits >> 16], sectorOffset(18, 0) + 18 * 4);
  return disk;
}

/** 10 PRINT"<text>" at $0801, as a PRG's bytes */
function basicPrint(text: string): Uint8Array {
  const line = [0x0a, 0x00, 0x99, 0x22, ...[...text].map((c) => c.charCodeAt(0)), 0x22, 0x00];
  const next = 0x0801 + 2 + line.length;
  return new Uint8Array([0x01, 0x08, next & 0xff, next >> 8, ...line, 0x00, 0x00]);
}

const bamOf = (image: Uint8Array) => image.slice(sectorOffset(18, 0) + 4, sectorOffset(18, 0) + 4 + 35 * 4);

describe("CBM DOS files on the 1541", () => {
  it("the DOS loads and runs a program Klive wrote, and VALIDATE keeps Klive's BAM", () => {
    const fs = new CbmDosFileSystem(formattedTestDisk());
    fs.write({ name: "KLIVE PROG", kind: "raw", data: basicPrint("WRITTEN BY KLIVE") });
    // --- 60 blocks: across tracks 17, 16 and 15
    fs.write({ name: "BULK", kind: "raw", data: Uint8Array.from({ length: 254 * 60 }, (_, i) => i & 0xff), cbmType: "SEQ" });
    for (let n = 0; n < 7; n++) fs.write({ name: `SMALL${n}`, kind: "raw", data: new Uint8Array(300 + n) });
    const image = fs.image();

    const c64 = createC64Session();
    c64.mountD64(image);
    c64.bootToBasic();
    c64.typeText('LOAD"KLIVE PROG",8\n');
    untilDriveIdle(c64, 3000);
    c64.typeText("RUN\n");
    c64.runFrames(50);
    expect(c64.screenText().some((line) => line.startsWith("WRITTEN BY KLIVE"))).toBe(true);

    c64.typeText('NEW\nOPEN15,8,15,"V":CLOSE15\n');
    untilDriveIdle(c64, 3000);
    expect(errorChannel(c64)).toBe("E: 0 OK 0  0");
    const disk = c64.readDisk();
    expect(disk.dirty[(18 - 1) * 2]).toBe(true); // --- VALIDATE wrote the BAM back
    const validated = gcrToD64(disk);
    expect(validated.errors).toEqual([]);
    expect(bamOf(validated.image)).toEqual(bamOf(image));
  });

  it("Klive reads a program the DOS saved", () => {
    const c64 = createC64Session();
    c64.mountD64(formattedTestDisk());
    c64.bootToBasic();
    c64.typeText('10 PRINT"SAVED BY THE DOS"\n');
    c64.runFrames(10);
    const end = c64.peekWord(0x2d);
    const program = new Uint8Array([0x01, 0x08, ...c64.ram.subarray(0x0801, end)]);
    c64.typeText('SAVE"FROM DOS",8\n');
    untilDriveIdle(c64, 3000);
    const fs = new CbmDosFileSystem(gcrToD64(c64.readDisk()).image);
    expect(fs.list().map((f) => f.name)).toEqual(["HELLO", "DATA", "FROM DOS"]);
    expect(fs.read("FROM DOS")).toEqual(program);
  });
});
