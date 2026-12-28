import { RC2014_MEMORY, rc2014HasPageRegister, rc2014RepeatsRom } from "./rc2014Profiles";

/*
 * The RC2014's memory partitions (`dev/plans/RC2014_PLAN.md` §3.2), in the core's store order (`rc2014-memory.c`). ROM
 * partitions are negative, as `BreakpointInfo.partition` asks: -1 - n is the n-th 8K bank of the chip, so a breakpoint set
 * with one bank in the window does not fire in another. 0 is the RAM at 8000h, 1 the one that takes the ROM's place below it.
 *
 * The Zed's pages are 16K (RP §6), so they have numbers of their own: its RAM's from 2 up, its ROM's below the 8K banks'.
 */

const PAGE_SIZE = 0x2000;
const ZED_PAGE_SIZE = 0x4000;
const RAM_BASE = 0x80000;
export const RC2014_RAM_PARTITION = 0;
export const RC2014_LOWER_RAM_PARTITION = 1;
export const RC2014_RAM_PARTITION_SIZE = 0x8000;
/** The chip's 8K banks the store has room for */
export const RC2014_ROM_BANKS = RAM_BASE / PAGE_SIZE;
/** A slot where nothing answers */
export const RC2014_PARTITION_NONE = -100;

/** The Zed's pages of each kind */
export const RC2014_ZED_PAGES = 32;
const ZED_RAM_BASE = 2;

export const rc2014ZedRomPartition = (page: number) => -1 - RC2014_ROM_BANKS - page;
export const rc2014ZedRamPartition = (page: number) => ZED_RAM_BASE + page;
export const rc2014RomPartition = (bank: number) => -1 - bank;

/** What the CPU sees: the machine's registers now, or those of a history record */
export type Rc2014MemoryView = {
  /** The memory module (`RC2014_MEMORY`) */
  memory: number;
  /** The ROM window's first 8K bank of the chip, and its 8K pages */
  romBank: number;
  romPages: number;
  /** The ROM is out and the lower RAM in */
  page: boolean;
  /** The Zed's page numbers, a window each; `page` says whether they count */
  windows?: readonly number[];
};

/** What a page number of the Zed shows (RP §6): bit 7 is not looked at, and 40h-7Fh is nothing */
function zedPartition(number: number): number | undefined {
  const page = number & 0x7f;
  if (page >= 2 * RC2014_ZED_PAGES) return undefined;
  return page < RC2014_ZED_PAGES ? rc2014ZedRomPartition(page) : rc2014ZedRamPartition(page - RC2014_ZED_PAGES);
}

/** The partition of a CPU address; undefined where nothing answers */
export function rc2014PartitionOf(address: number, view: Rc2014MemoryView): number | undefined {
  if (view.memory === RC2014_MEMORY.zed) return zedPartition(view.page ? (view.windows?.[address >> 14] ?? 0) : 0);
  if (address & 0x8000) return RC2014_RAM_PARTITION;
  if (view.page) return RC2014_LOWER_RAM_PARTITION;
  const slot = address >> 13;
  if (slot < view.romPages) return rc2014RomPartition(view.romBank + slot);
  return slot === 1 && rc2014RepeatsRom(view.memory) ? rc2014RomPartition(view.romBank) : undefined;
}

/** A partition's place in the core's store and its size, or undefined */
export function rc2014PartitionRange(partition: number): { start: number; size: number } | undefined {
  if (partition === RC2014_RAM_PARTITION || partition === RC2014_LOWER_RAM_PARTITION) {
    return { start: RAM_BASE + partition * RC2014_RAM_PARTITION_SIZE, size: RC2014_RAM_PARTITION_SIZE };
  }
  const zedPage = partition >= ZED_RAM_BASE ? partition - ZED_RAM_BASE : -1 - RC2014_ROM_BANKS - partition;
  if (zedPage >= 0 && zedPage < RC2014_ZED_PAGES) {
    return { start: (partition > 0 ? RAM_BASE : 0) + zedPage * ZED_PAGE_SIZE, size: ZED_PAGE_SIZE };
  }
  if (partition < 0 && partition >= -RC2014_ROM_BANKS) return { start: (-1 - partition) * PAGE_SIZE, size: PAGE_SIZE };
  return undefined;
}

/**
 * `ROM` is the window, the only banks a program can reach until the jumpers move; a window over 8K has `ROM1` and up for its
 * further pages. The Zed's pages are `R0`-`R31` and `M0`-`M31`, all of them in reach of a program. Else the RAM is `RAM`, or on a kit whose ROM pages out `L` and `H`, its lower and upper half
 */
export function rc2014PartitionLabels(view: Omit<Rc2014MemoryView, "page">): Record<number, string> {
  const labels: Record<number, string> = {};
  if (view.memory === RC2014_MEMORY.zed) {
    for (let i = 0; i < RC2014_ZED_PAGES; i++) {
      labels[rc2014ZedRomPartition(i)] = `R${i}`;
      labels[rc2014ZedRamPartition(i)] = `M${i}`;
    }
    return labels;
  }
  for (let i = 0; i < view.romPages; i++) labels[rc2014RomPartition(view.romBank + i)] = i ? `ROM${i}` : "ROM";
  if (rc2014HasPageRegister(view.memory)) {
    labels[RC2014_LOWER_RAM_PARTITION] = "L";
    labels[RC2014_RAM_PARTITION] = "H";
  } else {
    labels[RC2014_RAM_PARTITION] = "RAM";
  }
  return labels;
}
