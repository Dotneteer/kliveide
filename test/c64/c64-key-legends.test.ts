import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { C64_KEY_GLYPHS, C64_KEY_LEGENDS } from "@renderer/appEmu/Keyboard/c64KeyLegends.generated";

/*
 * The C64 virtual keyboard's legends (`dev/plans/commodore/IDE_INTEGRATION.md` step 7p, D-7.19) are the machine's own:
 * the generated file (`node dev/scripts/c64-key-legends.cjs`) holds what the KERNAL's key tables and the character
 * ROM say, checked here against the shipped ROMs.
 */

const ROMS = path.join(__dirname, "../../src/public/roms/commodore");
const kernal = fs.readFileSync(path.join(ROMS, "c64-kernal-901227-03.rom"));
const chargen = fs.readFileSync(path.join(ROMS, "c64-chargen-901225-01.rom"));
const table = (address: number) => [...kernal.subarray(address - 0xe000, address - 0xe000 + 64)];

describe("C64 key legends", () => {
  it("are the KERNAL's tables at $EB81, $EBC2 and $EC03", () => {
    expect(C64_KEY_LEGENDS.map((k) => k.normal)).toEqual(table(0xeb81));
    expect(C64_KEY_LEGENDS.map((k) => k.shifted)).toEqual(table(0xebc2));
    expect(C64_KEY_LEGENDS.map((k) => k.cbm)).toEqual(table(0xec03));
    // --- INST/DEL is position 0, RETURN 1, A 10 ('A'), Q 62
    expect([
      C64_KEY_LEGENDS[0].normal,
      C64_KEY_LEGENDS[1].normal,
      C64_KEY_LEGENDS[10].normal,
      C64_KEY_LEGENDS[62].normal
    ]).toEqual([0x14, 0x0d, 0x41, 0x51]);
  });

  it("draws each graphic from the character ROM's upper-case set", () => {
    for (const [code, rows] of Object.entries(C64_KEY_GLYPHS)) {
      expect(rows).toEqual([...chargen.subarray(Number(code) * 8, Number(code) * 8 + 8)]);
    }
    // --- SHIFT+A is the spade (screen code $41), C=+A the corner at $70
    expect(C64_KEY_LEGENDS[10]).toMatchObject({ shiftGlyph: 0x41, cbmGlyph: 0x70 });
    expect(Object.keys(C64_KEY_GLYPHS)).toHaveLength(64);
  });
});
