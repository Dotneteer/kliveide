import { describe, expect, it } from "vitest";

import { knownRomPageKind, type RomSource } from "@common/roms/romIdentity";
import { createTec1Session } from "../harness/tec1";

/*
 * Where the TEC-1's monitor came from (`getRomSources`), on the real core: one page at -1 that the IDE knows by its
 * CRC, on every model (the TEC-1D's 2732 shows its MON SELECT half, the MON-1B image).
 */

const sourcesOf = (machine: unknown) =>
  (machine as { getRomSources(withBytes?: boolean): Record<number, RomSource> }).getRomSources();

describe("getRomSources on the TEC-1", () => {
  for (const [model, crc32, size] of [
    ["tec1", "5d379e6c", 0x800],
    ["tec1b", "6088811d", 0x800],
    ["tec1d", "6088811d", 0x800],
    ["tec1f", "b6d7c191", 0x2000]
  ] as const) {
    it(`reports ${model}'s monitor at -1, known by its CRC`, async () => {
      const s = await createTec1Session({ model });
      const sources = sourcesOf(s.machine);
      expect(Object.keys(sources).map(Number)).toEqual([-1]);
      expect(sources[-1]).toMatchObject({ crc32, size, page: 0 });
      expect(knownRomPageKind(sources[-1])).toBe("tec1-monitor");
    });
  }
});
