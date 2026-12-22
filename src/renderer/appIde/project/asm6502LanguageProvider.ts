import { MonacoAwareCustomLanguageInfo } from "../../abstractions/CustomLanguageInfo";
import { commonResolverHash, commonTokenTraits, TokenTraits } from "@main/compiler-common/common-tokens";
import { M6502_FUNCTIONS } from "@main/m6502-compiler/m6502-functions";
import {
  M6502_ALIASES,
  M6502_MNEMONICS,
  M6502_UNDOCUMENTED_MNEMONICS
} from "@main/m6502-compiler/m6502-opcodes";

/*
 * Syntax highlighting of Klive 6502 assembly (`.k6502.asm`). The word lists come from the assembler
 * itself, so the colours cannot drift from what assembles: the mnemonics from its opcode table
 * (`m6502-opcodes.ts`), the pragmas, statements, directives and functions from the CPU-neutral core's
 * tokens. Undocumented mnemonics and their aliases are `keyword.undocumented`, which a theme can colour
 * apart and which otherwise takes the keyword colour.
 */

/** Every spelling the lexer accepts: lower and upper case */
function bothCases(words: Iterable<string>): string[] {
  return [...new Set([...words].flatMap((w) => [w.toLowerCase(), w.toUpperCase()]))];
}

/** The core's words whose token has a trait (`.org`, `org`, `.ORG`...) */
function coreWords(test: (traits: TokenTraits) => boolean | undefined, exclude: string[] = []): string[] {
  return Object.entries(commonResolverHash)
    .filter(([word, token]) => test(commonTokenTraits.get(token) ?? {}) && !exclude.includes(word.toLowerCase()))
    .map(([word]) => word);
}

/** The ZX Spectrum's memory pragmas: the core knows them, but no 6502 model has them */
const SPECTRUM_ONLY_PRAGMAS = [".bank", "bank", ".page", "page"];

const undocumentedWords = new Set([...M6502_UNDOCUMENTED_MNEMONICS, ...Object.keys(M6502_ALIASES)]);

const directiveWords = coreWords((t) => t.directive);

/** The core's directives, longest first so `#ifdef` wins over `#if` */
const DIRECTIVE_PATTERN = new RegExp(
  `(?:${[...directiveWords]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})(?![0-9A-Za-z_])`
);

