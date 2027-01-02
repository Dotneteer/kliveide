import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { KNOWN_ROM_PAGES, romCrc32 } from "@common/roms/romIdentity";
import { NEXT_ROM_SETS, nextRomAnnotationFile, nextRomOfPath, nextRomPath } from "@common/zxnext/romSets";
import { readPublicFile } from "../harness/zxnext/core/roms";

/*
 * The ZX Spectrum Next's ROM sets (`dev/ai/zxnext-models.md` D9.3): every set in the
 * manifest against the ROMs of its distribution image (`npm run next-distro:fetch`), and the ROM identity
 * table generated from it.
 */

const ROMS = join(__dirname, "../../src/public/roms");
const sets = Object.values(NEXT_ROM_SETS);

describe("the Next ROM sets", () => {
  it("are there", () => {
    expect(sets.map((set) => set.id)).toContain("nextzxos-2.08");
  });

  it("are told from other files by their path in the public folder", () => {
    for (const set of sets) {
      for (const file of Object.keys(set.files)) {
        expect(nextRomOfPath(nextRomPath(set.id, file))).toEqual({ setId: set.id, file });
        expect(nextRomOfPath(nextRomPath(set.id, file).replaceAll("/", "\\"))).toEqual({ setId: set.id, file });
        // --- The sidecar beside it is a file
        expect(nextRomOfPath(`${nextRomPath(set.id, file)}.dis`)).toBeUndefined();
      }
      for (const file of Object.keys(set.fpgaRoms)) expect(nextRomOfPath(nextRomPath(set.id, file))).toBeUndefined();
    }
    for (const path of ["roms/sp48.rom", "roms/zxnext/constructor/enNextZX.rom", "../roms/zxnext/nextzxos-2.08/enNextZX.rom", ""]) {
      expect(nextRomOfPath(path)).toBeUndefined();
    }
  });

  describe.each(sets.flatMap((set) => Object.entries(set.fpgaRoms).map(([file, info]) => ({ set, file, info }))))(
    "$set.id/$file (from core $info.core)",
    ({ set, file, info }) => {
      it("is committed with the manifest's size and sha256", () => {
        const path = join(ROMS, nextRomAnnotationFile(set.id, file));
        expect(existsSync(path)).toBe(true);
        const bytes = readFileSync(path);
        expect(bytes.length).toBe(info.size);
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);
      });

      it("has the manifest's page CRC, known as the Next's boot ROM", () => {
        const bytes = new Uint8Array(readFileSync(join(ROMS, nextRomAnnotationFile(set.id, file))));
        expect([romCrc32(bytes)]).toEqual(info.pages);
        expect(KNOWN_ROM_PAGES[info.pages[0]]).toEqual({ file: nextRomAnnotationFile(set.id, file), kind: "next-boot" });
      });
    }
  );

  describe.each(sets.flatMap((set) => Object.entries(set.files).map(([file, info]) => ({ set, file, info }))))(
    "$set.id/$file",
    ({ set, file, info }) => {
      const read = () => readPublicFile(`roms/${nextRomAnnotationFile(set.id, file)}`);

      it("has the manifest's size and sha256", () => {
        const bytes = read();
        expect(bytes.length).toBe(info.size);
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);
      });

      it("has the manifest's page CRCs", () => {
        const bytes = read();
        const crcs: string[] = [];
        for (let start = 0; start < bytes.length; start += 0x4000) {
          crcs.push(romCrc32(bytes.subarray(start, Math.min(bytes.length, start + 0x4000))));
        }
        expect(crcs).toEqual(info.pages);
      });

      it("has every page in KNOWN_ROM_PAGES, named by a set's path to a file with those bytes", () => {
        info.pages.forEach((crc, page) => {
          const known = KNOWN_ROM_PAGES[crc];
          expect(known, `${file} page ${page}`).toBeDefined();
          // --- A page listed once for several files (enNextLG's pages but 2 are enNextZX's) names one of them
          expect(known.file).toMatch(/^zxnext\/[^/]+\/[^/]+\.rom$/);
          const bytes = readPublicFile(`roms/${known.file}`);
          const at = known.page ?? 0;
          expect(romCrc32(bytes.subarray(at * 0x4000, Math.min(bytes.length, (at + 1) * 0x4000)))).toBe(crc);
        });
      });
    }
  );

  describe.each(sets)("$id's SD card base image", (set) => {
    it("has its raw and gzipped sizes and hashes", () => {
      const card = set.sdBaseImage;
      expect(card.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(card.gzSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(card.size).toBeGreaterThan(0);
      expect(card.size % 512).toBe(0);
      expect(card.gzSize).toBeGreaterThan(0);
      expect(card.gzSize).toBeLessThan(card.size);
    });
  });

  it("names its own files for the pages only it has", () => {
    for (const set of sets) {
      const elsewhere = new Set(
        sets.filter((other) => other !== set).flatMap((other) => Object.values(other.files).flatMap((f) => f.pages))
      );
      for (const [file, info] of Object.entries(set.files)) {
        info.pages.forEach((crc) => {
          if (elsewhere.has(crc)) return;
          expect(KNOWN_ROM_PAGES[crc].file.startsWith(`zxnext/${set.id}/`), `${set.id}/${file}`).toBe(true);
        });
      }
    }
  });

  it("has every page described by a shipped sidecar of its own set (D8)", () => {
    const index = JSON.parse(readFileSync(join(ROMS, "rom-annotations.index.json"), "utf8"));
    for (const set of sets) {
      for (const [file, info] of Object.entries(set.files)) {
        info.pages.forEach((crc, page) => {
          const entry = index[crc];
          expect(entry, `${set.id}/${file} page ${page}`).toBeDefined();
          // --- A page shared with another file of the set (enNextLG's but 2) is that file's
          expect(entry.sidecar.startsWith(`zxnext/${set.id}/`), `${set.id}/${file} page ${page}`).toBe(true);
          expect(existsSync(join(ROMS, entry.sidecar))).toBe(true);
        });
      }
    }
  });

  it("keeps the nextzxos-2.08 pages' kinds", () => {
    const file = (name: string) => nextRomAnnotationFile("nextzxos-2.08", name);
    expect(KNOWN_ROM_PAGES["95ba84d4"]).toEqual({ file: file("enNextZX.rom"), kind: "next-os0", page: 0 });
    expect(KNOWN_ROM_PAGES["74dbb504"]).toEqual({ file: file("enNextZX.rom"), kind: "next-os1", page: 1 });
    expect(KNOWN_ROM_PAGES["cafb1e32"]).toEqual({ file: file("enNextZX.rom"), kind: "next-os2", page: 2 });
    expect(KNOWN_ROM_PAGES["92d23960"]).toEqual({ file: file("enNextZX.rom"), kind: "next-basic", page: 3 });
    expect(KNOWN_ROM_PAGES["43fc1f2f"]).toEqual({ file: file("enNextLG.rom"), kind: "next-os2", page: 2 });
    expect(KNOWN_ROM_PAGES["574ec214"]).toEqual({ file: file("enAltZX.rom"), kind: "next-alt0", page: 0 });
    expect(KNOWN_ROM_PAGES["74bc5674"]).toEqual({ file: file("enAltZX.rom"), kind: "next-alt1", page: 1 });
    expect(KNOWN_ROM_PAGES["5a443736"]).toEqual({ file: file("enNxtmmc.rom"), kind: "next-divmmc" });
    expect(KNOWN_ROM_PAGES["36db4453"]).toEqual({ file: file("enNextMf.rom"), kind: "next-multiface" });
  });
});
