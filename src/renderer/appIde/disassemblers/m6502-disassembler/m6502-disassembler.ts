import type {
  DisassemblyBranchCondition,
  DisassemblyBranchInfo,
  DisassemblyItem
} from "../common-types";

import { DisassemblerBase } from "../disassembler-base";
import { toDecimal5 } from "../../services/ide-commands";
import { intToX2, intToX4, toSbyte } from "../utils";

/*
 * The 6502-family disassembler (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): Klive's own, written
 * from the opcode table in `dev/research/commodore/CPU_6502_FAMILY.md` §2 and §6. The same constructor
 * and output as `Z80Disassembler` (`DisassemblerBase` shares the sections, labels and custom API).
 *
 * Syntax: lower-case mnemonics, `$` hex, `#` immediate, `a` for accumulator mode, labels `Lnnnn`:
 * `lda #$12`, `sta $d020`, `lda ($fb),y`, `jmp ($0314)`, `asl a`, `bne L0810`. `tstates` is the cycle
 * count; `tstates2` the count with a page crossing (indexed reads) or a taken branch.
 */

/** Addressing modes (`CPU_6502_FAMILY.md` §2.1) */
type Mode = "imp" | "acc" | "imm" | "zp" | "zpx" | "zpy" | "abs" | "abx" | "aby" | "izx" | "izy" | "rel" | "ind" | "jam";

// --- All 256 opcodes of the NMOS 6502, row by row: "mnemonic mode"
const TABLE = `
brk imp|ora izx|jam jam|slo izx|nop zp |ora zp |asl zp |slo zp |php imp|ora imm|asl acc|anc imm|nop abs|ora abs|asl abs|slo abs
bpl rel|ora izy|jam jam|slo izy|nop zpx|ora zpx|asl zpx|slo zpx|clc imp|ora aby|nop imp|slo aby|nop abx|ora abx|asl abx|slo abx
jsr abs|and izx|jam jam|rla izx|bit zp |and zp |rol zp |rla zp |plp imp|and imm|rol acc|anc imm|bit abs|and abs|rol abs|rla abs
bmi rel|and izy|jam jam|rla izy|nop zpx|and zpx|rol zpx|rla zpx|sec imp|and aby|nop imp|rla aby|nop abx|and abx|rol abx|rla abx
rti imp|eor izx|jam jam|sre izx|nop zp |eor zp |lsr zp |sre zp |pha imp|eor imm|lsr acc|alr imm|jmp abs|eor abs|lsr abs|sre abs
bvc rel|eor izy|jam jam|sre izy|nop zpx|eor zpx|lsr zpx|sre zpx|cli imp|eor aby|nop imp|sre aby|nop abx|eor abx|lsr abx|sre abx
rts imp|adc izx|jam jam|rra izx|nop zp |adc zp |ror zp |rra zp |pla imp|adc imm|ror acc|arr imm|jmp ind|adc abs|ror abs|rra abs
bvs rel|adc izy|jam jam|rra izy|nop zpx|adc zpx|ror zpx|rra zpx|sei imp|adc aby|nop imp|rra aby|nop abx|adc abx|ror abx|rra abx
nop imm|sta izx|nop imm|sax izx|sty zp |sta zp |stx zp |sax zp |dey imp|nop imm|txa imp|ane imm|sty abs|sta abs|stx abs|sax abs
bcc rel|sta izy|jam jam|sha izy|sty zpx|sta zpx|stx zpy|sax zpy|tya imp|sta aby|txs imp|tas aby|shy abx|sta abx|shx aby|sha aby
ldy imm|lda izx|ldx imm|lax izx|ldy zp |lda zp |ldx zp |lax zp |tay imp|lda imm|tax imp|lxa imm|ldy abs|lda abs|ldx abs|lax abs
bcs rel|lda izy|jam jam|lax izy|ldy zpx|lda zpx|ldx zpy|lax zpy|clv imp|lda aby|tsx imp|las aby|ldy abx|lda abx|ldx aby|lax aby
cpy imm|cmp izx|nop imm|dcp izx|cpy zp |cmp zp |dec zp |dcp zp |iny imp|cmp imm|dex imp|sbx imm|cpy abs|cmp abs|dec abs|dcp abs
bne rel|cmp izy|jam jam|dcp izy|nop zpx|cmp zpx|dec zpx|dcp zpx|cld imp|cmp aby|nop imp|dcp aby|nop abx|cmp abx|dec abx|dcp abx
cpx imm|sbc izx|nop imm|isc izx|cpx zp |sbc zp |inc zp |isc zp |inx imp|sbc imm|nop imp|sbc imm|cpx abs|sbc abs|inc abs|isc abs
beq rel|sbc izy|jam jam|isc izy|nop zpx|sbc zpx|inc zpx|isc zpx|sed imp|sbc aby|nop imp|isc aby|nop abx|sbc abx|inc abx|isc abx
`
  .trim()
  .split("\n")
  .flatMap((row) => row.split("|").map((cell) => cell.trim().split(/\s+/) as [string, Mode]));

