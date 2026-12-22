import { describe, expect, it } from "vitest";

import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The 6502 assembler's `petscii()` and `scrcode()` against the real KERNAL: a program prints every printable
 * character through CHROUT, and screen memory must then hold the codes `scrcode()` gives for the same text.
 */

// --- No `"` in the text: it switches the KERNAL's quote mode on. One screen line at a time.
const LINES = [
  " !#$%&'()*+,-./0123456789:;<=>?@",
  "abcdefghijklmnopqrstuvwxyz[]^_`{|}~",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ\\\\↑←π"
];

const SOURCE = `
    .model C64
    .org $c000
    ldx #0
Next:
    lda Text,x
    beq Done
    jsr $ffd2
    inx
    bne Next
Done:
    jmp Done
Text:
    .defb $93
${LINES.map((line) => `    .defm petscii("${line}\\r")`).join("\n")}
    .defb 0
Expected:
${LINES.map((line) => `    .defm scrcode("${line}")`).join("\n")}
`;

describe("petscii() and scrcode() on the C64", () => {
  it("CHROUT shows petscii() text as the scrcode() bytes", async () => {
    const output = await new M6502Assembler().compile(SOURCE, new M6502AssemblerOptions());
    expect(output.errors.map((e) => e.message)).toEqual([]);
    const code = output.segments[0].emittedCode;
    const lengths = LINES.map((line) => Array.from(line.replace("\\\\", "\\")).length);
    let at = code.length - lengths.reduce((a, b) => a + b, 0);

    const m = await createC64Machine();
    bootMachineToBasic(m);
    code.forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
    m.pc = 0xc000;
    for (let i = 0; i < 10; i++) m.executeMachineFrame();

    lengths.forEach((length, row) => {
      const shown = Array.from({ length }, (_, col) => m.doReadMemory(0x400 + row * 40 + col));
      expect(shown, LINES[row]).toEqual(code.slice(at, at + length));
      at += length;
    });
  });
});
