/*
 * The Z80-MBC2's memory partitions (plan §3.7): the 32K banks as programs name them. 0, 1 and 2 are the OS banks SETBANK
 * puts at 0000h-7FFFh; C is the common bank at 8000h-FFFFh. A breakpoint in bank 1 does not fire in bank 0.
 */

export const MBC2_PARTITION_SIZE = 0x8000;
/** The common bank's partition */
export const MBC2_PARTITION_COMMON = 3;

/** The partition of a CPU address with an OS bank selected */
export function mbc2PartitionOf(address: number, osBank: number): number {
  return address & 0x8000 ? MBC2_PARTITION_COMMON : osBank;
}

/** A partition's place in the core's store (`mbc2-memory.c`), or undefined */
export function mbc2PartitionBase(partition: number): number | undefined {
  // --- The store holds the physical banks in order: OS bank 0, the common bank, OS banks 1 and 2
  return [0x00000, 0x10000, 0x18000, 0x08000][partition];
}

export const MBC2_PARTITION_LABELS: Record<number, string> = { 0: "0", 1: "1", 2: "2", [MBC2_PARTITION_COMMON]: "C" };
