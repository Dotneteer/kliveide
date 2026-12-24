import type { ProfileLayout, ProfileRegion } from "./profileLayout";
import {
  RC2014_ZED_PAGES,
  RC2014_LOWER_RAM_PARTITION,
  RC2014_RAM_PARTITION,
  RC2014_ROM_BANKS,
  rc2014PartitionRange,
  rc2014RomPartition,
  rc2014ZedRamPartition,
  rc2014ZedRomPartition
} from "@emu/machines/rc2014/rc2014Partitions";

/*
 * The RC2014 (`rc2014.c`'s profile macros): a byte's profile offset is its place in the core's store, the ROM chip's 8K
 * banks and then the RAM. The partitions are `rc2014Partitions.ts`'s. The Zed names the same bytes by its 16K pages, so it
 * has a layout of its own (`RC2014_ZED_PROFILE`), which the machine names by its `profileMachineId`.
 */
export const RC2014_ZED_PROFILE = "rc2014zed";

const zedPages = Array.from({ length: RC2014_ZED_PAGES }, (_, page) => page);
const zedRegions: ProfileRegion[] = [
  ...zedPages.map((page) => ({ partition: rc2014ZedRomPartition(page), rom: true })),
  ...zedPages.map((page) => ({ partition: rc2014ZedRamPartition(page) }))
].map((region) => ({ ...region, ...rc2014PartitionRange(region.partition)! }));

export const rc2014ZedProfileLayout: ProfileLayout = {
  id: RC2014_ZED_PROFILE,
  flagBytes: 0x100000,
  partitionSize: 0x4000,
  regions: zedRegions
};

export const rc2014ProfileLayout: ProfileLayout = {
  id: "rc2014",
  flagBytes: 0x100000,
  partitionSize: 0x2000,
  regions: [
    ...Array.from({ length: RC2014_ROM_BANKS }, (_, bank) => rc2014RomPartition(bank)).map((partition) => ({
      partition,
      start: rc2014PartitionRange(partition)!.start,
      rom: true
    })),
    ...[RC2014_RAM_PARTITION, RC2014_LOWER_RAM_PARTITION].map((partition) => ({ partition, ...rc2014PartitionRange(partition)! }))
  ]
};
