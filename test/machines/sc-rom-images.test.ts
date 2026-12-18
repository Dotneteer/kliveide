import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { SC_MONITOR_ROM } from "@emu/machines/southernCross/ScRoms";

/*
 * The Southern Cross monitor ROM (`dev/plans/SOUTHERN_CROSS_PLAN.md` §5.6). A replaced or corrupted image
 * fails here instead of booting to a dark display. The checksums are the research pack's (RP §11) and
 * `src/public/roms/sc-roms-readme.txt`'s.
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

describe("Southern Cross monitor ROM", () => {
  const bytes = new Uint8Array(readFileSync(join(ROM_DIR, `${SC_MONITOR_ROM.name}.rom`)));

  it("has the recorded size and CRC32", () => {
    expect(bytes.length).toBe(SC_MONITOR_ROM.size);
    expect(crc32(bytes).toString(16)).toBe(SC_MONITOR_ROM.crc32.toString(16));
  });

  it("holds the 74C923 build's segment font at $040B (MON 718-721)", () => {
    expect(Buffer.from(bytes.subarray(0x40b, 0x41b)).toString("hex")).toBe("3f065b4f666d7d077f6f777c395e7971");
  });

  it("starts with JP RESET and has the system-call table at $0100 (MON 183, 300)", () => {
    expect(bytes[0]).toBe(0xc3);
    // --- Entry 0 (MAIN) and entry 46 (TRAP) are both inside the ROM
    const entry = (n: number) => bytes[0x100 + 2 * n] | (bytes[0x101 + 2 * n] << 8);
    expect(entry(0)).toBeLessThan(0x2000);
    expect(entry(46)).toBe(entry(127));
  });
});
