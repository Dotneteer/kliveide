import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { rc2014FactoryBanks, rc2014RomEntries } from "@common/rc2014/romLabels";
import { writeIntelHex } from "@common/utils/intelHex";
import {
  isRc2014Monitor,
  rc2014BankCount,
  rc2014RomChoiceOf,
  rc2014RomWindowOf,
  readRc2014RomFile
} from "@emu/machines/rc2014/rc2014Rom";
import { MC_RC2014_ROM_BANK, MC_RC2014_ROM_PAGE } from "@common/machines/constants";
import { rc2014ProfileOf } from "@emu/machines/rc2014/rc2014Profiles";
import { RC2014_MONITOR_ROM } from "@emu/machines/rc2014/Rc2014Roms";

/* The RC2014's ROM chips: the user's files, the names of the factory images' banks, and the monitor in a bank. */

const ROOT = join(__dirname, "../..");
const MONITOR = new Uint8Array(readFileSync(join(ROOT, `src/public/roms/${RC2014_MONITOR_ROM.name}.rom`)));

describe("RC2014 ROM files", () => {
  it("reads raw bytes and Intel HEX, whose gaps are FFh", () => {
    const raw = Uint8Array.of(1, 2, 3);
    expect(readRc2014RomFile("a.bin", raw)).toBe(raw);
    const hex = new TextEncoder().encode(writeIntelHex([{ address: 1, data: [7] }, { address: 4, data: [8] }]));
    expect(Array.from(readRc2014RomFile("A.HEX", hex)!)).toEqual([255, 7, 255, 255, 8]);
    expect(readRc2014RomFile("bad.hex", raw)).toBeUndefined();
  });

  it("counts a chip's banks", () => {
    expect([1, 0x2000, 0x2001, 0x6000, 0x10000].map(rc2014BankCount)).toEqual([1, 1, 2, 4, 8]);
  });

  it("runs the monitor unless the user chose a file", () => {
    expect([undefined, "scm", "x", "file"].map(rc2014RomChoiceOf)).toEqual(["scm", "scm", "scm", "file"]);
  });

  it("finds the Small Computer Monitor in a bank", () => {
    const chip = new Uint8Array(0x10000).fill(0xff);
    chip.set(MONITOR, 0xe000);
    expect([0, 6, 7].map((bank) => isRc2014Monitor(chip, bank))).toEqual([false, false, true]);
    // --- An 8K chip answers in every bank
    expect(isRc2014Monitor(MONITOR, 3)).toBe(true);
  });
});

describe("RC2014 factory ROM labels", () => {
  it("name the banks from the file's name", () => {
    const banks = rc2014FactoryBanks("/roms/R0000009.BIN")!;
    expect([banks.length, banks[0], banks[1], banks[7]]).toEqual([
      8,
      "emu.rc2014.bank.basic32Acia",
      "emu.rc2014.bank.empty",
      "emu.rc2014.bank.monitor"
    ]);
    expect(rc2014FactoryBanks("C:\\roms\\24886009.bin")?.[2]).toBe("emu.rc2014.bank.monitorBasic");
    expect([rc2014FactoryBanks("R000000.BIN"), rc2014FactoryBanks("myR0000009.bin"), rc2014FactoryBanks("RCZ80_std.rom")]).toEqual([
      undefined,
      undefined,
      undefined
    ]);
  });

  it("make one 16K program of two 8s", () => {
    const entries = rc2014RomEntries("24886009.BIN", undefined)!;
    expect(entries.map((e) => [e.bank, e.pages])).toEqual([[0, 1], [1, 1], [2, 2], [4, 1], [5, 1], [6, 1], [7, 1]]);
    expect(rc2014RomEntries("my.bin", new Uint8Array(0x20000))).toBeUndefined();
  });

  it("choose the window's size with the jumpers, unless the user did", () => {
    const pro = rc2014ProfileOf("pro");
    const entries = rc2014RomEntries("24886009.BIN", undefined);
    const window = (bank: number, page?: number, known = entries) =>
      rc2014RomWindowOf({ [MC_RC2014_ROM_BANK]: bank, [MC_RC2014_ROM_PAGE]: page }, pro, known);
    expect(window(3)).toEqual({ bank: 2, pages: 2 });
    expect(window(7)).toEqual({ bank: 7, pages: 1 });
    expect(window(3, 8)).toEqual({ bank: 3, pages: 1 });
    expect(window(6, 32)).toEqual({ bank: 4, pages: 4 });
    expect(window(6, 5, undefined)).toEqual({ bank: 6, pages: 1 });
    expect(rc2014RomWindowOf({ [MC_RC2014_ROM_BANK]: 3 }, rc2014ProfileOf("classic2"), entries)).toEqual({ bank: 3, pages: 1 });
  });

  // --- The images are not Klive's to ship: `npm run rc2014-roms:fetch`
  const folder = join(ROOT, ".local/rc2014/roms");
  it.skipIf(!existsSync(folder))("agree with the factory images", () => {
    for (const file of readdirSync(folder).filter((f) => f.endsWith(".BIN"))) {
      const chip = new Uint8Array(readFileSync(join(folder, file)));
      rc2014FactoryBanks(file)!.forEach((name, bank) => {
        const content = chip.subarray(bank * 0x2000, (bank + 1) * 0x2000);
        if (name === "emu.rc2014.bank.empty") expect(content.every((b) => b === 0xff), `${file} ${bank}`).toBe(true);
        if (name === "emu.rc2014.bank.monitor") expect(isRc2014Monitor(chip, bank), `${file} ${bank}`).toBe(true);
      });
    }
  });

  it.skipIf(!existsSync(folder))("know the Mini II's chip by its content", () => {
    const image = readRc2014RomFile("Mini II v1.2.HEX", new Uint8Array(readFileSync(join(folder, "Mini II v1.2.HEX"))))!;
    const entries = rc2014RomEntries("renamed.hex", image)!;
    expect([image.length, entries.length]).toEqual([0x20000, 8]);
    for (const { bank, pages, name } of entries) {
      const monitor = name === "emu.rc2014.bank.monitor" || name === "emu.rc2014.bank.monitorBasic";
      expect(isRc2014Monitor(image, bank, pages), `${bank}`).toBe(monitor);
    }
  });
});
