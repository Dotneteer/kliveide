import {
  VIC20_PARTITION_BASIC,
  VIC20_PARTITION_CHAR,
  VIC20_PARTITION_COLOR,
  VIC20_PARTITION_KERNAL,
  VIC20_PARTITION_RAM
} from "@common/commodore/vic20Partitions";

/*
 * The VIC-20's 16-byte history context (`vic20HistoryContext` in `vic20.c`, VIC20.md step 9j): byte 0 has the RAM
 * expansion's blocks, byte 1 a cartridge's, in the bits of `VIC20_RAM_*`. The rest of the map never changes.
 */

/** The expansion port's blocks: the bit, the first address and the one after the last */
const BLOCKS = [
  { bit: 0x01, from: 0x0400, to: 0x1000, size: 3 },
  { bit: 0x02, from: 0x2000, to: 0x4000, size: 8 },
  { bit: 0x04, from: 0x4000, to: 0x6000, size: 8 },
  { bit: 0x08, from: 0x6000, to: 0x8000, size: 8 },
  { bit: 0x10, from: 0xa000, to: 0xc000, size: 8 }
];

/** The partition an address was in when the record was made; none for the I/O, a cartridge and an empty block */
export function vic20PartitionFor(context: Uint8Array, address: number): number | undefined {
  const a = address & 0xffff;
  const block = BLOCKS.find((b) => a >= b.from && a < b.to);
  if (block) return context[0] & ~context[1] & block.bit ? VIC20_PARTITION_RAM : undefined;
  if (a < 0x8000) return VIC20_PARTITION_RAM;
  if (a < 0x9000) return VIC20_PARTITION_CHAR;
  if (a >= 0x9400 && a < 0x9800) return VIC20_PARTITION_COLOR;
  if (a >= 0xe000) return VIC20_PARTITION_KERNAL;
  return a >= 0xc000 ? VIC20_PARTITION_BASIC : undefined;
}

/** Names what the expansion port held: the RAM's size and the cartridge's addresses */
export function describeVic20Context(context: Uint8Array): string {
  const kilobytes = BLOCKS.reduce((sum, b) => sum + (context[0] & b.bit ? b.size : 0), 0);
  const cartridge = BLOCKS.filter((b) => context[1] & b.bit).map((b) => `$${b.from.toString(16).toUpperCase()}`);
  const parts = [kilobytes ? `+${kilobytes}K RAM` : "", cartridge.length ? `cartridge ${cartridge.join(" ")}` : ""].filter(Boolean);
  return parts.length ? `VIC-20 [${parts.join(", ")}]` : "VIC-20";
}