/** Stores: their indexed forms always take the extra cycle (§2.1) */
const WRITES = new Set(["sta", "stx", "sty", "sax", "sha", "shx", "shy", "tas"]);
/** Read-modify-write instructions (on memory; on A they are 2-cycle `acc` forms) */
const RMW = new Set(["asl", "lsr", "rol", "ror", "inc", "dec", "slo", "rla", "sre", "rra", "dcp", "isc"]);
/** The mnemonics only undocumented opcodes have (§6.1) */
const UNDOCUMENTED = new Set([
  "slo", "rla", "sre", "rra", "sax", "lax", "dcp", "isc", "anc", "alr", "arr", "sbx", "las", "sha", "shx",
  "shy", "tas", "ane", "lxa", "jam"
]);

/** Whether an opcode is undocumented: its mnemonic, every NOP but $EA, and the second SBC #, $EB */
export function isUndocumented6502(opcode: number): boolean {
  const [mnemonic] = TABLE[opcode];
  return UNDOCUMENTED.has(mnemonic) || (mnemonic === "nop" && opcode !== 0xea) || opcode === 0xeb;
}

/** The fixed implied-mode cycle counts that are not 2 */
const IMPLIED_CYCLES: Record<string, number> = {
  brk: 7,
  rti: 6,
  rts: 6,
  pha: 3,
  php: 3,
  pla: 4,
  plp: 4
};

/** Cycles, and cycles with a page crossing or a taken branch (0: none), from `CPU_6502_FAMILY.md` §2.1 */
function cyclesOf(mnemonic: string, mode: Mode): [number, number] {
  const kind = WRITES.has(mnemonic) ? "w" : RMW.has(mnemonic) && mode !== "acc" ? "m" : "r";
  switch (mode) {
    case "imp":
      return [IMPLIED_CYCLES[mnemonic] ?? 2, 0];
    case "acc":
    case "imm":
      return [2, 0];
    case "zp":
      return [kind === "m" ? 5 : 3, 0];
    case "zpx":
    case "zpy":
      return [kind === "m" ? 6 : 4, 0];
    case "abs":
      if (mnemonic === "jmp") return [3, 0];
      if (mnemonic === "jsr") return [6, 0];
      return [kind === "m" ? 6 : 4, 0];
    case "abx":
    case "aby":
      return kind === "r" ? [4, 5] : [kind === "m" ? 7 : 5, 0];
    case "izx":
      return [kind === "m" ? 8 : 6, 0];
    case "izy":
      return kind === "r" ? [5, 6] : [kind === "m" ? 8 : 6, 0];
    case "rel":
      return [2, 3];
    case "ind":
      return [5, 0];
    case "jam":
      return [0, 0];
  }
}

/** The flag each branch tests */
const BRANCH_CONDITIONS: Record<string, DisassemblyBranchCondition> = {
  bpl: "pl",
  bmi: "mi",
  bvc: "vc",
  bvs: "vs",
  bcc: "cc",
  bcs: "cs",
  bne: "ne",
  beq: "eq"
};

/** Control-flow metadata for an opcode (the target of a direct jump comes from the operand) */
function branchInfoOf(mnemonic: string, mode: Mode): DisassemblyBranchInfo | undefined {
  if (mode === "rel") {
    return { kind: "jr", condition: BRANCH_CONDITIONS[mnemonic], tstatesTaken: 3, tstatesNotTaken: 2 };
  }
  switch (mnemonic) {
    case "jmp":
      return mode === "ind"
        ? { kind: "jp-indirect", targetSource: "memory", tstatesTaken: 5, tstatesNotTaken: 5 }
        : { kind: "jp", tstatesTaken: 3, tstatesNotTaken: 3 };
    case "jsr":
      return { kind: "call", tstatesTaken: 6, tstatesNotTaken: 6 };
    case "rts":
    case "rti":
      return { kind: "ret", targetSource: "stack", tstatesTaken: 6, tstatesNotTaken: 6 };
    case "brk":
      return { kind: "rst", targetSource: "memory", tstatesTaken: 7, tstatesNotTaken: 7 };
    default:
      return undefined;
  }
}

