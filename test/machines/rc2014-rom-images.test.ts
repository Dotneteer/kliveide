import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { RC2014_MONITOR_ROM } from "@emu/machines/rc2014/Rc2014Roms";

/*
 * The RC2014's monitor ROM. A replaced or corrupted image fails here
 * instead of showing an empty terminal. The checksums are `src/public/roms/rc2014-roms-readme.txt`'s.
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

describe("RC2014 monitor ROM", () => {
  const bytes = new Uint8Array(readFileSync(join(ROM_DIR, `${RC2014_MONITOR_ROM.name}.rom`)));

  it("has the recorded size and CRC32", () => {
    expect(bytes.length).toBe(RC2014_MONITOR_ROM.size);
    expect(crc32(bytes).toString(16)).toBe(RC2014_MONITOR_ROM.crc32.toString(16));
  });

  it("is the Small Computer Monitor, and ships with its author's notice", () => {
    expect(Buffer.from(bytes).toString("latin1")).toContain("Small Computer Monitor");
    const readme = readFileSync(join(ROM_DIR, "rc2014-roms-readme.txt"), "utf8");
    expect(readme).toContain("Stephen C Cousins");
    expect(readme).toContain("NON-COMMERCIAL USE ONLY");
  });
});
