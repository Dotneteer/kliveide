import { MonacoAwareCustomLanguageInfo } from "../../abstractions/CustomLanguageInfo";
import { ZxSpectrumChars } from "@common/machines/char-codes";

/*
 * Syntax highlighting of Sinclair BASIC listings (`.sbas`, dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D1, D3):
 * the line number, the ZX Spectrum's keywords (taken from the token table the BASIC Listing panel
 * uses, plus 128 BASIC's SPECTRUM and PLAY and the spellings the listing reader accepts), strings,
 * numbers, REM to the end of the line, `@labels`, zmakebas's escapes, `#` comments and `#!`
 * directives. The listing is built by `SinclairBasicCompiler`, which runs the ROM's own syntax
 * check; it is not debugged (D7), so no line takes a breakpoint.
 */

/** The keyword tokens that are functions: they give a value */
const FUNCTION_CODES = new Set([
  0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xab, 0xac, 0xad, 0xae, 0xaf, 0xb0, 0xb1, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7,
  0xb8, 0xb9, 0xba, 0xbb, 0xbc, 0xbd, 0xbe, 0xbf, 0xc0, 0xc1, 0xc2, 0xc3, 0xc4
]);
/** The keyword tokens that are operators: OR, AND, <=, >=, <> */
const OPERATOR_CODES = new Set([0xc5, 0xc6, 0xc7, 0xc8, 0xc9]);

const tokenText = (code: number) => ZxSpectrumChars[code]?.t ?? "";
const isWord = (text: string) => /^[A-Z]/.test(text);

/** A keyword as a pattern: any case, any spaces between its words, `$` and `#` kept */
const pattern = (text: string) =>
  text
    .split(/\s+/)
    .map((word) => word.replace(/[$#]/g, (c) => `\\${c}`).replace(/[A-Z]/g, (c) => `[${c}${c.toLowerCase()}]`))
    .join("\\s*");

/** The keywords longest first, so `GO SUB` wins over `GO` and `INKEY$` over `IN` */
function keywordPattern (texts: string[]): RegExp {
  const sorted = [...new Set(texts)].sort((a, b) => b.length - a.length);
  return new RegExp(`(?:${sorted.map(pattern).join("|")})(?![A-Za-z0-9])`);
}

const codes = Array.from({ length: 0x5b }, (_, i) => 0xa5 + i);
const statementTexts = [
  ...codes.filter((c) => !FUNCTION_CODES.has(c) && !OPERATOR_CODES.has(c) && c !== 0xea).map(tokenText),
  "SPECTRUM",
  "PLAY",
  // --- The spellings the listing reader takes as well
  "GOTO",
  "GOSUB",
  "DEFFN",
  "RANDOMISE"
].filter(isWord);
const functionTexts = [...FUNCTION_CODES].map(tokenText).filter(isWord);
const operatorTexts = [...OPERATOR_CODES].map(tokenText).filter(isWord);

export const sinclairBasicLanguageProvider: MonacoAwareCustomLanguageInfo = {
  id: "sinclairbas",
  extensions: [".sbas"],
  icon: "file-sinclairbas",
  allowBuildRoot: true,
  supportsKlive: true,
  options: {
    comments: { lineComment: "#" },
    brackets: [["(", ")"]],
    autoClosingPairs: [
      { open: "(", close: ")" },
      { open: '"', close: '"', notIn: ["string", "comment"] }
    ],
    surroundingPairs: [
      { open: "(", close: ")" },
      { open: '"', close: '"' }
    ],
    wordPattern: /[A-Za-z_@][A-Za-z0-9_$]*/
  },
  supportsBreakpoints: false,
  instantSyntaxCheck: true,
  exactErrorColumns: true,
  compiler: "SinclairBasicCompiler",
  languageDef: {
    escapes: /\\(?:\{(?:0x[0-9A-Fa-f]{1,2}|[0-9]{1,3})\}|[ .':]{2}|[a-uA-U]|\*|@|\\)/,

    tokenizer: {
      root: [
        // --- Directives and comments: whole lines starting with `#`
        [/^\s*#!.*$/, "directive"],
        [/^\s*#.*$/, "comment"],

        // --- The line number, or `9000+5` in label mode, at the start of a line
        [/^\s*\d+(?:\+\d+)?/, "number"],

        // --- REM: the rest of the line is its text
        [/[Rr][Ee][Mm](?![A-Za-z0-9]).*$/, "comment"],

        // --- Keywords
        [keywordPattern(statementTexts), "statement"],
        [keywordPattern(functionTexts), "function"],
        [keywordPattern(operatorTexts), "operator"],

        // --- Labels: `@name:` defines, `@name` refers
        [/@[A-Za-z_][A-Za-z0-9_]*:?/, "label"],

        // --- Names and numbers
        [/[A-Za-z][A-Za-z0-9]*\$?/, "identifier"],
        [/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/, "number"],

        // --- zmakebas's escapes outside strings
        [/@escapes/, "escape"],

        // --- Strings
        [/"/, { token: "string.quote", bracket: "@open", next: "@string" }],

        [/[<>=]=?|<>|[+\-*/^]/, "operator"],
        [/[ \t]+/, "white"]
      ],

      string: [
        [/[^\\"]+/, "string"],
        [/@escapes/, "escape"],
        [/\\./, "string.escape.invalid"],
        [/"/, { token: "string.quote", bracket: "@close", next: "@pop" }],
        // --- A string runs to the end of its line
        [/$/, { token: "string", next: "@pop" }]
      ]
    }
  },
  darkTheme: { rules: [], colors: {} },
  lightTheme: { rules: [], colors: {} }
};
