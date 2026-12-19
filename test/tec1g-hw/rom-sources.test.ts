import { describe, expect, it } from "vitest";

import { createTec1gSession, tec1gMon3Path } from "../harness/tec1g";

/*
 * The ROM annotations find a page by its CRC (`WasmMachineBase.getRomSources`): the 1G reports each 16K quarter of the
 * ROM chip as a partition (-1 to -4), so DIAGs' shipped sidecar (`tec1g-diags.rom.dis`, CRC 89f20df0) applies wherever
 * DIAGs sits in the chip.
 */
const DIAGS_CRC = "89f20df0";

describe("TEC-1G ROM sources", () => {
  it("names DIAGs alone as a ROM quarter", async () => {
    const s = await createTec1gSession({ rom: "diags", mon3: false });
    const crcs = Object.values(s.machine.getRomSources()).map((r) => r.crc32);
    expect(crcs).toContain(DIAGS_CRC);
  });

  it.skipIf(!tec1gMon3Path())("names DIAGs in the upper half of the 32K MON3 + DIAGs chip", async () => {
    const s = await createTec1gSession();
    const sources = s.machine.getRomSources();
    expect(Object.values(sources).map((r) => r.crc32)).toContain(DIAGS_CRC);
  });
});
