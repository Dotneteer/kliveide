import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { romDecoderFor } from "@renderer/appIde/annotations/romDecoder";
import {
  KNOWN_ROM_PAGES,
  knownRomPageKind,
  romKindCpu,
  romKindOrigin,
  romPageIdentity,
  type RomPageKind
} from "@common/roms/romIdentity";
import { CBM_ROMS } from "@common/commodore/cbmRoms";
import {
  isShippedSidecarShape,
  managedSidecarOf,
  shippedSidecarOfWorkingCopy,
  workingCopyRelativePath
} from "@common/roms/romSidecarPaths";

/*
 * The Commodore ROMs as the ROM annotation tools read them (`dev/plans/commodore/ROM_ANNOTATIONS.md`,
 * Phase 0): each file is one page, known by its bytes, decoded as 6502 at the address it runs at
 * (BASIC at $A000, a KERNAL at $E000, the 1541's DOS at $C000). The character ROM holds no code.
 */

const ROMS = join(__dirname, "../../src/public/roms");
const romBytes = (file: string) => new Uint8Array(readFileSync(join(ROMS, "commodore", file)));

const EXPECTED: Record<string, { kind: RomPageKind | undefined; origin: number }> = {
  basic: { kind: "c64-basic", origin: 0xa000 },
  kernal: { kind: "c64-kernal", origin: 0xe000 },
  dos: { kind: "cbm-1541-dos", origin: 0xc000 },
  chargen: { kind: undefined, origin: 0 }
};

describe("the Commodore ROM pages", () => {
  it("are known by their bytes, each with its kind, run address and CPU", () => {
    for (const rom of Object.values(CBM_ROMS)) {
      const identity = romPageIdentity(romBytes(rom.file));
      expect(identity.crc32, rom.file).toBe(rom.crc32);
      const { origin } = EXPECTED[rom.role];
      // --- The kinds are the C64's: a VIC-20 ROM must not be listed as one (its BASIC runs at $C000)
      const kind = rom.machines.includes("c64") ? EXPECTED[rom.role].kind : undefined;
      expect(knownRomPageKind(identity), rom.file).toBe(kind);
      if (!kind) continue;
      expect(KNOWN_ROM_PAGES[identity.crc32].file, rom.file).toBe(`commodore/${rom.file}`);
      expect(KNOWN_ROM_PAGES[identity.crc32].page, rom.file).toBeUndefined();
      expect(romKindOrigin(kind), rom.file).toBe(origin);
      expect(romKindCpu(kind), rom.file).toBe("m6502");
    }
  });

  it("leaves the other kinds on the Z80", () => {
    expect(romKindCpu("sp48-basic")).toBe("z80");
    expect(romKindCpu("next-os0")).toBe("z80n");
    expect(romKindCpu(undefined)).toBe("z80");
  });

  it("decodes a KERNAL as 6502 at $E000: the reset vector's routine starts an instruction", async () => {
    const bytes = romBytes(CBM_ROMS["c64-kernal-901227-03"].file);
    // --- The 6502 fetches its reset address from $FFFC-$FFFD, the KERNAL's offsets $1FFC-$1FFD
    const reset = bytes[0x1ffc] | (bytes[0x1ffd] << 8);
    expect(reset).toBeGreaterThanOrEqual(0xe000);
    const decoded = await romDecoderFor("c64-kernal")(bytes, 0, 0x1ff9);
    expect(decoded.some((i) => i.offset === reset - 0xe000)).toBe(true);
    // --- The decode is contiguous: every byte belongs to exactly one row (the last may run past the end)
    let next = 0;
    for (const item of decoded) {
      expect(item.offset).toBe(next);
      next = item.offset + item.length;
    }
    expect(next).toBeGreaterThanOrEqual(0x1ffa);
    // --- Every target the decoder reports is an offset of this page
    const targets = decoded.filter((i) => i.target !== undefined).map((i) => i.target!);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) expect(target >= 0 && target < 0x2000).toBe(true);
  });

  it("lists an undocumented opcode as one data byte, never as code", async () => {
    // --- $02 is a JAM on the NMOS 6502; $A9 $00 is LDA #$00
    const decoded = await romDecoderFor("c64-basic")(new Uint8Array([0x02, 0xa9, 0x00]), 0, 2);
    expect(decoded.map((i) => [i.offset, i.length])).toEqual([
      [0, 1],
      [1, 2]
    ]);
  });
});

describe("the Commodore sidecar paths", () => {
  const sidecar = "commodore/c64-kernal-901227-03.rom.dis";

  it("are shipped sidecar shapes, with working copies in a commodore folder", () => {
    expect(isShippedSidecarShape(sidecar)).toBe(true);
    expect(isShippedSidecarShape("other/c64-kernal-901227-03.rom.dis")).toBe(false);
    expect(workingCopyRelativePath(sidecar)).toBe("RomAnnotations/commodore/c64-kernal-901227-03.rom.dis");
    expect(shippedSidecarOfWorkingCopy("commodore/c64-kernal-901227-03.rom.dis")).toBe(sidecar);
  });

  it("are recognised in the shipped and the working-copy folders", () => {
    expect(managedSidecarOf(`roms/${sidecar}`)).toEqual({ sidecar, location: "shipped" });
    expect(managedSidecarOf(`/home/me/Klive/RomAnnotations/${sidecar}`)).toEqual({ sidecar, location: "working" });
  });
});