export const asm6502LanguageProvider: MonacoAwareCustomLanguageInfo = {
  id: "k6502-asm",
  extensions: [".k6502.asm"],
  icon: "file-k6502-asm",
  allowBuildRoot: true,
  supportsKlive: true,
  options: {
    // --- The Klive Z80 assembler's word pattern: qualified module paths in one word, `::` anchoring at
    // --- global scope, and `.`, `#`, `@` starting directives and module-local symbols
    wordPattern: /((?:::)?[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)|([#.@][a-zA-Z0-9_]*)/g,
    comments: {
      lineComment: ";"
    },
    brackets: [
      ["(", ")"],
      ["[", "]"]
    ]
  },
  supportsBreakpoints: true,
  fullLineBreakpoints: true,
  instantSyntaxCheck: true,
  compiler: "M6502Compiler",
  languageDef: {
    keywords: bothCases(M6502_MNEMONICS.filter((m) => !undocumentedWords.has(m))),
    undocumented: bothCases(undocumentedWords),
    registers: bothCases(["a", "x", "y"]),
    directives: directiveWords,
    // --- The core's, and the Commodore machines' `.basicstart` (`m6502-token-stream.ts`)
    pragmas: [...coreWords((t) => t.pragma, SPECTRUM_ONLY_PRAGMAS), ".basicstart", ".BASICSTART", "basicstart", "BASICSTART"],
    statements: coreWords((t) => t.statement),
    // --- The core's, and the 6502 assembler's `petscii` and `scrcode` (`m6502-functions.ts`), lower case only
    functions: [...coreWords((t) => t.macroTimeFunction || t.parseTimeFunction), ...M6502_FUNCTIONS],
    boolLiterals: ["true", "TRUE", "false", "FALSE", ".false", ".FALSE", ".true", ".TRUE"],
    operators: [
      ":", "::", ":=", "=", "==", "===", "?", "+", "-", "*", "/", "|", "^", "!", "!=", "!==", ">", "<",
      "<=", ">=", "~", "%", "&", "<<", "<?", ">>", ">?"
    ],

    escapes: /\\(?:[nrt0\\"']|x[0-9A-Fa-f]{2})/,

    symbols: /[:,?+\-\/*=><!~&|\^%]+/,

    tokenizer: {
      root: [
        // --- End-of-line comments (first, so `//` is never split by @symbols)
        [/\/\/[^\n]*/, "comment"],
        [/;[^\n]*/, "comment"],

        // --- Character literal
        [/'(?:[^'\\]|\\(?:[nrt0\\"']|x[0-9A-Fa-f]{2}))'/, "string"],

        // --- Special functions
        [/\$cnt|\$CNT/, "identifier"],

        // --- Hexadecimal literal: `$1F`, `0x1F`, `1Fh`
        [/(?:(0x|\$)[0-9A-Fa-f]{1,4}|[0-9][0-9A-Fa-f]{0,3}[Hh])\b/, "number"],

        // --- Binary literal: `%0101`, `0b0101`
        [/(?:%|0b)[01_]+/, "number"],

        // --- Real literal
        [/[0-9]*(\.[0-9]+)([eE][+-]?[0-9]+)?/, "number"],

        // --- Directives (`#ifdef`); any other `#` is the immediate prefix (`lda #$12`, `lda #Count`)
        [DIRECTIVE_PATTERN, "keyword"],

        // --- Keyword-like tokens
        [
          /[\._@`A-Za-z][_@!?\.0-9A-Za-z]*/,
          {
            cases: {
              "@keywords": "keyword",
              "@undocumented": "keyword.undocumented",
              "@pragmas": "pragma",
              "@registers": "register",
              "@boolLiterals": "number",
              "@statements": "statement",
              "@functions": "function",
              "@default": "identifier"
            }
          }
        ],

        // --- Whitespace
        { include: "@whitespace" },

        // --- Octal literal
        [/[0-7]{1,6}(o|O|q|Q)/, "number"],

        // --- Decimal literal
        [/[0-9]+/, "number"],

        // --- Delimiters
        [/[()\[\]]/, "@brackets"],

        // --- Operators: `#` (immediate) on its own, so `#<` and `#>` are two operators; `<` and `>`
        // --- (low and high byte) and the binary ones
        [/#/, "operator"],
        [/@symbols/, { cases: { "@operators": "operator", "@default": "" } }],

        // --- Macro parameter
        [/{{/, { token: "macroparam", next: "@macroParam" }],

        // --- Strings
        [/"([^"\\]|\\.)*$/, "string.invalid"], // non-terminated string
        [/"/, { token: "string.quote", bracket: "@open", next: "@string" }]
      ],

      comment: [
        [/\*\//, "comment", "@pop"],
        [/[^\/*]+$/, "comment", "@pop"],
        [/[^\/*]+/, "comment"],
        [/[\/*]$/, "comment", "@pop"],
        [/[\/*]/, "comment"]
      ],

      string: [
        [/[^\\"]+/, "string"],
        [/@escapes/, "escape"],
        [/\\./, "string.escape.invalid"],
        [/"/, { token: "string.quote", bracket: "@close", next: "@pop" }]
      ],

      whitespace: [
        [/[ \t\r\n]+/, "white"],
        [/\/\*/, "comment", "@comment"],
        [/\/\/.*$/, "comment"],
        [/;.*$/, "comment"]
      ],

      macroParam: [
        [/}}/, "macroparam", "@pop"],
        [/[\._@`a-zA-Z][_@!?\.0-9A-Za-z]*$/, "macroparam", "@pop"],
        [/[\._@`a-zA-Z][_@!?\.0-9A-Za-z]*/, "macroparam"],
        [/}[^}]/, "", "@pop"],
        [/}/, "macroparam"]
      ]
    }
  },
  darkTheme: { rules: [], colors: {} },
  lightTheme: { rules: [], colors: {} }
};
