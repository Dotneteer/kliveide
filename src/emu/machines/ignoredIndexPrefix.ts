/** The most prefixes looked through: a longer run is data, not code */
const MAX_PREFIXES = 8;

/**
 * How many DD/FD prefixes stand at `pc`. A call, an RST, a HALT and an ED instruction have no indexed
 * form: the CPU ignores the prefixes, and the instruction starts that many bytes later. 0 for a run too
 * long to be code.
 */
export function countIndexPrefixes(readByte: (address: number) => number, pc: number): number {
  for (let count = 0; count <= MAX_PREFIXES; count++) {
    const opCode = readByte((pc + count) & 0xffff);
    if (opCode !== 0xdd && opCode !== 0xfd) return count;
  }
  return 0;
}
