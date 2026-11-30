#!/usr/bin/env node
/*
 * Generates the 6502 core's per-cycle decoder, `src/emu/m6502/wasm/m6502-ops.gen.c`
 * (`dev/plans/commodore/CPU_6502_CORE.md` §2.1).
 *
 *   node dev/scripts/m6502-gen.cjs           writes the file
 *   node dev/scripts/m6502-gen.cjs --check   fails if the committed file differs from the generator
 *
 * The decoder is one `switch` on `(opcode << 3) | step`. Step 0 runs in the tick that receives the
 * opcode (the fetch cycle); step k runs in the tick that receives cycle k+1's data and leaves cycle
 * k+2's request. The last step of every instruction does its final ALU work and requests the next
 * opcode fetch (`FETCH()`).
 *
 * The description below is Klive's own, written from the research pack
 * (`dev/research/commodore/CPU_6502_FAMILY.md` §2 for the bus sequences, §6 for the undocumented
 * opcodes). The macros the generated code uses are defined in `m6502.c`.
 */
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const OUTPUT = join(REPO_ROOT, "src/emu/m6502/wasm/m6502-ops.gen.c");

// --- All 256 opcodes of the NMOS 6502, row by row: "MNEMONIC mode"
const TABLE = `
BRK brk|ORA izx|JAM jam|SLO izx|NOP zp |ORA zp |ASL zp |SLO zp |PHP php|ORA imm|ASL acc|ANC imm|NOP abs|ORA abs|ASL abs|SLO abs
BPL rel|ORA izy|JAM jam|SLO izy|NOP zpx|ORA zpx|ASL zpx|SLO zpx|CLC imp|ORA aby|NOP imp|SLO aby|NOP abx|ORA abx|ASL abx|SLO abx
JSR jsr|AND izx|JAM jam|RLA izx|BIT zp |AND zp |ROL zp |RLA zp |PLP plp|AND imm|ROL acc|ANC imm|BIT abs|AND abs|ROL abs|RLA abs
BMI rel|AND izy|JAM jam|RLA izy|NOP zpx|AND zpx|ROL zpx|RLA zpx|SEC imp|AND aby|NOP imp|RLA aby|NOP abx|AND abx|ROL abx|RLA abx
RTI rti|EOR izx|JAM jam|SRE izx|NOP zp |EOR zp |LSR zp |SRE zp |PHA pha|EOR imm|LSR acc|ALR imm|JMP jmp|EOR abs|LSR abs|SRE abs
BVC rel|EOR izy|JAM jam|SRE izy|NOP zpx|EOR zpx|LSR zpx|SRE zpx|CLI imp|EOR aby|NOP imp|SRE aby|NOP abx|EOR abx|LSR abx|SRE abx
RTS rts|ADC izx|JAM jam|RRA izx|NOP zp |ADC zp |ROR zp |RRA zp |PLA pla|ADC imm|ROR acc|ARR imm|JMP ind|ADC abs|ROR abs|RRA abs
BVS rel|ADC izy|JAM jam|RRA izy|NOP zpx|ADC zpx|ROR zpx|RRA zpx|SEI imp|ADC aby|NOP imp|RRA aby|NOP abx|ADC abx|ROR abx|RRA abx
NOP imm|STA izx|NOP imm|SAX izx|STY zp |STA zp |STX zp |SAX zp |DEY imp|NOP imm|TXA imp|ANE imm|STY abs|STA abs|STX abs|SAX abs
BCC rel|STA izy|JAM jam|SHA izy|STY zpx|STA zpx|STX zpy|SAX zpy|TYA imp|STA aby|TXS imp|TAS aby|SHY abx|STA abx|SHX aby|SHA aby
LDY imm|LDA izx|LDX imm|LAX izx|LDY zp |LDA zp |LDX zp |LAX zp |TAY imp|LDA imm|TAX imp|LXA imm|LDY abs|LDA abs|LDX abs|LAX abs
BCS rel|LDA izy|JAM jam|LAX izy|LDY zpx|LDA zpx|LDX zpy|LAX zpy|CLV imp|LDA aby|TSX imp|LAS aby|LDY abx|LDA abx|LDX aby|LAX aby
CPY imm|CMP izx|NOP imm|DCP izx|CPY zp |CMP zp |DEC zp |DCP zp |INY imp|CMP imm|DEX imp|SBX imm|CPY abs|CMP abs|DEC abs|DCP abs
BNE rel|CMP izy|JAM jam|DCP izy|NOP zpx|CMP zpx|DEC zpx|DCP zpx|CLD imp|CMP aby|NOP imp|DCP aby|NOP abx|CMP abx|DEC abx|DCP abx
CPX imm|SBC izx|NOP imm|ISC izx|CPX zp |SBC zp |INC zp |ISC zp |INX imp|SBC imm|NOP imp|SBC imm|CPX abs|SBC abs|INC abs|ISC abs
BEQ rel|SBC izy|JAM jam|ISC izy|NOP zpx|SBC zpx|INC zpx|ISC zpx|SED imp|SBC aby|NOP imp|ISC aby|NOP abx|SBC abx|INC abx|ISC abx
`
  .trim()
  .split("\n")
  .flatMap((row) => row.split("|").map((cell) => cell.trim().split(/\s+/)));

