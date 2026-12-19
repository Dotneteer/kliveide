import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { TEC1_MON1B_ROM } from "@emu/machines/tec1/Tec1Roms";
import {
  composeTec1gChip,
  TEC1G_DIAGS_ROM,
  TEC1G_MON3_ROM,
  TEC1G_ROM_CHOICES,
  TEC1G_ROM_IMAGES,
  tec1gRomChoiceOf
} from "@emu/machines/tec1g/Tec1gRoms";
import { tec1gMon3Path, readTec1gMon3 } from "../harness/tec1g/roms";

/*
 * The TEC-1G's ROM images and chips (`dev/plans/TEC1G_PLAN.md` §0.2, §3.4, §5.6). A replaced or corrupted image
 * fails here. The checksums are the research pack's (RP §11) and `src/public/roms/tec1g-roms-readme.txt`'s.
 */

const ROM_DIR = join(__dirname, "../../src/public/roms");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const read = (name: string) => new Uint8Array(readFileSync(join(ROM_DIR, `${name}.rom`)));
const sha1 = (bytes: Uint8Array) => createHash("sha1").update(bytes).digest("hex");

describe("TEC-1G ROM images", () => {
  for (const image of TEC1G_ROM_IMAGES.filter((i) => i.bundled)) {
    it(`${image.name} has the recorded size, CRC32 and SHA-1`, () => {
      const bytes = read(image.name);
      expect(bytes.length).toBe(image.size);
      expect(crc32(bytes).toString(16)).toBe(image.crc32.toString(16));
      expect(sha1(bytes)).toBe(image.sha1);
    });
  }

  it("MON3 is not shipped (D2, Q2)", () => {
    expect(TEC1G_MON3_ROM.bundled).toBe(false);
    expect(existsSync(join(ROM_DIR, `${TEC1G_MON3_ROM.name}.rom`))).toBe(false);
  });

  it("the readme names every image with its CRC32 and SHA-1, and the GPL text ships beside it", () => {
    expect(existsSync(join(ROM_DIR, "licences/GPL-3.0.txt"))).toBe(true);
    const readme = readFileSync(join(ROM_DIR, "tec1g-roms-readme.txt"), "utf8");
    for (const image of TEC1G_ROM_IMAGES) {
      expect(readme).toContain(image.crc32.toString(16).padStart(8, "0"));
      expect(readme).toContain(image.sha1);
    }
  });

  it("every chip's size is a socket size and divides evenly into its parts", () => {
    for (const choice of TEC1G_ROM_CHOICES.filter((c) => c.id !== "file")) {
      expect([0x800, 0x1000, 0x4000, 0x8000, 0x10000]).toContain(choice.size);
      expect(choice.size % choice.parts.length).toBe(0);
    }
  });

  it("an unknown choice falls back to MON3 + DIAGs (D10)", () => {
    expect(tec1gRomChoiceOf("nonsense").id).toBe("mon3diags");
  });

  it("DIAGs starts at its 0000h, under the shadow, by clearing the system latch: XOR A / OUT (0FFh),A (RP §4.1)", () => {
    expect(Array.from(read(TEC1G_DIAGS_ROM.name).subarray(0, 4))).toEqual([0xaf, 0xd3, 0xff, 0xc3]);
  });

  describe.skipIf(!tec1gMon3Path())("with the fetched MON3", () => {
    const readPart = async (part: any) =>
      part.kind === "mon3" ? readTec1gMon3() : part.kind === "tec1" ? read(part.image.name) : read(part.name);

    it("MON3 has the recorded CRC32 and SHA-1", () => {
      const bytes = readTec1gMon3();
      expect(crc32(bytes)).toBe(TEC1G_MON3_ROM.crc32);
      expect(sha1(bytes)).toBe(TEC1G_MON3_ROM.sha1);
    });

    it("the composed 32K chip is MON3 low, DIAGs high (the layout of TEC-1G_ROM-32-16.bin, RP §11)", async () => {
      const chip = await composeTec1gChip(tec1gRomChoiceOf("mon3diags"), readPart);
      expect(sha1(chip.subarray(0, 0x4000))).toBe(TEC1G_MON3_ROM.sha1);
      expect(sha1(chip.subarray(0x4000))).toBe(TEC1G_DIAGS_ROM.sha1);
    });

    it("the composed 64K chip carries MON-1B zero-padded in its third quarter and a blank fourth", async () => {
      const chip = await composeTec1gChip(tec1gRomChoiceOf("mon3diagsmon1b"), readPart);
      expect(Buffer.from(chip.subarray(0x8000, 0x8800)).equals(Buffer.from(read(TEC1_MON1B_ROM.name)))).toBe(true);
      expect(chip.subarray(0x8800, 0xc000).every((b) => b === 0)).toBe(true);
      expect(chip.subarray(0xc000).every((b) => b === 0xff)).toBe(true);
    });
  });
});
