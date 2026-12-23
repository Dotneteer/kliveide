import { describe, expect, it } from "vitest";

import { CPM_DISK_SIZE, CpmFileSystem, UCSD_DISK_SIZE } from "../../src/common/diskfs/cpmfs";
import { applyDiskEdit } from "../../src/common/diskfs/edit";
import { hostFileToDiskFiles } from "../../src/common/diskfs/importFiles";
import { diskImageKind, openDiskFileSystem } from "../../src/common/diskfs/open";
import { DiskFsError } from "../../src/common/diskfs/types";
import { convertFile, freeName } from "../../src/common/fileManager/fmTransfer";
import { createBlankDsk } from "../../src/emu/machines/disk/blank-dsk";
import { blankCpmDisk, datedCpmDisk, entryAt, systemCpmDisk } from "./cpm-fixtures";

/* CP/M on the Z80-MBC2's disks (`cpmfs.ts`, `dev/plans/Z80_MBC2_PLAN.md` milestone e) */

const bytes = (n: number, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8) + seed) & 0xff);
const opts = { mode: "auto" as const };

function codeOf (op: () => unknown): string {
  try {
    op();
  } catch (err) {
    return err instanceof DiskFsError ? err.code : String(err);
  }
  return "";
}

describe("which disk it is", () => {
  it("a .dsk of the card's size is CP/M's, any other +3DOS's", () => {
    expect(diskImageKind("x.dsk", blankCpmDisk())).toBe("cpm");
    expect(diskImageKind("x.dsk", createBlankDsk("ss"))).toBe("dsk");
    expect(diskImageKind("x.dsk")).toBe("dsk");
  });

  it("finds the directory by itself, whatever the file is called", () => {
    const system = new CpmFileSystem(systemCpmDisk(), "copy.dsk");
    expect(system.reservedTracks).toBe(1);
    system.write({ name: "A.COM", kind: "raw", data: bytes(10) });
    expect(new CpmFileSystem(system.image(), "DS0N05.DSK").list().map((f) => f.name)).toEqual(["A.COM"]);

    const data = new CpmFileSystem(blankCpmDisk(), "DS0N05.DSK");
    expect(data.reservedTracks).toBe(0);
    data.write({ name: "B.COM", kind: "raw", data: bytes(10) });
    expect(new CpmFileSystem(data.image(), "copy.dsk").reservedTracks).toBe(0);
    expect(new CpmFileSystem(datedCpmDisk(), "copy.dsk").reservedTracks).toBe(1);
  });

  it("a blank disk goes by its name, and without a telling one is refused", () => {
    const reserved = (name: string) => new CpmFileSystem(blankCpmDisk(), name).reservedTracks;
    expect(["DS0N00.DSK", "/card/ds0n01.dsk", "DS1N00.DSK", "DS1N15.DSK", "C:\\card\\DS2N09.DSK"].map(reserved)).toEqual([1, 0, 1, 0, 1]);
    expect(codeOf(() => reserved("work.dsk"))).toBe("unknownLayout");
    expect(codeOf(() => reserved("DS7N00.DSK"))).toBe("unknownLayout");
  });

  it("says what another system's disk is", () => {
    const collapse = new Uint8Array(CPM_DISK_SIZE);
    collapse.set([..."Collapse OS"].map((c) => c.charCodeAt(0)));
    const fuzix = new Uint8Array(CPM_DISK_SIZE);
    fuzix.set([0xc6, 0x31], 4097 * 512);
    const open = (disk: Uint8Array) => codeOf(() => openDiskFileSystem(disk, "DS0N00.DSK"));
    expect(open(collapse)).toBe("collapseOsDisk");
    expect(open(fuzix)).toBe("fuzixDisk");
    expect(open(new Uint8Array(UCSD_DISK_SIZE))).toBe("ucsdDisk");
    expect(open(new Uint8Array(CPM_DISK_SIZE))).toBe("unformatted");
  });
});

