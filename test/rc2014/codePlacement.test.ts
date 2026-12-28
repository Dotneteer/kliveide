import { describe, expect, it } from "vitest";

import {
  describeRc2014PlacementProblem,
  isRc2014PlacementProblem,
  placeRc2014Code,
  rc2014EpromImage,
  rc2014RomImage
} from "@common/rc2014/codePlacement";
import { isRc2014Build, rc2014ExportFile, rc2014FormatProblem } from "@renderer/appIde/utils/rc2014-code";
import { formatOptionsFor } from "@renderer/appIde/dialogs/exportCode/ExportCodeModel";
import { buildExportCodeCommand } from "@renderer/appIde/dialogs/exportCode/exportCodeCommand";

/* The RC2014's placement rules, and what its exports hold (`dev/plans/RC2014_PLAN.md` §3.7, D11, D12). */

const seg = (startAddress: number, length = 4) => ({
  startAddress,
  emittedCode: Array.from({ length }, (_, i) => 1 + (i & 0x7f))
});
const place = (segments: ReturnType<typeof seg>[], entry?: number) => {
  const placed = placeRc2014Code(segments, entry);
  if (isRc2014PlacementProblem(placed)) throw new Error(describeRc2014PlacementProblem(placed));
  return placed;
};

describe("RC2014 code placement", () => {
  it("takes code in the RAM below the monitor's data", () => {
    expect(place([seg(0x9000), seg(0x8000)])).toMatchObject({ target: "ram", entry: 0x8000 });
    expect(place([seg(0x8000), seg(0xfbfc)], 0xfbfc)).toMatchObject({ target: "ram", entry: 0xfbfc });
  });

  it("takes code from 0000h as the ROM", () => {
    expect(place([seg(0), seg(0x1ffc)])).toMatchObject({ target: "rom", entry: 0 });
    expect(place([seg(0)], 0)).toMatchObject({ target: "rom", entry: 0 });
  });

  it.each([
    [[], undefined, { code: "empty" }],
    [[seg(0xfbfd)], undefined, { code: "monitor", address: 0xfc00 }],
    [[seg(0), seg(0x8000)], undefined, { code: "mixed", address: 0x8000 }],
    [[seg(0x4000)], undefined, { code: "noMemory", address: 0x4000 }],
    [[seg(0x1ffd)], undefined, { code: "romEnd", size: 0x2000 }],
    [[seg(0x100)], undefined, { code: "romStart", address: 0x100 }],
    [[seg(0)], 2, { code: "romEntry", entry: 2 }]
  ])("refuses what the machine cannot start (%#)", (segments, entry, problem) => {
    const placed = placeRc2014Code(segments, entry);
    expect(placed).toEqual(problem);
    expect(describeRc2014PlacementProblem(placed as any)).not.toContain("{");
  });

  it("takes a longer ROM where the kit's jumpers allow one, and puts it at a multiple of its size", () => {
    const long = placeRc2014Code([seg(0), seg(0x2ffc, 8)], undefined, 0x4000) as any;
    expect(rc2014RomImage(long).length).toBe(0x4000);
    const chip = rc2014EpromImage(long, 5);
    expect([chip[0x8000], chip[0xa000]]).toEqual([1, 255]);
    expect(placeRc2014Code([seg(0), seg(0x3ffd)], undefined, 0x4000)).toEqual({ code: "romEnd", size: 0x4000 });
    expect(rc2014RomImage(placeRc2014Code([seg(0), seg(0x7ffc)], undefined, 0x8000) as any).length).toBe(0x8000);
  });

  it("fills a ROM with FFh, and an EPROM's other banks", () => {
    const rom = rc2014RomImage(place([seg(0, 2), seg(8, 1)]));
    expect([rom.length, ...rom.slice(0, 10)]).toEqual([0x2000, 1, 2, 255, 255, 255, 255, 255, 255, 1, 255]);
    const chip = rc2014EpromImage(place([seg(0, 2)]), 3);
    expect([chip.length, chip[0], chip[0x6000], chip[0x6001], chip[0x6002]]).toEqual([0x10000, 255, 1, 2, 255]);
  });
});

describe("RC2014 exports", () => {
  it("belong to .model RC2014, or to no model on a running RC2014", () => {
    expect([isRc2014Build(15, "sp48"), isRc2014Build(undefined, "rc2014"), isRc2014Build(1, "rc2014")]).toEqual([true, true, false]);
    expect([rc2014FormatProblem(undefined), rc2014FormatProblem("bin")]).toEqual([undefined, undefined]);
    expect(rc2014FormatProblem("tap")).toContain("tap");
  });

  it("writes Intel HEX for either kind, and a ROM image for a ROM only", () => {
    expect(rc2014ExportFile("hex", { segments: [seg(0x8000, 1)] })).toEqual({ text: ":01800000017E\r\n:00000001FF\r\n" });
    expect(rc2014ExportFile("bin", { segments: [seg(0x8000, 1)] })).toMatchObject({ error: expect.stringContaining("$0000") });
  });

  it("are the dialog's formats, the ROM image with its bank", () => {
    expect(formatOptionsFor("rc2014").map((o) => o.value)).toEqual(["hex", "rc2014bin", "com"]);
    const options = { formatId: "rc2014bin", exportFolder: "", exportName: "prog", romBank: "6" } as any;
    expect(buildExportCodeCommand(options)).toEqual({ command: `expc "prog.bin" -f bin -bank 6`, fullFilename: "prog.bin" });
  });
});
