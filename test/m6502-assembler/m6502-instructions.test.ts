import { describe, expect, it } from "vitest";
import { assemble6502, bytes6502, codes6502 } from "./test-helpers";

/*
 * The Klive 6502 assembler's instructions (`src/main/m6502-compiler/`): addressing modes, the zero-page
 * optimisation and its overrides, branches, the low/high byte operators, the undocumented opcodes and
 * the errors.
 */

describe("6502 assembler - addressing modes", () => {
  it.each([
    ["clc", [0x18]],
    ["brk", [0x00]],
    ["asl", [0x0a]],
    ["asl a", [0x0a]],
    ["ROR A", [0x6a]],
    ["lda #$12", [0xa9, 0x12]],
    ["lda $12", [0xa5, 0x12]],
    ["lda $12,x", [0xb5, 0x12]],
    ["lda $1234", [0xad, 0x34, 0x12]],
    ["lda $1234,x", [0xbd, 0x34, 0x12]],
    ["lda $1234,y", [0xb9, 0x34, 0x12]],
    ["lda $12,y", [0xb9, 0x12, 0x00]],
    ["lda ($12,x)", [0xa1, 0x12]],
    ["lda ($12),y", [0xb1, 0x12]],
    ["LDA ($12),Y", [0xb1, 0x12]],
    ["ldx $12,y", [0xb6, 0x12]],
    ["ldx $1234,y", [0xbe, 0x34, 0x12]],
    ["ldy $12,x", [0xb4, 0x12]],
    ["stx $12,y", [0x96, 0x12]],
    ["sty $12,x", [0x94, 0x12]],
    ["sta $1234,y", [0x99, 0x34, 0x12]],
    ["inc $d020", [0xee, 0x20, 0xd0]],
    ["bit $12", [0x24, 0x12]],
    ["cpx #0", [0xe0, 0x00]],
    ["jmp $c000", [0x4c, 0x00, 0xc0]],
    ["jmp ($0314)", [0x6c, 0x14, 0x03]],
    ["jsr $ffd2", [0x20, 0xd2, 0xff]],
    ["sbc #1", [0xe9, 0x01]],
    ["nop", [0xea]]
  ])("%s", async (source, expected) => {
    expect(await bytes6502(` ${source}`)).toEqual(expected);
  });

  it("uses zero page for a symbol known to be $00-$FF", async () => {
    expect(await bytes6502("ptr .equ $fb\n lda ptr\n sta ptr+1,x")).toEqual([0xa5, 0xfb, 0x95, 0xfc]);
  });

  it("uses absolute addressing for a symbol defined later", async () => {
    expect(await bytes6502(" lda ptr\nptr .equ $fb")).toEqual([0xad, 0xfb, 0x00]);
  });

  it("z: and a: force the address size", async () => {
    expect(await bytes6502(" lda a:$12\n sta a:$12,x\n lda z:ptr\nptr .equ $fb")).toEqual([
      0xad, 0x12, 0x00, 0x9d, 0x12, 0x00, 0xa5, 0xfb
    ]);
  });

  it("an instruction with a zero-page mode only takes a later symbol as zero page", async () => {
    expect(await bytes6502(" stx ptr,y\n lda (ptr),y\n lda (ptr,x)\nptr .equ $fb")).toEqual([
      0x96, 0xfb, 0xb1, 0xfb, 0xa1, 0xfb
    ]);
  });

  it("a parenthesis that only groups is an expression", async () => {
    expect(await bytes6502(" lda (1+2)*3\n lda ($10),x\n lda [$10+2]")).toEqual([0xa5, 0x09, 0xb5, 0x10, 0xa5, 0x12]);
  });

  it("indirect operands may hold parenthesized expressions", async () => {
    expect(await bytes6502(" lda ((1+2)*3),y\n lda ((1+2)*3,x)\n jmp (($0300+$14))")).toEqual([
      0xb1, 0x09, 0xa1, 0x09, 0x6c, 0x14, 0x03
    ]);
  });

  it("* is the current address", async () => {
    expect(await bytes6502(" .org $c000\n jmp *\n jmp *+3")).toEqual([0x4c, 0x00, 0xc0, 0x4c, 0x06, 0xc0]);
  });
});

