import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parseAnnotations, isValidLabelName } from "@renderer/appIde/annotations/programAnnotations";
import { romDecoderFor } from "@renderer/appIde/annotations/romDecoder";
import {
  formatRomSidecar,
  measureRomLevel,
  missingProvenance,
  strayProvenance
} from "@common/roms/romAnnotationTools";
import { knownRomPageKind, romKindOrigin, romPageIdentity } from "@common/roms/romIdentity";
import { tec1gMon3Path } from "../harness/tec1g/roms";

/*
 * The TEC-1G's monitor annotations (`dev/ai/rom-annotations/tec1g-authoring-guide.md`). DIAGs is shipped and
 * checked with every other sidecar by `shippedRomSidecars.test.ts`; this file pins what is particular to the 1G.
 * MON3 is the user's file: its sidecar waits in `dev/ai/rom-annotations/staged/` (the tooling reads a sidecar's ROM
 * beside it), and the checks that need the image are skipped when `.local/tec1g/mon3.rom` is absent, as in CI.
 */

const ROOT = join(__dirname, "../..");
const DIAGS = new Uint8Array(readFileSync(join(ROOT, "src/public/roms/tec1g-diags.rom")));
const DIAGS_SIDECAR = JSON.parse(readFileSync(join(ROOT, "src/public/roms/tec1g-diags.rom.dis"), "utf8"));
const MON3_SIDECAR_TEXT = readFileSync(join(ROOT, "dev/ai/rom-annotations/staged/tec1g-mon3.rom.dis"), "utf8");
const MON3_SIDECAR = JSON.parse(MON3_SIDECAR_TEXT);
const mon3Path = tec1gMon3Path();

const labelAt = (sidecar: any, offset: number) =>
  (sidecar.banks["0"].localLabels as { name: string; value: number }[]).find((l) => l.value === offset)?.name;

describe("the TEC-1G's DIAGs", () => {
  it("is known by its CRC as a TEC-1G monitor page, listed at $C000", () => {
    const kind = knownRomPageKind(romPageIdentity(DIAGS));
    expect(kind).toBe("tec1g-monitor");
    expect(romKindOrigin(kind)).toBe(0xc000);
  });

  it("labels the reset, the restart it uses, the NMI and the program's start", () => {
    expect(labelAt(DIAGS_SIDECAR, 0x0000)).toBe("RESET");
    expect(labelAt(DIAGS_SIDECAR, 0x0038)).toBe("INT_RETURN");
    expect(labelAt(DIAGS_SIDECAR, 0x0066)).toBe("NMI_RETURN");
    expect(labelAt(DIAGS_SIDECAR, 0x0100)).toBe("START");
  });

  it("labels the handler of every item in the main menu's table at $DF91", () => {
    for (let item = 0; item < 26; item++) {
      const entry = 0x1f91 + item * 4;
      const handler = DIAGS[entry + 2] | (DIAGS[entry + 3] << 8);
      expect(labelAt(DIAGS_SIDECAR, handler - 0xc000), `item ${item}`).toBeDefined();
    }
  });
});

describe("the TEC-1G's MON3 sidecar (staged)", () => {
  it("names MON3 v1.6 by its CRC", () => {
    expect(MON3_SIDECAR.pages["0"].crc32).toBe("e9f33245");
    expect(MON3_SIDECAR.source.fileName).toBe("tec1g-mon3.rom");
  });

  it("validates as a ROM sidecar in the canonical format, every entry observed", () => {
    const parsed = parseAnnotations(MON3_SIDECAR_TEXT);
    expect(parsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(parsed.annotations?.machine).toBe("rom");
    expect(MON3_SIDECAR_TEXT).toBe(formatRomSidecar(MON3_SIDECAR));
    expect(missingProvenance(MON3_SIDECAR)).toEqual([]);
    expect(strayProvenance(MON3_SIDECAR)).toEqual([]);
    expect(new Set(Object.values(MON3_SIDECAR.provenance))).toEqual(new Set(["observed"]));
    const names = MON3_SIDECAR.banks["0"].localLabels.map((label: { name: string }) => label.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(isValidLabelName(name), name).toBe(true);
  });

  describe.skipIf(!mon3Path)("on the user's MON3 image", () => {
    const mon3 = () => new Uint8Array(readFileSync(mon3Path!));

    it("matches the image's CRC", () => {
      expect(romPageIdentity(mon3()).crc32).toBe(MON3_SIDECAR.pages["0"].crc32);
    });

    it("puts each label on an instruction start inside a code region", async () => {
      const bytes = mon3();
      const report = await measureRomLevel(MON3_SIDECAR.banks["0"], bytes, romDecoderFor("tec1g-monitor"));
      expect(report.misplacedLabels).toEqual([]);
      expect(report.level).toBeGreaterThanOrEqual(MON3_SIDECAR.level ?? 0);
    });

    it("labels RST 10h's dispatch and all 63 entries of its table at $D300", () => {
      const bytes = mon3();
      // --- RST 10h is JP $0070; the dispatch checks C against 3Fh and indexes the table at $D300
      expect([...bytes.subarray(0x10, 0x13)]).toEqual([0xc3, 0x70, 0x00]);
      expect([...bytes.subarray(0x72, 0x74)]).toEqual([0xfe, 0x3f]);
      expect([...bytes.subarray(0x7c, 0x7f)]).toEqual([0x21, 0x00, 0xd3]);
      expect(labelAt(MON3_SIDECAR, 0x0070)).toBe("API_DISPATCH");
      for (let call = 0; call < 0x3f; call++) {
        const target = bytes[0x1300 + call * 2] | (bytes[0x1301 + call * 2] << 8);
        expect(labelAt(MON3_SIDECAR, target - 0xc000), `call ${call.toString(16)}`).toBeDefined();
      }
    });
  });
});
