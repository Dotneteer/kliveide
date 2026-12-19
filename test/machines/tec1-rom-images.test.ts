import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  TEC1_MON1B2_ROM,
  TEC1_MON1B_ROM,
  TEC1_MON2_ROM,
  TEC1_ROM_IMAGES
} from "@emu/machines/tec1/Tec1Roms";

/*
 * The bundled TEC-1 monitor ROMs (`dev/plans/TEC1_PLAN.md` §5.6). A replaced or corrupted image fails here
 * instead of booting to a dark display. The checksums are the research pack's (RP §10) and
 * `src/public/roms/tec1-roms-readme.txt`'s.
 */

const ROM_DIR = join(__dirname, "../../src/public/roms");

const SHA1: Record<string, string> = {
  "tec1-mon1": "5c810885a3f0d03c54aea74aaaa8fae8a2fd9ad4",
  "tec1-mon1a": "18aabc68d473206b7fc4e365c6b57a4e218482c3",
  "tec1-mon1b": "2cec14a24fae769f22f6598b5a63fc79d90db394",
  "tec1-mon2": "7659add30ca22b15a03d1cbac0892a5c25e47ecd",
  "tec1-mon1b2": "69707b6aa40b39b72a82898c0fb7c39f3bcc4fe2",
  "tec1-scm18-1f": "2b0d20c2a04e46ceea5271a4fcb298744bccdcf4"
};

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

describe("TEC-1 monitor ROMs", () => {
  for (const image of TEC1_ROM_IMAGES) {
    it(`${image.name} has the recorded size, CRC32 and SHA-1`, () => {
      const bytes = read(image.name);
      expect(bytes.length).toBe(image.size);
      expect(crc32(bytes).toString(16)).toBe(image.crc32.toString(16));
      expect(createHash("sha1").update(bytes).digest("hex")).toBe(SHA1[image.name]);
    });
  }

  it("the 2732 image is MON-2 in the lower half and MON-1B in the upper half (TE14 p12)", () => {
    const combo = read(TEC1_MON1B2_ROM.name);
    expect(Buffer.from(combo.subarray(0, 0x800)).equals(Buffer.from(read(TEC1_MON2_ROM.name)))).toBe(true);
    expect(Buffer.from(combo.subarray(0x800)).equals(Buffer.from(read(TEC1_MON1B_ROM.name)))).toBe(true);
  });

  it("every monitor starts at 0000h with a jump past the restart vectors", () => {
    for (const image of TEC1_ROM_IMAGES) {
      expect([0xc3, 0x18]).toContain(read(image.name)[0]);
    }
  });

  it("the GPL images ship with the licence text and the readme", () => {
    expect(existsSync(join(ROM_DIR, "licences/GPL-3.0.txt"))).toBe(true);
    const readme = readFileSync(join(ROM_DIR, "tec1-roms-readme.txt"), "utf8");
    for (const image of TEC1_ROM_IMAGES) {
      expect(readme).toContain(`${image.name}.rom`);
      expect(readme).toContain(image.crc32.toString(16).padStart(8, "0"));
    }
  });
});
