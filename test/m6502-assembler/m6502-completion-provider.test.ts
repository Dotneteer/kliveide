import { describe, expect, it } from "vitest";

import { C64_KERNAL_JUMP_TABLE } from "@common/commodore/kernalJumpTable";
import { tEnglish } from "@common/i18n/i18n";
import type { MessageKey } from "@common/i18n/keys.generated";
import { M6502_MNEMONICS, M6502_UNDOCUMENTED_MNEMONICS } from "@main/m6502-compiler/m6502-opcodes";
import { CIK } from "@renderer/appIde/services/z80-providers";
import { computeM6502CompletionItems } from "@renderer/appIde/services/m6502-providers";

/*
 * Code completion for Klive 6502 assembly (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h): the mnemonics with
 * their descriptions, the pragmas and directives by trigger, the C64 KERNAL's entries inserting their addresses,
 * and the last build's symbols.
 */

const noSymbols = { getCompletionCandidates: () => [] };

describe("6502 completion", () => {
  it("offers every mnemonic, each with its own description", () => {
    const items = computeM6502CompletionItems("", undefined, noSymbols);
    for (const mnemonic of M6502_MNEMONICS) {
      const item = items.find((i) => i.label === mnemonic);
      expect(item, mnemonic).toBeDefined();
      expect(item!.kind).toBe(CIK.Keyword);
      const key = M6502_UNDOCUMENTED_MNEMONICS.includes(mnemonic)
        ? "compiler.m6502.mnemonic.undocumented"
        : `compiler.m6502.mnemonic.${mnemonic}`;
      // --- A missing key would show the key itself
      expect(item!.detail, mnemonic).toBe(tEnglish(key as MessageKey));
      expect(item!.detail).not.toMatch(/^compiler\./);
    }
    expect(computeM6502CompletionItems("ld", undefined, noSymbols).map((i) => i.label)).toEqual(["lda", "ldx", "ldy"]);
    expect(computeM6502CompletionItems("JS", undefined, noSymbols).map((i) => i.detail)).toEqual(["Jump to subroutine"]);
  });

  it("offers the dotted pragmas after '.' and the directives after '#'", () => {
    const dotted = computeM6502CompletionItems(".", ".", noSymbols).map((i) => i.label);
    expect(dotted).toEqual(expect.arrayContaining([".org", ".defb", ".db", ".basicstart", ".loop"]));
    expect(dotted.every((label) => label.startsWith("."))).toBe(true);
    const hash = computeM6502CompletionItems("#", "#", noSymbols).map((i) => i.label);
    expect(hash).toEqual(expect.arrayContaining(["#if", "#include"]));
    expect(hash.every((label) => label.startsWith("#"))).toBe(true);
  });

  it("lists the KERNAL's entries by name and inserts their addresses", () => {
    const [chrout] = computeM6502CompletionItems("chro", undefined, noSymbols);
    expect(chrout).toEqual({
      label: "CHROUT",
      kind: CIK.Constant,
      detail: "KERNAL $FFD2: Write a character to the output channel",
      insertText: "$FFD2",
      isSnippet: false
    });
    // --- The three entries the VIC-20's KERNAL has not
    const [cint] = computeM6502CompletionItems("cint", undefined, noSymbols);
    expect(cint.detail).toMatch(/^C64 KERNAL \$FF81: /);
    for (const entry of C64_KERNAL_JUMP_TABLE) {
      expect(tEnglish(entry.descriptionKey as MessageKey), entry.name).not.toMatch(/^compiler\./);
    }
  });

  it("adds the last build's symbols", () => {
    const service = {
      getCompletionCandidates: (word: string) =>
        "main".startsWith(word.toLowerCase()) ? [{ name: "Main", kind: "label" } as never] : []
    };
    const items = computeM6502CompletionItems("ma", undefined, service);
    // --- After the static items ("macro" is a statement)
    expect(items.map((i) => i.label)).toEqual(["macro", "Main"]);
    expect(items[1].kind).toBe(CIK.Function);
  });
});
