import { describe, expect, it } from "vitest";

import { C64_KERNAL_JUMP_TABLE } from "@common/commodore/kernalJumpTable";
import { C64_PARTITION_KERNAL } from "@common/commodore/c64Partitions";

import { createC64Machine } from "../harness/c64/machine";

/*
 * The KERNAL's jump table names (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h) against the bundled KERNAL:
 * every named address is a JMP (absolute, or indirect through a RAM vector such as CHROUT's $0326), three bytes
 * apart, from CINT at $FF81 to IOBASE at $FFF3.
 */
describe("C64 KERNAL jump table", () => {
  it("names a JMP at every entry", async () => {
    const kernal = (await createC64Machine()).getMemoryPartition(C64_PARTITION_KERNAL);
    for (const [i, entry] of C64_KERNAL_JUMP_TABLE.entries()) {
      expect(entry.address).toBe(0xff81 + 3 * i);
      expect([0x4c, 0x6c], entry.name).toContain(kernal[entry.address - 0xe000]);
    }
    // --- CHROUT jumps through its RAM vector
    const chrout = C64_KERNAL_JUMP_TABLE.find((e) => e.name === "CHROUT")!.address - 0xe000;
    expect([...kernal.subarray(chrout, chrout + 3)]).toEqual([0x6c, 0x26, 0x03]);
  });
});
