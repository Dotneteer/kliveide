import { describe, expect, it } from "vitest";

import {
  CRT_EASYFLASH,
  CRT_NORMAL,
  CRT_OCEAN,
  isCrtProblem,
  placeCartridge,
  rawCartridge,
  readCrt,
  writeCrt,
  type CartPlacement,
  type CrtImage
} from "@emu/machines/commodore/CrtFile";
import { c64CartridgeFile, c64RunCartridgeFile } from "@renderer/appIde/utils/c64-code";

/*
 * C64 cartridge images (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n; `CrtFile.ts`): the CRT reader and writer
 * (the header and CHIP packets of `dev/research/commodore/C64_SYSTEM.md` §5.2, big-endian), raw 8K/16K binaries,
 * and where the core's cartridge wants each chip. The types boot in `test/c64-hw/cartridges.test.ts`.
 */

const filled = (size: number, value: number) => new Uint8Array(size).fill(value);
const chip = (bank: number, address: number, data: Uint8Array) => ({ chipType: 0, bank, address, data });

describe("CRT files", () => {
  it("writes the header and CHIP packets big-endian, and reads them back", () => {
    const image: CrtImage = {
      hardwareType: CRT_OCEAN,
      exrom: 0,
      game: 0,
      name: "Game",
      chips: [chip(0, 0x8000, filled(0x2000, 1)), chip(1, 0x8000, filled(0x2000, 2))]
    };
    const bytes = writeCrt(image);
    expect(bytes.length).toBe(0x40 + 2 * (0x10 + 0x2000));
    expect(String.fromCharCode(...bytes.subarray(0, 16))).toBe("C64 CARTRIDGE   ");
    // --- Header length $40, version 1.0, hardware type 5, EXROM and GAME low, the name in capitals
    expect(Array.from(bytes.subarray(0x10, 0x1a))).toEqual([0, 0, 0, 0x40, 1, 0, 0, 5, 0, 0]);
    expect(String.fromCharCode(...bytes.subarray(0x20, 0x24))).toBe("GAME");
    // --- The second packet: "CHIP", its length $2010, ROM, bank 1, $8000, $2000 bytes
    const second = 0x40 + 0x2010;
    expect(Array.from(bytes.subarray(second, second + 16))).toEqual([
      0x43, 0x48, 0x49, 0x50, 0, 0, 0x20, 0x10, 0, 0, 0, 1, 0x80, 0, 0x20, 0
    ]);
    expect(readCrt(bytes)).toEqual({ ...image, name: "GAME" });
  });

  it("refuses what is not a CRT, a cut-off file, one without chips, and a type Klive does not run (with its number)", () => {
    const good = writeCrt({ hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "", chips: [chip(0, 0x8000, filled(0x2000, 0))] });
    expect(readCrt(new Uint8Array(100))).toEqual({ problem: "notCrt" });
    expect(readCrt(good.subarray(0, good.length - 1))).toEqual({ problem: "truncated" });
    expect(readCrt(good.subarray(0, 0x40))).toEqual({ problem: "empty" });
    const actionReplay = good.slice();
    actionReplay[0x17] = 1;
    expect(readCrt(actionReplay)).toEqual({ problem: "unsupported", hardwareType: 1 });
    expect(isCrtProblem(readCrt(actionReplay))).toBe(true);
  });

  it("takes a raw 8K binary as an 8K cartridge and a raw 16K one as 16K; other sizes are refused", () => {
    expect(rawCartridge(filled(0x2000, 0))).toMatchObject({ hardwareType: CRT_NORMAL, exrom: 0, game: 1 });
    expect(rawCartridge(filled(0x4000, 0))).toMatchObject({ exrom: 0, game: 0 });
    expect(rawCartridge(filled(0x3000, 0))).toEqual({ problem: "rawSize" });
  });
});

