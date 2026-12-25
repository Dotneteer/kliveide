import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import { MemoryBlockDevice } from "../../src/common/diskfs/blockDevice";
import { CPM_DRIVE_BASE, CPM_SLICE_BASE, openCpmDrive, readCpmCard } from "../../src/common/diskfs/cpmCard";
import { CpmFileSystem } from "../../src/common/diskfs/cpmfs";
import { openHardDiskFs } from "../../src/common/diskfs/hardDiskFs";
import { DiskFsError } from "../../src/common/diskfs/types";
import { directJobDeps, makeFolder, planTransfer, runTransfer } from "../../src/main/file-manager/fmJobs";
import { defaultHostEnv, listImageFolder, openImageDrives, projectDriveOf, readDriveFile } from "../../src/main/file-manager/fmDrives";
import { queryHardDisk } from "../../src/main/hard-disk-images";
import { cpmCardFile, slicedCard, sparseCpmCard } from "./cpm-fixtures";

/* The drives of an RC2014's CP/M card (`cpmCard.ts`; `dev/research/rc2014/README.md` §9) */

const MB = 1 << 20;
const bytes = (n: number, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8) + seed) & 0xff);
const drive = (letter: string) => CPM_DRIVE_BASE + letter.charCodeAt(0) - 65;

describe("the drives of a CP/M card", () => {
  it("are eight or sixteen, the last one as short as the BIOS has it", () => {
    const large = readCpmCard(sparseCpmCard(253_009))!;
    expect([large.length, large[0].label, large[15].label]).toEqual([16, "A:", "P:"]);
    expect([large[1].firstLba, large[15].firstLba, large[14].sectorCount * 512, large[15].sectorCount * 512]).toEqual([16384, 245_760, 8 * MB, 2 * MB]);
    const small = readCpmCard(sparseCpmCard(125_440))!;
    expect([small.length, small[7].label, small[7].sectorCount * 512]).toEqual([8, "H:", 5 * MB]);
  });

  it("are not looked for on an image that is not such a card", () => {
    expect(readCpmCard(new MemoryBlockDevice(new Uint8Array(16 * MB)))).toBeUndefined();
    expect(readCpmCard(new MemoryBlockDevice(new Uint8Array(MB).fill(0xe5)))).toBeUndefined();
  });

  it("have the rooms CP/M gives them", () => {
    const card = sparseCpmCard(253_009);
    const total = (letter: string) => openCpmDrive(card, drive(letter)).info().totalBytes / 4096;
    // --- DSM + 1 less the four directory blocks: 2044, 2048 and 512 blocks
    expect(["A", "B", "P"].map(total)).toEqual([2040, 2044, 508]);
  });

  it("keep what is written, and only on their own sectors", () => {
    const card = sparseCpmCard(253_009);
    const p = openHardDiskFs(card, drive("P"));
    p.write({ name: "LAST.DAT", kind: "raw", data: bytes(100_000) });
    const used = [...card.written.keys()];
    expect(Math.min(...used)).toBe(245_760);
    expect(Math.max(...used)).toBeLessThan(245_760 + 4096);
    expect(openHardDiskFs(card, drive("P")).read("LAST.DAT").subarray(0, 100_000)).toEqual(bytes(100_000));
    expect(openHardDiskFs(card, drive("O")).list()).toEqual([]);
    p.rename("LAST.DAT", "3:NEW.DAT");
    openHardDiskFs(card, drive("P")).delete("3:NEW.DAT");
    expect(openHardDiskFs(card, drive("P")).list()).toEqual([]);
    // --- A file a byte too large for the short drive
    expect(() => p.write({ name: "BIG.DAT", kind: "raw", data: new Uint8Array(508 * 4096 + 1) })).toThrow(/no room/);
  });

  it("write a file's data before the directory that names it", () => {
    const card = sparseCpmCard(253_009);
    openCpmDrive(card, drive("A")).write({ name: "A.COM", kind: "raw", data: bytes(300) });
    // --- The reserved track is 32 sectors, the directory the 32 after it: its entry is the last write
    expect([...card.written.keys()].at(-1)).toBe(32);
  });

  it("open on A: without a number, and refuse a drive with no directory", () => {
    const card = sparseCpmCard(253_009);
    openCpmDrive(card, drive("A")).write({ name: "HERE.TXT", kind: "raw", data: bytes(5) });
    expect((openHardDiskFs(card) as CpmFileSystem).list().map((f) => f.name)).toEqual(["HERE.TXT"]);
    for (let i = 0; i < 32; i++) card.writeSector(16384 + i, new Uint8Array(512));
    expect(() => openCpmDrive(card, drive("B"))).toThrow(DiskFsError);
  });
});