describe("files", () => {
  it("writes and reads every size at an edge of a record, a block, an extent and an entry", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    const sizes = [0, 1, 127, 128, 129, 4096, 4097, 16384, 16385, 32768, 32769, 70000, 600000];
    const total = fs.info().freeBytes;
    let used = 0;
    sizes.forEach((size, i) => {
      const entry = fs.write({ name: `F${i}.BIN`, kind: "raw", data: bytes(size, i) });
      const records = Math.ceil(size / 128) * 128;
      expect(entry.size).toBe(records);
      const back = fs.read(`F${i}.BIN`);
      expect(back.length).toBe(records);
      expect(back.subarray(0, size)).toEqual(bytes(size, i));
      expect(back.subarray(size).every((b) => b === 0x1a)).toBe(true);
      used += Math.ceil(size / 4096) * 4096;
      expect(entry.allocated).toBe(Math.ceil(size / 4096) * 4096);
    });
    expect(fs.info().freeBytes).toBe(total - used);
    expect(total).toBe(2040 * 4096);
    // --- And again from the image
    const again = new CpmFileSystem(fs.image());
    sizes.forEach((size, i) => expect(again.read(`F${i}.BIN`).subarray(0, size)).toEqual(bytes(size, i)));
  });

  it("writes the entries CP/M writes: the last extent's number, its records, 16-bit blocks", () => {
    const fs = new CpmFileSystem(blankCpmDisk(), "DS0N01.DSK");
    fs.write({ name: "big.dat", kind: "raw", data: bytes(32 * 32768 + 16384 + 128) });
    const first = entryAt(fs.image(), 0, 0);
    expect([...first.subarray(0, 20)]).toEqual([0, ...[..."BIG     DAT"].map((c) => c.charCodeAt(0)), 1, 0, 0, 128, 4, 0, 5, 0]);
    // --- Entry 16 holds extents 32 and 33: the count goes on in S2
    expect([...entryAt(fs.image(), 0, 16).subarray(12, 16)]).toEqual([1, 0, 1, 128]);
    const last = entryAt(fs.image(), 0, 32);
    expect([...last.subarray(12, 16)]).toEqual([1, 0, 2, 1]);
    expect(last[16] | (last[17] << 8)).toBe(4 + 32 * 8);
    expect(fs.list()[0].size).toBe(32 * 32768 + 16384 + 128);
  });

  it("lists a file CP/M wrote with only its first extent in the entry", () => {
    const disk = systemCpmDisk();
    const e = entryAt(disk, 1, 5);
    e.fill(0);
    e.set([..."OLD     TXT"].map((c) => c.charCodeAt(0)), 1);
    e[9] |= 0x80;
    // --- A value some tools leave in S1: not a length
    e[13] = 87;
    e[15] = 3;
    e[16] = 9;
    const fs = new CpmFileSystem(disk);
    expect(fs.list()).toMatchObject([{ name: "OLD.TXT", size: 384, allocated: 4096, user: 0, attributes: { readOnly: true, system: false, archive: false } }]);
  });

  it("a hole in a random-access file reads as zeros", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    fs.write({ name: "R.DAT", kind: "raw", data: new Uint8Array(12288).fill(7) });
    const image = fs.image();
    image.fill(0, 16384 + 18, 16384 + 20);
    const back = new CpmFileSystem(image).read("R.DAT");
    expect([back[4095], back[4096], back[8191], back[8192]]).toEqual([7, 0, 0, 7]);
  });

  it("keeps the user areas apart", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    fs.write({ name: "A.COM", kind: "raw", data: bytes(1) });
    fs.write({ name: "3:A.COM", kind: "raw", data: bytes(200) });
    fs.write({ name: "B.COM", kind: "raw", data: bytes(1), user: 15 });
    expect(fs.list().map((f) => [f.name, f.user, f.size])).toEqual([["A.COM", 0, 128], ["3:A.COM", 3, 256], ["15:B.COM", 15, 128]]);
    fs.delete("a.com");
    expect(fs.read("3:a.com")).toHaveLength(256);
    fs.rename("3:A.COM", "C.COM");
    fs.rename("15:B.COM", "0:B.COM");
    expect(fs.list().map((f) => f.name)).toEqual(["3:C.COM", "B.COM"]);
    const moved = applyDiskEdit(fs.image(), "x.dsk", { kind: "user", name: "3:C.COM", user: 1 });
    expect(new CpmFileSystem(moved).list()[0].name).toBe("1:C.COM");
  });

  it("deletes, lists what was deleted, and keeps attributes over a rename", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    fs.write({ name: "A.TXT", kind: "raw", data: bytes(40000) });
    fs.write({ name: "B.TXT", kind: "raw", data: bytes(5) });
    fs.setAttributes("B.TXT", { system: true, archive: true });
    fs.rename("B.TXT", "C.DOC");
    expect(fs.list()[1]).toMatchObject({ name: "C.DOC", attributes: { readOnly: false, system: true, archive: true } });
    fs.setAttributes("A.TXT", { readOnly: true });
    expect(codeOf(() => fs.delete("A.TXT"))).toBe("readOnly");
    fs.setAttributes("A.TXT", { readOnly: false });
    fs.delete("A.TXT");
    expect(fs.list({ deleted: true }).filter((f) => f.deleted)).toMatchObject([{ name: "A.TXT", size: 40064 }]);
    expect(fs.info().freeBytes).toBe(2039 * 4096);
  });

  it("refuses what CP/M has no room or name for, and changes nothing then", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    for (const bad of ["", "NINECHARS.X", "A.LONG", "A B.C", "A*.C", "16:A", "É.TXT", "A.B.C"]) {
      expect(codeOf(() => fs.write({ name: bad, kind: "raw", data: bytes(1) })), bad).toBe("badName");
    }
    fs.write({ name: "A", kind: "raw", data: bytes(1) });
    expect(codeOf(() => fs.write({ name: "a", kind: "raw", data: bytes(1) }))).toBe("exists");
    const before = fs.image().slice();
    expect(codeOf(() => fs.write({ name: "BIG", kind: "raw", data: new Uint8Array(2040 * 4096) }))).toBe("diskFull");
    expect(codeOf(() => fs.read("NONE"))).toBe("notFound");
    expect(Buffer.compare(fs.image(), before)).toBe(0);
    for (let i = 1; i < 512; i++) fs.write({ name: `F${i}`, kind: "raw", data: new Uint8Array(0) });
    expect(codeOf(() => fs.write({ name: "MORE", kind: "raw", data: new Uint8Array(0) }))).toBe("directoryFull");
  });
});

