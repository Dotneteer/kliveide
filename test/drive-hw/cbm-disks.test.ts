import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CbmDisks, readCbmDisk } from "../../src/emu/machines/commodore/CbmDisks";
import {
  blankDisk,
  d64ToGcr,
  gcrToD64,
  sectorOffset,
  sectorsOnTrack,
  speedZone,
  trackBytes
} from "../../src/emu/machines/commodore/D64File";
import { g64AsD64, g64ToGcr, gcrToG64, isG64 } from "../../src/emu/machines/commodore/G64File";
import { findRevolution, isNib, nibToGcr } from "../../src/emu/machines/commodore/NibFile";
import { isP64, p64ToGcr } from "../../src/emu/machines/commodore/P64File";
import { createC64Session, type C64Session } from "../harness/c64";
import { VICE_TESTPROGS } from "../harness/c64/viceTestprogs";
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

/** Zeros in the middle of a sector's data block in the drive (no GCR code is 00000), as `d64ToGcr` lays it out */
function breakDataBlock(c64: C64Session, track: number, sector: number): void {
  const sectors = sectorsOnTrack(track);
  const spare = trackBytes(track) - sectors * 354;
  let at = 0;
  for (let s = 0; s < sector; s++) at += 354 + Math.floor(spare / sectors) + (s < spare % sectors ? 1 : 0);
  const pointer = c64.x.c64DiskTrackPtr((track - 1) * 2);
  new Uint8Array(c64.x.memory.buffer).fill(0, pointer + at + 29 + 100, pointer + at + 29 + 110);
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
    expect(readCbmDisk(new Uint8Array(1000))).toMatch(/Not a D64, G64, P64 or NIB/);
    const bad = gcrToG64(blankDisk());
    bad[8] = 1;
    expect(readCbmDisk(bad)).toMatch(/version/);
  });
});

describe("P64 and NIB images (step 6g4)", () => {
  const rpmFolder = join(VICE_TESTPROGS, "drive", "rpm");

  it.skipIf(!existsSync(join(rpmFolder, "rpm.p64")))("read VICE's rpm.p64 as the sectors of its rpm.d64", () => {
    const p64 = new Uint8Array(readFileSync(join(rpmFolder, "rpm.p64")));
    expect(isP64(p64)).toBe(true);
    const disk = p64ToGcr(p64);
    expect(disk.tracks).toBe(35);
    expect(disk.halfTracks[0]!.bits).toBe(7692 * 8);
    expect(disk.halfTracks[68]!.bits).toBe(6250 * 8);
    const d64 = new Uint8Array(readFileSync(join(rpmFolder, "rpm.d64")));
    expect(gcrToD64(disk)).toEqual({ image: d64, errors: [] });
    const read = readCbmDisk(p64);
    expect(typeof read !== "string" && read.source.kind).toBe("p64");
  });

  it("refuse a P64 whose checksum is wrong", () => {
    const image = new Uint8Array(40);
    image.set([..."P64-1541"].map((c) => c.charCodeAt(0)));
    image[16] = 16; // --- 16 bytes of chunks, CRC 0
    image[24] = 1;
    expect(readCbmDisk(image)).toMatch(/checksum/);
  });

  /** The test disk as nibtools would read it: per track 8192 bytes from an arbitrary angle, more than a revolution */
  function nibOf(d64: Uint8Array, wholeTracks = false): Uint8Array {
    const disk = d64ToGcr(d64);
    const image = new Uint8Array(256 + 35 * 8192);
    image.set([..."MNIB-1541-RAW"].map((c) => c.charCodeAt(0)));
    image[13] = 3;
    for (let track = 1; track <= 35; track++) {
      const { bytes } = disk.halfTracks[(track - 1) * 2]!;
      image[0x10 + (track - 1) * 2] = wholeTracks ? track : track * 2;
      image[0x11 + (track - 1) * 2] = speedZone(track);
      const from = (track * 997) % bytes.length;
      for (let i = 0; i < 8192; i++) image[256 + (track - 1) * 8192 + i] = bytes[(from + i) % bytes.length];
    }
    return image;
  }

  it("read a NIB's raw reads back to one revolution each", () => {
    const nib = nibOf(testDisk());
    expect(isNib(nib)).toBe(true);
    const disk = nibToGcr(nib);
    expect(disk.tracks).toBe(35);
    for (let track = 1; track <= 35; track++) expect(disk.halfTracks[(track - 1) * 2]!.bits).toBe(trackBytes(track) * 8);
    expect(gcrToD64(disk)).toEqual({ image: testDisk(), errors: [] });
    expect(gcrToD64(nibToGcr(nibOf(testDisk(), true)))).toEqual({ image: testDisk(), errors: [] });
  });

  it("find a revolution that is not the nominal length", () => {
    const revolution = Uint8Array.from({ length: 7500 }, (_, i) => (i % 400 < 5 ? 0xff : (i * 31 + (i >> 7)) & 0xfe));
    const read = Uint8Array.from({ length: 8192 }, (_, i) => revolution[(i + 123) % 7500]);
    expect(findRevolution(read, 7692).length).toBe(7500);
  });
});

