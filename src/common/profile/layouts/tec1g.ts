import type { ProfileLayout } from "./profileLayout";

/*
 * The TEC-1G (`tec1g.c`'s profile macros): a byte's profile offset is its place in the core's store - the ROM chip at
 * 00000h-0FFFFh, the RAM at 10000h-17FFFh, U9 at 18000h-1FFFFh - so the shadowed ROM at 0000h and the same byte at
 * C000h are one byte. The partitions are `tec1gPartitions.ts`'s: the chip's quarters R0-R3 (-1..-4), the RAM's banks 0
 * and 1, U9's halves 2 and 3.
 */
export const tec1gProfileLayout: ProfileLayout = {
  id: "tec1g",
  flagBytes: 0x20000,
  partitionSize: 0x4000,
  regions: [
    { partition: -1, start: 0x00000, rom: true },
    { partition: -2, start: 0x04000, rom: true },
    { partition: -3, start: 0x08000, rom: true },
    { partition: -4, start: 0x0c000, rom: true },
    { partition: 0, start: 0x10000 },
    { partition: 1, start: 0x14000 },
    { partition: 2, start: 0x18000 },
    { partition: 3, start: 0x1c000 }
  ]
};
