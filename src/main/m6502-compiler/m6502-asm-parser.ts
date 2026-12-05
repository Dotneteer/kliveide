import { CommonAsmParser, ParsePoint } from "@main/compiler-common/common-asm-parser";
import { CommonTokens, CommonTokenType, TokenTraits } from "@main/compiler-common/common-tokens";
import { Operand, PartialAssemblyLine } from "@main/compiler-common/tree-nodes";
import { canonicalMnemonic } from "./m6502-opcodes";
import { convertM6502String, m6502TokenTraits, M6502Tokens, M6502TokenType } from "./m6502-token-stream";
import { M6502Instruction, M6502Node, M6502OperandForm, M6502OperandType } from "./m6502-tree-nodes";

/** How far the parser looks ahead to tell `(expr),y` from `(expr)+1` (the token stream's limit is 16) */
const PAREN_LOOKAHEAD = 13;

/**
 * The Klive 6502 assembler's parser: the CPU-neutral core's language (labels, pragmas, macros, structs,
 * loops, conditionals, expressions) and the 6502's instructions and operands. `<expr` and `>expr` are
 * the low and high byte of a value (`lda #<addr`, `lda #>addr`, `.defb <table`).
 */
export class M6502AsmParser extends CommonAsmParser<M6502Node, M6502TokenType> {
  protected getTokenTraits(type: CommonTokenType): TokenTraits {
    return m6502TokenTraits.get(type) ?? {};
  }

  protected convertEscapedString(inp: string): string {
    return convertM6502String(inp);
  }

  protected supportsByteSelectors(): boolean {
    return true;
  }

  /**
   * The Commodore machines' pragma: `.basicstart` (no argument)
   * @param parsePoint The pragma token (already consumed) and its traits
   */
  protected parseCpuPragma(parsePoint: ParsePoint): PartialAssemblyLine<M6502Node> | null {
    if (parsePoint.start.type === M6502Tokens.BasicStartPragma) {
      return { type: "BasicStartPragma" } as unknown as PartialAssemblyLine<M6502Node>;
    }
    return null;
  }

  /** `.basicstart` emits bytes */
  protected isCpuByteEmittingPragma(tokenType: CommonTokenType): boolean {
    return tokenType === M6502Tokens.BasicStartPragma;
  }

  /**
   * instruction
   *   : mnemonic
   *   | mnemonic "a"
   *   | mnemonic "#" expr
   *   | mnemonic sizePrefix? expr ("," ("x" | "y"))?
   *   | mnemonic "(" expr "," "x" ")"
   *   | mnemonic "(" expr ")" "," "y"
   *   | mnemonic "(" expr ")"
   *   ;
   * sizePrefix
   *   : "a" ":" | "z" ":"
   *   ;
   */
  protected parseInstruction(_parsePoint: ParsePoint): PartialAssemblyLine<M6502Node> | null {
    const sourceMnemonic = this.tokens.get().text;
    const mnemonic = canonicalMnemonic(sourceMnemonic) ?? sourceMnemonic.toLowerCase();
    const instruction = (form: M6502OperandForm, extra: Partial<M6502Instruction> = {}) =>
      ({ type: "M6502Instruction", mnemonic, sourceMnemonic, form, ...extra }) as M6502Instruction;

    const next = this.tokens.peek();
    if (this.isOperandEnd(next.type)) {
      return instruction("none");
    }

    // --- Immediate: `lda #expr` (`#<expr` and `#>expr` included)
    if (this.skipToken(CommonTokens.Hashmark)) {
      return instruction("imm", { expr: this.getExpression() });
    }

    // --- The address size override: `a:expr` and `z:expr`
    let forceSize: "zp" | "abs" | undefined;
    if (this.tokens.ahead(1).type === CommonTokens.Colon) {
      if (next.type === M6502Tokens.A) {
        forceSize = "abs";
      } else if (next.type === CommonTokens.Identifier && next.text.toLowerCase() === "z") {
        forceSize = "zp";
      }
      if (forceSize) {
        this.tokens.get();
        this.tokens.get();
      }
    }

    // --- Accumulator: `asl a`
    if (!forceSize && next.type === M6502Tokens.A) {
      this.tokens.get();
      return instruction("acc");
    }

    // --- The indirect forms
    if (!forceSize && next.type === CommonTokens.LPar) {
      const parenForm = this.classifyParenthesizedOperand();
      if (parenForm !== "direct") {
        this.tokens.get();
        const expr = this.getExpression();
        if (parenForm === "indirectX") {
          this.expectToken(CommonTokens.Comma, "Z0003");
          this.expectToken(M6502Tokens.X, "M1001");
          this.expectToken(CommonTokens.RPar, "Z0005");
        } else {
          this.expectToken(CommonTokens.RPar, "Z0005");
          if (parenForm === "indirectY") {
            this.expectToken(CommonTokens.Comma, "Z0003");
            this.expectToken(M6502Tokens.Y, "M1002");
          }
        }
        return instruction(parenForm, { expr });
      }
    }

    // --- Direct and indexed: `lda expr`, `lda expr,x`, `ldx expr,y`
    const expr = this.getExpression();
    let form: M6502OperandForm = "direct";
    if (this.skipToken(CommonTokens.Comma)) {
      const index = this.tokens.peek();
      if (index.type === M6502Tokens.X) {
        form = "directX";
      } else if (index.type === M6502Tokens.Y) {
        form = "directY";
      } else {
        this.reportError("M1003", index);
      }
      this.tokens.get();
    }
    return instruction(form, { expr, forceSize });
  }

  /**
   * An operand that starts with `(` is indirect unless the parenthesis only groups an expression:
   * `(expr,x)` is indexed indirect, `(expr),y` indirect indexed, `(expr)` alone indirect; `(expr)+1`
   * and `(expr),x` are expressions (the latter absolute,X). Square brackets always group.
   */
  private classifyParenthesizedOperand(): M6502OperandForm {
    let depth = 0;
    for (let i = 0; i <= PAREN_LOOKAHEAD; i++) {
      const token = this.tokens.ahead(i);
      if (this.isOperandEnd(token.type)) {
        // --- Unbalanced: the indirect parse reports the missing `)`
        return "indirect";
      }
      if (token.type === CommonTokens.LPar) {
        depth++;
      } else if (token.type === CommonTokens.Comma && depth === 1) {
        return "indirectX";
      } else if (token.type === CommonTokens.RPar && --depth === 0) {
        const after = this.tokens.ahead(i + 1);
        if (this.isOperandEnd(after.type)) {
          return "indirect";
        }
        if (after.type === CommonTokens.Comma) {
          return this.tokens.ahead(i + 2).type === M6502Tokens.X ? "direct" : "indirectY";
        }
        return "direct";
      }
    }
    // --- Too long to see the end: the common case
    return "indirect";
  }

  /**
   * Tells if a token ends an instruction's operand
   * @param type Token type
   */
  private isOperandEnd(type: CommonTokenType): boolean {
    return type === CommonTokens.NewLine || type === CommonTokens.Eof;
  }

  /**
   * A macro argument: `#expr` (the 6502's own kind) or an expression
   */
  protected parseOperand(): Operand<M6502Node, M6502TokenType> | null {
    const startToken = this.tokens.peek();
    const immediate = !!this.skipToken(CommonTokens.Hashmark);
    const expr = this.getExpression(!immediate);
    if (!expr) return null;
    return {
      type: "Operand",
      startToken,
      operandType: immediate ? M6502OperandType.Immediate : M6502OperandType.Expression,
      expr
    };
  }
}
