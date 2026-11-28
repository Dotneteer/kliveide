import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * The 6502 core's decoder is generated (`dev/scripts/m6502-gen.cjs`); the committed
 * `m6502-ops.gen.c` must be what the generator writes (`dev/plans/commodore/CPU_6502_CORE.md` §2.1).
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { generate, OUTPUT, TABLE } = require("../../dev/scripts/m6502-gen.cjs");

describe("m6502-ops.gen.c", () => {
  it("is current with its generator", () => {
    expect(readFileSync(OUTPUT, "utf8")).toBe(generate());
  });

  it("describes all 256 opcodes, at most 8 cycles each", () => {
    expect(TABLE.length).toBe(256);
    const text: string = generate();
    for (let opcode = 0; opcode < 256; opcode++) {
      expect(text).toContain(`case 0x${(opcode << 3).toString(16).toUpperCase().padStart(3, "0")}:`);
    }
  });
});
