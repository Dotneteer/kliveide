import { MonacoAwareCustomLanguageInfo } from "../../abstractions/CustomLanguageInfo";
import {
  M6502_ALIASES,
  M6502_MNEMONICS,
  M6502_UNDOCUMENTED_MNEMONICS
} from "@main/m6502-compiler/m6502-opcodes";

/*
 * Syntax highlighting of ca65 assembly (`.s`, `dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18), built by a
 * user-installed cc65 (`Ca65Compiler`). The mnemonics come from Klive's 6502 opcode table, as the Klive 6502
 * assembler's highlighter takes them; every ca65 control command starts with a dot (`.byte`, `.proc`, `.segment`),
 * so a dotted word is a pragma without a list to keep up; `@name` is a cheap local, `::` a scope.
 */

/** Every spelling: lower and upper case (ca65 ignores the case of mnemonics and control commands) */
function bothCases(words: Iterable<string>): string[] {
  return [...new Set([...words].flatMap((w) => [w.toLowerCase(), w.toUpperCase()]))];
}

const undocumentedWords = new Set([...M6502_UNDOCUMENTED_MNEMONICS, ...Object.keys(M6502_ALIASES)]);

export const ca65LanguageProvider: MonacoAwareCustomLanguageInfo = {
  id: "ca65",
  extensions: [".s"],
  icon: "file-k6502-asm",
  allowBuildRoot: true,
  supportsKlive: true,
  options: {
    wordPattern: /((?:::)?[a-zA-Z_][a-zA-Z0-9_]*(?:::[a-zA-Z_][a-zA-Z0-9_]*)*)|([.@][a-zA-Z0-9_]*)/g,
    comments: {
      lineComment: ";"
    },
    brackets: [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"]
    ]
  },
  supportsBreakpoints: true,
  fullLineBreakpoints: true,
  instantSyntaxCheck: true,
  compiler: "Ca65Compiler",
  languageDef: {
    keywords: bothCases(M6502_MNEMONICS.filter((m) => !undocumentedWords.has(m))),
    undocumented: bothCases(undocumentedWords),
    registers: bothCases(["a", "x", "y"]),
    operators: [
      "=", ":=", "+", "-", "*", "/", "&", "|", "^", "~", "<", ">", "<<", ">>", "<=", ">=", "<>", "!", "&&", "||",
      "::", ":", "#"
    ],
    symbols: /[=:+\-*/&|^~<>!#]+/,
    escapes: /\\(?:[nrt\\"']|x[0-9A-Fa-f]{2})/,

    tokenizer: {
      root: [
        [/;[^\n]*/, "comment"],

        // --- Numbers: `$1F`, `%0101`, `1Fh`, decimal
        [/\$[0-9A-Fa-f]+/, "number"],
        [/%[01]+/, "number"],
        [/[0-9][0-9A-Fa-f]*[Hh]\b/, "number"],
        [/[0-9]+/, "number"],

        // --- Character literal
        [/'(?:[^'\\]|\\.)'/, "string"],

        // --- Control commands (`.byte`, `.proc`, `.segment`...) and cheap locals (`@loop`)
        [/\.[A-Za-z_][A-Za-z0-9_]*/, "pragma"],
        [/@[A-Za-z0-9_]+/, "identifier"],

        // --- Mnemonics, registers, symbols
        [
          /[A-Za-z_][A-Za-z0-9_]*/,
          {
            cases: {
              "@keywords": "keyword",
              "@undocumented": "keyword.undocumented",
              "@registers": "register",
              "@default": "identifier"
            }
          }
        ],

        [/[ \t\r\n]+/, "white"],
        [/[()[\]{}]/, "@brackets"],
        [/@symbols/, { cases: { "@operators": "operator", "@default": "" } }],

        // --- Strings
        [/"([^"\\]|\\.)*$/, "string.invalid"],
        [/"/, { token: "string.quote", bracket: "@open", next: "@string" }]
      ],

      string: [
        [/[^\\"]+/, "string"],
        [/@escapes/, "escape"],
        [/\\./, "string.escape.invalid"],
        [/"/, { token: "string.quote", bracket: "@close", next: "@pop" }]
      ]
    }
  },
  darkTheme: { rules: [], colors: {} },
  lightTheme: { rules: [], colors: {} }
};
