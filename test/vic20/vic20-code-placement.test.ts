import { describe, expect, it } from "vitest";

import { cbmBasicPointerBytes, cbmBasicStub, cbmRunCommand, type CbmPlacement } from "@common/commodore/basicProgram";
import {
  describeVic20PlacementProblem,
  isVic20PlacementProblem,
  placeVic20Code,
  placeVic20Export,
  vic20FitForProgram,
  vic20PresetFor
} from "@common/commodore/vic20CodePlacement";
import {
  VIC20_RAM_3K,
  VIC20_RAM_BLK1,
  VIC20_RAM_BLK2,
  VIC20_RAM_BLK3,
  VIC20_RAM_BLK5,
  VIC20_RAM_PRESETS
} from "@emu/machines/commodore/vic20/vic20MachineInfo";

/* Where Run puts VIC-20 code, and what it refuses, by the RAM fitted (VIC20.md §5, D-9.3) */

const seg = (startAddress: number, code: ArrayLike<number>) => ({ startAddress, emittedCode: Array.from(code) });
const bytes = (length: number) => new Array<number>(length).fill(0xea);
/** A BASIC stub at `address` with `length` bytes of code after it */
const program = (address: number, length = 4) => seg(address, [...cbmBasicStub(address), ...bytes(length)]);
const place = (segments: ReturnType<typeof seg>[], ram = 0, cartridge = 0) => placeVic20Code(segments, undefined, ram, cartridge);

describe("VIC-20 code placement", () => {
  it.each([
    [0, 0x1001],
    [VIC20_RAM_3K, 0x0401],
    [VIC20_RAM_BLK1, 0x1201],
    [VIC20_RAM_3K | VIC20_RAM_BLK1, 0x1201],
    // --- Without BLK1 the blocks above it are no use to BASIC
    [VIC20_RAM_BLK2 | VIC20_RAM_BLK5, 0x1001]
  ])("runs a BASIC stub where BASIC starts with RAM blocks %i", (ram, start) => {
    const placement = place([program(start)], ram) as CbmPlacement;
    expect(isVic20PlacementProblem(placement)).toBe(false);
    expect(placement.basicProgram).toBe(true);
    expect(cbmRunCommand(placement)).toBe("RUN\r");
    const end = start + cbmBasicStub(start).length + 4;
    expect(placement.basicEnd).toBe(end);
    expect(cbmBasicPointerBytes(placement).slice(0, 2)).toEqual([[0x2d, end & 0xff], [0x2e, end >> 8]]);
  });

  it("refuses a BASIC stub that is not where BASIC starts, and names the expansion where it is", () => {
    expect(place([program(0x1001)], VIC20_RAM_BLK1)).toMatchObject({ code: "basicStart", address: 0x1001, start: 0x1201, preset: { id: "none" } });
    expect(place([program(0x1201)])).toMatchObject({ code: "basicStart", start: 0x1001, preset: { id: "8k" } });
    // --- The 3K is there, but BLK1 decides
    const problem = place([program(0x0401)], VIC20_RAM_3K | VIC20_RAM_BLK1);
    expect(problem).toMatchObject({ code: "basicStart", start: 0x1201, preset: { id: "3k" } });
    expect(describeVic20PlacementProblem(problem as never)).toBe(
      "The program's BASIC line is at $0401, but on this VIC-20 BASIC starts at $1201. Assemble the program with .org $1201, or set RAM expansion to 3K in Settings › Machine."
    );
  });

  it("names the smallest expansion that fits code the machine has no RAM for", () => {
    expect(place([program(0x0401)])).toMatchObject({ code: "needsRam", address: 0x0401, preset: { id: "3k" } });
    expect(place([program(0x1201, 0x1000)])).toMatchObject({ code: "needsRam", address: 0x2000, preset: { id: "8k" } });
    expect(place([seg(0x3ffe, bytes(4))], VIC20_RAM_BLK1)).toMatchObject({ code: "needsRam", address: 0x4000, preset: { id: "16k" } });
    expect(place([seg(0x6000, bytes(1))])).toMatchObject({ code: "needsRam", preset: { id: "24k" } });
    const problem = place([seg(0xa000, bytes(1))], VIC20_RAM_BLK1);
    expect(problem).toMatchObject({ code: "needsRam", address: 0xa000, preset: { id: "all" } });
    expect(describeVic20PlacementProblem(problem as never)).toBe(
      "The code needs RAM at $A000, which this VIC-20 does not have. To run it, set RAM expansion to All (35K) in Settings › Machine."
    );
  });

  it("says when no expansion helps a BASIC program: with more RAM, BASIC starts somewhere else", () => {
    expect(place([program(0x1001, 0x1000)])).toEqual({ code: "basicTooLong", start: 0x1001, address: 0x2000 });
    expect(place([program(0x0401), seg(0x2000, [1])], VIC20_RAM_3K)).toEqual({ code: "basicTooLong", start: 0x0401, address: 0x2000 });
    expect(vic20PresetFor([program(0x1001, 0x1000)])).toBeUndefined();
  });

  it("refuses the ROMs and the I/O chips on every machine, and takes data for the colour RAM", () => {
    expect(place([seg(0x8000, [1])], 0x1f)).toEqual({ code: "noRam", address: 0x8000 });
    expect(place([seg(0x7fff, [1, 2])], 0x1f)).toEqual({ code: "noRam", address: 0x8000 });
    expect(place([seg(0x900f, [1])], 0x1f)).toEqual({ code: "noRam", address: 0x900f });
    expect(place([seg(0xc000, [1])], 0x1f)).toEqual({ code: "noRam", address: 0xc000 });
    expect(place([seg(0x1800, [0x60]), seg(0x9600, [1])])).toMatchObject({ entry: 0x1800, basicProgram: false });
  });

  it("refuses RAM under a cartridge", () => {
    expect(place([seg(0xa000, [1])], 0x1f, VIC20_RAM_BLK5)).toEqual({ code: "cartridge", address: 0xa000 });
  });

  it("starts code without a stub with SYS, at any address with RAM, and keeps BASIC's variables off it", () => {
    const placement = place([seg(0x1800, [0x60])]) as CbmPlacement;
    expect(cbmRunCommand(placement)).toBe("SYS 6144\r");
    expect(placement.basicEnd).toBe(0x1801);
    // --- The tape buffer, outside BASIC's memory
    expect((place([seg(0x033c, [0x60])]) as CbmPlacement).basicEnd).toBeUndefined();
    // --- BASIC's memory ends at the screen without BLK1, and at its last block with it
    expect((place([seg(0x1dff, [1, 2, 3])]) as CbmPlacement).basicEnd).toBe(0x1e00);
    expect((place([seg(0x3fff, [1, 2])], VIC20_RAM_BLK1 | VIC20_RAM_BLK2) as CbmPlacement).basicEnd).toBe(0x4001);
    expect((place([seg(0x7ffe, [1, 2])], VIC20_RAM_BLK1 | VIC20_RAM_BLK2 | VIC20_RAM_BLK3) as CbmPlacement).basicEnd).toBe(0x8000);
  });

  it("refuses an empty build; an export does not depend on the machine's RAM", () => {
    expect(place([])).toEqual({ code: "empty" });
    expect(place([seg(0x1001, [])])).toEqual({ code: "empty" });
    for (const start of [0x1001, 0x0401, 0x1201]) {
      expect(placeVic20Export([program(start)], undefined)).toMatchObject({ basicProgram: true });
    }
    expect(placeVic20Export([program(0x1001, 0x1000)], undefined)).toMatchObject({ code: "basicTooLong" });
  });
});

