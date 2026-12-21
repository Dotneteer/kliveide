import { describe, expect, it } from "vitest";
import { getExternalTextChange, splitLines } from "@renderer/features/editor/externalTextChange";

const diff = (a: string, b: string) => getExternalTextChange(splitLines(a), splitLines(b));
const apply = (a: string, b: string) => {
  const lines = splitLines(a);
  const change = diff(a, b);
  if (change) lines.splice(change.startLine - 1, change.removedLines, ...change.newLines);
  return lines.join("\n");
};

describe("getExternalTextChange", () => {
  it("finds no change in the same lines, whatever their ends and byte order mark", () => {
    expect(diff("a\nb", "a\nb")).toBeUndefined();
    expect(diff("a\nb", "\ufeffa\r\nb")).toBeUndefined();
  });

  it("replaces only the lines that differ", () => {
    expect(diff("a\nb\nc\nd", "a\nX\nY\nc\nd")).toEqual({
      startLine: 2,
      removedLines: 1,
      newLines: ["X", "Y"],
      lineCount: 5
    });
  });

  it("handles repeated lines without overlapping head and tail", () => {
    expect(diff("a\na", "a\na\na")).toEqual({ startLine: 3, removedLines: 0, newLines: ["a"], lineCount: 3 });
    expect(diff("a\na\na", "a\na")).toEqual({ startLine: 3, removedLines: 1, newLines: [], lineCount: 2 });
  });

  it("turns the old text into the new one", () => {
    const texts = ["", "a", "a\n", "\n", "a\nb\nc", "c\nb\na", "b\nc", "a\nc", "a\nb\nc\n", "x\na\nb\nc"];
    for (const a of texts) for (const b of texts) expect(apply(a, b)).toBe(b);
  });
});
