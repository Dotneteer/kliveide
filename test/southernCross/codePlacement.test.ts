import { describe, expect, it } from "vitest";

import { isScPlacementProblem, placeScCode } from "@common/southernCross/codePlacement";

const seg = (startAddress: number, length: number) => ({ startAddress, emittedCode: new Uint8Array(length) });

describe("Southern Cross code placement", () => {
  it("allows 2000h-37FFh with no warning", () => {
    const p = placeScCode([seg(0x2000, 0x1800)], undefined);
    expect(isScPlacementProblem(p)).toBe(false);
    if (!isScPlacementProblem(p)) {
      expect(p.entry).toBe(0x2000);
      expect(p.stackAreaUse).toBeUndefined();
    }
  });

  it("warns about the monitor's stack area, 3800h-3BFFh", () => {
    const p = placeScCode([seg(0x3700, 0x200)], 0x3700);
    expect(isScPlacementProblem(p) ? undefined : p.stackAreaUse).toBe(0x3800);
  });

  it("refuses the ROM, the monitor's top 1K and the empty address space", () => {
    expect(placeScCode([seg(0x1fff, 2)], undefined)).toEqual({ code: "rom", address: 0x1fff });
    expect(placeScCode([seg(0x3b00, 0x101)], undefined)).toEqual({ code: "monitor", address: 0x3c00 });
    expect(placeScCode([seg(0x3ff0, 0x20)], undefined)).toEqual({ code: "noMemory", address: 0x4000 });
    expect(placeScCode([seg(0x2000, 0)], undefined)).toEqual({ code: "empty" });
  });

  it("starts at .ent, else at the lowest segment", () => {
    const p = placeScCode([seg(0x2400, 4), seg(0x2100, 4)], undefined);
    expect(isScPlacementProblem(p) ? 0 : p.entry).toBe(0x2100);
    const q = placeScCode([seg(0x2400, 4)], 0x2402);
    expect(isScPlacementProblem(q) ? 0 : q.entry).toBe(0x2402);
  });
});