describe("Cartridge placement", () => {
  const bankOf = (rom: Uint8Array, bank: number) => Array.from(new Set(rom.subarray(bank * 0x2000, (bank + 1) * 0x2000)));

  it("puts ROML chips at their bank of ROML, $A000 and $E000 chips in ROMH; a 16K chip is both", () => {
    const placed = placeCartridge(
      {
        hardwareType: CRT_EASYFLASH,
        exrom: 1,
        game: 0,
        name: "",
        chips: [chip(0, 0x8000, filled(0x2000, 1)), chip(0, 0xa000, filled(0x2000, 2)), chip(3, 0xe000, filled(0x2000, 3))]
      },
      8,
      8
    ) as CartPlacement;
    expect(placed).toMatchObject({ coreType: 4, exrom: 1, game: 0, banks: 4 });
    expect(bankOf(placed.romL, 0)).toEqual([1]);
    expect(bankOf(placed.romH, 0)).toEqual([2]);
    expect(bankOf(placed.romH, 3)).toEqual([3]);
    const sixteen = placeCartridge(
      { hardwareType: CRT_NORMAL, exrom: 0, game: 0, name: "", chips: [chip(0, 0x8000, Uint8Array.from({ length: 0x4000 }, (_, i) => (i < 0x2000 ? 4 : 5)))] },
      8,
      8
    ) as CartPlacement;
    expect(bankOf(sixteen.romL, 0)).toEqual([4]);
    expect(bankOf(sixteen.romH, 0)).toEqual([5]);
  });

  it("lays an Ocean cartridge's banks flat in ROML, whatever address a chip names", () => {
    const placed = placeCartridge(
      { hardwareType: CRT_OCEAN, exrom: 0, game: 0, name: "", chips: [chip(0, 0x8000, filled(0x2000, 1)), chip(16, 0xa000, filled(0x2000, 2))] },
      32,
      8
    ) as CartPlacement;
    expect(placed.banks).toBe(17);
    expect(bankOf(placed.romL, 16)).toEqual([2]);
    expect(bankOf(placed.romH, 0)).toEqual([0]);
  });

  it("fills a 4K chip's 8K window twice, and refuses a bank past the core's", () => {
    const placed = placeCartridge(
      { hardwareType: CRT_NORMAL, exrom: 1, game: 0, name: "", chips: [chip(0, 0xf000, filled(0x1000, 7))] },
      8,
      8
    ) as CartPlacement;
    expect(bankOf(placed.romH, 0)).toEqual([7]);
    expect(
      placeCartridge({ hardwareType: CRT_EASYFLASH, exrom: 1, game: 0, name: "", chips: [chip(8, 0xa000, filled(0x2000, 0))] }, 8, 8)
    ).toEqual({ problem: "tooBig" });
  });
});

describe("The .crt export (step 7n, D-7.17)", () => {
  const seg = (startAddress: number, emittedCode: number[]) => ({ startAddress, emittedCode });
  const exported = (...segments: { startAddress: number; emittedCode: number[] }[]) => {
    const file = c64CartridgeFile(segments, "my game.asm");
    if ("error" in file) throw new Error(file.error);
    return readCrt(file.data) as CrtImage;
  };

  it("makes $8000 code an 8K cartridge, $FF-filled, named after the module", () => {
    const image = exported(seg(0x8000, [1, 2]), seg(0x9fff, [3]));
    expect(image).toMatchObject({ hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "MY GAME" });
    expect(image.chips).toHaveLength(1);
    expect(image.chips[0]).toMatchObject({ chipType: 0, bank: 0, address: 0x8000 });
    expect(Array.from(image.chips[0].data.subarray(0, 3))).toEqual([1, 2, 0xff]);
    expect(image.chips[0].data[0x1fff]).toBe(3);
  });

  it("makes code at $A000 a 16K cartridge (both lines low), and code at $E000 Ultimax (ROML kept)", () => {
    expect(exported(seg(0x8000, [1]), seg(0xa000, [2]))).toMatchObject({ exrom: 0, game: 0 });
    const ultimax = exported(seg(0x8000, [1]), seg(0xfffc, [0, 0xe0]));
    expect(ultimax).toMatchObject({ exrom: 1, game: 0 });
    expect(ultimax.chips.map((c) => c.address)).toEqual([0x8000, 0xe000]);
  });

  it("refuses code outside the cartridge's ranges, $A000 with Ultimax, and an empty build", () => {
    expect(c64CartridgeFile([seg(0x7fff, [1, 2])], "x")).toEqual({ error: expect.stringContaining("$7FFF") });
    expect(c64CartridgeFile([seg(0xc000, [1])], "x")).toEqual({ error: expect.stringContaining("$C000") });
    expect(c64CartridgeFile([seg(0xa000, [1]), seg(0xe000, [1])], "x")).toHaveProperty("error");
    expect(c64CartridgeFile([], "x")).toHaveProperty("error");
  });
});

describe("The cartridge Run puts into the port", () => {
  const seg = (startAddress: number, emittedCode: number[]) => ({ startAddress, emittedCode });
  const SIGNATURE = [0xc3, 0xc2, 0xcd, 0x38, 0x30];

  it("is the export's when something starts it", () => {
    const started = [seg(0x8000, [9, 0x80, 9, 0x80, ...SIGNATURE, 0x60])];
    expect(c64RunCartridgeFile(started, "x")).toEqual(c64CartridgeFile(started, "x"));
    const ultimax = [seg(0xe000, [0x60]), seg(0xfffc, [0, 0xe0])];
    expect(c64RunCartridgeFile(ultimax, "x")).toEqual(c64CartridgeFile(ultimax, "x"));
  });

  it("is refused without CBM80, or without a reset vector on Ultimax", () => {
    expect(c64RunCartridgeFile([seg(0x8000, [1, 2, 3])], "x")).toEqual({ error: expect.stringContaining("$8004") });
    expect(c64RunCartridgeFile([seg(0xa000, [1])], "x")).toEqual({ error: expect.stringContaining("CBM80") });
    expect(c64RunCartridgeFile([seg(0xe000, [0x60])], "x")).toEqual({ error: expect.stringContaining("$FFFC") });
    expect(c64RunCartridgeFile([seg(0xc000, [1])], "x")).toEqual({ error: expect.stringContaining("$C000") });
  });
});
