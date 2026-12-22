import { ExpressionValueType } from "@abstractions/CompilerInfo";
import { charToPetscii, petsciiToScreenCode } from "@common/commodore/petscii";
import { IExpressionValue } from "@main/compiler-common/abstractions";
import { ExpressionValue } from "@main/compiler-common/expressions";

/** Converts one character; throws an error with a message for the source's author when it has no code */
type CharEncoder = (char: string) => number;

function describe(char: string): string {
  const code = char.charCodeAt(0);
  return code >= 0x21 && code !== 0x7f && !(code >= 0x80 && code <= 0xa0)
    ? `'${char}'`
    : `$${code.toString(16).toUpperCase().padStart(2, "0")}`;
}

const toPetscii: CharEncoder = (char) => {
  const code = charToPetscii(char);
  if (code === undefined) throw new Error(`${describe(char)} has no PETSCII code`);
  return code;
};

const toScreenCode: CharEncoder = (char) => {
  const code = petsciiToScreenCode(toPetscii(char));
  if (code === undefined) throw new Error(`The control code ${describe(char)} has no screen code`);
  return code;
};

const TEXT_FUNCTIONS = new Map<string, CharEncoder>([
  ["petscii", toPetscii],
  ["scrcode", toScreenCode]
]);

/** The functions the 6502 assembler adds to the core's, for the highlighter and code completion */
export const M6502_FUNCTIONS: readonly string[] = [...TEXT_FUNCTIONS.keys()];

/**
 * Evaluates the 6502 assembler's own functions: `petscii` and `scrcode` turn a string into the string of its codes,
 * and a character (`'a'`, an integer) into its code
 * @param name The function's name
 * @param args The evaluated arguments
 * @returns The function's value, or undefined when it is not one of these functions
 */
export function evalM6502Function(name: string, args: IExpressionValue[]): IExpressionValue | undefined {
  const encode = TEXT_FUNCTIONS.get(name);
  if (!encode) return undefined;
  if (args.length === 1) {
    const [arg] = args;
    if (arg.type === ExpressionValueType.String) {
      return new ExpressionValue(
        Array.from(arg.asString(), (char) => String.fromCharCode(encode(char))).join("")
      );
    }
    if (arg.type === ExpressionValueType.Integer) {
      const code = arg.asLong();
      if (code < 0 || code > 0xffff) throw new Error(`${name}: ${code} is not a character code`);
      return new ExpressionValue(encode(String.fromCharCode(code)));
    }
  }
  throw new Error(`The arguments of '${name}' do not match any acceptable signatures`);
}