// --- Read instructions: the work done on the operand (`D`) in the last step
const READ = {
  LDA: "c->a = D; NZ(c->a);",
  LDX: "c->x = D; NZ(c->x);",
  LDY: "c->y = D; NZ(c->y);",
  LAX: "c->a = c->x = D; NZ(c->a);",
  ADC: "m6502Adc(c, D);",
  SBC: "m6502Sbc(c, D);",
  AND: "c->a &= D; NZ(c->a);",
  ORA: "c->a |= D; NZ(c->a);",
  EOR: "c->a ^= D; NZ(c->a);",
  CMP: "m6502Cmp(c, c->a, D);",
  CPX: "m6502Cmp(c, c->x, D);",
  CPY: "m6502Cmp(c, c->y, D);",
  BIT: "m6502Bit(c, D);",
  NOP: "",
  LAS: "c->a = c->x = c->s = (uint8_t)(D & c->s); NZ(c->a);",
  ANC: "c->a &= D; NZ(c->a); c->p = (uint8_t)((c->p & ~M6502_FC) | (c->a >> 7));",
  ALR: "c->a &= D; c->a = m6502Lsr(c, c->a);",
  ARR: "m6502Arr(c, D);",
  SBX: "m6502Sbx(c, D);",
  ANE: "c->a = (uint8_t)((c->a | c->aneMagic) & c->x & D); NZ(c->a);",
  LXA: "c->a = c->x = (uint8_t)((c->a | c->lxaMagic) & D); NZ(c->a);"
};

// --- Write instructions: the value stored
const WRITE = {
  STA: "c->a",
  STX: "c->x",
  STY: "c->y",
  SAX: "c->a & c->x"
};

// --- The unstable stores (CPU §6.4): the stored register combination; TAS also loads S
const SH = {
  SHA: { pre: "", value: "c->a & c->x" },
  SHX: { pre: "", value: "c->x" },
  SHY: { pre: "", value: "c->y" },
  TAS: { pre: "c->s = (uint8_t)(c->a & c->x); ", value: "c->s" }
};

// --- Read-modify-write instructions: the work done on `c->tmp` before the second write
const RMW = {
  ASL: "c->tmp = m6502Asl(c, c->tmp);",
  LSR: "c->tmp = m6502Lsr(c, c->tmp);",
  ROL: "c->tmp = m6502Rol(c, c->tmp);",
  ROR: "c->tmp = m6502Ror(c, c->tmp);",
  INC: "c->tmp++; NZ(c->tmp);",
  DEC: "c->tmp--; NZ(c->tmp);",
  SLO: "c->tmp = m6502Asl(c, c->tmp); c->a |= c->tmp; NZ(c->a);",
  RLA: "c->tmp = m6502Rol(c, c->tmp); c->a &= c->tmp; NZ(c->a);",
  SRE: "c->tmp = m6502Lsr(c, c->tmp); c->a ^= c->tmp; NZ(c->a);",
  RRA: "c->tmp = m6502Ror(c, c->tmp); m6502Adc(c, c->tmp);",
  DCP: "c->tmp--; m6502Cmp(c, c->a, c->tmp);",
  ISC: "c->tmp++; m6502Sbc(c, c->tmp);"
};

