import type { ProfileLayout } from "./profileLayout";

/*
 * The TEC-1G (`tec1g.c`'s profile macros): a byte's profile offset is its place in the core's store - the ROM chip at
 * 00000h-0FFFFh, the RAM at 10000h-17FFFh, U9 at 18000h-1FFFFh - so the shadowed ROM at 0000h and the same byte at
 * C000h are one byte. Partitions are 16K: the chip's quarters 0-3, the RAM's two banks 4-5, U9's halves 6-7.
 */
export const tec1gProfileLayout: ProfileLayout = {
  id: "tec1g",
  flagBytes: 0x20000,
  partitionSize: 0x4000,
  regions: [],
  fixedAddress: (address) => {
    const a = address & 0xffff;
    return a >= 0x0800 && a < 0x8000 ? 0x10000 + a : undefined;
  },
  fixedRom: (offset) => offset < 0x10000
};
