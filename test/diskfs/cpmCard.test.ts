import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import { MemoryBlockDevice } from "../../src/common/diskfs/blockDevice";
import { CPM_DRIVE_BASE, openCpmDrive, readCpmCard } from "../../src/common/diskfs/cpmCard";
import { CpmFileSystem } from "../../src/common/diskfs/cpmfs";
import { openHardDiskFs } from "../../src/common/diskfs/hardDiskFs";
import { DiskFsError } from "../../src/common/diskfs/types";
import { directJobDeps, makeFolder, planTransfer, runTransfer } from "../../src/main/file-manager/fmJobs";
import { defaultHostEnv, listImageFolder, openImageDrives, projectDriveOf, readDriveFile } from "../../src/main/file-manager/fmDrives";
import { queryHardDisk } from "../../src/main/hard-disk-images";
import { cpmCardFile, sparseCpmCard } from "./cpm-fixtures";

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
});
