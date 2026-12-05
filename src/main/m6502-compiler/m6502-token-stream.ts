import { InputStream } from "@main/compiler-common/input-stream";
import { commonResolverHash, CommonTokens, commonTokenTraits, TokenTraits } from "@main/compiler-common/common-tokens";
import { CommonTokenStream } from "@main/compiler-common/common-token-stream";
import { M6502_ALIASES, M6502_MNEMONICS } from "./m6502-opcodes";

/**
 * The 6502 assembler's tokens: the CPU-neutral core's, the registers that name addressing modes
 * (`a`, `x`, `y`) and one token per instruction mnemonic. The mnemonics share one token value range and
 * are told apart by their text: the parser maps the text to the opcode table (`m6502-opcodes.ts`).
 */
export const M6502Tokens = {
  ...CommonTokens,

  /** The accumulator, in `asl a` */
  A: 1000,
  /** The X index register, in `lda $10,x` and `lda ($10,x)` */
  X: 1001,
  /** The Y index register, in `lda $1000,y` and `lda ($10),y` */
  Y: 1002,

  /** Every 6502 mnemonic (documented, undocumented, and their aliases) */
  Mnemonic: 1100,

  /** `.basicstart`: the one-line BASIC program `10 SYS <the code after it>` (the Commodore machines) */
  BasicStartPragma: 1200
};

export type M6502TokenType = (typeof M6502Tokens)[keyof typeof M6502Tokens];

const resolverHash: Record<string, number> = { ...commonResolverHash };
for (const [word, token] of [
  ["a", M6502Tokens.A],
  ["x", M6502Tokens.X],
  ["y", M6502Tokens.Y],
  ...[...M6502_MNEMONICS, ...Object.keys(M6502_ALIASES)].map((m) => [m, M6502Tokens.Mnemonic] as const)
] as const) {
  resolverHash[word] = token;
  resolverHash[word.toUpperCase()] = token;
}
for (const word of [".basicstart", ".BASICSTART", ".BasicStart", "basicstart", "BASICSTART"]) {
  resolverHash[word] = M6502Tokens.BasicStartPragma;
}

/** Whether a word is one of the 6502 assembler's keywords (a mnemonic, a register, a pragma): not a label */
export function isM6502Keyword(word: string): boolean {
  return (
    Object.prototype.hasOwnProperty.call(resolverHash, word) ||
    Object.prototype.hasOwnProperty.call(resolverHash, word.toLowerCase())
  );
}

/**
 * The traits of the 6502's tokens: the core's, the registers and the mnemonics (all of them take their
 * operands in the parser, so none is `simple`)
 */
export const m6502TokenTraits = new Map<number, TokenTraits>(commonTokenTraits);
m6502TokenTraits.set(M6502Tokens.A, { reg: true });
m6502TokenTraits.set(M6502Tokens.X, { reg: true });
m6502TokenTraits.set(M6502Tokens.Y, { reg: true });
m6502TokenTraits.set(M6502Tokens.Mnemonic, { instruction: true });
m6502TokenTraits.set(M6502Tokens.BasicStartPragma, { pragma: true });

/**
 * The 6502 assembler's lexer. `#` is the immediate prefix (`lda #$12`), so `#FF` is not a hexadecimal
 * literal; `$FF`, `0xFF`, `FFh`, `%1010` and `0b1010` are.
 */
export class M6502TokenStream extends CommonTokenStream<M6502TokenType> {
  constructor(public readonly input: InputStream) {
    super(input, false);
  }

  getResolverHash(): Record<string, number> {
    return resolverHash;
  }

  get escapeChars(): string[] {
    return ["n", "r", "t", "0", "'", '"', "\\"];
  }
}

/**
 * Converts the escapes of a string or character literal: `\n` ($0A), `\r` ($0D), `\t` ($09), `\0`,
 * `\\`, `\'`, `\"` and `\xHH`. Any other escaped character stands for itself.
 * @param input The literal's text without its quotes
 */
export function convertM6502String(input: string): string {
  let result = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch !== "\\" || i === input.length - 1) {
      result += ch;
      continue;
    }
    const next = input[++i];
    switch (next) {
      case "n":
        result += "\n";
        break;
      case "r":
        result += "\r";
        break;
      case "t":
        result += "\t";
        break;
      case "0":
        result += "\0";
        break;
      case "x": {
        const hex = input.substring(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 2;
        } else {
          result += "x";
        }
        break;
      }
      default:
        result += next;
        break;
    }
  }
  return result;
}
