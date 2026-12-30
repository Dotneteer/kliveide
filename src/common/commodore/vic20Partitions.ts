/*
 * The VIC-20's memory partitions (`dev/plans/commodore/VIC20.md`): the RAM by CPU address, the three ROMs and the colour
 * RAM, each viewable whole.
 *
 * The core's map kinds (`VIC20_MAP_*` in `vic20-memory.c`), one per 1K page of the CPU's address space.
 */
export const VIC20_MAP_OPEN = 0;
export const VIC20_MAP_RAM = 1;
export const VIC20_MAP_CHAR = 2;
export const VIC20_MAP_IO = 3;
export const VIC20_MAP_COLOR = 4;
export const VIC20_MAP_BASIC = 5;
export const VIC20_MAP_KERNAL = 6;
export const VIC20_MAP_CART = 7;

export const VIC20_PARTITION_RAM = 0;
export const VIC20_PARTITION_BASIC = 1;
export const VIC20_PARTITION_KERNAL = 2;
export const VIC20_PARTITION_CHAR = 3;
export const VIC20_PARTITION_COLOR = 4;

/** The partitions' labels: what the chooser, the bank column and `parsePartitionLabel` use; hardware names, never translated */
export const VIC20_PARTITION_LABELS: Readonly<Record<number, string>> = {
  [VIC20_PARTITION_RAM]: "RAM",
  [VIC20_PARTITION_BASIC]: "BASIC",
  [VIC20_PARTITION_KERNAL]: "KERNAL",
  [VIC20_PARTITION_CHAR]: "CHAR",
  [VIC20_PARTITION_COLOR]: "COLOR"
};

/** Each partition's size and whether it is ROM */
export const VIC20_PARTITIONS: Record<number, { size: number; rom: boolean }> = {
  [VIC20_PARTITION_RAM]: { size: 0x10000, rom: false },
  [VIC20_PARTITION_BASIC]: { size: 0x2000, rom: true },
  [VIC20_PARTITION_KERNAL]: { size: 0x2000, rom: true },
  [VIC20_PARTITION_CHAR]: { size: 0x1000, rom: true },
  [VIC20_PARTITION_COLOR]: { size: 0x400, rom: false }
};