describe("what is not a file", () => {
  it("keeps CP/M 3's label and stamps, and clears only the new file's own stamp", () => {
    const disk = datedCpmDisk(0x44);
    const fs = new CpmFileSystem(disk);
    expect(fs.list()).toEqual([]);
    fs.write({ name: "A.COM", kind: "raw", data: bytes(1) });
    expect(entryAt(fs.image(), 1, 0)).toEqual(entryAt(disk, 1, 0));
    expect([...entryAt(fs.image(), 1, 3)]).toEqual([33, ...Array(10).fill(0x44), ...Array(10).fill(0), ...Array(11).fill(0x44)]);
    // --- The fourth entry is the stamps', so the third file's is the fifth
    fs.write({ name: "B.COM", kind: "raw", data: bytes(1) });
    fs.write({ name: "C.COM", kind: "raw", data: bytes(1) });
    expect(entryAt(fs.image(), 1, 4)[1]).toBe("C".charCodeAt(0));
  });

  it("QP/M's date file is not listed, and its blocks are not given away", () => {
    const disk = blankCpmDisk();
    const e = entryAt(disk, 0, 0);
    e.fill(0);
    e[0] = 31;
    e.set([..."TIMDAT   PM"].map((c) => c.charCodeAt(0)), 1);
    e[15] = 0x40;
    e[16] = 4;
    e[18] = 5;
    const fs = new CpmFileSystem(disk);
    expect(fs.list()).toEqual([]);
    expect(fs.write({ name: "A", kind: "raw", data: bytes(1) }).sectors).toEqual([{ trackIndex: 0, sectorIndex: 6 }]);
    expect([0, 4, 6, 7].map((u) => fs.layout().get(u)!.role)).toEqual(["directory", "system", "file", "free"]);
  });

  it("the layout covers the whole disk in 4K units, the reserved track first", () => {
    const fs = new CpmFileSystem(systemCpmDisk());
    const layout = fs.layout();
    expect(layout.size).toBe(2048);
    expect([0, 3, 4, 7, 8].map((u) => layout.get(u)!.role)).toEqual(["system", "system", "directory", "directory", "free"]);
    expect(layout.get(63 * 256 + 31)!.role).toBe("free");
  });
});

describe("copies", () => {
  it("in: the bytes as they are, the name made to fit", () => {
    const data = bytes(300);
    const [out] = convertFile({ name: "My long name.text", data }, "host", "cpm", opts);
    expect(out).toMatchObject({ name: "MYLONGNA.TEX", kind: "raw", becomes: { as: "asIs" } });
    expect(out.data).toEqual(data);
    // --- A tape image is a file like any other here: CP/M has no use for its blocks
    expect(convertFile({ name: "game.tap", data }, "host", "cpm", opts).map((f) => f.name)).toEqual(["GAME.TAP"]);
    expect(hostFileToDiskFiles("/x/read me.txt", data, { system: "cpm" })).toEqual([{ name: "README.TXT", kind: "raw", data }]);
  });

  it("out: without the user area, except to another CP/M disk", () => {
    const src = { name: "3:GAME.COM", data: bytes(128) };
    expect(convertFile(src, "cpm", "host", opts)[0].name).toBe("GAME.COM");
    expect(convertFile(src, "cpm", "cpm", opts)[0].name).toBe("3:GAME.COM");
    expect(convertFile(src, "cpm", "cbmdos", opts)[0]).toMatchObject({ name: "GAME.COM", cbmType: "PRG" });
    expect(convertFile(src, "cpm", "+3dos", opts)[0]).toMatchObject({ name: "GAME.COM", kind: "code" });
  });

  it("a taken name keeps CP/M's length", () => {
    expect(freeName("LONGNAME.COM", "cpm", new Set(["longname.com"]))).toBe("LONGNA~2.COM");
  });
});
