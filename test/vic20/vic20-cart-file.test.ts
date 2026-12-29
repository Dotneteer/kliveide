import { describe, expect, it } from "vitest";

import {
  isVic20CartProblem,
  placeVic20Cartridge,
  readVic20Cartridge,
  type Vic20CartImage
} from "@emu/machines/commodore/vic20/Vic20CartFile";
import { writeCrt } from "@emu/machines/commodore/CrtFile";

/* VIC-20 cartridge files (`dev/plans/commodore/VIC20.md` step 9i, D-9.4): `.crt`, raw images by name, `.prg` */

const K = 1024;
const rom = (size: number, value: number) => new Uint8Array(size).fill(value);
const signed = (size: number, value: number) => {
  const bytes = rom(size, value);
  bytes.set([0x41, 0x30, 0xc3, 0xc2, 0xcd], 4);
  return bytes;
};
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => Array.from(p)));
/** The C64's file with the VIC-20's signature: the layout is the same */
function crt(chips: { address: number; data: Uint8Array }[], hardwareType = 0): Uint8Array {
  const file = writeCrt({ hardwareType, exrom: 0, game: 0, name: "TEST", chips: chips.map((c) => ({ chipType: 0, bank: 0, ...c })) });
  file.set(Array.from("VIC20 CARTRIDGE ", (ch) => ch.charCodeAt(0)));
  return file;
}
const layout = (bytes: Uint8Array, file: string) => {
  const image = readVic20Cartridge(bytes, file);
  if (isVic20CartProblem(image)) return image.problem;
  return image.chips.map((c) => [`$${c.address.toString(16)}`, c.data.length / K, c.data[0]]);
};

describe("VIC-20 cartridge files", () => {
  it("reads a .crt's name and chips", () => {
    const image = readVic20Cartridge(crt([{ address: 0x6000, data: rom(8 * K, 1) }, { address: 0xa000, data: rom(4 * K, 2) }]), "/x/game.crt");
    expect((image as Vic20CartImage).name).toBe("TEST");
    expect((image as Vic20CartImage).chips.map((c) => [c.address, c.data.length])).toEqual([[0x6000, 8 * K], [0xa000, 4 * K]]);
  });

  it("takes a raw image's address from its name, else $A000", () => {
    const eight = rom(8 * K, 1);
    expect(layout(eight, "/x/Omega Race.bin")).toEqual([["$a000", 8, 1]]);
    expect(layout(eight, "C:\\roms\\Omega Race-6000.bin")).toEqual([["$6000", 8, 1]]);
    expect(layout(eight, "Omega Race [2000].rom")).toEqual([["$2000", 8, 1]]);
    expect(layout(rom(4 * K, 1), "Aid.b0")).toEqual([["$b000", 4, 1]]);
    expect(layout(rom(2 * K, 1), "Aid $7000.rom")).toEqual([["$7000", 2, 1]]);
    // --- A number that is no cartridge address, and one inside a longer number
    expect(layout(eight, "Space 1000.bin")).toEqual([["$a000", 8, 1]]);
    expect(layout(eight, "Agent 12000.bin")).toEqual([["$a000", 8, 1]]);
    // --- A dump with its load address in front
    expect(layout(join(Uint8Array.of(0, 0xa0), eight), "x.bin")).toEqual([["$a000", 8, 1]]);
  });

  it("puts a 16K image's halves in two blocks, the one with the signature at $A000", () => {
    const plain = join(rom(8 * K, 1), rom(8 * K, 2));
    expect(layout(plain, "Game.bin")).toEqual([["$2000", 8, 1], ["$4000", 8, 2]]);
    expect(layout(plain, "Game-4000.bin")).toEqual([["$4000", 8, 1], ["$6000", 8, 2]]);
    expect(layout(plain, "Game-6000.bin")).toEqual([["$6000", 8, 1], ["$a000", 8, 2]]);
    expect(layout(join(rom(8 * K, 1), signed(8 * K, 2)), "Game-2000.bin")).toEqual([["$2000", 8, 1], ["$a000", 8, 2]]);
    expect(layout(join(signed(8 * K, 1), rom(8 * K, 2)), "Game-6000.bin")).toEqual([["$6000", 8, 2], ["$a000", 8, 1]]);
  });

  it("puts a .prg where it says", () => {
    expect(layout(join(Uint8Array.of(0, 0x60), rom(8 * K, 7)), "game.prg")).toEqual([["$6000", 8, 7]]);
    expect(layout(join(Uint8Array.of(1, 0x10), rom(100, 7)), "basic.prg")).toBe("address");
  });

  it("refuses what the port cannot hold", () => {
    expect(layout(rom(100, 0), "x.crt")).toBe("notCrt");
    expect(layout(writeCrt({ hardwareType: 0, exrom: 0, game: 1, name: "C64", chips: [] }), "x.crt")).toBe("c64Crt");
    expect(layout(crt([{ address: 0xa000, data: rom(8 * K, 0) }], 5), "fe3.crt")).toBe("unsupported");
    expect(layout(crt([]), "x.crt")).toBe("empty");
    expect(layout(crt([{ address: 0xa000, data: rom(8 * K, 0) }]).slice(0, 1000), "x.crt")).toBe("truncated");
    expect(layout(crt([{ address: 0x8000, data: rom(8 * K, 0) }]), "x.crt")).toBe("address");
    // --- Past the end of a block with no block after it
    expect(layout(crt([{ address: 0xb000, data: rom(8 * K, 0) }]), "x.crt")).toBe("address");
    expect(layout(rom(5000, 0), "x.bin")).toBe("rawSize");
  });

  it("lays the ROM out as the core takes it, a small one repeated through its block", () => {
    const place = (...chips: Vic20CartImage["chips"]) => placeVic20Cartridge({ name: "", chips });
    const at = (r: Uint8Array, block: number, offset: number) => r[block * 8 * K + offset];
    const small = place({ address: 0xa000, data: rom(2 * K, 9) });
    expect(small.blocks).toBe(0x10);
    expect([0, 2 * K, 4 * K, 8 * K - 1].map((o) => at(small.rom, 3, o))).toEqual([9, 9, 9, 9]);
    expect(at(small.rom, 0, 0)).toBe(0xff);
    // --- Two 4K chips of one block, each in its half
    const halves = place({ address: 0xb000, data: rom(4 * K, 2) }, { address: 0xa000, data: rom(4 * K, 1) });
    expect([0, 4 * K - 1, 4 * K, 8 * K - 1].map((o) => at(halves.rom, 3, o))).toEqual([1, 1, 2, 2]);
    // --- 16K at $6000 runs on in BLK5, the next cartridge block
    expect(place({ address: 0x2000, data: rom(16 * K, 4) }).blocks).toBe(0x06);
    expect(placeVic20Cartridge({ name: "", chips: [] })).toMatchObject({ blocks: 0 });
  });
});