// --- Implied and accumulator instructions
const IMPLIED = {
  TAX: "c->x = c->a; NZ(c->x);",
  TXA: "c->a = c->x; NZ(c->a);",
  TAY: "c->y = c->a; NZ(c->y);",
  TYA: "c->a = c->y; NZ(c->a);",
  TSX: "c->x = c->s; NZ(c->x);",
  TXS: "c->s = c->x;",
  INX: "c->x++; NZ(c->x);",
  DEX: "c->x--; NZ(c->x);",
  INY: "c->y++; NZ(c->y);",
  DEY: "c->y--; NZ(c->y);",
  CLC: "c->p &= (uint8_t)~M6502_FC;",
  SEC: "c->p |= M6502_FC;",
  CLI: "c->p &= (uint8_t)~M6502_FI;",
  SEI: "c->p |= M6502_FI;",
  CLV: "c->p &= (uint8_t)~M6502_FV;",
  CLD: "c->p &= (uint8_t)~M6502_FD;",
  SED: "c->p |= M6502_FD;",
  NOP: ""
};

const ACCUMULATOR = {
  ASL: "c->a = m6502Asl(c, c->a);",
  LSR: "c->a = m6502Lsr(c, c->a);",
  ROL: "c->a = m6502Rol(c, c->a);",
  ROR: "c->a = m6502Ror(c, c->a);"
};

const BRANCH = {
  BPL: "!(c->p & M6502_FN)",
  BMI: "(c->p & M6502_FN)",
  BVC: "!(c->p & M6502_FV)",
  BVS: "(c->p & M6502_FV)",
  BCC: "!(c->p & M6502_FC)",
  BCS: "(c->p & M6502_FC)",
  BNE: "!(c->p & M6502_FZ)",
  BEQ: "(c->p & M6502_FZ)"
};

const STACK = "0x0100 | c->s";

/** The tail of a read/write/RMW access at `c->ea` once the address is known */
function access(mnemonic, kind, addressStep) {
  // addressStep: the code that sets c->ea (and nothing else) in the step that issues the access
  if (kind === "R") return [`${addressStep} RD(c->ea);`, `${READ[mnemonic]} FETCH();`];
  if (kind === "W") return [`${addressStep} WR(c->ea, ${WRITE[mnemonic]});`, "FETCH();"];
  return [
    `${addressStep} RD(c->ea);`,
    "c->tmp = D; WRD(c->ea, c->tmp);",
    `${RMW[mnemonic]} WR(c->ea, c->tmp);`,
    "FETCH();"
  ];
}

/** The steps after the high byte arrives in an indexed mode (abs,X / abs,Y / (zp),Y) */
function indexed(mnemonic, kind, index, prefix) {
  if (kind === "R") {
    return [
      `${prefix}INDEX(${index}); if (c->crossed) RDD(UNFIXED); else { RD(c->ea); SKIP(); }`,
      "RD(c->ea);",
      `${READ[mnemonic]} FETCH();`
    ];
  }
  if (kind === "SH") {
    const sh = SH[mnemonic];
    return [`${prefix}INDEX(${index}); RDD(UNFIXED);`, `${sh.pre}SH_STORE(${sh.value});`, "FETCH();"];
  }
  if (kind === "W") {
    return [`${prefix}INDEX(${index}); RDD(UNFIXED);`, `WR(c->ea, ${WRITE[mnemonic]});`, "FETCH();"];
  }
  return [
    `${prefix}INDEX(${index}); RDD(UNFIXED);`,
    "RD(c->ea);",
    "c->tmp = D; WRD(c->ea, c->tmp);",
    `${RMW[mnemonic]} WR(c->ea, c->tmp);`,
    "FETCH();"
  ];
}

function kindOf(mnemonic) {
  if (READ[mnemonic] !== undefined) return "R";
  if (WRITE[mnemonic] !== undefined) return "W";
  if (SH[mnemonic] !== undefined) return "SH";
  if (RMW[mnemonic] !== undefined) return "M";
  throw new Error(`No kind for ${mnemonic}`);
}

