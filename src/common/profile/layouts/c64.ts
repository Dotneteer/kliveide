import {
  C64_PARTITION_BASIC,
  C64_PARTITION_CHAR,
  C64_PARTITION_COLOR,
  C64_PARTITION_KERNAL,
  C64_PARTITION_RAM
} from "@common/commodore/c64Partitions";
import type { ProfileLayout } from "./profileLayout";

/*
 * The Commodore 64 (`c64.c`'s profile macros, COMMODORE_PLAN.md Phase 7f): RAM from 00000h, BASIC from 10000h,
 * the KERNAL from 12000h, the character ROM from 14000h and the colour RAM from 15000h. The I/O chips'
 * registers are not counted. A source line names no partition: its address is the RAM's.
 */
export const c64ProfileLayout: ProfileLayout = {
  id: "c64",
  flagBytes: 0x15400,
  partitionSize: 0x10000,
  regions: [
    { partition: C64_PARTITION_RAM, start: 0x00000 },
    { partition: C64_PARTITION_BASIC, start: 0x10000, size: 0x2000, rom: true },
    { partition: C64_PARTITION_KERNAL, start: 0x12000, size: 0x2000, rom: true },
    { partition: C64_PARTITION_CHAR, start: 0x14000, size: 0x1000, rom: true },
    { partition: C64_PARTITION_COLOR, start: 0x15000, size: 0x400 }
  ],
  fixedAddress: (address) => address & 0xffff,
  fixedRom: () => false
};
