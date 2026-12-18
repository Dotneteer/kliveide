import type { ProfileLayout } from "./profileLayout";

/*
 * The TEC-1 (`tec1.c`'s profile macros): a byte's profile offset is its address, with the first TEC-1's and the
 * TEC-1B's 16K mirror folded, so 0000h-3FFFh is all there is. The layout is one for every model, so "ROM" is the
 * 2K every model's monitor starts with (0000h-07FFh); the TEC-1F's 0800h-1FFFh and a utilities ROM at 3800h count
 * as RAM here (Klive's choice: the layout cannot see the model).
 */
export const tec1ProfileLayout: ProfileLayout = {
  id: "tec1",
  flagBytes: 0x10000,
  partitionSize: 0x0800,
  regions: [],
  fixedAddress: (address) => {
    const a = address & 0xffff;
    return a < 0x4000 ? a : undefined;
  },
  fixedRom: (offset) => offset < 0x0800
};
