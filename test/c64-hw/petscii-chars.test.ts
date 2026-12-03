import { describe, expect, it } from "vitest";

import { C64_PARTITION_BASIC, C64_PARTITION_KERNAL } from "@common/commodore/c64Partitions";
import { PetsciiChars } from "@common/machines/char-codes";
import { machineRegistry } from "@common/machines/machine-registry";
import { MI_C64 } from "@common/machines/constants";

import { C64_KEYS, createC64Session } from "../harness/c64";
import { createC64Machine } from "../harness/c64/machine";

/*
 * The C64's character set in the memory panel (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h): PETSCII,
 * upper-case/graphics mode. The ROMs' own messages read as text through it, and a string typed with £ and ↑
 * lands in the BASIC program as the codes the set names.
 */

/** A run of bytes as the Chars column shows it (no glyph: "·") */
function decode(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => {
    const v = PetsciiChars[b]?.v;
    return v === "\xa0" ? " " : (v ?? "·");
  }).join("");
}

describe("PETSCII in the memory panel", () => {
  it("is the C64's character set", () => {
    expect(machineRegistry.find((m) => m.machineId === MI_C64)?.charSet).toBe(PetsciiChars);
  });

  it("names control codes and graphics characters without a glyph", () => {
    for (const code of [0x05, 0x0d, 0x11, 0x13, 0x1c, 0x85, 0x91, 0x93, 0x9d]) {
      expect(PetsciiChars[code]).toEqual({ c: "ctrl" });
    }
    for (const code of [0x60, 0x61, 0xa0, 0xa6, 0xc1, 0xdf, 0xe0, 0xfe]) {
      expect(PetsciiChars[code]).toEqual({ c: "graph" });
    }
    expect([0x7e, 0xde, 0xff].map((c) => PetsciiChars[c].v)).toEqual(["π", "π", "π"]);
  });

  it("reads the ROMs' messages", async () => {
    const m = await createC64Machine();
    const kernal = decode(m.getMemoryPartition(C64_PARTITION_KERNAL));
    expect(kernal).toContain("**** COMMODORE 64 BASIC V2 ****");
    expect(kernal).toContain("BASIC BYTES FREE");
    expect(decode(m.getMemoryPartition(C64_PARTITION_BASIC))).toContain("READY.");
  });

  it("names the codes the keyboard puts in a program's string", () => {
    // --- 10 A$="£↑←": the £, ↑ and ← keys, stored inside the quotes as typed
    const c64 = createC64Session().bootToBasic();
    c64.typeText('10 A$="');
    for (const key of ["POUND", "UP_ARROW", "LEFT_ARROW"] as const) c64.pressKeys([C64_KEYS[key]]);
    c64.typeText('"\n').runFrames(5);
    const line = Array.from({ length: 12 }, (_, i) => c64.peek(0x0801 + i));
    const quote = line.indexOf(0x22);
    expect(decode(line.slice(quote + 1, quote + 4))).toBe("£↑←");
  });
});
