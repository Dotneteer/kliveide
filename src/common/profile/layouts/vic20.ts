import {
  VIC20_PARTITION_BASIC,
  VIC20_PARTITION_CHAR,
  VIC20_PARTITION_COLOR,
  VIC20_PARTITION_KERNAL,
  VIC20_PARTITION_RAM
} from "@common/commodore/vic20Partitions";
import type { ProfileLayout } from "./profileLayout";

/*
 * The VIC-20 (`vic20.c`'s profile macros, VIC20.md step 9j): the profile offset is the CPU address, as no two memories
 * share one. The RAM partition is the whole 64K by address, so it comes last: an offset is named after the ROM
 * or the colour RAM that is there. A cartridge's bytes are named by their address, as the RAM a block could hold.
 */
export const vic20ProfileLayout: ProfileLayout = {
  id: "vic20",
  flagBytes: 0x10000,
  partitionSize: 0x10000,
  regions: [
    { partition: VIC20_PARTITION_CHAR, start: 0x8000, size: 0x1000, rom: true },
    { partition: VIC20_PARTITION_COLOR, start: 0x9400, size: 0x400 },
    { partition: VIC20_PARTITION_BASIC, start: 0xc000, size: 0x2000, rom: true },
    { partition: VIC20_PARTITION_KERNAL, start: 0xe000, size: 0x2000, rom: true },
    { partition: VIC20_PARTITION_RAM, start: 0x0000 }
  ],
  fixedAddress: (address) => address & 0xffff,
  fixedRom: () => false
};
