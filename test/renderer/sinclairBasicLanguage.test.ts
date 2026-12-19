import { describe, expect, it } from "vitest";

import { customLanguagesRegistry, fileTypeRegistry } from "@renderer/registry";
import { sinclairBasicLanguageProvider } from "@renderer/appIde/project/sinclairBasicLanguageProvider";

/*
 * The Sinclair BASIC listing's editor language (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D1, §7):
 * registered for `.sbas`, no breakpoints (D7), and its tokenizer's rules run over listing lines the
 * way Monaco's Monarch runs them (first rule that matches at the position wins).
 */

type Rule = [RegExp | string, unknown, string?];

/** The tokens of one line: [text, token] pairs, white space left out */
function tokens (line: string): [string, string][] {
  const def = sinclairBasicLanguageProvider.languageDef as { escapes: RegExp; tokenizer: Record<string, Rule[]> };
  const sticky = (re: RegExp | string) => {
    const source = (typeof re === "string" ? re : re.source).replace(/@escapes/g, def.escapes.source);
    return new RegExp(source, "y");
  };
  const out: [string, string][] = [];
  const states = ["root"];
  let pos = 0;
  while (pos < line.length) {
    const rules = def.tokenizer[states[states.length - 1]];
    let matched = false;
    for (const [re, action] of rules) {
      const regex = sticky(re);
      // --- `^` matches only at the start of the line, as in Monarch
      if (regex.source.startsWith("^") && pos > 0) continue;
      regex.lastIndex = pos;
      const m = regex.exec(line);
      if (!m || m[0].length === 0) continue;
      const token = typeof action === "string" ? action : (action as { token: string; next?: string }).token;
      const next = typeof action === "string" ? undefined : (action as { next?: string }).next;
      if (token !== "white") out.push([m[0], token]);
      if (next === "@pop") states.pop();
      else if (next) states.push(next.replace(/^@/, ""));
      pos += m[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      out.push([line[pos], ""]);
      pos++;
    }
  }
  return out;
}

describe("Sinclair BASIC listing language", () => {
  it("is the language of .sbas files, without breakpoints", () => {
    const entry = fileTypeRegistry.find((e) => e.pattern === ".sbas");
    expect(entry).toMatchObject({ subType: "sinclairbas", icon: "file-sinclairbas" });
    expect(customLanguagesRegistry).toContain(sinclairBasicLanguageProvider);
    expect(sinclairBasicLanguageProvider).toMatchObject({ id: "sinclairbas", supportsBreakpoints: false, compiler: "SinclairBasicCompiler" });
  });

  it("colours a line: number, keywords, names, strings, operators", () => {
    expect(tokens('10 FOR i=1 TO 10: PRINT AT 1,i;"x": NEXT i')).toEqual([
      ["10", "number"],
      ["FOR", "statement"],
      ["i", "identifier"],
      ["=", "operator"],
      ["1", "number"],
      ["TO", "statement"],
      ["10", "number"],
      [":", ""],
      ["PRINT", "statement"],
      ["AT", "function"],
      ["1", "number"],
      [",", ""],
      ["i", "identifier"],
      [";", ""],
      ['"', "string.quote"],
      ["x", "string"],
      ['"', "string.quote"],
      [":", ""],
      ["NEXT", "statement"],
      ["i", "identifier"]
    ]);
  });

  it("knows the keywords in any case and spacing, the longest first", () => {
    expect(tokens("20 go sub 100: GOTO 20")).toEqual([
      ["20", "number"],
      ["go sub", "statement"],
      ["100", "number"],
      [":", ""],
      ["GOTO", "statement"],
      ["20", "number"]
    ]);
    expect(tokens("30 LET a$=INKEY$").map((t) => t[1])).toEqual(["number", "statement", "identifier", "operator", "function"]);
    // --- A name that starts like a keyword is a name
    expect(tokens("40 LET total=tox").slice(2, 5)).toEqual([["total", "identifier"], ["=", "operator"], ["tox", "identifier"]]);
    expect(tokens('50 PLAY "c": SPECTRUM').map((t) => t[1])).toContain("statement");
  });

  it("colours REM, comments, directives, labels and escapes", () => {
    expect(tokens('10 REM a "PRINT" here')).toEqual([["10", "number"], ['REM a "PRINT" here', "comment"]]);
    expect(tokens("# a comment")).toEqual([["# a comment", "comment"]]);
    expect(tokens("#!autostart 10")).toEqual([["#!autostart 10", "directive"]]);
    expect(tokens("@loop: GO TO @loop")).toEqual([["@loop:", "label"], ["GO TO", "statement"], ["@loop", "label"]]);
    expect(tokens('10 PRINT "\\a\\{16}\\::"')).toEqual([
      ["10", "number"],
      ["PRINT", "statement"],
      ['"', "string.quote"],
      ["\\a", "escape"],
      ["\\{16}", "escape"],
      ["\\::", "escape"],
      ['"', "string.quote"]
    ]);
  });
});
