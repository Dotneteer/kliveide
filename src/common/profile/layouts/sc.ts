import type { ProfileLayout } from "./profileLayout";

/*
 * The Southern Cross (`sc.c`'s profile macros): a byte's profile offset is its address. The monitor ROM
 * (0000h-1FFFh) and the RAM (2000h-3FFFh) are backed; 4000h-FFFFh has no memory. Nothing is paged.
 */
export const scProfileLayout: ProfileLayout = {
  id: "scross",
  flagBytes: 0x10000,
  partitionSize: 0x2000,
  regions: [],
  fixedAddress: (address) => {
    const a = address & 0xffff;
    return a < 0x4000 ? a : undefined;
  },
  fixedRom: (offset) => offset < 0x2000
};