/** The steps of one opcode */
function steps(mnemonic, mode) {
  switch (mode) {
    case "imp":
      return ["RDD(c->pc);", `${IMPLIED[mnemonic]} FETCH();`];
    case "acc":
      return ["RDD(c->pc);", `${ACCUMULATOR[mnemonic]} FETCH();`];
    case "imm":
      return ["RDC(c->pc++);", `${READ[mnemonic]} FETCH();`];
    case "zp":
      return ["RDC(c->pc++);", ...access(mnemonic, kindOf(mnemonic), "c->ea = D;")];
    case "zpx":
    case "zpy": {
      const index = mode === "zpx" ? "c->x" : "c->y";
      return [
        "RDC(c->pc++);",
        "c->ea = D; RDD(c->ea);",
        ...access(mnemonic, kindOf(mnemonic), `c->ea = (uint8_t)(c->ea + ${index});`)
      ];
    }
    case "abs":
      return ["RDC(c->pc++);", "c->ea = D; RDC(c->pc++);", ...access(mnemonic, kindOf(mnemonic), "c->ea |= (uint16_t)(D << 8);")];
    case "abx":
    case "aby":
      return ["RDC(c->pc++);", "c->ea = D; RDC(c->pc++);", ...indexed(mnemonic, kindOf(mnemonic), mode === "abx" ? "c->x" : "c->y", "")];
    case "izx":
      return [
        "RDC(c->pc++);",
        "c->ea = D; RDD(c->ea);",
        "c->ea = (uint8_t)(c->ea + c->x); RD(c->ea);",
        "c->tmp = D; RD((uint8_t)(c->ea + 1));",
        ...access(mnemonic, kindOf(mnemonic), "c->ea = (uint16_t)((D << 8) | c->tmp);")
      ];
    case "izy":
      return [
        "RDC(c->pc++);",
        "c->ea = D; RD(c->ea);",
        "c->tmp = D; RD((uint8_t)(c->ea + 1));",
        ...indexed(mnemonic, kindOf(mnemonic), "c->y", "c->ea = c->tmp; ")
      ];
    case "rel":
      return [
        "RDC(c->pc++);",
        `if (!(${BRANCH[mnemonic]})) { FETCH(); } else { c->ea = (uint16_t)(c->pc + (int8_t)D); RDD(c->pc); }`,
        // --- A taken branch that stays in its page does not poll in its last cycle: the pipelines step
        // --- back one cycle (CPU §3.3); an NMI edge that arrives in that cycle stays latched (an edge is
        // --- never seen again), so the NMI follows the next instruction
        "if (((c->ea ^ c->pc) & 0xFF00) == 0) { c->pc = c->ea; c->irqPip >>= 1; c->nmiPip = (c->nmiPip >> 1) | (c->nmiPip & 1u); FETCH(); } " +
          "else { RDD((c->pc & 0xFF00) | (c->ea & 0xFF)); }",
        "c->pc = c->ea; FETCH();"
      ];
    case "jmp":
      return ["RDC(c->pc++);", "c->ea = D; RDC(c->pc++);", "c->pc = (uint16_t)((D << 8) | c->ea); FETCH();"];
    case "ind":
      return [
        "RDC(c->pc++);",
        "c->ea = D; RDC(c->pc++);",
        "c->ea |= (uint16_t)(D << 8); RD(c->ea);",
        // --- The pointer's high byte comes from the same page (CPU §2.1, the page-wrap bug)
        "c->tmp = D; RD((c->ea & 0xFF00) | ((c->ea + 1) & 0xFF));",
        "c->pc = (uint16_t)((D << 8) | c->tmp); FETCH();"
      ];
    case "jsr":
      return [
        "RDC(c->pc++);",
        `c->ea = D; RDD(${STACK});`,
        `WR(${STACK}, c->pc >> 8); c->s--;`,
        `WR(${STACK}, c->pc & 0xFF); c->s--;`,
        "RDC(c->pc);",
        // --- The shadow call stack's frame: RTS lands one past the pushed address (CPU §9)
        "m6502CallPush(c, M6502_FRAME_JSR, (uint16_t)(c->pc + 1), (uint8_t)(c->s + 2)); " +
          "c->pc = (uint16_t)((D << 8) | c->ea); FETCH();"
      ];
    case "rts":
      return [
        "RDD(c->pc);",
        `RDD(${STACK});`,
        `c->s++; RD(${STACK});`,
        `c->ea = D; c->s++; RD(${STACK});`,
        "c->pc = (uint16_t)((D << 8) | c->ea); RDD(c->pc);",
        "c->pc++; FETCH();"
      ];
    case "rti":
      return [
        "RDD(c->pc);",
        `RDD(${STACK});`,
        `c->s++; RD(${STACK});`,
        `c->p = (uint8_t)((D & ~M6502_FB) | M6502_FU); c->s++; RD(${STACK});`,
        `c->ea = D; c->s++; RD(${STACK});`,
        "c->pc = (uint16_t)((D << 8) | c->ea); FETCH();"
      ];
    case "pha":
      return ["RDD(c->pc);", `WR(${STACK}, c->a); c->s--;`, "FETCH();"];
    case "php":
      return ["RDD(c->pc);", `WR(${STACK}, c->p | M6502_FB | M6502_FU); c->s--;`, "FETCH();"];
    case "pla":
      return ["RDD(c->pc);", `RDD(${STACK});`, `c->s++; RD(${STACK});`, "c->a = D; NZ(c->a); FETCH();"];
    case "plp":
      return ["RDD(c->pc);", `RDD(${STACK});`, `c->s++; RD(${STACK});`, "c->p = (uint8_t)((D & ~M6502_FB) | M6502_FU); FETCH();"];
    case "brk":
      // --- BRK, IRQ, NMI and RESET share the sequence (CPU §3.2); the vector is chosen when its fetch
      // --- starts, so an NMI detected in the first four cycles hijacks it (CPU §3.4)
      return [
        "RDC(c->pc); if (!c->brkFlags) c->pc++;",
        `if (c->brkFlags & M6502_BRK_RESET) RDD(${STACK}); else WR(${STACK}, c->pc >> 8); c->s--;`,
        `if (c->brkFlags & M6502_BRK_RESET) RDD(${STACK}); else WR(${STACK}, c->pc & 0xFF); c->s--;`,
        `if (c->brkFlags & M6502_BRK_RESET) RDD(${STACK}); ` +
          `else WR(${STACK}, c->p | M6502_FU | ((c->brkFlags & (M6502_BRK_IRQ | M6502_BRK_NMI)) ? 0 : M6502_FB)); c->s--;`,
        "if (c->brkFlags & M6502_BRK_RESET) c->ea = 0xFFFC; " +
          "else if ((c->brkFlags & M6502_BRK_NMI) || (c->nmiPip & ~1u)) { c->ea = 0xFFFA; c->nmiPip = 0; } " +
          "else c->ea = 0xFFFE; c->p |= M6502_FI; RD(c->ea); " +
          // --- The shadow call stack's frame (a reset clears the stack instead)
          "if (!(c->brkFlags & M6502_BRK_RESET)) m6502CallPush(c, c->ea == 0xFFFA ? M6502_FRAME_NMI : " +
          "(c->brkFlags & M6502_BRK_IRQ) ? M6502_FRAME_IRQ : M6502_FRAME_BRK, c->pc, (uint8_t)(c->s + 3));",
        "c->tmp = D; RD(c->ea + 1);",
        "c->pc = (uint16_t)((D << 8) | c->tmp); c->brkFlags = 0; c->noPoll = 1; FETCH();"
      ];
    case "jam":
      // --- The bus as Harte's tests record it: the byte after the opcode, then $FFFF/$FFFE, then $FFFF
      // --- for ever; only a reset ends it (CPU §6.5)
      return ["RD(c->pc);", "RD(0xFFFF);", "RD(0xFFFE);", "RD(0xFFFE);", "RD(0xFFFF); c->jammed = 1;", "RD(0xFFFF); c->ir--;"];
    default:
      throw new Error(`Unknown mode ${mode}`);
  }
}

