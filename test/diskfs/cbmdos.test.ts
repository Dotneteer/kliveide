import { describe, expect, it } from "vitest";

import { CbmDosFileSystem, nameToPetscii, petsciiToName } from "../../src/common/diskfs/cbmdos";
import { openDiskFileSystem } from "../../src/common/diskfs/open";
import { convertFile, freeName } from "../../src/common/fileManager/fmTransfer";
import { sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { DATA, HELLO, testDisk } from "../drive-hw/test-disk";

/* The 1541's file system on a D64 (`cbmdos.ts`, DRIVE_1541.md step 6f) */

const opts = { mode: "auto" as const };

describe("CBM DOS names", () => {
  it("show ASCII's codes as themselves and the rest escaped, and give them back", () => {
    expect(petsciiToName([0x48, 0x49, 0x20, 0x31])).toBe("HI 1");
    expect(petsciiToName([0x41, 0xc1, 0x5c])).toBe("A{$c1}{$5c}");
    expect(nameToPetscii("A{$c1}{$5c}")).toEqual([0x41, 0xc1, 0x5c]);
    expect(nameToPetscii("game*,x")).toEqual([0x47, 0x41, 0x4d, 0x45, 0x2d, 0x2d, 0x58]);
    expect(nameToPetscii("a".repeat(20))).toHaveLength(16);
  });
});

describe("CBM DOS on a D64", () => {
  it("lists, reads and describes the test disk", () => {
    const fs = openDiskFileSystem(testDisk(), "test.d64");
    expect(fs).toBeInstanceOf(CbmDosFileSystem);
    const files = fs.list();
    expect(files.map((f) => [f.name, f.cbm])).toEqual([
      ["HELLO", { type: "PRG", blocks: 1, locked: false, closed: true }],
      ["DATA", { type: "PRG", blocks: 3, locked: false, closed: true }]
    ]);
    expect(fs.read("HELLO")).toEqual(HELLO);
    expect(fs.read("data")).toEqual(Uint8Array.from([0x00, 0xc0, ...DATA]));
    const info = fs.info();
    expect(info.system).toBe("CBM DOS");
    expect(info.label).toBe("KLIVE TEST,KL");
    expect(info.freeBytes).toBe((664 - 4) * 254);
  });

  it("writes a file across tracks, ten sectors apart, and reads it back", () => {
    const fs = new CbmDosFileSystem(testDisk());
    const data = Uint8Array.from({ length: 254 * 30 }, (_, i) => (i * 13) & 0xff);
    const entry = fs.write({ name: "big", kind: "raw", data, cbmType: "SEQ" });
    expect(entry.name).toBe("BIG");
    expect(entry.cbm).toEqual({ type: "SEQ", blocks: 30, locked: false, closed: true });
    expect(fs.read("BIG")).toEqual(data);
    // --- The first block on track 17 (the nearest with room), then 10 sectors on
    expect(entry.sectors[0]).toEqual({ trackIndex: 16, sectorIndex: 1 });
    expect(entry.sectors[1]).toEqual({ trackIndex: 16, sectorIndex: 11 });
    expect(fs.info().freeBytes).toBe((664 - 34) * 254);
    expect(() => fs.write({ name: "BIG", kind: "raw", data })).toThrow(/already/);
    expect(() => fs.write({ name: "R", kind: "raw", data, cbmType: "REL" })).toThrow(/REL/);
  });

  it("deletes, renames and locks", () => {
    const fs = new CbmDosFileSystem(testDisk());
    fs.rename("HELLO", "greeting");
    expect(fs.list().map((f) => f.name)).toEqual(["GREETING", "DATA"]);
    fs.setAttributes("DATA", { readOnly: true });
    expect(fs.list()[1].cbm?.locked).toBe(true);
    expect(() => fs.delete("DATA")).toThrow(/locked/);
    fs.delete("GREETING");
    expect(fs.list().map((f) => f.name)).toEqual(["DATA"]);
    expect(fs.list({ deleted: true }).map((f) => f.name)).toEqual(["GREETING", "DATA"]);
    expect(fs.info().freeBytes).toBe((664 - 3) * 254);
  });

  it("chains a new directory sector three sectors on when eight entries are used", () => {
    // --- As the DOS formats it: track 18 free but for the BAM and the first directory sector
    const disk = testDisk();
    const bits = ((1 << 19) - 1) & ~3;
    disk.set([17, bits & 0xff, (bits >> 8) & 0xff, bits >> 16], sectorOffset(18, 0) + 18 * 4);
    const fs = new CbmDosFileSystem(disk);
    for (let n = 0; n < 7; n++) fs.write({ name: `F${n}`, kind: "raw", data: new Uint8Array([1, 2, 3]) });
    expect(fs.list()).toHaveLength(9);
    const image = fs.image();
    const first = sectorOffset(18, 1);
    expect([image[first], image[first + 1]]).toEqual([18, 4]);
    expect(fs.list()[8].name).toBe("F6");
  });

  it("refuses an image that is not a formatted D64", () => {
    expect(() => new CbmDosFileSystem(new Uint8Array(174848))).toThrow(/not formatted/);
    expect(() => new CbmDosFileSystem(new Uint8Array(1000))).toThrow(/Not a D64/);
  });

  it("keeps a D64's error bytes", () => {
    const image = new Uint8Array(174848 + 683);
    image.set(testDisk());
    image.fill(5, 174848);
    const fs = new CbmDosFileSystem(image);
    fs.write({ name: "X", kind: "raw", data: new Uint8Array(10) });
    const out = fs.image();
    expect(out.length).toBe(image.length);
    expect(out.subarray(174848).every((b) => b === 5)).toBe(true);
  });
});

describe("Copying to and from a D64", () => {
  it("takes a .prg, .seq and .usr as their types, a PC64 file unwrapped, anything else as a PRG", () => {
    const data = new Uint8Array([1, 8, 0, 0]);
    expect(convertFile({ name: "game.prg", data }, "host", "cbmdos", opts)).toEqual([
      { name: "GAME", data, kind: "raw", cbmType: "PRG", becomes: { as: "cbm", type: "PRG" } }
    ]);
    expect(convertFile({ name: "notes.seq", data }, "host", "cbmdos", opts)[0]).toMatchObject({ name: "NOTES", cbmType: "SEQ" });
    expect(convertFile({ name: "readme.txt", data }, "host", "cbmdos", opts)[0]).toMatchObject({ name: "README.TXT", cbmType: "PRG" });
    const p00 = new Uint8Array(26 + 4);
    p00.set([..."C64File"].map((c) => c.charCodeAt(0)));
    p00.set([0x4d, 0x59, 0x20, 0x47, 0x41, 0x4d, 0x45], 8);
    p00.set(data, 26);
    expect(convertFile({ name: "mygame.s00", data: p00 }, "host", "cbmdos", opts)[0]).toMatchObject({
      name: "MY GAME",
      data,
      cbmType: "SEQ"
    });
  });

  it("gives a file out as NAME.type, and between D64s keeps its type", () => {
    const data = new Uint8Array([1, 2]);
    const src = { name: "HELLO", data, spectrum: { kind: "raw" as const, cbm: { type: "USR" as const, blocks: 1, locked: false, closed: true } } };
    expect(convertFile(src, "cbmdos", "host", opts)).toEqual([{ name: "HELLO.usr", data, kind: "raw", becomes: { as: "asIs" } }]);
    expect(convertFile(src, "cbmdos", "cbmdos", opts)[0]).toMatchObject({ name: "HELLO", cbmType: "USR" });
    // --- To a Spectrum catalogue as a file store's NAME.usr would go: CODE
    expect(convertFile(src, "cbmdos", "+3dos", opts)[0]).toMatchObject({ name: "HELLO.USR", kind: "code" });
  });

  it("numbers a clashing name with a hyphen (PETSCII has no tilde), in 16 characters", () => {
    expect(freeName("HELLO", "cbmdos", new Set(["hello"]))).toBe("HELLO-2");
    expect(freeName("ABCDEFGHIJKLMNOP", "cbmdos", new Set(["abcdefghijklmnop"]))).toBe("ABCDEFGHIJKLMN-2");
  });
});
