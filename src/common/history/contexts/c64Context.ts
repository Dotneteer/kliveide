import { c64PartitionOf } from "@common/commodore/c64Partitions";

/*
 * The C64's 16-byte history context (`M6502_HISTORY_CONTEXT` in `c64.c`, COMMODORE_PLAN.md Phase 7f): the CPU's
 * read map when the record was made, one map kind per 4K page (`C64_MAP_*`, `c64Partitions.ts`).
 */

/** The partition an address was in when the record was made */
export function c64PartitionFor(context: Uint8Array, address: number): number | undefined {
  return c64PartitionOf(context, address);
}

/** Names what $A000, $D000 and $E000 read: the banks the processor port and the cartridge lines switch */
export function describeC64Context(context: Uint8Array, partitionLabels?: Record<number, string>): string {
  const sections = [0xa000, 0xd000, 0xe000].map((address) => {
    const hex = address.toString(16).toUpperCase();
    const partition = c64PartitionOf(context, address);
    if (partition !== undefined) return `$${hex} ${partitionLabels?.[partition] ?? partition}`;
    return `$${hex} ${context[address >> 12] === 4 ? "I/O" : "--"}`;
  });
  return `C64 [${sections.join(", ")}]`;
}