describe("6502 assembler - branches", () => {
  it("branches backwards and forwards", async () => {
    expect(await bytes6502("Back: inx\n bne Back\n beq Fwd\n nop\nFwd: rts")).toEqual([
      0xe8, 0xd0, 0xfd, 0xf0, 0x01, 0xea, 0x60
    ]);
  });

  it("can branch from the first byte of the code", async () => {
    expect(await bytes6502(" bcc Fwd\nFwd: rts")).toEqual([0x90, 0x00, 0x60]);
  });

  it("every branch has its opcode", async () => {
    expect(await bytes6502("L: bpl L\n bmi L\n bvc L\n bvs L\n bcc L\n bcs L\n bne L\n beq L")).toEqual([
      0x10, 0xfe, 0x30, 0xfc, 0x50, 0xfa, 0x70, 0xf8, 0x90, 0xf6, 0xb0, 0xf4, 0xd0, 0xf2, 0xf0, 0xf0
    ]);
  });

  it("reports a branch out of range, known or later", async () => {
    expect(await codes6502(" .org $1000\n bne $1100")).toEqual(["Z0403"]);
    expect(await codes6502(" bne Far\n .defs 200\nFar: rts")).toEqual(["Z0403"]);
  });

  it("does not take an address size override", async () => {
    expect(await codes6502("L: bne a:L")).toEqual(["M1004"]);
  });
});

describe("6502 assembler - low and high byte operators", () => {
  it("< is the low byte, > the high byte", async () => {
    expect(await bytes6502("addr .equ $1234\n lda #<addr\n ldx #>addr")).toEqual([0xa9, 0x34, 0xa2, 0x12]);
  });

  it("work on labels defined later", async () => {
    expect(await bytes6502(" .org $c000\n lda #<Msg\n ldy #>Msg\nMsg: .defb 0")).toEqual([
      0xa9, 0x04, 0xa0, 0xc0, 0x00
    ]);
  });

  it("apply to the whole expression that follows", async () => {
    expect(await bytes6502("addr .equ $12ff\n lda #<addr+1\n lda #>addr+1")).toEqual([0xa9, 0x00, 0xa9, 0x13]);
  });

  it("work in data and as an address", async () => {
    expect(await bytes6502("t .equ $c123\n .defb <t, >t\n .defw >t\n lda >t")).toEqual([
      0x23, 0xc1, 0xc1, 0x00, 0xa5, 0xc1
    ]);
  });

  it("leave the binary comparisons and shifts alone", async () => {
    expect(await bytes6502(" .defb 1 < 2, 2 > 1, 1 << 3, 16 >> 2, 3 <? 4, 3 >? 4")).toEqual([1, 1, 8, 4, 3, 4]);
  });

  it("do not clash with * as the current address", async () => {
    expect(await bytes6502(" .org $1000\n .if * < $2000\n nop\n .endif\n lda #>*")).toEqual([0xea, 0xa9, 0x10]);
  });
});

