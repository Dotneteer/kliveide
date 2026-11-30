import { describe, expect, it } from "vitest";

import { MemorySectionType } from "@abstractions/MemorySection";
import { MemorySection, type DisassemblyOptions } from "@renderer/appIde/disassemblers/common-types";
import {
  M6502Disassembler,
  isUndocumented6502
} from "@renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler";

/*
 * The 6502 disassembler (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): every addressing mode's
 * syntax, the cycle counts of §2.1, the branch metadata, labels, the undocumented-opcode option and the
 * shared data sections.
 */

async function disassemble(bytes: number[], options?: DisassemblyOptions, at = 0x1000) {
  const memory = new Uint8Array(0x10000);
  memory.set(bytes, at);
  const disassembler = new M6502Disassembler(
    [new MemorySection(at, at + bytes.length - 1)],
    memory,
    undefined,
    options
  );
  const output = await disassembler.disassemble(at, at + bytes.length - 1);
  return output!.outputItems;
}

async function one(bytes: number[], options?: DisassemblyOptions) {
  return (await disassemble(bytes, options))[0];
}

describe("M6502Disassembler", () => {
  it.each([
    [[0xea], "nop", 2, 0],
    [[0x0a], "asl a", 2, 0],
    [[0xa9, 0x12], "lda #$12", 2, 0],
    [[0xa5, 0xfb], "lda $FB", 3, 0],
    [[0xb5, 0xfb], "lda $FB,x", 4, 0],
    [[0xb6, 0xfb], "ldx $FB,y", 4, 0],
    [[0xad, 0x20, 0xd0], "lda $D020", 4, 0],
    [[0xbd, 0x00, 0x04], "lda $0400,x", 4, 5],
    [[0xb9, 0x00, 0x04], "lda $0400,y", 4, 5],
    [[0x9d, 0x00, 0x04], "sta $0400,x", 5, 0],
    [[0xa1, 0xfb], "lda ($FB,x)", 6, 0],
    [[0xb1, 0xfb], "lda ($FB),y", 5, 6],
    [[0x91, 0xfb], "sta ($FB),y", 6, 0],
    [[0xee, 0x20, 0xd0], "inc $D020", 6, 0],
    [[0xfe, 0x00, 0x04], "inc $0400,x", 7, 0],
    [[0x6c, 0x14, 0x03], "jmp ($0314)", 5, 0],
    [[0x00], "brk", 7, 0],
    [[0x40], "rti", 6, 0],
    [[0x48], "pha", 3, 0],
    [[0x68], "pla", 4, 0]
  ])("%j is %s (%d cycles)", async (bytes, text, cycles, extra) => {
    const item = await one(bytes as number[]);
    expect(item.instruction).toBe(text);
    expect(item.opCodes).toEqual(bytes);
    expect(item.tstates).toBe(cycles);
    expect(item.tstates2 ?? 0).toBe(extra);
  });

  it("labels jump, call and branch targets", async () => {
    // --- $1000: JSR $1010; JMP $1000; BNE $1000
    const items = await disassemble([0x20, 0x10, 0x10, 0x4c, 0x00, 0x10, 0xd0, 0xf8]);
    expect(items.map((item) => item.instruction)).toEqual(["jsr L1010", "jmp L1000", "bne L1000"]);
    expect(items[0].branch).toMatchObject({ kind: "call", target: 0x1010 });
    expect(items[1].branch).toMatchObject({ kind: "jp", target: 0x1000 });
    expect(items[2].branch).toMatchObject({ kind: "jr", condition: "ne", target: 0x1000, tstatesTaken: 3 });
    expect(items[0].hasLabel).toBe(true);
  });

  it("marks returns and indirect jumps with their target source", async () => {
    expect((await one([0x60])).branch).toMatchObject({ kind: "ret", targetSource: "stack" });
    expect((await one([0x6c, 0x14, 0x03])).branch).toMatchObject({ kind: "jp-indirect", targetSource: "memory" });
  });

  it("decodes the undocumented opcodes, or lists them as bytes when asked", async () => {
    expect((await one([0xa7, 0xfb])).instruction).toBe("lax $FB");
    expect((await one([0xcf, 0x20, 0xd0])).instruction).toBe("dcp $D020");
    expect((await one([0x02])).instruction).toBe("jam");
    expect((await one([0xa7, 0xfb], { m6502Undocumented: false })).instruction).toBe(".defb $A7");
    expect((await one([0xea], { m6502Undocumented: false })).instruction).toBe("nop");
  });

  it("knows 105 undocumented opcodes and 151 documented ones", () => {
    const undocumented = Array.from({ length: 256 }, (_, op) => op).filter(isUndocumented6502);
    expect(undocumented.length).toBe(105);
  });

  it("formats in decimal when asked", async () => {
    expect((await one([0xa9, 0x12], { decimalMode: true })).instruction).toBe("lda #18");
  });

  it("lists byte-array sections like the Z80's", async () => {
    const memory = new Uint8Array(0x10000);
    memory.set([1, 2, 3], 0x2000);
    const disassembler = new M6502Disassembler(
      [new MemorySection(0x2000, 0x2002, MemorySectionType.ByteArray)],
      memory
    );
    const output = await disassembler.disassemble(0x2000, 0x2002);
    expect(output!.outputItems[0].instruction).toBe(".defb $01, $02, $03");
  });
});
