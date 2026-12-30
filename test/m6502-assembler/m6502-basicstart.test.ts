import { describe, expect, it } from "vitest";

import { bytes6502, assemble6502 } from "./test-helpers";

/*
 * `.basicstart` (COMMODORE_PLAN.md Phase 7b): the BASIC stub `10 SYS <entry>` with the code right after it
 * (C64_SYSTEM.md §9.4)
 */
describe("6502 assembler - .basicstart", () => {
  it("emits 10 SYS 2061 at $0801, the code at $080D", async () => {
    const bytes = await bytes6502(`
      .org $0801
      .basicstart
start:
      rts
    `);
    expect(bytes).toEqual([0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x31, 0x00, 0x00, 0x00, 0x60]);
  });

  it("starts at the C64's default address with no .org", async () => {
    const output = await assemble6502("  .basicstart\n  rts\n");
    expect(output.errors).toEqual([]);
    expect(output.segments[0].startAddress).toBe(0x0801);
    expect(output.segments[0].emittedCode.length).toBe(13);
  });

  it("starts at $1001 on the VIC-20, or where .org puts it (VIC20.md, D-9.3)", async () => {
    const stub = async (org: string) => {
      const output = await assemble6502(`  .model VIC20\n${org}  .basicstart\n  rts\n`);
      expect(output.errors).toEqual([]);
      const { startAddress, emittedCode } = output.segments[0];
      return [startAddress, String.fromCharCode(...emittedCode.slice(5, 9))];
    };
    expect(await stub("")).toEqual([0x1001, "4109"]);
    expect(await stub("  .org $0401\n")).toEqual([0x0401, "1037"]);
    expect(await stub("  .org $1201\n")).toEqual([0x1201, "4621"]);
  });

  it("counts the entry's digits elsewhere", async () => {
    // --- At $C000 the entry is $C00D = 49165: five digits, a 13-byte stub
    const bytes = await bytes6502(".org $c000\n.basicstart\nrts\n");
    expect(bytes.length).toBe(14);
    expect(bytes.slice(5, 10).map((b) => String.fromCharCode(b)).join("")).toBe(String(0xc000 + 13));
    expect(bytes[13]).toBe(0x60);
  });

  it("accepts the bare form", async () => {
    expect((await bytes6502(".org $0801\nbasicstart\n")).length).toBe(12);
  });
});
