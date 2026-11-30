/*
 * The length of a 6502-family instruction from its opcode alone (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md`
 * §3.3, step 7c): the 6502's sibling of `z80InstructionLength.ts`, for the reverse-engineering analyses
 * (`classify.ts`, `reach.ts` take it as their `instructionLength`) and anything that walks 6502 code.
 *
 * Every opcode's length follows from its addressing mode; the table is the core's own, written out by the
 * decoder generator's opcode table (`dev/scripts/m6502-gen.cjs`), so the two cannot disagree
 * (`test/m6502-disassembler/m6502-instruction-length.test.ts` checks it). BRK counts 1, as the disassembler
 * lists it; the CPU skips the byte after it too.
 */

/** Opcode `$xy`'s length is row `x`, column `y` */
const LENGTHS = [
  "1212222212123333",
  "2212222213133333",
  "3212222212123333",
  "2212222213133333",
  "1212222212123333",
  "2212222213133333",
  "1212222212123333",
  "2212222213133333",
  "2222222212123333",
  "2212222213133333",
  "2222222212123333",
  "2212222213133333",
  "2222222212123333",
  "2212222213133333",
  "2222222212123333",
  "2212222213133333"
]
  .join("")
  .split("")
  .map(Number);

/** The length of the instruction at `bytes[offset]` (an opcode past the end reads as 0, BRK: 1) */
export function m6502InstructionLength(bytes: ArrayLike<number>, offset: number): number {
  const op = offset < bytes.length ? bytes[offset] : 0;
  return LENGTHS[op & 0xff];
}

/** The offsets of the 6502 instructions that start in `bytes[from, from + length)` */
export function m6502InstructionStarts(bytes: ArrayLike<number>, from: number, length: number): number[] {
  const starts: number[] = [];
  let offset = from;
  const end = from + length;
  while (offset < end) {
    starts.push(offset);
    offset += m6502InstructionLength(bytes, offset);
  }
  return starts;
}
