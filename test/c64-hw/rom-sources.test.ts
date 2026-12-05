import { describe, expect, it } from "vitest";
import { KNOWN_ROM_PAGES, type RomSource } from "@common/roms/romIdentity";
import { C64_PARTITION_BASIC, C64_PARTITION_KERNAL } from "@common/commodore/c64Partitions";
import { c64BankSpace } from "@common/annotations/bankSpace";
import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The C64's ROMs as the ROM annotations find them (`dev/plans/commodore/ROM_ANNOTATIONS.md` §3.4): BASIC and
 * the KERNAL, each an 8K page known by its bytes and named by its file, and an address named by the chip only
 * while the PLA maps it there.
 */
describe("the C64's ROM sources", () => {
  it("names BASIC and the KERNAL by file", async () => {
    const machine = await createC64Machine();
    const sources = (machine as unknown as { getRomSources(): Record<number, RomSource> }).getRomSources();
    for (const [partition, file] of [
      [C64_PARTITION_BASIC, "c64-basic-901226-01.rom"],
      [C64_PARTITION_KERNAL, "c64-kernal-901227-03.rom"]
    ] as const) {
      expect(sources[partition], file).toMatchObject({ size: 0x2000, page: 0 });
      expect(sources[partition].path, file).toMatch(new RegExp(`${file.replace(/\./g, "\\.")}$`));
      expect(KNOWN_ROM_PAGES[sources[partition].crc32]?.file, file).toBe(`commodore/${file}`);
    }
    expect(Object.keys(sources).map(Number).sort()).toEqual([C64_PARTITION_BASIC, C64_PARTITION_KERNAL]);
  });

  // --- The banking itself (every processor-port value) is pinned by memory.test.ts on the same read map
  it("names an address by the ROM the PLA maps there, and nothing else", async () => {
    const machine = await createC64Machine();
    await bootMachineToBasic(machine);
    const slots = () => Array.from({ length: 8 }, (_, slot) => machine.getPartition(slot * 0x2000));
    expect(slots()).toEqual([undefined, undefined, undefined, undefined, undefined, C64_PARTITION_BASIC, undefined, C64_PARTITION_KERNAL]);
    expect(c64BankSpace.siteAt(0xa123, slots())).toEqual({ kind: "rom", partition: C64_PARTITION_BASIC, offset: 0x123 });
    expect(c64BankSpace.siteAt(0xfffc, slots())).toEqual({ kind: "rom", partition: C64_PARTITION_KERNAL, offset: 0x1ffc });
    expect(c64BankSpace.siteAt(0x0801, slots())).toBeUndefined();
    expect(c64BankSpace.siteAt(0xd000, slots())).toBeUndefined();
  });
});