/** The operand template of a mode: `^B` an immediate byte, `^Z` a zero-page address, `^W` an absolute
 *  address, `^L` a jump target, `^r` a branch target */
function templateOf(mnemonic: string, mode: Mode): string {
  switch (mode) {
    case "imp":
    case "jam":
      return mnemonic;
    case "acc":
      return `${mnemonic} a`;
    case "imm":
      return `${mnemonic} #^B`;
    case "zp":
      return `${mnemonic} ^Z`;
    case "zpx":
      return `${mnemonic} ^Z,x`;
    case "zpy":
      return `${mnemonic} ^Z,y`;
    case "abs":
      return mnemonic === "jmp" || mnemonic === "jsr" ? `${mnemonic} ^L` : `${mnemonic} ^W`;
    case "abx":
      return `${mnemonic} ^W,x`;
    case "aby":
      return `${mnemonic} ^W,y`;
    case "izx":
      return `${mnemonic} (^Z,x)`;
    case "izy":
      return `${mnemonic} (^Z),y`;
    case "ind":
      return `${mnemonic} (^W)`;
    case "rel":
      return `${mnemonic} ^r`;
  }
}

export class M6502Disassembler extends DisassemblerBase {
  /**
   * Decodes the instruction at the current offset
   */
  protected disassembleOperation(): DisassemblyItem {
    this._opOffset = this._offset;
    this._currentOpCodes = [];
    this._operandIndex = 0;
    const address = (this._offset + this._addressOffset) & 0xffff;
    const opcode = this.fetch();
    const [mnemonic, mode] = TABLE[opcode];
    const item: DisassemblyItem = { address, opCodes: this._currentOpCodes, instruction: "" };

    if ((this.options?.m6502Undocumented ?? true) === false && isUndocumented6502(opcode)) {
      item.instruction = `.defb ${this.formatByte(opcode)}`;
      return item;
    }

    const [cycles, cyclesWithExtra] = cyclesOf(mnemonic, mode);
    item.tstates = cycles;
    item.tstates2 = cyclesWithExtra;
    item.instruction = this.render(templateOf(mnemonic, mode), item);
    const branch = branchInfoOf(mnemonic, mode);
    if (branch) {
      item.branch =
        item.hasLabelSymbol && item.symbolValue !== undefined ? { ...branch, target: item.symbolValue } : branch;
    }
    item.opCodes = this._currentOpCodes;
    return item;
  }

  /** Fills the template's one operand pragma, recording its symbol for the views */
  private render(template: string, item: DisassemblyItem): string {
    const at = template.indexOf("^");
    if (at < 0) return template;
    const pragma = template[at + 1];
    let text = "";
    let value = 0;
    switch (pragma) {
      case "B":
        value = this.fetch();
        text = this.formatByte(value);
        break;
      case "Z":
        // --- A zero-page address: a resolver may name it (a documented zero-page variable)
        value = this.fetch();
        text = this.formatByte(value);
        text = this.resolveOperandLabel("z", value, text, item);
        break;
      case "W":
        value = this.fetchWord();
        text = this._decimalMode ? value.toString(10) : `$${intToX4(value)}`;
        text = this.resolveOperandLabel("W", value, text, item);
        break;
      case "L":
        value = this.fetchWord();
        text = this.labelText(value);
        text = this.resolveOperandLabel("L", value, text, item);
        item.hasLabelSymbol = true;
        break;
      case "r": {
        const distance = this.fetch();
        value = (this._addressOffset + this._opOffset + 2 + toSbyte(distance)) & 0xffff;
        text = this.labelText(value);
        text = this.resolveOperandLabel("r", value, text, item);
        item.hasLabelSymbol = true;
        break;
      }
    }
    if (pragma === "L" || pragma === "r") this._output.createLabel(value, this._opOffset);
    item.tokenPosition = at;
    item.tokenLength = text.length;
    item.hasSymbol = true;
    item.symbolValue = value;
    return template.substring(0, at) + text + template.substring(at + 2);
  }

  private formatByte(value: number): string {
    return this._decimalMode ? value.toString(10) : `$${intToX2(value)}`;
  }

  private labelText(address: number): string {
    const prefix = this.options?.noLabelPrefix ? "$" : "L";
    return `${prefix}${this._decimalMode ? toDecimal5(address) : intToX4(address)}`;
  }
}
