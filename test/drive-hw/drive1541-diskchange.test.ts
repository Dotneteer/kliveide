import { describe, expect, it } from "vitest";

import { d64ToGcr, gcrToD64, sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { createC64Session, type C64Session } from "../harness/c64";
import { diskWith, fileNames, testDisk, untilDriveIdle } from "./test-disk";

/*
 * The disk-change sequence on the 1541's write-protect sensor (`drive1541.c`, DRIVE_1541.md step 6f; research DRIVE
 * §1.8): a disk going in or out crosses the light barrier on VIA2 PB4, and that is how the DOS learns of a swap.
 */

const DETACH = 600_000;
const BETWEEN = 1_200_000;
const ATTACH = 1_800_000;

/** "OTHER", 12 blocks on track 20: a disk whose BAM differs from the test disk's */
const otherDisk = () => diskWith([["OTHER", Uint8Array.from({ length: 3000 }, (_, i) => (i * 7) & 0xff), 20]]);

/** Uploads a D64's tracks and changes the disk with the sensor sequence */
function changeDisk(c64: C64Session, image: Uint8Array | undefined, writeProtected = false): void {
  if (image) {
    const disk = d64ToGcr(image);
    disk.halfTracks.forEach((track, halfTrack) => {
      if (track) new Uint8Array(c64.x.memory.buffer).set(track.bytes, c64.x.c64DiskTrackPtr(halfTrack));
      c64.x.c64DiskSetTrackBits(halfTrack, track ? track.bits : 0);
    });
  }
  c64.x.c64DiskChange(image ? 1 : 0, writeProtected ? 1 : 0);
}

const pb4 = (c64: C64Session) => (c64.x.c64GetDriveVia2PortB() >> 4) & 1;

/** Runs the drive about `cycles` drive cycles (whole host cycles; PAL: 1.015 drive cycles each) */
function runDrive(c64: C64Session, cycles: number): void {
  c64.runCycles(Math.ceil(cycles / 1.01497) + 1);
}

/** Whether a sector is free in a D64's BAM */
function isFree(image: Uint8Array, track: number, sector: number): boolean {
  const bam = sectorOffset(18, 0) + track * 4;
  return ((image[bam + 1 + (sector >> 3)] >> (sector & 7)) & 1) === 1;
}

describe("The 1541's disk change", () => {
  it("covers the sensor, opens it and covers it again when a disk is swapped, then the new disk is in", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk(), true);
    c64.bootToBasic();
    expect(pb4(c64)).toBe(0); // --- protected
    changeDisk(c64, otherDisk());
    expect(c64.x.c64DiskIsInserted()).toBe(0);
    expect(c64.x.c64DiskChangeCycles()).toBe(DETACH + BETWEEN + ATTACH);
    runDrive(c64, DETACH - 1000);
    expect(pb4(c64)).toBe(0);
    runDrive(c64, 2000);
    expect(pb4(c64)).toBe(1);
    runDrive(c64, BETWEEN - 2000);
    expect(pb4(c64)).toBe(1);
    runDrive(c64, 2000);
    expect(pb4(c64)).toBe(0);
    expect(c64.x.c64DiskIsInserted()).toBe(0);
    runDrive(c64, ATTACH - 2000 + 1000);
    expect(c64.x.c64DiskChangeCycles()).toBe(0);
    expect(c64.x.c64DiskIsInserted()).toBe(1);
    expect(pb4(c64)).toBe(1); // --- the new disk is not protected
  });

  it("covers the sensor for 1.8 s when a disk goes into an empty drive, and for 0.6 s when one comes out", () => {
    const c64 = createC64Session();
    c64.bootToBasic();
    changeDisk(c64, testDisk());
    expect(c64.x.c64DiskChangeCycles()).toBe(ATTACH);
    expect(pb4(c64)).toBe(1);
    runDrive(c64, 1000);
    expect(pb4(c64)).toBe(0);
    runDrive(c64, ATTACH);
    expect(c64.x.c64DiskIsInserted()).toBe(1);
    changeDisk(c64, undefined);
    expect(c64.x.c64DiskChangeCycles()).toBe(DETACH);
    runDrive(c64, 1000);
    expect(pb4(c64)).toBe(0);
    runDrive(c64, DETACH);
    expect(pb4(c64)).toBe(1);
    expect(c64.x.c64DiskIsInserted()).toBe(0);
  });

  it("follows the write-protect tab at once", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    expect(pb4(c64)).toBe(1);
    c64.x.c64DiskSetWriteProtected(1);
    c64.runCycles(2);
    expect(pb4(c64)).toBe(0);
  });

  it("lets the DOS notice a swap: a SAVE after it writes the new disk's BAM, not the old one's", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    c64.typeText('LOAD"$",8\n');
    untilDriveIdle(c64, 3000);
    changeDisk(c64, otherDisk());
    c64.runFrames(200); // --- 3.6 s and more: the sequence ends
    c64.typeText('NEW\n10 PRINT"SWAPPED"\n');
    c64.runFrames(10);
    c64.typeText('SAVE"NEWPROG",8\n');
    untilDriveIdle(c64, 3000);
    const { image, errors } = gcrToD64(c64.readDisk());
    expect(errors).toEqual([]);
    expect(fileNames(image)).toEqual(["OTHER", "NEWPROG"]);
    // --- OTHER's sectors stay allocated: the DOS read this disk's BAM after the swap
    expect(isFree(image, 20, 0)).toBe(false);
    expect(isFree(image, 20, 10)).toBe(false);
  });
});