function generate() {
  if (TABLE.length !== 256) throw new Error(`The table has ${TABLE.length} entries`);
  const lines = [
    "/*",
    " * GENERATED by dev/scripts/m6502-gen.cjs - do not edit. Regenerate with",
    " * `node dev/scripts/m6502-gen.cjs`; test/m6502-hw/m6502-gen.test.ts checks it is current.",
    " *",
    " * Included inside the switch of m6502Tick (m6502.c): case (opcode << 3) | step.",
    " */"
  ];
  TABLE.forEach(([mnemonic, mode], opcode) => {
    const list = steps(mnemonic, mode);
    if (list.length > 8) throw new Error(`${mnemonic} ${mode} has ${list.length} steps`);
    lines.push(`/* $${opcode.toString(16).toUpperCase().padStart(2, "0")} ${mnemonic} ${mode} */`);
    list.forEach((code, step) => {
      const label = ((opcode << 3) | step).toString(16).toUpperCase().padStart(3, "0");
      lines.push(`case 0x${label}: ${code} break;`);
    });
  });
  return `${lines.join("\n")}\n`;
}

module.exports = { generate, OUTPUT, TABLE };

if (require.main === module) {
  const text = generate();
  if (process.argv.includes("--check")) {
    const current = readFileSync(OUTPUT, "utf8");
    if (current !== text) {
      console.error(`${OUTPUT} is out of date: run node dev/scripts/m6502-gen.cjs`);
      process.exit(1);
    }
    console.log("m6502-ops.gen.c is current.");
  } else {
    writeFileSync(OUTPUT, text);
    console.log(`Wrote ${OUTPUT}`);
  }
}
