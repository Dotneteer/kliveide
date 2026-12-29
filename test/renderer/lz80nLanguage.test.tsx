import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { customLanguagesRegistry, fileTypeRegistry } from "@renderer/registry";
import { lz80nLanguageProvider } from "@renderer/appIde/project/lz80nLanguageProvider";

/* LZ80N's editor language, tokenized by Monaco itself. */
// --- What Monaco asks of a browser as it loads, and jsdom lacks
vi.hoisted(() => {
  Object.assign(document, { queryCommandSupported: () => false });
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }) });
});

beforeAll(() => {
  monaco.languages.register({ id: "lz80n" });
  monaco.languages.setMonarchTokensProvider("lz80n", lz80nLanguageProvider.languageDef!);
});

/** Each line's [text, token] pairs, white space left out */
function tokens(source: string): [string, string][][] {
  const lines = source.split("\n");
  return monaco.editor.tokenize(source, "lz80n").map((line, n) =>
    line
      .map((tok, i): [string, string] => [
        lines[n].slice(tok.offset, line[i + 1]?.offset).trim(),
        tok.type.replace(/\.lz80n$/, "")
      ])
      .filter(([text]) => text)
  );
}

describe("LZ80N editor language", () => {
  it("is the language of .lz80n build roots, without breakpoints", () => {
    expect(fileTypeRegistry.find((e) => e.pattern === ".lz80n")).toMatchObject({ subType: "lz80n", icon: "file-lz80n", canBeBuildRoot: true });
    expect(customLanguagesRegistry).toContain(lz80nLanguageProvider);
    expect(lz80nLanguageProvider).toMatchObject({ id: "lz80n", supportsBreakpoints: false, compiler: "Lz80nCompiler" });
  });

  it("colours declarations, types and calls", () => {
    expect(tokens("function square(byte x) -> word\nconst LIMIT = 10\nclass Ball extends Shape\nBall balls[4]\nfixed speed = 1.25")).toEqual([
      [["function", "keyword"], ["square", "function"], ["(", "delimiter.parenthesis"], ["byte", "type"], ["x", "identifier"], [")", "delimiter.parenthesis"], ["->", "operator"], ["word", "type"]],
      [["const", "keyword"], ["LIMIT", "constant"], ["=", "operator"], ["10", "number"]],
      [["class", "keyword"], ["Ball", "type"], ["extends", "keyword"], ["Shape", "type"]],
      [["Ball", "type"], ["balls", "identifier"], ["[", "delimiter.square"], ["4", "number"], ["]", "delimiter.square"]],
      [["fixed", "type"], ["speed", "identifier"], ["=", "operator"], ["1.25", "number"]]
    ]);
  });

  it("colours a shift as one operator, casts as types and the hardware arrays", () => {
    expect(tokens("x = byte(y >> 3) << 1\nnextreg[$07] = 0b11")).toEqual([
      [["x", "identifier"], ["=", "operator"], ["byte", "type"], ["(", "delimiter.parenthesis"], ["y", "identifier"], [">>", "operator"], ["3", "number"], [")", "delimiter.parenthesis"], ["<<", "operator"], ["1", "number"]],
      [["nextreg", "support.function"], ["[", "delimiter.square"], ["$07", "number.hex"], ["]", "delimiter.square"], ["=", "operator"], ["0b11", "number"]]
    ]);
  });

  it("carries block comments over lines and ends strings with their line", () => {
    const lines = tokens('--[[ one\n two ]] end\nprint("a\\n", "b\nend -- done');
    expect(lines[0].every(([, t]) => t === "comment")).toBe(true);
    expect(lines[1].at(-1)).toEqual(["end", "keyword"]);
    expect(lines[2]).toContainEqual(["\\n", "string.escape"]);
    expect(lines[2].at(-1)).toEqual(["b", "string.invalid"]);
    expect(lines[3]).toEqual([["end", "keyword"], ["-- done", "comment"]]);
  });

  it("switches to Z80N assembly inside asm ... end", () => {
    expect(tokens("asm\nloop: LD a,(hl) ; read\n  nextreg $07,3\n  db 1\nend\nprint(1)")).toEqual([
      [["asm", "keyword"]],
      [["loop:", "identifier"], ["LD", "keyword"], ["a", "register"], [",", "delimiter"], ["(", "delimiter.parenthesis"], ["hl", "register"], [")", "delimiter.parenthesis"], ["; read", "comment"]],
      [["nextreg", "keyword"], ["$07", "number.hex"], [",", "delimiter"], ["3", "number"]],
      [["db", "directive"], ["1", "number"]],
      [["end", "keyword"]],
      [["print", "function"], ["(", "delimiter.parenthesis"], ["1", "number"], [")", "delimiter.parenthesis"]]
    ]);
  });
});