describe("RomWBW's slices", () => {
  it("are those of its partition, as many as the image holds and have a directory", () => {
    const card = slicedCard("hd1k", 6);
    // --- Never formatted: zeros
    for (let i = 0; i < 64; i++) card.writeSector(card.directory(4) + i, new Uint8Array(512));
    const slices = readCpmCard(card)!;
    expect(slices.map((s) => [s.index - CPM_SLICE_BASE, s.slice, s.firstLba])).toEqual([0, 1, 2, 3, 5].map((n) => [n, n, 2048 + n * 16_384]));
    expect(() => openCpmDrive(card, CPM_SLICE_BASE + 4)).toThrow(DiskFsError);
    expect(() => openCpmDrive(card, CPM_DRIVE_BASE)).toThrow(DiskFsError);
  });

  it("have 1024 directory entries in the new layout, all of them for files", () => {
    const card = slicedCard("hd1k", 2);
    // --- All but the last two entries are files' already
    for (let s = 0; s < 64; s++) {
      const entries = new Uint8Array(512);
      for (let e = 0; e < 16; e++) entries.set([..."F" + String(s * 16 + e).padEnd(10)].map((c) => c.charCodeAt(0)), e * 32 + 1);
      if (s === 63) entries.fill(0xe5, 14 * 32);
      card.writeSector(card.directory(1) + s, entries);
    }
    const files = openHardDiskFs(card, CPM_SLICE_BASE + 1);
    const info = files.info();
    expect([info.format, info.directoryEntries, info.totalBytes / 4096]).toEqual(["RomWBW hd1k, slice 1", 1024, 2044 - 8]);
    files.write({ name: "DATA", kind: "raw", data: bytes(5000) });
    files.write({ name: "LAST", kind: "raw", data: new Uint8Array(0) });
    expect([files.info().usedEntries, files.list().length]).toEqual([1024, 1024]);
    expect(() => files.write({ name: "ONEMORE", kind: "raw", data: new Uint8Array(0) })).toThrow(/directory has no room/);
    // --- The first free block is after the directory's 32K, and nothing is written outside the slice
    expect(card.written.get(card.directory(1) + 64)).toEqual(bytes(512));
    const used = [...card.written.keys()].filter((lba) => lba);
    expect([Math.min(...used), Math.max(...used)]).toEqual([card.directory(1), card.directory(1) + 64 + 15]);
    expect(openHardDiskFs(card, CPM_SLICE_BASE + 1).read("DATA").subarray(0, 5000)).toEqual(bytes(5000));
    expect(openHardDiskFs(card).list()).toEqual([]);
  });

  it("are found in the old layout by the first one's files", () => {
    const card = slicedCard("hd512", 3);
    // --- Blank all over it could as well be the kits' own
    expect(readCpmCard(card)![0].label).toBe("A:");
    const entry = new Uint8Array(512).fill(0xe5);
    entry.fill(0, 0, 32).set([..."HELLO   TXT"].map((c) => c.charCodeAt(0)), 1);
    card.writeSector(card.directory(0), entry);
    expect(readCpmCard(card)!.map((s) => [s.slice, s.firstLba])).toEqual([0, 1, 2].map((n) => [n, n * 16_640]));
    const files = openHardDiskFs(card, CPM_SLICE_BASE + 2);
    files.write({ name: "A.COM", kind: "raw", data: bytes(300) });
    expect([files.info().format, files.info().directoryEntries, files.info().totalBytes / 4096]).toEqual(["RomWBW hd512, slice 2", 512, 2044]);
    expect([...card.written.keys()].at(-1)).toBe(2 * 16_640 + 256);
    expect(openHardDiskFs(card).list().map((f) => f.name)).toEqual(["HELLO.TXT"]);
  });

  it("do not turn a kit's card with files on A: into one of RomWBW's", () => {
    const card = sparseCpmCard(253_009);
    openCpmDrive(card, drive("A")).write({ name: "A.COM", kind: "raw", data: bytes(300) });
    const entry = new Uint8Array(512).fill(0xe5);
    entry.fill(0, 0, 32).set([..."HELLO   TXT"].map((c) => c.charCodeAt(0)), 1);
    card.writeSector(256, entry);
    expect(readCpmCard(card)![0].label).toBe("A:");
  });
});

