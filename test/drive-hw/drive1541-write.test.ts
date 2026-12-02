import { describe, expect, it } from "vitest";

import { gcrToD64, sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { createC64Session } from "../harness/c64";
import { errorChannel, fileNames, HELLO, testDisk, untilDriveIdle } from "./test-disk";

/*
 * The 1541's write path on the C64 (`gcr-disk.c`, DRIVE_1541.md step 6e): the DOS writes through the real write logic,
 * the written bits are spliced into the tracks, and the tracks decode back to a D64 (`gcrToD64`).
 */

describe("The 1541 writes", () => {
  it("SAVEs a program that LOADs and runs again, and the disk decodes to a D64 with the file", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    c64.typeText('10 PRINT"SAVED ON KLIVE"\n');
    c64.runFrames(10);
    c64.typeText('SAVE"NEWPROG",8\n');
    untilDriveIdle(c64, 3000);
    expect(c64.screenText().some((line) => line.includes("?"))).toBe(false);
    expect(errorChannel(c64)).toBe("E: 0 OK 0  0");
    c64.typeText('NEW\nLOAD"NEWPROG",8\n');
    untilDriveIdle(c64, 3000);
    c64.typeText("RUN\n");
    c64.runFrames(50);
    expect(c64.screenText().some((line) => line.startsWith("SAVED ON KLIVE"))).toBe(true);

    // --- The tracks the DOS wrote, back as a D64: every sector readable, the new file listed, the old ones intact
    const disk = c64.readDisk();
    expect(disk.dirty[(18 - 1) * 2]).toBe(true);
    const { image, errors } = gcrToD64(disk);
    expect(errors).toEqual([]);
    expect(fileNames(image)).toEqual(["HELLO", "DATA", "NEWPROG"]);
    const original = testDisk();
    const hello = sectorOffset(17, 0);
    expect(image.subarray(hello + 2, hello + 2 + HELLO.length)).toEqual(original.subarray(hello + 2, hello + 2 + HELLO.length));
  });

  it("reports 26, WRITE PROTECT ON, and leaves a write-protected disk as it was", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk(), true);
    c64.bootToBasic();
    c64.typeText('10 PRINT"NOT SAVED"\n');
    c64.runFrames(10);
    c64.typeText('SAVE"NEWPROG",8\n');
    untilDriveIdle(c64, 3000);
    // --- The directory sector the DOS was about to write: x64sc reports the same, 26,WRITE PROTECT ON,18,01
    expect(errorChannel(c64)).toBe("E: 26 WRITE PROTECT ON 18  1");
    const disk = c64.readDisk();
    expect(disk.dirty.some(Boolean)).toBe(false);
    expect(gcrToD64(disk).image).toEqual(testDisk());
  });
});
