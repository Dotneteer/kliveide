import { describe, expect, it } from "vitest";

import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { M6502Disassembler } from "@renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler";
import { m6502InstructionLength, m6502InstructionStarts } from "@common/profile/m6502InstructionLength";

/*
 * The 6502's instruction lengths (`src/common/profile/m6502InstructionLength.ts`) agree with the
 * disassembler for all 256 opcodes, and walk code into instruction starts.
 */

describe("m6502InstructionLength", () => {
  it("agrees with the disassembler on every opcode", async () => {
    const memory = new Uint8Array(0x10000);
    for (let opcode = 0; opcode < 256; opcode++) {
      memory.fill(0);
      memory[0x1000] = opcode;
      const disassembler = new M6502Disassembler([new MemorySection(0x1000, 0x1000)], memory);
      const item = (await disassembler.disassemble(0x1000, 0x1000))!.outputItems[0];
      expect(m6502InstructionLength(memory, 0x1000), `$${opcode.toString(16)}`).toBe(item.opCodes!.length);
    }
  });

  it("finds the instruction starts of a run of code", () => {
    // --- LDA #$01; STA $D020; JSR $1000; RTS
    const code = [0xa9, 0x01, 0x8d, 0x20, 0xd0, 0x20, 0x00, 0x10, 0x60];
    expect(m6502InstructionStarts(code, 0, code.length)).toEqual([0, 2, 5, 8]);
  });
});
