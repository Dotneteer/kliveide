import { describe, expect, it } from "vitest";
import { M6502Assembler } from "@main/m6502-compiler/m6502-assembler";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { assemble6502, bytes6502, codes6502 } from "./test-helpers";

/*
 * The Klive assembler language on the 6502: the CPU-neutral core's labels, macros, structures, loops,
 * conditionals, modules and models work as they do for the Z80.
 */

describe("6502 assembler - the Klive assembler language", () => {
  it("expands macros, with #n and addresses as arguments", async () => {
    const source = `
      Load: .macro(value)
        lda {{value}}
      .endm
      Store: .macro(ptr)
        sta ({{ptr}}),y
      .endm
      Load(#5)
      Load($1234)
      Load($12)
      Store($fb)
    `;
    expect(await bytes6502(source)).toEqual([0xa9, 0x05, 0xad, 0x34, 0x12, 0xa5, 0x12, 0x91, 0xfb]);
  });

  it("a macro argument keeps the low and high byte operators", async () => {
    const source = `
      SetPtr: .macro(addr)
        lda #<{{addr}}
        sta $fb
        lda #>{{addr}}
        sta $fc
      .endm
      SetPtr($c123)
    `;
    expect(await bytes6502(source)).toEqual([0xa9, 0x23, 0x85, 0xfb, 0xa9, 0xc1, 0x85, 0xfc]);
  });

  it("has local labels in macros", async () => {
    const source = `
      Wait: .macro()
        ldx #0
      `+ "`loop" + `: dex
        bne ` + "`loop" + `
      .endm
      Wait()
      Wait()
    `;
    expect(await bytes6502(source)).toEqual([0xa2, 0x00, 0xca, 0xd0, 0xfd, 0xa2, 0x00, 0xca, 0xd0, 0xfd]);
  });

  it("runs loops, for loops and conditionals", async () => {
    const source = `
      .loop 3
        inx
      .endl
      .for i = 1 .to 2
        lda #i
      .next
      .if 2 > 1
        nop
      .else
        rts
      .endif
      Count .equ 2 * 3
      ldy #Count
    `;
    expect(await bytes6502(source)).toEqual([0xe8, 0xe8, 0xe8, 0xa9, 0x01, 0xa9, 0x02, 0xea, 0xa0, 0x06]);
  });

  it("emits structures and field assignments", async () => {
    const source = `
      Sprite
      .struct
        .defb 0
        .defw 0
      .ends
      Sprite()
      -> .defb 7
      -> .defw <$1234
    `;
    expect(await bytes6502(source)).toEqual([0x07, 0x34, 0x00]);
  });

  it("knows procedures and modules with their own label scopes", async () => {
    const source = `
      .org $c000
      Main: .proc
        Loop: jmp Loop
      .endp
      Io: .module
        Out: rts
      .endmodule
      jsr Io.Out
    `;
    expect(await bytes6502(source)).toEqual([0x4c, 0x00, 0xc0, 0x60, 0x20, 0x03, 0xc0]);
  });

  it("textof takes 6502 mnemonics and registers", async () => {
    expect(await bytes6502(" .defm textof(lda)\n .defm textof(x)")).toEqual([0x4c, 0x44, 0x41, 0x58]);
  });

  it("converts string escapes", async () => {
    expect(await bytes6502(' .defm "A\\r\\x41\\"\\0"')).toEqual([0x41, 0x0d, 0x41, 0x22, 0x00]);
  });

  it("accepts the usual 6502 literals", async () => {
    expect(await bytes6502(" .defb $1f, %0101, 0x10, 10h, 'A', 12")).toEqual([0x1f, 5, 0x10, 0x10, 0x41, 12]);
  });
});

describe("6502 assembler - models", () => {
  it.each([
    ["", 0x0801],
    [".model C64", 0x0801],
    [".model vic20", 0x1001],
    [".model C264", 0x1001],
    [".model C128", 0x1c01]
  ])("'%s' starts the code at its default address", async (model, address) => {
    const output = await assemble6502(` ${model}\n nop`);
    expect(output.errorCount).toBe(0);
    expect(output.segments[0].startAddress).toBe(address);
  });

  it("does not know the Spectrum models", async () => {
    expect(await codes6502(" .model Spectrum48\n nop")).toEqual(["Z0303"]);
  });

  it("names its own models when a model is unknown", async () => {
    const output = await assemble6502(" .model Spectrum48\n nop");
    expect(output.errors[0].message).toBe(
      "'Spectrum48' is not a model here. A .model pragma can have only these values: 'C64', 'VIC20', 'C264', 'C128'."
    );
  });

  it("#ifmod tests the model", async () => {
    const source = " .model VIC20\n#ifmod VIC20\n nop\n#endif\n#ifnmod C64\n rts\n#endif";
    expect(await bytes6502(source)).toEqual([0xea, 0x60]);
  });

  it("assembles with the core's default options, too", async () => {
    const failing = await new M6502Assembler().compile(" lax $12");
    expect(failing.errors.map((e) => e.errorCode)).toEqual(["M1005"]);
    const output = await new M6502Assembler().compile(" nop");
    expect(output.errorCount).toBe(0);
    expect(output.segments[0].startAddress).toBe(0x0801);
  });

  it("has no ZX Spectrum memory banks", async () => {
    expect(await codes6502(" .model C64\n .bank 1\n nop")).toEqual(["Z0308"]);
  });
});

describe("6502 assembler - the core's byte selectors stay off for the Z80", () => {
  it("rejects `<` in front of a Z80 operand", async () => {
    const output = await new Z80Assembler().compile(" ld a,<$1234");
    expect(output.errorCount).toBeGreaterThan(0);
  });
});
