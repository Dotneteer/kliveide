import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CBM_ROMS, cbmRomCrc32 } from "@common/commodore/cbmRoms";

import { cbmRomFile } from "../harness/commodore/roms";

/*
 * The shipped Commodore ROM images (`dev/plans/commodore/COMMODORE_PLAN.md` §0.2): each committed file
 * has the manifest's size, CRC-32 and SHA-1, and nothing unlisted ships beside them.
 */

const ROM_DIR = join(__dirname, "../../src/public/roms/commodore");

describe("Commodore ROM images", () => {
  for (const rom of Object.values(CBM_ROMS)) {
    it(`${rom.file} (${rom.part}) has the recorded size, CRC-32 and SHA-1`, () => {
      const bytes = new Uint8Array(readFileSync(cbmRomFile(rom.id)));
      expect(bytes.length).toBe(rom.size);
      expect(cbmRomCrc32(bytes)).toBe(rom.crc32);
      expect(createHash("sha1").update(bytes).digest("hex")).toBe(rom.sha1);
    });
  }

  it("every .rom in the folder is in the manifest", () => {
    const listed = new Set(Object.values(CBM_ROMS).map((rom) => rom.file));
    const files = readdirSync(ROM_DIR).filter((name) => name.endsWith(".rom"));
    expect(files.filter((name) => !listed.has(name))).toEqual([]);
  });

  it("the readme lists every image and claims no licence", () => {
    const readme = readFileSync(join(ROM_DIR, "cbm-roms-readme.txt"), "utf8");
    for (const rom of Object.values(CBM_ROMS)) {
      expect(readme).toContain(rom.file);
      expect(readme).toContain(rom.sha1);
    }
    expect(readme).toContain("does NOT claim a licence");
  });

  it("the C64 KERNAL's reset vector points into the KERNAL", () => {
    const kernal = new Uint8Array(readFileSync(cbmRomFile("c64-kernal-901227-03")));
    const reset = kernal[0x1ffc] | (kernal[0x1ffd] << 8);
    expect(reset).toBeGreaterThanOrEqual(0xe000);
  });

  // --- The KERNALs of the C64 models (C64.md §11, D-8.1): the ID byte at $FF80 that tells the revisions apart
  // --- (VICE's `c64rom.h`; the SX-64's additive checksum equals revision 2's, its ID byte does not)
  it.each([
    ["c64-kernal-901227-01", 0xaa],
    ["c64-kernal-901227-02", 0x00],
    ["c64-kernal-901227-03", 0x03],
    ["sx64-kernal-251104-04", 0x43],
    ["c64gs-kernal-390852-01", 0x03]
  ] as const)("%s carries its ID byte at $FF80", (id, expected) => {
    const kernal = new Uint8Array(readFileSync(cbmRomFile(id)));
    expect(kernal[0x1f80]).toBe(expected);
    const reset = kernal[0x1ffc] | (kernal[0x1ffd] << 8);
    expect(reset).toBeGreaterThanOrEqual(0xe000);
  });

  // --- The VIC-20's models (VIC20.md §9, D-9.1)
  it.each(["vic20-kernal-901486-07", "vic20-kernal-901486-06", "vic1001-kernal-901486-02"] as const)(
    "%s's reset, NMI and IRQ vectors point into the KERNAL",
    (id) => {
      const kernal = new Uint8Array(readFileSync(cbmRomFile(id)));
      for (const at of [0x1ffa, 0x1ffc, 0x1ffe]) {
        expect(kernal[at] | (kernal[at + 1] << 8)).toBeGreaterThanOrEqual(0xe000);
      }
    }
  );

  it("the 1541's DOS serves both machines", () => {
    expect(CBM_ROMS["1541-dos-325302-01-901229-05"].machines).toEqual(["c64", "vic20"]);
  });
});
