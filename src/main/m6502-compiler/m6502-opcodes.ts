/*
 * The NMOS 6502's instruction set for the Klive 6502 assembler: every mnemonic, its addressing modes and
 * their opcodes. Klive's own table, written from `dev/research/commodore/CPU_6502_FAMILY.md` §2 and §6;
 * `test/m6502-assembler/m6502-roundtrip.test.ts` assembles every opcode and disassembles it with the IDE's
 * 6502 disassembler, so the two cannot disagree.
 *
 * Undocumented opcodes use the disassembler's names (`slo`, `rla`, `sre`, `rra`, `sax`, `lax`, `dcp`,
 * `isc`, `anc`, `alr`, `arr`, `ane`, `lxa`, `sbx`, `las`, `sha`, `shx`, `shy`, `tas`, `jam`, and `nop`
 * with an operand); `M6502_ALIASES` accepts the other common names. Where several opcodes do the same
 * thing, the table holds the canonical one: `nop` is $EA, `sbc #` is $E9 (never $EB), `anc #` is $0B,
 * `jam` is $02, `nop #` is $80, `nop zp` $04, `nop zp,x` $14, `nop abs` $0C, `nop abs,x` $1C.
 */

/** The addressing modes (`CPU_6502_FAMILY.md` §2.1) */
export type M6502Mode =
  | "imp" // implied: `clc`
  | "acc" // accumulator: `asl` or `asl a`
  | "imm" // immediate: `lda #$12`
  | "zp" // zero page: `lda $12`
  | "zpx" // zero page,X: `lda $12,x`
  | "zpy" // zero page,Y: `ldx $12,y`
  | "abs" // absolute: `lda $1234`
  | "abx" // absolute,X: `lda $1234,x`
  | "aby" // absolute,Y: `lda $1234,y`
  | "izx" // (zero page,X): `lda ($12,x)`
  | "izy" // (zero page),Y: `lda ($12),y`
  | "ind" // (absolute): `jmp ($1234)`
  | "rel"; // relative: `bne label`

type ModeTable = Partial<Record<M6502Mode, number>>;

/** The documented instructions */
const DOCUMENTED: Record<string, ModeTable> = {
  adc: { imm: 0x69, zp: 0x65, zpx: 0x75, abs: 0x6d, abx: 0x7d, aby: 0x79, izx: 0x61, izy: 0x71 },
  and: { imm: 0x29, zp: 0x25, zpx: 0x35, abs: 0x2d, abx: 0x3d, aby: 0x39, izx: 0x21, izy: 0x31 },
  asl: { acc: 0x0a, zp: 0x06, zpx: 0x16, abs: 0x0e, abx: 0x1e },
  bcc: { rel: 0x90 },
  bcs: { rel: 0xb0 },
  beq: { rel: 0xf0 },
  bit: { zp: 0x24, abs: 0x2c },
  bmi: { rel: 0x30 },
  bne: { rel: 0xd0 },
  bpl: { rel: 0x10 },
  brk: { imp: 0x00 },
  bvc: { rel: 0x50 },
  bvs: { rel: 0x70 },
  clc: { imp: 0x18 },
  cld: { imp: 0xd8 },
  cli: { imp: 0x58 },
  clv: { imp: 0xb8 },
  cmp: { imm: 0xc9, zp: 0xc5, zpx: 0xd5, abs: 0xcd, abx: 0xdd, aby: 0xd9, izx: 0xc1, izy: 0xd1 },
  cpx: { imm: 0xe0, zp: 0xe4, abs: 0xec },
  cpy: { imm: 0xc0, zp: 0xc4, abs: 0xcc },
  dec: { zp: 0xc6, zpx: 0xd6, abs: 0xce, abx: 0xde },
  dex: { imp: 0xca },
  dey: { imp: 0x88 },
  eor: { imm: 0x49, zp: 0x45, zpx: 0x55, abs: 0x4d, abx: 0x5d, aby: 0x59, izx: 0x41, izy: 0x51 },
  inc: { zp: 0xe6, zpx: 0xf6, abs: 0xee, abx: 0xfe },
  inx: { imp: 0xe8 },
  iny: { imp: 0xc8 },
  jmp: { abs: 0x4c, ind: 0x6c },
  jsr: { abs: 0x20 },
  lda: { imm: 0xa9, zp: 0xa5, zpx: 0xb5, abs: 0xad, abx: 0xbd, aby: 0xb9, izx: 0xa1, izy: 0xb1 },
  ldx: { imm: 0xa2, zp: 0xa6, zpy: 0xb6, abs: 0xae, aby: 0xbe },
  ldy: { imm: 0xa0, zp: 0xa4, zpx: 0xb4, abs: 0xac, abx: 0xbc },
  lsr: { acc: 0x4a, zp: 0x46, zpx: 0x56, abs: 0x4e, abx: 0x5e },
  nop: { imp: 0xea },
  ora: { imm: 0x09, zp: 0x05, zpx: 0x15, abs: 0x0d, abx: 0x1d, aby: 0x19, izx: 0x01, izy: 0x11 },
  pha: { imp: 0x48 },
  php: { imp: 0x08 },
  pla: { imp: 0x68 },
  plp: { imp: 0x28 },
  rol: { acc: 0x2a, zp: 0x26, zpx: 0x36, abs: 0x2e, abx: 0x3e },
  ror: { acc: 0x6a, zp: 0x66, zpx: 0x76, abs: 0x6e, abx: 0x7e },
  rti: { imp: 0x40 },
  rts: { imp: 0x60 },
  sbc: { imm: 0xe9, zp: 0xe5, zpx: 0xf5, abs: 0xed, abx: 0xfd, aby: 0xf9, izx: 0xe1, izy: 0xf1 },
  sec: { imp: 0x38 },
  sed: { imp: 0xf8 },
  sei: { imp: 0x78 },
  sta: { zp: 0x85, zpx: 0x95, abs: 0x8d, abx: 0x9d, aby: 0x99, izx: 0x81, izy: 0x91 },
  stx: { zp: 0x86, zpy: 0x96, abs: 0x8e },
  sty: { zp: 0x84, zpx: 0x94, abs: 0x8c },
  tax: { imp: 0xaa },
  tay: { imp: 0xa8 },
  tsx: { imp: 0xba },
  txa: { imp: 0x8a },
  txs: { imp: 0x9a },
  tya: { imp: 0x98 }
};

