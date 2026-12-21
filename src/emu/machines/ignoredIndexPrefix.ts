/** The most ignored prefixes looked through: a longer run is data, not code */
const MAX_IGNORED_PREFIXES = 8;

/**
 * How many DD/FD prefixes stand at `pc` in front of an ED instruction. The CPU ignores them all, so
 * the ED instruction starts that many bytes later. 0 when no ED follows them.
 */
export function ignoredPrefixesBeforeEd(readByte: (address: number) => number, pc: number): number {
  for (let count = 0; count <= MAX_IGNORED_PREFIXES; count++) {
    const opCode = readByte((pc + count) & 0xffff);
    if (opCode === 0xed) return count;
    if (opCode !== 0xdd && opCode !== 0xfd) return 0;
  }
  return 0;
}
