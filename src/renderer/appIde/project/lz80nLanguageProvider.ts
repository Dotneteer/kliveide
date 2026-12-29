import { MonacoAwareCustomLanguageInfo } from "../../abstractions/CustomLanguageInfo";

/*
 * LZ80N (`.lz80n`), the Lua-like language for the ZX Spectrum Next, built by its own compiler
 * (`dev/plans/LZ80N_INTEGRATION_PLAN.md`). No breakpoints yet: `lz80nc` writes no debug information.
 *
 * The word lists and the rules are ported from the TextMate grammar of LZ80N's VS Code extension
 * (`editors/vscode/syntaxes/lz80n.tmLanguage.json`, version 2.1.0),
 * Copyright (c) 2026 Zsolt Tarczali, MIT License: see THIRD_PARTY_NOTICES.md.
 */

const words = (text: string) => text.trim().split(/\s+/);
/** Assembly is written in either case, the rest of the language only in lower case. */
const anyCase = (text: string) => words(text).flatMap((w) => [w, w.toUpperCase()]);

export const lz80nLanguageProvider: MonacoAwareCustomLanguageInfo = {
  id: "lz80n",
  extensions: [".lz80n"],
  icon: "file-lz80n",
  allowBuildRoot: true,
  supportsKlive: true,
  options: {
    comments: { lineComment: "--", blockComment: ["--[[", "]]"] },
    brackets: [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"]
    ],
    autoClosingPairs: [
      { open: "(", close: ")" },
      { open: "[", close: "]" },
      { open: "{", close: "}" },
      { open: '"', close: '"', notIn: ["string", "comment"] },
      { open: "'", close: "'", notIn: ["string", "comment"] }
    ],
    surroundingPairs: [
      { open: "(", close: ")" },
      { open: "[", close: "]" },
      { open: "{", close: "}" },
      { open: '"', close: '"' },
      { open: "'", close: "'" }
    ],
    indentationRules: {
      increaseIndentPattern:
        /^\s*((function|class|struct|interrupt|asm)\b.*|.*\b(then|do)\s*(--.*)?|else\s*(--.*)?|elseif\b.*\bthen\s*(--.*)?)$/,
      decreaseIndentPattern: /^\s*(end|else|elseif)\b/
    }
  },
  supportsBreakpoints: false,
  compiler: "Lz80nCompiler",
  languageDef: {
    defaultToken: "",

    keywords: words(`
      if then elseif else end while do for return break include and or not true false const var far noinit
      function class struct extends asset interrupt asm self super`),

    types: words("bool byte sbyte word sword fixed fixed16 long string"),

    // --- The hardware arrays; the built-in and library functions need no list: every call is coloured as one
    hardware: words("memory nextreg port sprite"),

    mnemonics: anyCase(`
      ld ldi ldir ldd lddr cpi cpir cpd cpdr push pop ex exx add adc sub sbc and or xor cp inc dec daa cpl neg
      ccf scf nop halt di ei im rlca rla rrca rra rlc rl rrc rr sla sra srl sll sli rld rrd bit set res jp jr
      djnz call ret reti retn rst in ini inir ind indr out outi otir outd otdr ldix ldws ldirx lddx lddrx
      ldpirx outinb mul swapnib mirror nextreg pixeldn pixelad setae test bsla bsra bsrl bsrf brlc`),

    directives: anyCase(`
      db dw dd ds defb defw defd defs defm byte word block equ org align include incbin macro endm if else
      endif module endmodule struct ends savenex device opt display assert dup edup rept endr page mmu slot`),

    registers: anyCase("af' af bc de hl ix iy ixh ixl iyh iyl sp pc a b c d e h l i r nz nc z po pe p m"),

    escapes: /\\[nt\\"'0]/,

    tokenizer: {
      root: [
        // --- `asm` alone on its line opens a block of Z80N assembly, closed by a line that starts with `end`
        [/\basm(?=\s*$)/, "keyword", "@asm"],
        { include: "@common" },

        [/(function|class|struct|extends|asset|const)(\s+)([a-zA-Z_]\w*)/, {
          cases: {
            "$1==function": ["keyword", "", "function"],
            "$1==const": ["keyword", "", { cases: { "@types": "type", "@default": "constant" } }],
            "$1==asset": ["keyword", "", "identifier"],
            "@default": ["keyword", "", "type"]
          }
        } as any],
        [/(interrupt)(\s+)(raster|frame)\b/, ["keyword", "", "function"]],

        // --- A user type in a declaration: `Ball balls[N]`
        [/[A-Z]\w*[a-z]\w*(?=\s+[a-zA-Z_])(?!\s+(?:and|or|not|then|do|end|else|elseif)\b)/, "type"],
        [/[A-Z][A-Z0-9_]*\b/, "constant"],
        [/[a-zA-Z_]\w*(?=\s*\()/, { cases: { "@keywords": "keyword", "@types": "type", "@default": "function" } }],
        [/[a-zA-Z_]\w*(?=\s*\[)/, { cases: { "@keywords": "keyword", "@types": "type", "@hardware": "support.function", "@default": "identifier" } }],
        [/[a-zA-Z_]\w*/, { cases: { "@keywords": "keyword", "@types": "type", "@default": "identifier" } }],

        [/\$[0-9a-fA-F][0-9a-fA-F_]*/, "number.hex"],
        [/0[xX][0-9a-fA-F_]+/, "number.hex"],
        [/0[bB][01_]+/, "number"],
        [/\d[\d_]*(\.\d+)?/, "number"],

        [/"/, "string", "@string"],
        [/'(@escapes|[^\\'])'/, "string"],

        [/->|\.\.|<<=|>>=|[-+*/%&|]=|<<|>>|==|~=|!=|<=|>=|[-+*/%&|~<>=]/, "operator"],
        [/[()[\]{}]/, "@brackets"],
        [/[,.:;]/, "delimiter"]
      ],

      common: [
        [/\s+/, "white"],
        [/--\[\[/, "comment", "@comment"],
        [/--.*$/, "comment"]
      ],

      comment: [
        [/[^\]]+/, "comment"],
        [/\]\]/, "comment", "@pop"],
        [/\]/, "comment"]
      ],

      // --- A string ends with its line, closed or not
      string: [
        [/[^\\"]+$/, "string.invalid", "@pop"],
        [/[^\\"]+/, "string"],
        [/@escapes/, "string.escape"],
        [/\\./, "string.escape.invalid"],
        [/\\$/, "string.invalid", "@pop"],
        [/"/, "string", "@pop"]
      ],

      asm: [
        [/^\s*end\b/, "keyword", "@pop"],
        [/;.*$/, "comment"],
        [/^\s*[a-zA-Z_.@][\w.@]*:/, "identifier"],
        [/\s+/, "white"],
        [/[aA][fF]'/, "register"],
        [/\.?[a-zA-Z_][\w.@]*/, {
          cases: { "@mnemonics": "keyword", "@registers": "register", "@directives": "directive", "@default": "identifier" }
        }],
        [/(\$|#|0[xX])[0-9a-fA-F]+\b/, "number.hex"],
        [/\d[0-9a-fA-F]*[hH]\b/, "number.hex"],
        [/%[01]+\b|0[bB][01]+\b|[01]+[bB]\b|\d+/, "number"],
        [/"[^"]*"|'[^']*'/, "string"],
        [/[-+*/&|^~<>=!$]/, "operator"],
        [/[()[\]{}]/, "@brackets"],
        [/[,.:]/, "delimiter"]
      ]
    }
  }
};