/** The read-modify-write combinations share one mode layout: `slo` $03..$1F, `rla` $23..., and so on */
function rmwCombo(base: number): ModeTable {
  return {
    izx: base + 0x03,
    zp: base + 0x07,
    abs: base + 0x0f,
    izy: base + 0x13,
    zpx: base + 0x17,
    aby: base + 0x1b,
    abx: base + 0x1f
  };
}

/** The undocumented opcodes (`CPU_6502_FAMILY.md` §6), and the undocumented modes of `nop` */
const UNDOCUMENTED: Record<string, ModeTable> = {
  slo: rmwCombo(0x00),
  rla: rmwCombo(0x20),
  sre: rmwCombo(0x40),
  rra: rmwCombo(0x60),
  dcp: rmwCombo(0xc0),
  isc: rmwCombo(0xe0),
  sax: { izx: 0x83, zp: 0x87, abs: 0x8f, zpy: 0x97 },
  // --- `lax #n` is $AB, the opcode the disassembler calls `lxa`, as ca65 assembles it
  lax: { imm: 0xab, izx: 0xa3, zp: 0xa7, abs: 0xaf, izy: 0xb3, zpy: 0xb7, aby: 0xbf },
  anc: { imm: 0x0b },
  alr: { imm: 0x4b },
  arr: { imm: 0x6b },
  ane: { imm: 0x8b },
  lxa: { imm: 0xab },
  sbx: { imm: 0xcb },
  las: { aby: 0xbb },
  sha: { izy: 0x93, aby: 0x9f },
  shx: { aby: 0x9e },
  shy: { abx: 0x9c },
  tas: { aby: 0x9b },
  jam: { imp: 0x02 },
  nop: { imm: 0x80, zp: 0x04, zpx: 0x14, abs: 0x0c, abx: 0x1c }
};

/** The other names of the undocumented instructions in common use (ca65, KickAssembler, ACME...) */
export const M6502_ALIASES: Record<string, string> = {
  aso: "slo",
  lse: "sre",
  dcm: "dcp",
  isb: "isc",
  ins: "isc",
  asr: "alr",
  axs: "sbx",
  xaa: "ane",
  lar: "las",
  lae: "las",
  ahx: "sha",
  axa: "sha",
  shs: "tas",
  sxa: "shx",
  sya: "shy",
  kil: "jam",
  hlt: "jam"
};

