import { describe, expect, it } from "vitest";
import { KNOWN_ROM_PAGES, type RomSource } from "@common/roms/romIdentity";
import { C64_PARTITION_BASIC, C64_PARTITION_KERNAL } from "@common/commodore/c64Partitions";
import { DRIVE1541_DOS_PARTITION } from "@common/commodore/drive8Space";
import { createC64Machine } from "../harness/c64/machine";

/*
 * Drive 8's DOS ROM as the ROM annotations find it (`dev/plans/commodore/ROM_ANNOTATIONS.md` Phase 5): reported
 * only for the `drive8` address space, as one 16K page named by its file, and never among the computer's ROMs.
 */
type WithSources = { getRomSources(withBytes?: boolean, addressSpace?: string): Record<number, RomSource> };

describe("drive 8's ROM source", () => {
  it("names the DOS by file for the drive8 address space", async () => {
    const machine = (await createC64Machine()) as unknown as WithSources;
    const sources = machine.getRomSources(true, "drive8");
    expect(Object.keys(sources).map(Number)).toEqual([DRIVE1541_DOS_PARTITION]);
    const dos = sources[DRIVE1541_DOS_PARTITION];
    expect(dos).toMatchObject({ size: 0x4000, page: 0 });
    expect(dos.path).toMatch(/1541-dos-325302-01-901229-05\.rom$/);
    expect(KNOWN_ROM_PAGES[dos.crc32]?.file).toBe("commodore/1541-dos-325302-01-901229-05.rom");
    expect(dos.bytes?.length).toBe(0x4000);
  });

  it("leaves the computer's ROM sources as they were", async () => {
    const machine = (await createC64Machine()) as unknown as WithSources;
    expect(Object.keys(machine.getRomSources()).map(Number).sort()).toEqual([C64_PARTITION_BASIC, C64_PARTITION_KERNAL]);
    expect(Object.keys(machine.getRomSources(false, "cpu")).map(Number).sort()).toEqual([C64_PARTITION_BASIC, C64_PARTITION_KERNAL]);
    expect(machine.getRomSources(false, "drive9")).toEqual({});
  });
});