describe("A D64's error bytes in the flux (step 6g2)", () => {
  /** The test disk with these error codes (track, sector or "all", code) */
  function withCodes(codes: [number, number | "all", number][]): Uint8Array {
    const image = new Uint8Array(174848 + 683);
    image.set(testDisk());
    image.fill(1, 174848);
    for (const [track, sector, code] of codes) {
      const first = sectorOffset(track, 0) / 256;
      if (sector === "all") image.fill(code, 174848 + first, 174848 + first + sectorsOnTrack(track));
      else image[174848 + first + sector] = code;
    }
    return image;
  }

  it("decode back to the codes they were written from, the data kept where its block still reads", () => {
    const image = withCodes([
      [2, 1, 0x02],
      [3, "all", 0x03],
      [4, 2, 0x04],
      [17, 0, 0x05], // --- HELLO's first sector
      [9, 5, 0x09],
      [11, 6, 0x0b],
      [12, 7, 0x00], // --- 0 is OK too
      [13, 8, 0x1f] // --- a code Klive does not write reads as OK
    ]);
    const { image: back, errors } = gcrToD64(d64ToGcr(image));
    expect(errors.map(({ track, sector, code }) => [track, sector, code])).toEqual([
      [2, 1, 0x02],
      ...Array.from({ length: 21 }, (_, sector) => [3, sector, 0x03]),
      [4, 2, 0x04],
      [9, 5, 0x09],
      [11, 6, 0x0b],
      [17, 0, 0x05]
    ]);
    // --- Every block but track 3's decodes, so every other sector's data comes back
    const track3 = [sectorOffset(3, 0), sectorOffset(4, 0)];
    expect(back.subarray(0, track3[0])).toEqual(testDisk().subarray(0, track3[0]));
    expect(back.subarray(track3[1])).toEqual(testDisk().subarray(track3[1]));
  });

  it("read one sector's missing SYNCs as a header not found", () => {
    const { errors } = gcrToD64(d64ToGcr(withCodes([[5, 4, 0x03]])));
    expect(errors.map(({ track, sector, code }) => [track, sector, code])).toEqual([[5, 4, 0x02]]);
  });

  it("leave a disk without error bytes as it was", () => {
    expect(gcrToD64(d64ToGcr(withCodes([])))).toEqual({ image: testDisk(), errors: [] });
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
    disks.insert(testDisk(), false, false);
    c64.bootToBasic();
    // --- A sector the DOS does not touch on a track it writes (18), made bad GCR behind its back: no error code says
    // --- what that is, so the disk stops being a D64
    breakDataBlock(c64, 18, 10);
    saveProgram(c64);
    const [image] = runPublishing(c64, disks, 3000);
    expect(isG64(image)).toBe(true);
  });

  it("keeps the tracks the drive did not write as the file has them, error bytes and all (step 6g2)", () => {
    const c64 = createC64Session();
    const disks = new CbmDisks(c64.x);
    const withErrors = new Uint8Array(174848 + 683);
    withErrors.set(testDisk());
    withErrors.fill(1, 174848);
    withErrors[174848 + sectorOffset(2, 0) / 256] = 0x05; // --- an untouched track's defect
    withErrors[174848 + sectorOffset(18, 12) / 256] = 0x04; // --- one on the track the SAVE writes
    withErrors[174848 + sectorOffset(30, 3) / 256] = 0x1f; // --- a code Klive reads as OK: kept as it is
    disks.insert(withErrors, false, false);
    c64.bootToBasic();
    // --- An untouched track emptied behind the DOS's back: the file's sectors stay
    c64.x.c64DiskSetTrackBits(68, 0);
    saveProgram(c64);
    const [second] = runPublishing(c64, disks, 3000);
    expect(second.length).toBe(withErrors.length);
    expect(fileNames(second)).toEqual(["HELLO", "DATA", "NEWPROG"]);
    const errors = second.subarray(174848);
    expect(errors[sectorOffset(2, 0) / 256]).toBe(0x05);
    expect(errors[sectorOffset(18, 12) / 256]).toBe(0x04);
    expect(errors[sectorOffset(30, 3) / 256]).toBe(0x1f);
    expect([...errors].filter((code) => code !== 1)).toHaveLength(3);
    expect(second.subarray(sectorOffset(35, 0), 174848)).toEqual(testDisk().subarray(sectorOffset(35, 0)));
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
