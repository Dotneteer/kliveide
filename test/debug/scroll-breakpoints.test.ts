import { describe, expect, it } from "vitest";
import { DebugSupport } from "@emu/machines/DebugSupport";

function withLines(...lines: number[]): DebugSupport {
  const ds = new DebugSupport();
  for (const line of lines) ds.addBreakpoint({ resource: "code/a.asm", line, exec: true });
  return ds;
}
const linesOf = (ds: DebugSupport) => ds.breakpoints.map((bp) => bp.line).sort((a, b) => a! - b!);

describe("scrollBreakpoints", () => {
  it("keeps breakpoints on neighbouring lines when lines are inserted above", () => {
    for (const lines of [[5, 6, 7], [7, 6, 5]]) {
      const ds = withLines(...lines);
      ds.scrollBreakpoints({ resource: "code/a.asm", line: 2 }, 1);
      expect(linesOf(ds)).toEqual([6, 7, 8]);
    }
  });

  it("keeps them when lines are removed above, in whatever order they were set", () => {
    for (const lines of [[5, 6, 7], [7, 6, 5]]) {
      const ds = withLines(2, ...lines);
      ds.scrollBreakpoints({ resource: "code/a.asm", line: 3 }, -1, 2, 3);
      expect(linesOf(ds)).toEqual([4, 5, 6]);
    }
  });
});
