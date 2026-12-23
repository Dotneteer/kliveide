import type { ProfileLayout } from "./profileLayout";

/*
 * The Z80-MBC2 (`mbc2.c`'s profile macros): a byte's profile offset is its place in the core's store, the four physical
 * 32K banks in order. The partitions are `mbc2Partitions.ts`'s: OS banks 0-2 and the common bank (3).
 */
export const mbc2ProfileLayout: ProfileLayout = {
  id: "mbc2",
  flagBytes: 0x20000,
  partitionSize: 0x8000,
  regions: [
    { partition: 0, start: 0x00000 },
    { partition: 3, start: 0x08000 },
    { partition: 1, start: 0x10000 },
    { partition: 2, start: 0x18000 }
  ]
};
