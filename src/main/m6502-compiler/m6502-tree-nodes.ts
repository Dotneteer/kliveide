import { AssemblyLine, CommonOperandType, Expression, Node, PartialAssemblyLine } from "@main/compiler-common/tree-nodes";
import type { M6502TokenType } from "./m6502-token-stream";

/**
 * The operand forms the 6502 parser recognises. The assembler picks the addressing mode from the form,
 * the mnemonic's modes and the operand's value (`$12` is zero page, `$1234` absolute):
 *
 * | Form        | Source              | Modes             |
 * | ----------- | ------------------- | ----------------- |
 * | `none`      | `clc`, `asl`        | imp, acc          |
 * | `acc`       | `asl a`             | acc               |
 * | `imm`       | `lda #expr`         | imm               |
 * | `direct`    | `lda expr`          | zp, abs, rel      |
 * | `directX`   | `lda expr,x`        | zpx, abx          |
 * | `directY`   | `lda expr,y`        | zpy, aby          |
 * | `indirectX` | `lda (expr,x)`      | izx               |
 * | `indirectY` | `lda (expr),y`      | izy               |
 * | `indirect`  | `jmp (expr)`        | ind               |
 */
export type M6502OperandForm =
  | "none"
  | "acc"
  | "imm"
  | "direct"
  | "directX"
  | "directY"
  | "indirectX"
  | "indirectY"
  | "indirect";

/**
 * A 6502 instruction line
 */
export interface M6502Instruction extends PartialAssemblyLine<M6502Instruction> {
  type: "M6502Instruction";

  /** The canonical mnemonic in lower case (an alias resolved: `isb` is `isc`) */
  mnemonic: string;

  /** The mnemonic as the source writes it, for messages */
  sourceMnemonic: string;

  /** The operand's form */
  form: M6502OperandForm;

  /** The operand's expression (every form but `none` and `acc`) */
  expr?: Expression<M6502Instruction, M6502TokenType>;

  /**
   * The size the source asks for the address, overriding the zero-page optimisation: `z:` (zero page)
   * or `a:` (absolute), as in ca65 (`lda a:$12`, `sta z:ptr`)
   */
  forceSize?: "zp" | "abs";
}

/**
 * `.basicstart`: the BASIC stub `10 SYS <entry>` at the current address, the entry being the byte after it
 * (`@common/commodore/codePlacement.ts`, `c64BasicStub`)
 */
export interface BasicStartPragma {
  type: "BasicStartPragma";
}

/**
 * The 6502's own operand kind for macro arguments: `#expr`. The core's `Expression` and `NoneArg`
 * are the others.
 */
export const M6502OperandType = {
  Immediate: 100,
  Expression: CommonOperandType.Expression,
  NoneArg: CommonOperandType.NoneArg
} as const;

/** Every 6502 syntax node */
export type M6502Node = Node<M6502Instruction, M6502TokenType>;

/** A line of a 6502 program */
export type M6502AssemblyLine = AssemblyLine<M6502Node>;