describe("Opening a VIC-20 program (D-9.5)", () => {
  const fit = (address: number, code: number[], ram: number) => vic20FitForProgram(seg(address, code), ram);
  const basic = (start: number, length = 4) => program(start, length).emittedCode;
  const [none, k3, k8, k16, , all] = VIC20_RAM_PRESETS.map((p) => p.blocks);

  it("gives a BASIC program the RAM with which BASIC starts at it", () => {
    expect(fit(0x1001, basic(0x1001), k8)).toEqual({ ram: none });
    expect(fit(0x0401, basic(0x0401), none)).toEqual({ ram: k3 });
    expect(fit(0x0401, basic(0x0401), all)).toEqual({ ram: k3 });
    expect(fit(0x1201, basic(0x1201), none)).toEqual({ ram: k8 });
    expect(fit(0x1201, basic(0x1201, 0x3000), k8)).toEqual({ ram: k16 });
  });

  it("keeps the machine's RAM when the program runs with it", () => {
    expect(fit(0x1201, basic(0x1201), all)).toEqual({ ram: all });
    expect(fit(0x1001, basic(0x1001), VIC20_RAM_BLK5)).toEqual({ ram: VIC20_RAM_BLK5 });
    expect(fit(0x1800, [0x60], k8)).toEqual({ ram: k8 });
  });

  it("takes a program at $A000 as a cartridge and refuses one no VIC-20 has RAM for", () => {
    expect(fit(0xa000, [1], none)).toEqual({ cartridge: true });
    expect(fit(0xc000, [1], none)).toEqual({ code: "noRam", address: 0xc000 });
  });
});
