import { describe, expect, it } from "vitest";

import {
  describeMbc2PlacementProblem,
  isMbc2PlacementProblem,
  mbc2AutobootImage,
  mbc2HexSegments,
  placeMbc2Code
} from "@common/mbc2/codePlacement";
import { mbc2ExportFormatOf, mbc2FormatProblem } from "@renderer/appIde/utils/mbc2-code";
import { formatOptionsFor } from "@renderer/appIde/dialogs/exportCode/ExportCodeModel";

/* The Z80-MBC2's placement rules, and what its exports hold (`dev/plans/Z80_MBC2_PLAN.md` §3.6, D11). */

const seg = (startAddress: number, length = 4, first = 1) => ({
  startAddress,
  emittedCode: Array.from({ length }, (_, i) => first + i)
});
const place = (segments: ReturnType<typeof seg>[], entry?: number) => {
  const placed = placeMbc2Code(segments, entry);
  if (isMbc2PlacementProblem(placed)) throw new Error(describeMbc2PlacementProblem(placed));
  return placed;
};

describe("Z80-MBC2 code placement", () => {
  it("takes code anywhere in the 64K", () => {
    expect(place([seg(0)]).entry).toBe(0);
    expect(place([seg(0xfffc)], 0xfffc).entry).toBe(0xfffc);
    expect(place([seg(3), seg(0x8000)], 0x8000).entry).toBe(0x8000);
  });

  it("starts at the lowest address without an entry", () => {
    expect(place([seg(0x8000), seg(0x4000)]).entry).toBe(0x4000);
  });

  it("refuses an empty program, one past the end, and code where the jump goes", () => {
    expect(placeMbc2Code([], 0)).toEqual({ code: "empty" });
    expect(placeMbc2Code([seg(0xfffe)], 0xfffe)).toEqual({ code: "beyond", address: 0xfffe });
    expect(placeMbc2Code([seg(2), seg(0x8000)], 0x8000)).toEqual({ code: "jump", address: 2, entry: 0x8000 });
  });

  it("puts the entry first in a HEX file, splitting its segment", () => {
    expect(mbc2HexSegments(place([seg(0x4000), seg(0x5000)], 0x5002))).toEqual([
      { startAddress: 0x5002, emittedCode: [3, 4] },
      seg(0x4000),
      { startAddress: 0x5000, emittedCode: [1, 2] }
    ]);
  });

  it("refuses a HEX file that reaches iLoad, and allows the last byte below it", () => {
    expect(mbc2HexSegments(place([seg(0xfcec)], 0xfcec))).toHaveLength(1);
    expect(mbc2HexSegments(place([seg(0xfced)], 0xfced))).toEqual({ code: "iload", address: 0xfcf0 });
  });

  it("makes AUTOBOOT.BIN from 0000h, padded", () => {
    expect(Array.from(mbc2AutobootImage(place([seg(5, 2)], 6)))).toEqual([0xc3, 6, 0, 0, 0, 1, 2]);
    expect(Array.from(mbc2AutobootImage(place([seg(0, 2)], 0)))).toEqual([1, 2]);
  });
});

describe("Z80-MBC2 export formats", () => {
  it("is Intel HEX, a binary or a CP/M program, for its model or on the running machine", () => {
    expect([mbc2ExportFormatOf(14, "sp48"), mbc2ExportFormatOf(undefined, "mbc2"), mbc2ExportFormatOf(1, "mbc2")]).toEqual([
      "hex",
      "hex",
      undefined
    ]);
    expect([mbc2FormatProblem(undefined), mbc2FormatProblem("hex"), mbc2FormatProblem("bin")]).toEqual([undefined, undefined, undefined]);
    expect(mbc2FormatProblem("tap")).toContain("tap");
    expect(formatOptionsFor("mbc2").map((o) => o.value)).toEqual(["hex", "bin", "com"]);
    expect(mbc2FormatProblem("com")).toBeUndefined();
  });
});
