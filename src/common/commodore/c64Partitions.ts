/*
 * The C64's memory partitions (COMMODORE_PLAN.md Phase 7, IDE_INTEGRATION.md §9 steps 7f and 7h): what a CPU
 * address reads, by the PLA's map. One numbering for the history context (`contexts/c64Context.ts`), the access
 * profile's layout (`profile/layouts/c64.ts`) and the machine's partition labels.
 *
 * The core's map kinds (`C64_MAP_*` in `c64-memory.c`), one per 4K page of the CPU's address space.
 */
export const C64_MAP_RAM = 0;
export const C64_MAP_BASIC = 1;
export const C64_MAP_KERNAL = 2;
export const C64_MAP_CHAR = 3;
export const C64_MAP_IO = 4;
export const C64_MAP_ROML = 5;
export const C64_MAP_ROMH = 6;
export const C64_MAP_OPEN = 7;

/** The partitions: the 64K of RAM, the three ROMs, and the colour RAM in the I/O area */
export const C64_PARTITION_RAM = 0;
export const C64_PARTITION_BASIC = 1;
export const C64_PARTITION_KERNAL = 2;
export const C64_PARTITION_CHAR = 3;
export const C64_PARTITION_COLOR = 4;

/** The partitions' labels: what the chooser, the bank column and `parsePartitionLabel` use; hardware names, never translated */
export const C64_PARTITION_LABELS: Readonly<Record<number, string>> = {
  [C64_PARTITION_RAM]: "RAM",
  [C64_PARTITION_BASIC]: "BASIC",
  [C64_PARTITION_KERNAL]: "KERNAL",
  [C64_PARTITION_CHAR]: "CHAR",
  [C64_PARTITION_COLOR]: "COLOR"
};

/** Each partition's size and whether it is ROM */
export const C64_PARTITIONS: Record<number, { size: number; rom: boolean }> = {
  [C64_PARTITION_RAM]: { size: 0x10000, rom: false },
  [C64_PARTITION_BASIC]: { size: 0x2000, rom: true },
  [C64_PARTITION_KERNAL]: { size: 0x2000, rom: true },
  [C64_PARTITION_CHAR]: { size: 0x1000, rom: true },
  [C64_PARTITION_COLOR]: { size: 0x400, rom: false }
};

/**
 * The partition a CPU address reads under a map (16 kinds, one per 4K page), or undefined for an I/O
 * register, a cartridge area or an open page. The processor port at $0000-$0001 is the CPU's own; the RAM
 * underneath is what it names.
 */
export function c64PartitionOf(readMap: ArrayLike<number>, address: number): number | undefined {
  const a = address & 0xffff;
  if (a < 2) return C64_PARTITION_RAM;
  switch (readMap[a >> 12]) {
    case C64_MAP_RAM:
      return C64_PARTITION_RAM;
    case C64_MAP_BASIC:
      return C64_PARTITION_BASIC;
    case C64_MAP_KERNAL:
      return C64_PARTITION_KERNAL;
    case C64_MAP_CHAR:
      return C64_PARTITION_CHAR;
    case C64_MAP_IO:
      return (a & 0x0c00) === 0x0800 ? C64_PARTITION_COLOR : undefined;
    default:
      return undefined;
  }
}

/*
 * Drive 8's own address space (`cpus` index 1, address space `drive8`; `drive1541.c`): RAM at $0000-$07FF, the VIAs at
 * $1800 and $1C00, the DOS ROM at $C000-$FFFF. It has no partitions of its own; its one ROM is reported to the ROM
 * annotations (`getRomSources(withBytes, "drive8")`) as partition -1, as a machine without partitions reports its ROM.
 */
export const C64_DRIVE8_ADDRESS_SPACE = "drive8";
export const DRIVE1541_DOS_PARTITION = -1;
export const DRIVE1541_DOS_BASE = 0xc000;
