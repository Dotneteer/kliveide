import { describe, expect, it } from "vitest";
import { asm6502LanguageProvider } from "@renderer/appIde/project/asm6502LanguageProvider";
import { M6502_ALIASES, M6502_MNEMONICS } from "@main/m6502-compiler/m6502-opcodes";

/*
 * The Klive 6502 syntax highlighter (`asm6502LanguageProvider`). The definition is a plain Monarch
 * object; `tokenize` applies its root state's rules as Monarch does (first match wins, `cases` look the
 * word up in the lists), which is enough for one-line sources.
 */

const langDef = asm6502LanguageProvider.languageDef as any;

function resolve(action: any, word: string): string {
  if (typeof action === "string") return action;
  if (action.cases) {
    for (const [key, value] of Object.entries(action.cases)) {
      if (key === "@default") return resolve(value, word);
      if (key.startsWith("@") && (langDef[key.slice(1)] as string[] | undefined)?.includes(word)) {
        return resolve(value, word);
      }
    }
    return "";
  }
  return action.token ?? "";
}

/** The [text, token] pairs of a line, whitespace left out */
function tokenize(line: string): [string, string][] {
  const rules: any[] = [];
  for (const rule of langDef.tokenizer.root) {
    if (rule.include) rules.push(...langDef.tokenizer[rule.include.slice(1)]);
    else rules.push(rule);
  }
  const result: [string, string][] = [];
  let pos = 0;
  while (pos < line.length) {
    let matched = false;
    for (const [pattern, action] of rules) {
      const source = pattern.source.replace(/@(\w+)/g, (_: string, name: string) => langDef[name].source);
      const re = new RegExp(source, "y");
      re.lastIndex = pos;
      const m = re.exec(line);
      if (!m || m[0].length === 0) continue;
      const token = resolve(action, m[0]);
      if (token !== "white") result.push([m[0], token]);
      pos += m[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      result.push([line[pos], ""]);
      pos++;
    }
  }
  return result;
}

describe("6502 syntax highlighting", () => {
  it("colours an instruction with an immediate low byte", () => {
    expect(tokenize("Start: lda #<Message ; comment")).toEqual([
      ["Start", "identifier"],
      [":", "operator"],
      ["lda", "keyword"],
      ["#", "operator"],
      ["<", "operator"],
      ["Message", "identifier"],
      ["; comment", "comment"]
    ]);
  });

  it("colours the indexed and indirect forms", () => {
    expect(tokenize("sta ($fb),Y")).toEqual([
      ["sta", "keyword"],
      ["(", "@brackets"],
      ["$fb", "number"],
      [")", "@brackets"],
      [",", ""],
      ["Y", "register"]
    ]);
    expect(tokenize("ldx #>Message")).toEqual([
      ["ldx", "keyword"],
      ["#", "operator"],
      [">", "operator"],
      ["Message", "identifier"]
    ]);
    expect(tokenize("ASL A")).toEqual([
      ["ASL", "keyword"],
      ["A", "register"]
    ]);
  });

  it("colours undocumented mnemonics and aliases apart", () => {
    expect(tokenize("lax $12")[0]).toEqual(["lax", "keyword.undocumented"]);
    expect(tokenize("ISB $12")[0]).toEqual(["ISB", "keyword.undocumented"]);
    expect(tokenize("nop")[0]).toEqual(["nop", "keyword"]);
  });

  it("knows every mnemonic the assembler knows, and no Z80 one", () => {
    for (const mnemonic of [...M6502_MNEMONICS, ...Object.keys(M6502_ALIASES)]) {
      expect(tokenize(mnemonic)[0][1], mnemonic).toMatch(/^keyword/);
      expect(tokenize(mnemonic.toUpperCase())[0][1], mnemonic).toMatch(/^keyword/);
    }
    expect(tokenize("ld hl,de").map(([, t]) => t)).toEqual(["identifier", "identifier", "", "identifier"]);
  });

  it("colours pragmas, statements, directives and functions from the core", () => {
    expect(tokenize(".org $0801")).toEqual([
      [".org", "pragma"],
      ["$0801", "number"]
    ]);
    expect(tokenize(".macro")[0]).toEqual([".macro", "statement"]);
    expect(tokenize("#ifdef DEBUG")[0]).toEqual(["#ifdef", "keyword"]);
    expect(tokenize("#if 1")[0]).toEqual(["#if", "keyword"]);
    expect(tokenize(".defb textof(lda)")[1]).toEqual(["textof", "function"]);
    expect(langDef.pragmas).not.toContain(".savenex");
    expect(langDef.pragmas).not.toContain(".bank");
  });

  it("colours the 6502 literals", () => {
    expect(tokenize(".defb $1F, %0101, 0x10, 10h, 'A', 12").filter(([, t]) => t !== "" && t !== "pragma")).toEqual([
      ["$1F", "number"],
      ["%0101", "number"],
      ["0x10", "number"],
      ["10h", "number"],
      ["'A'", "string"],
      ["12", "number"]
    ]);
  });

  it("colours a macro parameter", () => {
    // --- The parameter's name and `}}` are the macroParam state's (not run here)
    expect(tokenize("lda {{value}}")[1]).toEqual(["{{", "macroparam"]);
    expect(langDef.tokenizer.macroParam[0]).toEqual([/}}/, "macroparam", "@pop"]);
  });
});