describe("a CP/M card file in the File Manager and the Disk Explorer", () => {
  it("is a volume for each drive; files go in as CP/M's and come out again", async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "klive-cpm-card-")));
    const file = cpmCardFile(path.join(root, "card.img"));
    fs.writeFileSync(path.join(root, "a long name.com"), bytes(300));
    const drives = await openImageDrives(file);
    expect(drives.map((d) => d.name).slice(0, 2)).toEqual(["card.img (A:)", "card.img (B:)"]);
    expect([drives.length, drives[1].fileSystem, drives[1].readOnly]).toEqual([16, "CP/M", false]);

    const host = projectDriveOf(defaultHostEnv(root), root);
    const deps = directJobDeps();
    const copy = async (request: Parameters<typeof planTransfer>[0], from: typeof host, to: typeof host) => {
      const plan = await planTransfer(request, from, to, deps);
      await runTransfer(plan.id, {}, deps);
    };
    const options = { mode: "auto" as const };
    await copy({ move: false, sourceDriveId: host.id, paths: [path.join(root, "a long name.com")], targetDriveId: drives[1].id, targetDir: "", options }, host, drives[1]);
    const listing = await listImageFolder(drives[1], "");
    expect(listing.entries.map((e) => [e.name, e.size])).toEqual([["ALONGNAM.COM", 384]]);
    expect(listing.columns).toBe("cpm");
    expect((await readDriveFile(drives[1], "ALONGNAM.COM")).subarray(0, 300)).toEqual(bytes(300));
    await expect(makeFolder(drives[1], "", "SUB", deps)).rejects.toThrow(/no folders/);

    const view = queryHardDisk(file, { partition: drives[1].partition });
    expect([view.partition, view.partitions.length, view.info?.system, view.info?.format, view.regions]).toEqual([drive("B"), 16, "CP/M", "RC2014, B:", undefined]);
    expect(view.files.map((f) => f.name)).toEqual(["ALONGNAM.COM"]);
    expect(queryHardDisk(file).files).toEqual([]);
    fs.rmSync(root, { recursive: true });
  });

  it("is a volume for each slice of a RomWBW card, with the partitions beside them", async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "klive-slices-")));
    const file = path.join(root, "romwbw.img");
    const card = slicedCard("hd1k", 2);
    const fd = fs.openSync(file, "w");
    fs.writeSync(fd, card.readSector(0), 0, 512, 0);
    fs.writeSync(fd, new Uint8Array((card.sectorCount - 2048) * 512).fill(0xe5), 0, undefined, 2048 * 512);
    fs.closeSync(fd);
    const drives = await openImageDrives(file);
    expect(drives.map((d) => [d.role, d.name, d.partition])).toEqual([0, 1].map((n) => ["slice", "romwbw.img", CPM_SLICE_BASE + n]));
    const view = queryHardDisk(file, { partition: CPM_SLICE_BASE + 1 });
    expect([view.partition, view.info?.format, view.partitions.map((p) => p.slice ?? p.type)]).toEqual([CPM_SLICE_BASE + 1, "RomWBW hd1k, slice 1", [0, 1, 6]]);
    // --- Nothing was formatted there; the picker keeps the slices all the same
    const fat = queryHardDisk(file, { partition: 1 });
    expect([fat.fsError !== undefined, fat.partitions.length]).toEqual([true, 3]);
    fs.rmSync(root, { recursive: true });
  });
});