/** Every canonical mnemonic, documented and undocumented */
export const M6502_MNEMONICS: readonly string[] = [
  ...new Set([...Object.keys(DOCUMENTED), ...Object.keys(UNDOCUMENTED)])
].sort();

/** The mnemonics only undocumented opcodes have (`nop` with an operand is undocumented, too) */
export const M6502_UNDOCUMENTED_MNEMONICS: readonly string[] = Object.keys(UNDOCUMENTED)
  .filter((m) => !DOCUMENTED[m])
  .sort();

/** The relative branches */
export function isBranchMnemonic(mnemonic: string): boolean {
  return DOCUMENTED[mnemonic]?.rel !== undefined;
}

/**
 * The canonical mnemonic of a name (an alias resolved), or undefined for a name that is not one
 * @param name Mnemonic in any case
 */
export function canonicalMnemonic(name: string): string | undefined {
  const lower = name.toLowerCase();
  const canonical = M6502_ALIASES[lower] ?? lower;
  return DOCUMENTED[canonical] || UNDOCUMENTED[canonical] ? canonical : undefined;
}

/** An opcode of a mnemonic in one addressing mode */
export type M6502OpcodeInfo = {
  opcode: number;
  undocumented: boolean;
};

/**
 * The opcode of a canonical mnemonic in an addressing mode, or undefined if it has none
 * @param mnemonic Canonical mnemonic (lower case)
 * @param mode Addressing mode
 */
export function findM6502Opcode(mnemonic: string, mode: M6502Mode): M6502OpcodeInfo | undefined {
  const documented = DOCUMENTED[mnemonic]?.[mode];
  if (documented !== undefined) return { opcode: documented, undocumented: false };
  const undocumented = UNDOCUMENTED[mnemonic]?.[mode];
  return undocumented === undefined ? undefined : { opcode: undocumented, undocumented: true };
}

/**
 * Tells if a canonical mnemonic has an opcode in an addressing mode
 * @param mnemonic Canonical mnemonic (lower case)
 * @param mode Addressing mode
 */
export function hasM6502Mode(mnemonic: string, mode: M6502Mode): boolean {
  return findM6502Opcode(mnemonic, mode) !== undefined;
}

/**
 * The mnemonic and addressing mode of an opcode (documented or undocumented), or undefined for one the
 * table does not hold (a second encoding of the same instruction, like `sbc #` at $EB)
 * @param opcode The opcode byte
 */
export function m6502OpcodeInfo(opcode: number): { mnemonic: string; mode: M6502Mode } | undefined {
  return opcodeModeMap().get(opcode & 0xff);
}

let opcodeModes: Map<number, { mnemonic: string; mode: M6502Mode }> | undefined;
function opcodeModeMap(): Map<number, { mnemonic: string; mode: M6502Mode }> {
  if (opcodeModes) return opcodeModes;
  opcodeModes = new Map();
  for (const table of [DOCUMENTED, UNDOCUMENTED]) {
    for (const [mnemonic, modes] of Object.entries(table)) {
      for (const [mode, opcode] of Object.entries(modes) as [M6502Mode, number][]) {
        if (!opcodeModes.has(opcode)) opcodeModes.set(opcode, { mnemonic, mode });
      }
    }
  }
  return opcodeModes;
}

/** The zero-page mode an absolute mode would shrink to: `abs` to `zp`, `abx` to `zpx`, `aby` to `zpy` */
const ZERO_PAGE_OF: Partial<Record<M6502Mode, M6502Mode>> = { abs: "zp", abx: "zpx", aby: "zpy" };

/**
 * Whether an instruction's bytes are an absolute-mode encoding the assembler would shrink to zero page:
 * its operand is below $0100 and the mnemonic has the zero-page form. Such an instruction reassembles to
 * the same bytes only with the `a:` override (`lda a:$0012`).
 * @param bytes The instruction's bytes
 */
export function needsAbsoluteOverride(bytes: readonly number[]): boolean {
  if (bytes.length !== 3 || bytes[2] !== 0) return false;
  const info = m6502OpcodeInfo(bytes[0]);
  const zeroPage = info && ZERO_PAGE_OF[info.mode];
  return !!zeroPage && hasM6502Mode(info.mnemonic, zeroPage);
}
