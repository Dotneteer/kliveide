import { describe, expect, it } from "vitest";

import { cbmBasicPointerBytes, cbmBasicStub, cbmRunCommand, isBasicProgram } from "@common/commodore/basicProgram";
import {
  isC64PlacementProblem,
  placeC64Code,
  type C64Placement
} from "@common/commodore/codePlacement";

/* Where Run puts C64 code and how it starts it (COMMODORE_PLAN.md Phase 7b) */
describe("C64 code placement", () => {
  const seg = (startAddress: number, ...emittedCode: number[]) => ({ startAddress, emittedCode });

  it("refuses an empty build and the processor port", () => {
    expect(placeC64Code([], undefined)).toEqual({ code: "empty" });
    expect(placeC64Code([seg(0x0001, 0)], undefined)).toEqual({ code: "processorPort", address: 1 });
  });

  it("types SYS with the entry, or the lowest segment", () => {
    const placement = placeC64Code([seg(0xc100, 0x60), seg(0xc000, 0x60)], undefined) as C64Placement;
    expect(cbmRunCommand(placement)).toBe("SYS 49152\r");
    expect(cbmRunCommand(placeC64Code([seg(0xc000, 0x60)], 0xc010) as C64Placement)).toBe("SYS 49168\r");
    // --- Above BASIC's space: the pointers stay
    expect(placement.basicEnd).toBeUndefined();
    expect(cbmBasicPointerBytes(placement)).toEqual([]);
  });

  it("types RUN for a BASIC stub at $0801 and moves BASIC's pointers past the code", () => {
    const code = [...cbmBasicStub(0x0801), 0xee, 0x20, 0xd0, 0x60];
    const placement = placeC64Code([seg(0x0801, ...code)], undefined);
    expect(isC64PlacementProblem(placement)).toBe(false);
    const p = placement as C64Placement;
    expect(p.basicProgram).toBe(true);
    expect(cbmRunCommand(p)).toBe("RUN\r");
    const end = 0x0801 + code.length;
    expect(p.basicEnd).toBe(end);
    expect(cbmBasicPointerBytes(p)).toEqual([
      [0x2d, end & 0xff], [0x2e, end >> 8],
      [0x2f, end & 0xff], [0x30, end >> 8],
      [0x31, end & 0xff], [0x32, end >> 8],
      [0xae, end & 0xff], [0xaf, end >> 8]
    ]);
  });

  it("knows a BASIC program from code at $0801", () => {
    expect(isBasicProgram(cbmBasicStub(0x0801), 0x0801)).toBe(true);
    expect(isBasicProgram([0xa9, 0x00, 0x8d, 0x20, 0xd0, 0x60], 0x0801)).toBe(false);
    expect(isBasicProgram([0x00, 0x00], 0x0801)).toBe(false);
  });

  it("counts BASIC's end only below $A000", () => {
    const p = placeC64Code([seg(0x9ffe, 1, 2, 3, 4)], undefined) as C64Placement;
    expect(p.basicEnd).toBe(0xa000);
  });

  it("builds the stub of the research pack's example", () => {
    expect(Array.from(cbmBasicStub(0x0801))).toEqual([0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x31, 0x00, 0x00, 0x00]);
    expect(Array.from(cbmBasicStub(0x0801, 49152)).slice(5, 10)).toEqual([..."49152"].map((c) => c.charCodeAt(0)));
  });
});
