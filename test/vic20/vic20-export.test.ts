import { describe, expect, it } from "vitest";

import { cbmBasicStub } from "@common/commodore/basicProgram";
import { CbmDosFileSystem } from "@common/diskfs/cbmdos";
import { cbmBlockPayload, decodeCbmTape, readTap, tapPulses, TAP_PLATFORM_VIC20, type TapImage } from "@emu/machines/commodore/TapFile";
import { readVic20Cartridge } from "@emu/machines/commodore/vic20/Vic20CartFile";
import { formatOptionsFor } from "@renderer/appIde/dialogs/exportCode/ExportCodeModel";
import { cbmFormatProblem, cbmTargetOfMachine } from "@renderer/appIde/utils/cbm-code";

/* VIC-20 code as .prg, .d64, .tap and .crt (VIC20.md step 9k) */

const vic20 = cbmTargetOfMachine("vic20")!;
const seg = (startAddress: number, emittedCode: number[]) => ({ startAddress, emittedCode });
const dataOf = (file: { data: Uint8Array } | { error: string }) => {
  if ("error" in file) throw new Error(file.error);
  return file.data;
};
/** For a VIC-20 with 8K or more, whatever runs now */
const build = { segments: [seg(0x1201, [...cbmBasicStub(0x1201), 0x60])] };
const prg = [0x01, 0x12, ...cbmBasicStub(0x1201), 0x60];

describe("VIC-20 export", () => {
  it("writes the PRG, and a D64 with it", () => {
    expect(Array.from(dataOf(vic20.exportFile("prg", build, "x")))).toEqual(prg);
    expect(Array.from(new CbmDosFileSystem(dataOf(vic20.exportFile("d64", build, "game"))).read("GAME"))).toEqual(prg);
  });

  it("writes a VIC-20 tape, a BASIC program as SAVE writes it and other code for its own address", () => {
    const headerOf = (segments: ReturnType<typeof seg>[]) => {
      const tap = readTap(dataOf(vic20.exportFile("tap", { segments }, "game")), TAP_PLATFORM_VIC20) as TapImage;
      return cbmBlockPayload(decodeCbmTape(tapPulses(tap.data, tap.version))[0])!;
    };
    expect(headerOf(build.segments).slice(0, 3)).toEqual([1, 0x01, 0x12]);
    expect(headerOf([seg(0x1800, [0x60])]).slice(0, 3)).toEqual([3, 0x00, 0x18]);
  });

  it("writes a cartridge an 8K chip per block, which the machine reads back", () => {
    const file = dataOf(vic20.exportFile("crt", { segments: [seg(0xa000, [1, 2]), seg(0x3fff, [3, 4])] }, "game"));
    const image = readVic20Cartridge(file, "game.crt");
    if ("problem" in image) throw new Error(image.problem);
    expect(image.name).toBe("GAME");
    expect(image.chips.map(({ address, data }) => [address, data.length])).toEqual([[0x2000, 0x2000], [0x4000, 0x2000], [0xa000, 0x2000]]);
    expect([image.chips[0].data[0x1fff], image.chips[1].data[0], image.chips[2].data[1], image.chips[2].data[2]]).toEqual([3, 4, 2, 0xff]);
  });

  it("says what cannot be exported", () => {
    const errorOf = (format: "prg" | "crt", ...segments: ReturnType<typeof seg>[]) =>
      (vic20.exportFile(format, { segments }, "x") as { error?: string }).error;
    expect(errorOf("prg", seg(0x1800, [1]), seg(0xa000, [1]))).toMatch(/from \$1800 to \$A000/);
    expect(errorOf("prg", seg(0xc000, [1]))).toMatch(/no RAM at \$C000/);
    expect(errorOf("crt", seg(0x1001, [1]))).toMatch(/\$1001/);
    expect(errorOf("crt")).toBeDefined();
    expect(cbmFormatProblem(vic20, "tzx")).toMatch(/VIC-20/);
    expect(cbmFormatProblem(vic20, "hex")).toBeUndefined();
  });

  it("offers the formats in the dialog", () => {
    expect(formatOptionsFor("vic20").map((o) => o.value)).toEqual(["prg", "d64", "c64tap", "crt", "lbl", "hex"]);
  });
});
