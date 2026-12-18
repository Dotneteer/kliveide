import { describe, expect, it } from "vitest";

import { knownRomPageKind, type RomSource } from "@common/roms/romIdentity";
import { createScSession } from "../harness/southernCross";

/*
 * Where the Southern Cross's ROM came from (`getRomSources`), on the real core: the monitor is one 8K page
 * at -1, its own file, which the IDE knows by its CRC.
 */

const sourcesOf = (machine: unknown) =>
  (machine as { getRomSources(withBytes?: boolean): Record<number, RomSource> }).getRomSources();

describe("getRomSources on the Southern Cross", () => {
  it("reports the monitor at -1", async () => {
    const s = await createScSession();
    const sources = sourcesOf(s.machine);
    expect(Object.keys(sources).map(Number)).toEqual([-1]);
    expect(sources[-1]).toEqual({ crc32: "0b193aba", size: 0x2000, path: "roms/sc-scm18.rom", page: 0 });
    expect(knownRomPageKind(sources[-1])).toBe("sc-monitor");
  });
});
