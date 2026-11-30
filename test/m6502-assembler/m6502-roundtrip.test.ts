import { describe, expect, it } from "vitest";
import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import {
  isUndocumented6502,
  M6502Disassembler
} from "@renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler";
import { assemble6502 } from "./test-helpers";

/*
 * The assembler's opcode table (`src/main/m6502-compiler/m6502-opcodes.ts`) against the IDE's 6502
 * disassembler: every one of the 256 opcodes, disassembled, assembles back to an instruction that
 * disassembles to the same text, and every canonical opcode to itself.
 */

const AT = 0x1000;

/** Disassembles one instruction at AT; branch targets come back as `$nnnn`, not as labels */
async function disassembleOne(bytes: number[]): Promise<string> {
  const memory = new Uint8Array(0x10000);
  memory.set(bytes, AT);
  const disassembler = new M6502Disassembler([new MemorySection(AT, AT + bytes.length - 1)], memory);
  const output = await disassembler.disassemble(AT, AT + bytes.length - 1);
  return output!.outputItems[0].instruction.replace(/\bL([0-9A-F]{4})\b/, "$$$1");
}

async function assembleOne(instruction: string): Promise<number[]> {
  const output = await assemble6502(` .org ${AT}\n ${instruction}`, true);
  expect(output.errors.map((e) => `${instruction}: ${e.errorCode} ${e.message}`)).toEqual([]);
  return Array.from(output.segments[0].emittedCode);
}

/** The opcodes the assembler does not produce: another opcode does the same thing */
const NON_CANONICAL = new Set([
  // --- nop (implied, #, zp, zp,x, abs,x), anc #, sbc #, jam
  0x1a, 0x3a, 0x5a, 0x7a, 0xda, 0xfa, 0x82, 0x89, 0xc2, 0xe2, 0x44, 0x64, 0x34, 0x54, 0x74, 0xd4, 0xf4,
  0x3c, 0x5c, 0x7c, 0xdc, 0xfc, 0x2b, 0xeb, 0x12, 0x22, 0x32, 0x42, 0x52, 0x62, 0x72, 0x92, 0xb2, 0xd2,
  0xf2
]);

describe("6502 assembler - every opcode against the disassembler", () => {
  it("assembles every disassembled opcode back", async () => {
    let canonical = 0;
    for (let opcode = 0; opcode < 0x100; opcode++) {
      const bytes = [opcode, 0x12, 0x34];
      const text = await disassembleOne(bytes);
      const assembled = await assembleOne(text);
      expect(await disassembleOne(assembled), `$${opcode.toString(16)} ${text}`).toBe(text);
      if (!NON_CANONICAL.has(opcode)) {
        canonical++;
        expect(assembled[0], `$${opcode.toString(16)} ${text}`).toBe(opcode);
      }
    }
    expect(canonical).toBe(256 - NON_CANONICAL.size);
  });

  it("the undocumented opcodes need the option", async () => {
    for (let opcode = 0; opcode < 0x100; opcode++) {
      const text = await disassembleOne([opcode, 0x12, 0x34]);
      // --- `nop` from $1A and `sbc #` from $EB assemble to the documented $EA and $E9
      const canonicalOpcode = (await assembleOne(text))[0];
      const output = await assemble6502(` .org ${AT}\n ${text}`, false);
      expect(
        output.errors.map((e) => e.errorCode),
        `$${opcode.toString(16)} ${text}`
      ).toEqual(isUndocumented6502(canonicalOpcode) ? ["M1005"] : []);
    }
  });
});
