import { describe, expect, it } from "vitest";
import { PetsciiChars } from "@common/machines/char-codes";
import { charToPetscii, petsciiToScreenCode } from "@common/commodore/petscii";
import { computeM6502CompletionItems } from "@renderer/appIde/services/m6502-providers";
import { assemble6502, bytes6502 } from "./test-helpers";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";

/*
 * The 6502 assembler's `petscii()` and `scrcode()`. The expected codes of $20-$7E were observed by running ca65 2.19
 * (`-t c64`, and its `scrcode` macro) over every printable ASCII character.
 */

const ascii = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String.fromCharCode(from + i)).join("");
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

async function messages(source: string): Promise<string[]> {
  return (await assemble6502(source)).errors.map((e) => `${e.errorCode} ${e.message}`);
}

describe("6502 assembler - petscii()", () => {
  it("encodes every printable ASCII character as ca65 does", () => {
    const codes = Array.from(ascii(0x20, 0x7e), charToPetscii);
    expect(codes).toEqual([
      ...range(0x20, 0x21), // space to @
      ...range(0xc1, 26), // A-Z
      0x5b, 0xbf, 0x5d, 0x5e, 0xa4, 0xad, // [ \ ] ^ _ `
      ...range(0x41, 26), // a-z
      0xb3, 0xdd, 0xab, 0xb1 // { | } ~
    ]);
  });

  it("gives the codes the Memory view shows as the same characters", () => {
    for (const char of "0123456789[]↑←!?@") {
      expect(PetsciiChars[charToPetscii(char)!].v, char).toBe(char);
    }
  });

  it("works in every string pragma", async () => {
    expect(await bytes6502(' .defm petscii("Hello")')).toEqual([0xc8, 0x45, 0x4c, 0x4c, 0x4f]);
    expect(await bytes6502(' .defn petscii("a1")')).toEqual([0x41, 0x31, 0]);
    expect(await bytes6502(' .defc petscii("ab")')).toEqual([0x41, 0xc2]);
    expect(await bytes6502(' .defb petscii("ab"), 13')).toEqual([0x41, 0x42, 13]);
    expect(await bytes6502(' .defm petscii("")\n rts')).toEqual([0x60]);
  });

  it("turns new lines into RETURN and keeps control codes", async () => {
    expect(await bytes6502(' .defm petscii("\\x93a\\r\\n\\0")')).toEqual([0x93, 0x41, 0x0d, 0x0d, 0x00]);
  });

  it("encodes a character for an immediate operand", async () => {
    expect(await bytes6502(" cmp #petscii('q')\n lda #petscii('Q')")).toEqual([0xc9, 0x51, 0xa9, 0xd1]);
  });

  it("takes symbols, other functions and macro parameters", async () => {
    const source = `
      Name .equ "ab"
      Text: .macro(s)
        .defm petscii("{{s}}")
      .endm
      .defm petscii(Name + "c")
      .defm petscii(lcase("DE"))
      Text("fg")
      .defb length(petscii("hij"))
    `;
    expect(await bytes6502(source)).toEqual([0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 3]);
  });

  it("leaves plain strings in ASCII", async () => {
    expect(await bytes6502(' .defm "Ab"')).toEqual([0x41, 0x62]);
  });
});

describe("6502 assembler - scrcode()", () => {
  it("encodes the printable characters as ca65's scrcode does", () => {
    const codes = Array.from(ascii(0x20, 0x7e), (c) => petsciiToScreenCode(charToPetscii(c)!));
    expect(codes).toEqual([
      ...range(0x20, 0x20), // space to ?
      0x00, // @
      ...range(0x41, 26), // A-Z
      0x1b, 0x7f, 0x1d, 0x1e, 0x64, 0x6d, // [ \ ] ^ _ `
      ...range(0x01, 26), // a-z
      0x73, 0x5d, 0x6b, 0x71 // { | } ~
    ]);
  });

  it("works on strings and characters", async () => {
    expect(await bytes6502(' .defm scrcode("Score: 0")')).toEqual([0x53, 3, 0x0f, 0x12, 5, 0x3a, 0x20, 0x30]);
    // --- Bit 7 shows the character in reverse
    expect(await bytes6502(" lda #scrcode('a') | $80")).toEqual([0xa9, 0x81]);
  });

  it("refuses control codes", async () => {
    expect(await messages(' .defm scrcode("a\\r")')).toEqual([
      expect.stringMatching(/^Z0606 .*The control code \$0D has no screen code/)
    ]);
  });
});

describe("6502 assembler - text function errors and scope", () => {
  it("refuses characters PETSCII has not, and wrong arguments", async () => {
    expect(await messages(" .defb petscii($2603)")).toEqual([expect.stringMatching(/^Z0606 .*'☃' has no PETSCII code/)]);
    expect(await messages(' .defm petscii("a", "b")')).toEqual([expect.stringMatching(/^Z0606 .*'petscii' do not match/)]);
    expect(await messages(" .defb scrcode(1.5)")).toEqual([expect.stringMatching(/^Z0606 .*'scrcode' do not match/)]);
    expect(await messages(" .defb nosuch(1)")).toEqual([expect.stringMatching(/^Z0606 .*Unknown function 'nosuch'/)]);
  });

  it("encodes the characters typed in a source outside Latin-1", async () => {
    expect(await bytes6502(' .defm petscii("↑←π")')).toEqual([0x5e, 0x5f, 0xff]);
  });

  it("does not exist in the Z80 assembler", async () => {
    const output = await new Z80Assembler().compile(' .defm petscii("a")');
    expect(output.errors.map((e) => e.errorCode)).toEqual(["Z0606"]);
  });

  it("is offered by code completion", () => {
    const labels = (word: string) =>
      computeM6502CompletionItems(word, undefined, { getCompletionCandidates: () => [] }).map((i) => i.label);
    expect(labels("petsc")).toEqual(["petscii"]);
    expect(labels("scrc")).toEqual(["scrcode"]);
  });
});
