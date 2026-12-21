import { describe, expect, it } from "vitest";
import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { Z80Disassembler } from "@renderer/appIde/disassemblers/z80-disassembler/z80-disassembler";
import { instructionStarts } from "@common/profile/z80InstructionLength";

/*
 * A DD or FD before an ED instruction is ignored by the CPU and belongs to that instruction; before
 * another DD or FD it is a one-byte nop. The listing and the length table must split bytes alike.
 */

async function list(bytes: number[], z80n = false) {
  const disassembler = new Z80Disassembler([new MemorySection(0, bytes.length - 1)], new Uint8Array(bytes), undefined, {
    allowExtendedSet: z80n,
    noLabelPrefix: true
  });
  return (await disassembler.disassemble())!.outputItems;
}

const cases: [string, number[], [number, string][], boolean?][] = [
  ["DD ED 44", [0xdd, 0xed, 0x44, 0x00], [[0, "neg"], [3, "nop"]]],
  ["FD ED 52", [0xfd, 0xed, 0x52, 0x00], [[0, "sbc hl,de"], [3, "nop"]]],
  ["DD ED B0", [0xdd, 0xed, 0xb0, 0x00], [[0, "ldir"], [3, "nop"]]],
  ["DD ED 00", [0xdd, 0xed, 0x00, 0x3c], [[0, "nop"], [3, "inc a"]]],
  ["DD ED 43 nn nn", [0xdd, 0xed, 0x43, 0x34, 0x12, 0x00], [[0, "ld ($1234),bc"], [5, "nop"]]],
  ["DD ED 91 r n on the Next", [0xdd, 0xed, 0x91, 0x07, 0x03, 0x00], [[0, "nextreg $07,$03"], [5, "nop"]], true],
  ["DD ED 91 on a plain Z80", [0xdd, 0xed, 0x91, 0x07, 0x00], [[0, "nop"], [3, "rlca"], [4, "nop"]]],
  ["DD FD ED 44", [0xdd, 0xfd, 0xed, 0x44, 0x00], [[0, "nop"], [1, "neg"], [4, "nop"]]],
  ["DD FD 23", [0xdd, 0xfd, 0x23, 0x00], [[0, "nop"], [1, "inc iy"], [3, "nop"]]],
  ["DD DD 7E d", [0xdd, 0xdd, 0x7e, 0x05, 0x00], [[0, "nop"], [1, "ld a,(ix+$05)"], [4, "nop"]]]
];

describe("DD/FD before another prefix", () => {
  for (const [name, bytes, expected, z80n] of cases) {
    it(name, async () => {
      const items = await list(bytes, z80n);
      expect(items.map((i) => [i.address, i.instruction])).toEqual(expected);
      expect(items.flatMap((i) => i.opCodes)).toEqual(bytes);
      expect(instructionStarts(bytes, 0, bytes.length, z80n)).toEqual(expected.map(([address]) => address));
    });
  }

  it("adds the prefix's 4 T-states", async () => {
    const [ldir] = await list([0xdd, 0xed, 0xb0]);
    expect([ldir.tstates, ldir.tstates2]).toEqual([25, 20]);
    const [neg] = await list([0xdd, 0xed, 0x44]);
    expect([neg.tstates, neg.tstates2]).toEqual([12, 0]);
  });

  it("keeps the ED instruction's control flow", async () => {
    const [plain] = await list([0xed, 0x45]);
    const [prefixed] = await list([0xdd, 0xed, 0x45]);
    expect(plain.branch).toMatchObject({ kind: "ret", tstatesTaken: 14 });
    expect(prefixed.branch).toEqual({ ...plain.branch, tstatesTaken: 18, tstatesNotTaken: 18 });
    // --- The shared table is not changed by it
    expect((await list([0xed, 0x45]))[0].branch).toEqual(plain.branch);
  });
});
