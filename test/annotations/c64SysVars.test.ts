import { describe, expect, it } from "vitest";

import { M6502Disassembler } from "@renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler";
import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { createSysVarOperandLabelResolver } from "@renderer/appIde/disassemblers/sys-var-operand-labels";
import { romSysVarsFor } from "@renderer/appIde/annotations/romSysVars";
import { c64SysVars } from "@emu/machines/commodore/c64/C64SysVars";

/*
 * The C64's documented variables (`C64SysVars.ts`, plan `dev/plans/commodore/ROM_ANNOTATIONS.md` Phase 3): the
 * manual's names, no address twice, and a BASIC or KERNAL ROM page names its zero-page and page 2-3 operands
 * with them.
 */

describe("the C64 system variables", () => {
  it("are the manual's names at distinct addresses below $0400", () => {
    const addresses = c64SysVars.map((v) => v.address);
    expect(new Set(addresses).size).toBe(addresses.length);
    for (const v of c64SysVars) {
      expect(v.address, v.name).toBeLessThan(0x0400);
      expect(v.name, v.name).toMatch(/^[A-Z][A-Z0-9]*$/);
      expect(v.description, v.name).toBeTruthy();
    }
    expect(c64SysVars.find((v) => v.address === 0xa0)?.name).toBe("TIME");
    expect(c64SysVars.find((v) => v.address === 0x0314)?.name).toBe("CINV");
  });

  it("name a C64 ROM page's zero-page and absolute data operands", async () => {
    expect(romSysVarsFor("c64-kernal")).toBe(c64SysVars);
    expect(romSysVarsFor("c64-basic")).toBe(c64SysVars);
    expect(romSysVarsFor("cbm-1541-dos")).toBeUndefined();
    // --- lda $a0 / sta $0314 / jmp $0090 (a jump target is not data)
    const memory = new Uint8Array(0x10000);
    memory.set([0xa5, 0xa0, 0x8d, 0x14, 0x03, 0x4c, 0x90, 0x00], 0xe000);
    const disassembler = new M6502Disassembler([new MemorySection(0xe000, 0xe007)], memory, undefined, {
      operandLabelResolver: createSysVarOperandLabelResolver(c64SysVars)
    });
    const items = (await disassembler.disassemble(0xe000, 0xe007))!.outputItems;
    expect(items.map((i) => i.instruction)).toEqual(["lda TIME", "sta CINV", "jmp L0090"]);
  });
});
