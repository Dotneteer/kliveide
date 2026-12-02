import { describe, expect, it } from "vitest";

import { CbmDisks, readCbmDisk } from "../../src/emu/machines/commodore/CbmDisks";
import { blankDisk, d64ToGcr, gcrToD64 } from "../../src/emu/machines/commodore/D64File";
import { g64AsD64, g64ToGcr, gcrToG64, isG64 } from "../../src/emu/machines/commodore/G64File";
import { createC64Session, type C64Session } from "../harness/c64";
import { fileNames, testDisk } from "./test-disk";

/*
 * Drive 8 between the media store and the core (`CbmDisks.ts`, DRIVE_1541.md step 6f): G64 images, and the write-back
 * the machine publishes when the drive's motor stops.
 */

/** Runs frame by frame, publishing as the machine does after each frame; the images published */
function runPublishing(c64: C64Session, disks: CbmDisks, frames: number): Uint8Array[] {
  const published: Uint8Array[] = [];
  for (let frame = 0; frame < frames; frame++) {
    c64.runFrames(1);
    const image = disks.publish(false);
    if (image) published.push(image);
  }
  return published;
}

function saveProgram(c64: C64Session): void {
  c64.typeText('10 PRINT"WRITTEN BACK"\n');
  c64.runFrames(10);
  c64.typeText('SAVE"NEWPROG",8\n');
}

describe("G64 images", () => {
  it("round-trip a D64's tracks", () => {
    const g64 = gcrToG64(d64ToGcr(testDisk()));
    expect(isG64(g64)).toBe(true);
    expect(String.fromCharCode(...g64.subarray(0, 8))).toBe("GCR-1541");
    expect(g64[9]).toBe(84);
    const back = g64ToGcr(g64);
    expect(back.tracks).toBe(35);
    expect(gcrToD64(back)).toEqual({ image: testDisk(), errors: [] });
  });

  it("keep a blank disk's tracks without flux", () => {
    const back = g64ToGcr(gcrToG64(blankDisk()));
    expect(back.tracks).toBe(42);
    expect(back.halfTracks[0]!.bytes.every((b) => b === 0)).toBe(true);
    expect(back.halfTracks[1]).toBeUndefined();
  });

  it("keep the sectors of a track that is not a whole number of bytes, its splice inside a sector", () => {
    const disk = d64ToGcr(testDisk());
    const track = disk.halfTracks[34]!; // --- track 18: the BAM and the directory
    const bits = Array.from({ length: track.bits }, (_, i) => (track.bytes[i >> 3] >> (7 - (i & 7))) & 1);
    // --- Three more gap bits before the second SYNC, then the start moved into the middle of a sector
    const syncs = bits.map((_, i) => bits.slice(i, i + 10).every(Boolean) && !bits[i - 1]).flatMap((s, i) => (s ? [i] : []));
    bits.splice(syncs[1] - 4, 0, 0, 1, 0);
    const rotated = [...bits.slice(syncs[5] + 800), ...bits.slice(0, syncs[5] + 800)];
    const bytes = new Uint8Array(Math.ceil(rotated.length / 8));
    rotated.forEach((b, i) => (bytes[i >> 3] |= b << (7 - (i & 7))));
    disk.halfTracks[34] = { bytes, bits: rotated.length };
    expect(rotated.length % 8).toBe(3);
    expect(gcrToD64(disk)).toEqual({ image: testDisk(), errors: [] });
    expect(gcrToD64(g64ToGcr(gcrToG64(disk)))).toEqual({ image: testDisk(), errors: [] });
  });

  it("give a D64 when every sector decodes, and nothing otherwise", () => {
    expect(g64AsD64(gcrToG64(d64ToGcr(testDisk())))).toEqual(testDisk());
    expect(g64AsD64(gcrToG64(blankDisk()))).toBeUndefined();
    expect(g64AsD64(new Uint8Array(100))).toBeUndefined();
  });

  it("refuse what is neither a D64 nor a G64", () => {
    expect(readCbmDisk(new Uint8Array(1000))).toMatch(/Not a D64 or G64/);
    const bad = gcrToG64(blankDisk());
    bad[8] = 1;
    expect(readCbmDisk(bad)).toMatch(/version/);
  });
});

describe("Drive 8's write-back", () => {
  it("publishes the written disk as a D64 once the motor stops, and only once", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    disks.insert(testDisk(), false, false);
    c64.bootToBasic();
    expect(runPublishing(c64, disks, 300)).toEqual([]); // --- nothing written yet
    saveProgram(c64);
    const published = runPublishing(c64, disks, 3000);
    expect(published).toHaveLength(1);
    expect(published[0].length).toBe(174848);
    expect(fileNames(published[0])).toEqual(["HELLO", "DATA", "NEWPROG"]);
    expect(disks.publish(true)).toBeUndefined();
  });

  it("keeps a D64's error bytes", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    const withErrors = new Uint8Array(174848 + 683);
    withErrors.set(testDisk());
    withErrors.fill(1, 174848);
    disks.insert(withErrors, false, false);
    c64.bootToBasic();
    saveProgram(c64);
    const [image] = runPublishing(c64, disks, 3000);
    expect(image.length).toBe(withErrors.length);
    expect(image.subarray(174848)).toEqual(withErrors.subarray(174848));
  });

  it("publishes a G64 when the disk no longer decodes as a D64", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    // --- Track 35 without flux: the DOS never goes there, but the disk is no longer a whole D64
    const g64 = d64ToGcr(testDisk());
    g64.halfTracks[68] = { bytes: new Uint8Array(6250), bits: 6250 * 8 };
    disks.insert(gcrToG64(g64), false, false);
    c64.bootToBasic();
    saveProgram(c64);
    const [image] = runPublishing(c64, disks, 3000);
    // --- A G64 source is written back as a G64 whatever it holds
    expect(isG64(image)).toBe(true);
    const decoded = gcrToD64(g64ToGcr(image));
    expect(fileNames(decoded.image)).toEqual(["HELLO", "DATA", "NEWPROG"]);
    expect(decoded.errors.every((e) => e.track === 35)).toBe(true);
  });

  it("publishes a written D64 that no longer decodes as a G64 (a blank disk's first writes)", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    const d64 = testDisk();
    disks.insert(d64, false, false);
    c64.bootToBasic();
    // --- A track the DOS will not write, emptied behind the DOS's back: the disk stops being a D64
    c64.x.c64DiskSetTrackBits(68, 0);
    saveProgram(c64);
    const [image] = runPublishing(c64, disks, 3000);
    expect(isG64(image)).toBe(true);
  });

  it("publishes when the machine pauses, even with the motor still on", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    disks.insert(testDisk(), false, false);
    c64.bootToBasic();
    saveProgram(c64);
    // --- Until the DOS has written a block (a track is dirty), its motor still on
    const written = () => Array.from({ length: 84 }, (_, i) => c64.x.c64DiskIsDirty(i)).some(Boolean);
    c64.runUntil(() => (c64.x.c64DiskFlush(), written()), { maxFrames: 3000 });
    expect(c64.x.c64GetDriveVia2PortB() & 0x04).toBe(0x04);
    expect(disks.publish(false)).toBeUndefined();
    expect(disks.publish(true)).toBeDefined();
    expect(written()).toBe(false);
  });
});
