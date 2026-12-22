import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MBC2_BOOT_FILE_BASE, MBC2_BOOT_FILES, Mbc2CardError, mbc2CardFileName } from "@common/mbc2/cardFiles";
import { Mbc2CardFolder } from "@main/mbc2-card";

/* The Z80-MBC2's SD card as a host folder (`dev/plans/Z80_MBC2_PLAN.md` §5.4): it only ever reaches the files IOS knows */

const DISK_203 = 203; // DS2N03.DSK
const AUTOBOOT = MBC2_BOOT_FILE_BASE + MBC2_BOOT_FILES.indexOf("AUTOBOOT.BIN");

describe("the Z80-MBC2's card files", () => {
  it("are named by number, and by nothing else", () => {
    expect(mbc2CardFileName(0)).toBe("DS0N00.DSK");
    expect(mbc2CardFileName(DISK_203)).toBe("DS2N03.DSK");
    expect(mbc2CardFileName(AUTOBOOT)).toBe("AUTOBOOT.BIN");
    for (const wrong of [-1, 1.5, NaN, 990, MBC2_BOOT_FILE_BASE + MBC2_BOOT_FILES.length, "../x" as any]) {
      expect(mbc2CardFileName(wrong)).toBeUndefined();
    }
  });
});

describe("Mbc2CardFolder", () => {
  let root: string;
  let folder: string;
  const put = (name: string, size: number, value = 0x11) => fs.writeFileSync(path.join(folder, name), Buffer.alloc(size, value));

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "mbc2-card-"));
    folder = path.join(root, "card");
    fs.mkdirSync(folder);
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("has no card without a folder, or with one that is gone or is a file", () => {
    put("file", 1);
    for (const where of [undefined, path.join(root, "gone"), path.join(folder, "file")]) {
      const card = new Mbc2CardFolder(where);
      expect(card.mount()).toBe(Mbc2CardError.NotReady);
      expect(card.open(DISK_203)).toEqual({ error: Mbc2CardError.NotReady, size: 0 });
      expect(card.read(DISK_203, 0, 512).error).toBe(Mbc2CardError.DiskError);
    }
  });

  it("finds a file whatever the case of its name", () => {
    put("ds2n03.Dsk", 1024);
    const card = new Mbc2CardFolder(folder);
    expect(card.mount()).toBe(Mbc2CardError.None);
    expect(card.open(DISK_203)).toEqual({ error: Mbc2CardError.None, size: 1024 });
    expect(card.open(AUTOBOOT)).toEqual({ error: Mbc2CardError.NoFile, size: 0 });
    expect(card.open(5000)).toEqual({ error: Mbc2CardError.NoFile, size: 0 });
  });

  it("reads what a short file has, and refuses senseless places", () => {
    put("DS2N03.DSK", 700);
    const card = new Mbc2CardFolder(folder);
    expect(card.read(DISK_203, 512, 512)).toEqual({ error: Mbc2CardError.None, data: new Uint8Array(188).fill(0x11) });
    expect(card.read(DISK_203, 4096, 512).data.length).toBe(0);
    for (const [position, length] of [[-1, 512], [0.5, 512], [0, -1], [0, 0x10001]]) {
      expect(card.read(DISK_203, position, length).error).toBe(Mbc2CardError.DiskError);
    }
  });

  it("writes a whole sector into the file, and never makes it longer or creates one", () => {
    put("DS2N03.DSK", 1100);
    const card = new Mbc2CardFolder(folder);
    const data = new Uint8Array(512).fill(0xa5);
    expect(card.writeSector(DISK_203, 1, data)).toBe(Mbc2CardError.None);
    expect(card.writeSector(DISK_203, 2, data)).toBe(Mbc2CardError.DiskError);
    expect(card.writeSector(DISK_203, -1, data)).toBe(Mbc2CardError.DiskError);
    expect(card.writeSector(DISK_203, 0, data.subarray(1))).toBe(Mbc2CardError.DiskError);
    expect(card.writeSector(0, 0, data)).toBe(Mbc2CardError.DiskError);
    const file = fs.readFileSync(path.join(folder, "DS2N03.DSK"));
    expect([file.length, file[511], file[512], file[1023], file[1024]]).toEqual([1100, 0x11, 0xa5, 0xa5, 0x11]);
    expect(fs.readdirSync(folder)).toEqual(["DS2N03.DSK"]);
  });

  it("writes nothing to a protected card", () => {
    put("DS2N03.DSK", 512);
    const card = new Mbc2CardFolder(folder, true);
    expect(card.writeSector(DISK_203, 0, new Uint8Array(512))).toBe(Mbc2CardError.DiskError);
    expect(card.read(DISK_203, 0, 512).data[0]).toBe(0x11);
  });

  it.skipIf(process.platform === "win32")("does not follow a link out of the folder", () => {
    const secret = path.join(root, "secret");
    fs.writeFileSync(secret, Buffer.alloc(512, 0x77));
    fs.symlinkSync(secret, path.join(folder, "DS2N03.DSK"));
    fs.mkdirSync(path.join(folder, "DS0N00.DSK"));
    const card = new Mbc2CardFolder(folder);
    expect(card.open(DISK_203).error).toBe(Mbc2CardError.NoFile);
    expect(card.open(0).error).toBe(Mbc2CardError.NoFile);
    expect(card.writeSector(DISK_203, 0, new Uint8Array(512))).toBe(Mbc2CardError.DiskError);
    expect(fs.readFileSync(secret)[0]).toBe(0x77);
  });
});
