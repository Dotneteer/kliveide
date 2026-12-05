import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import type { AssembledText } from "@common/messaging/MainApi";
import { CBM_ROMS, type CbmRomId } from "@common/commodore/cbmRoms";
import { knownRomPageKind, romKindOrigin, romPageIdentity } from "@common/roms/romIdentity";
import { needsAbsoluteOverride } from "@main/m6502-compiler/m6502-opcodes";
import { parseAnnotations, type ProgramAnnotations } from "@renderer/appIde/annotations/programAnnotations";
import { romDecoderFor } from "@renderer/appIde/annotations/romDecoder";
import {
  buildRomSourceExport,
  compareRomAssembly,
  romExportBase,
  type RomExportPage
} from "@renderer/appIde/annotations/romSourceExport";

/*
 * "Export as source" for the Commodore ROMs (`dev/plans/commodore/ROM_ANNOTATIONS.md` §3.3): a sidecar
 * exported as Klive 6502 source, listed at the address the ROM runs at, must assemble to the ROM image
 * byte for byte. An empty sidecar lists every byte as code, so this proves the 6502 encoding rules
 * (the `a:` override, undocumented opcodes as `.defb`) on 32K of real code and data.
 */

const ROMS = join(__dirname, "../../src/public/roms/commodore");

async function assemble(source: string): Promise<AssembledText> {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  return {
    errors: output.errors.map((e) => ({ line: e.line, message: e.message, isWarning: e.isWarning })),
    segments: output.segments.map((s) => ({ startAddress: s.startAddress, emittedCode: [...s.emittedCode] }))
  };
}

function romPage(id: CbmRomId): RomExportPage {
  const bytes = new Uint8Array(readFileSync(join(ROMS, CBM_ROMS[id].file)));
  const identity = romPageIdentity(bytes);
  return { page: 0, bytes, kind: knownRomPageKind(identity), crc32: identity.crc32 };
}

function sidecar(size: number, labels: { name: string; value: number }[] = []): ProgramAnnotations {
  return parseAnnotations(
    JSON.stringify({
      schemaVersion: 3,
      machine: "rom",
      banks: { "0": { offsetIndex: 0, regions: [{ start: 0, end: size - 1, type: "disassemble" }], localLabels: labels } }
    })
  ).annotations!;
}

describe("Commodore ROM source export", () => {
  for (const id of ["c64-basic-901226-01", "c64-kernal-901227-03", "1541-dos-325302-01-901229-05"] as const) {
    it(`${CBM_ROMS[id].file} reassembles from an empty sidecar, byte for byte`, async () => {
      const page = romPage(id);
      const exported = await buildRomSourceExport(sidecar(page.bytes.length), [page], { header: ["test"] });
      const origin = romKindOrigin(page.kind);
      expect(romExportBase(page.kind)).toBe(origin);
      expect(exported.text).toContain(`.org $${origin.toString(16).toUpperCase()}`);
      const verdict = compareRomAssembly(exported.pages, await assemble(exported.text));
      expect(verdict).toEqual({ kind: "identical", bytes: page.bytes.length });
    }, 60_000);
  }

  // --- The other KERNALs' sidecars inherit 901227-03's; their own regions and labels must export too
  for (const id of [
    "c64-basic-901226-01",
    "c64-kernal-901227-03",
    "c64-kernal-901227-01",
    "c64-kernal-901227-02",
    "sx64-kernal-251104-04",
    "c64gs-kernal-390852-01",
    "1541-dos-325302-01-901229-05"
  ] as const) {
    it(`the shipped ${CBM_ROMS[id].file}.dis exports as source that reassembles to the ROM`, async () => {
      const page = romPage(id);
      const shipped = parseAnnotations(readFileSync(join(ROMS, `${CBM_ROMS[id].file}.dis`), "utf8")).annotations!;
      const exported = await buildRomSourceExport(shipped, [page], { header: ["test"] });
      const verdict = compareRomAssembly(exported.pages, await assemble(exported.text));
      expect(verdict).toEqual({ kind: "identical", bytes: page.bytes.length });
    }, 60_000);
  }

  it("writes labels at the run address, so absolute jumps to them reassemble", async () => {
    const page = romPage("c64-kernal-901227-03");
    // --- Label every in-page target the decoder finds
    const decoded = await romDecoderFor(page.kind)(page.bytes, 0, page.bytes.length - 1);
    const targets = [...new Set(decoded.filter((i) => i.target !== undefined).map((i) => i.target!))];
    const starts = new Set(decoded.map((i) => i.offset));
    const labels = targets.filter((t) => starts.has(t)).map((value) => ({ name: `T${value.toString(16)}`, value }));
    expect(labels.length).toBeGreaterThan(10);
    const exported = await buildRomSourceExport(sidecar(page.bytes.length, labels), [page]);
    expect(exported.text).toMatch(new RegExp(`^${labels[0].name}:`, "m"));
    expect(exported.text).toMatch(new RegExp(`\\b(jmp|jsr|b[a-z]{2}) ${labels[0].name}\\b`, "i"));
    const verdict = compareRomAssembly(exported.pages, await assemble(exported.text));
    expect(verdict).toEqual({ kind: "identical", bytes: page.bytes.length });
  }, 60_000);

  it("knows which absolute encodings need the a: override", () => {
    expect(needsAbsoluteOverride([0xad, 0x12, 0x00])).toBe(true); // lda $0012
    expect(needsAbsoluteOverride([0xb9, 0x12, 0x00])).toBe(false); // lda $0012,y: no zero page,y form
    expect(needsAbsoluteOverride([0xbe, 0x12, 0x00])).toBe(true); // ldx $0012,y
    expect(needsAbsoluteOverride([0x4c, 0x12, 0x00])).toBe(false); // jmp $0012
    expect(needsAbsoluteOverride([0xad, 0x12, 0x01])).toBe(false); // lda $0112
  });
});
