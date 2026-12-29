/*
 * The KERNAL's jump table (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h): the documented entry points at
 * $FF81-$FFF3, by the names the Commodore 64 Programmer's Reference Guide gives them. The VIC-20's starts at $FF8A
 * (RESTOR), and its Programmer's Reference Guide gives the same 36 names. These are interface names,
 * which the ROM-annotation rule D4 allows (`dev/ai/rom-annotations/README.md`); nothing here comes from a
 * commented disassembly. The Disassembly view names `JSR $FFD2` as `JSR CHROUT` (a "machine" symbol, below the
 * build's, the annotations' and the ROM sidecars' names), and the 6502 editor offers them as completions.
 * `test/c64-hw/kernal-labels.test.ts` and `test/vic20-hw/listings.test.ts` check every entry is a `JMP` in the bundled KERNALs.
 */
export type KernalEntry = {
  name: string;
  address: number;
  /** The `compiler.json` key of its one-line description (`compiler.m6502.kernal.<name>`) */
  descriptionKey: string;
};

const ENTRIES: readonly [string, number][] = [
  ["CINT", 0xff81],
  ["IOINIT", 0xff84],
  ["RAMTAS", 0xff87],
  ["RESTOR", 0xff8a],
  ["VECTOR", 0xff8d],
  ["SETMSG", 0xff90],
  ["SECOND", 0xff93],
  ["TKSA", 0xff96],
  ["MEMTOP", 0xff99],
  ["MEMBOT", 0xff9c],
  ["SCNKEY", 0xff9f],
  ["SETTMO", 0xffa2],
  ["ACPTR", 0xffa5],
  ["CIOUT", 0xffa8],
  ["UNTLK", 0xffab],
  ["UNLSN", 0xffae],
  ["LISTEN", 0xffb1],
  ["TALK", 0xffb4],
  ["READST", 0xffb7],
  ["SETLFS", 0xffba],
  ["SETNAM", 0xffbd],
  ["OPEN", 0xffc0],
  ["CLOSE", 0xffc3],
  ["CHKIN", 0xffc6],
  ["CHKOUT", 0xffc9],
  ["CLRCHN", 0xffcc],
  ["CHRIN", 0xffcf],
  ["CHROUT", 0xffd2],
  ["LOAD", 0xffd5],
  ["SAVE", 0xffd8],
  ["SETTIM", 0xffdb],
  ["RDTIM", 0xffde],
  ["STOP", 0xffe1],
  ["GETIN", 0xffe4],
  ["CLALL", 0xffe7],
  ["UDTIM", 0xffea],
  ["SCREEN", 0xffed],
  ["PLOT", 0xfff0],
  ["IOBASE", 0xfff3]
];

export const C64_KERNAL_JUMP_TABLE: readonly KernalEntry[] = ENTRIES.map(([name, address]) => ({
  name,
  address,
  descriptionKey: `compiler.m6502.kernal.${name.toLowerCase()}`
}));

/** Where the VIC-20's table starts; its KERNALs have no CINT, IOINIT and RAMTAS entries */
const VIC20_FIRST_ENTRY = 0xff8a;
export const VIC20_KERNAL_JUMP_TABLE: readonly KernalEntry[] = C64_KERNAL_JUMP_TABLE.filter((e) => e.address >= VIC20_FIRST_ENTRY);