describe("6502 assembler - undocumented instructions", () => {
  it("are errors unless turned on", async () => {
    expect(await codes6502(" lax $12")).toEqual(["M1005"]);
    expect(await codes6502(" nop #1")).toEqual(["M1005"]);
    expect(await codes6502(" nop $12")).toEqual(["M1005"]);
    expect(await codes6502(" jam")).toEqual(["M1005"]);
  });

  it.each([
    ["slo ($12,x)", [0x03, 0x12]],
    ["slo $12", [0x07, 0x12]],
    ["slo $1234", [0x0f, 0x34, 0x12]],
    ["slo ($12),y", [0x13, 0x12]],
    ["slo $12,x", [0x17, 0x12]],
    ["slo $1234,y", [0x1b, 0x34, 0x12]],
    ["slo $1234,x", [0x1f, 0x34, 0x12]],
    ["rla $12", [0x27, 0x12]],
    ["sre $12", [0x47, 0x12]],
    ["rra $12", [0x67, 0x12]],
    ["sax $12", [0x87, 0x12]],
    ["sax $12,y", [0x97, 0x12]],
    ["lax $12,y", [0xb7, 0x12]],
    ["lax #$ff", [0xab, 0xff]],
    ["dcp $12", [0xc7, 0x12]],
    ["isc $12", [0xe7, 0x12]],
    ["anc #1", [0x0b, 0x01]],
    ["alr #1", [0x4b, 0x01]],
    ["arr #1", [0x6b, 0x01]],
    ["ane #1", [0x8b, 0x01]],
    ["lxa #1", [0xab, 0x01]],
    ["sbx #1", [0xcb, 0x01]],
    ["las $1234,y", [0xbb, 0x34, 0x12]],
    ["sha ($12),y", [0x93, 0x12]],
    ["sha $1234,y", [0x9f, 0x34, 0x12]],
    ["shx $1234,y", [0x9e, 0x34, 0x12]],
    ["shy $1234,x", [0x9c, 0x34, 0x12]],
    ["tas $1234,y", [0x9b, 0x34, 0x12]],
    ["jam", [0x02]],
    ["nop #1", [0x80, 0x01]],
    ["nop $12", [0x04, 0x12]],
    ["nop $12,x", [0x14, 0x12]],
    ["nop $1234", [0x0c, 0x34, 0x12]],
    ["nop $1234,x", [0x1c, 0x34, 0x12]]
  ])("%s", async (source, expected) => {
    expect(await bytes6502(` ${source}`, true)).toEqual(expected);
  });

  it.each([
    ["isb $12", [0xe7, 0x12]],
    ["ins $12", [0xe7, 0x12]],
    ["dcm $12", [0xc7, 0x12]],
    ["asr #1", [0x4b, 0x01]],
    ["axs #1", [0xcb, 0x01]],
    ["xaa #1", [0x8b, 0x01]],
    ["lar $1234,y", [0xbb, 0x34, 0x12]],
    ["ahx $1234,y", [0x9f, 0x34, 0x12]],
    ["shs $1234,y", [0x9b, 0x34, 0x12]],
    ["sxa $1234,y", [0x9e, 0x34, 0x12]],
    ["sya $1234,x", [0x9c, 0x34, 0x12]],
    ["aso $12", [0x07, 0x12]],
    ["lse $12", [0x47, 0x12]],
    ["kil", [0x02]],
    ["HLT", [0x02]]
  ])("accepts the alias %s", async (source, expected) => {
    expect(await bytes6502(` ${source}`, true)).toEqual(expected);
  });

  it("the message names the mnemonic as written", async () => {
    const output = await assemble6502(" isb $12");
    expect(output.errors[0].message).toContain("isb");
  });
});

describe("6502 assembler - errors", () => {
  it("reports an addressing mode the instruction lacks", async () => {
    expect(await codes6502(" sta #1")).toEqual(["M1004"]);
    expect(await codes6502(" lda")).toEqual(["M1004"]);
    expect(await codes6502(" lda a")).toEqual(["M1004"]);
    expect(await codes6502(" jmp ($12),y")).toEqual(["M1004"]);
    expect(await codes6502(" lda ($1234)")).toEqual(["M1004"]);
    expect(await codes6502(" stx $1234,x")).toEqual(["M1004"]);
    expect(await codes6502(" lda z:$12,y")).toEqual(["M1004"]);
  });

  it("reports a zero-page address out of range, known or later", async () => {
    expect(await codes6502(" lda ($1234),y")).toEqual(["M1006"]);
    expect(await codes6502(" stx $1234,y")).toEqual(["M1006"]);
    expect(await codes6502(" lda (ptr,x)\nptr .equ $1234")).toEqual(["M1006"]);
    expect(await codes6502(" lda z:$100")).toEqual(["M1006"]);
  });

  it("reports a missing index register", async () => {
    expect(await codes6502(" lda ($12,y)")).toEqual(["M1001"]);
    expect(await codes6502(" lda ($12),x\n lda ($12),a")).toEqual(["M1002"]);
    expect(await codes6502(" lda $12,a")).toEqual(["M1003"]);
  });

  it("warns about jmp ($xxFF)", async () => {
    const output = await assemble6502(" jmp ($12ff)");
    expect(output.errors.map((e) => [e.errorCode, !!e.isWarning])).toEqual([["M1007", true]]);
    expect(Array.from(output.segments[0].emittedCode)).toEqual([0x6c, 0xff, 0x12]);
  });

  it("knows no Z80 register or mnemonic", async () => {
    expect(await bytes6502("hl .equ 3\nld .equ 4\n lda #hl+ld")).toEqual([0xa9, 0x07]);
  });
});
