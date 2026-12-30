import { t } from "@common/i18n/i18n";
import type { MessageKey } from "@common/i18n/keys.generated";
import { C64_KERNAL_JUMP_TABLE, VIC20_KERNAL_JUMP_TABLE } from "@common/commodore/kernalJumpTable";
import { M6502_MNEMONICS, M6502_UNDOCUMENTED_MNEMONICS } from "@main/m6502-compiler/m6502-opcodes";
import { asm6502LanguageProvider } from "@renderer/appIde/project/asm6502LanguageProvider";
import type { ILanguageIntelService } from "./LanguageIntelService";
import { CIK, symToCompletion, type CompletionResult } from "./z80-providers";

/*
 * Code completion for Klive 6502 assembly (`.k6502.asm`, `dev/plans/commodore/IDE_INTEGRATION.md` step 7h): the
 * mnemonics (from the assembler's opcode table), the pragmas, statements, directives and functions (the
 * highlighter's lists, which come from the assembler's core), the C64 KERNAL's jump table, and the last build's
 * symbols. A KERNAL item is listed by its name and inserts its address: `jsr CHR` offers CHROUT and writes
 * `jsr $FFD2`, which the Disassembly view names CHROUT again. Mnemonics, pragmas and names are never translated
 * (D9); the descriptions beside them are, at display.
 */

const LANG = "k6502-asm";

// i18n-dynamic: compiler.m6502.mnemonic.
// i18n-dynamic: compiler.m6502.kernal.
// i18n-dynamic: compiler.m6502.completion.

type StaticItem = { label: string; kind: number; detail: () => string; insertText?: string };

type WordKind = "pragma" | "directive" | "statement" | "function";

const undocumented = new Set(M6502_UNDOCUMENTED_MNEMONICS);

/** The lower-case words of a highlighter list, once each */
function lowerWords(words: readonly string[] | undefined): string[] {
  return [...new Set((words ?? []).map((word) => word.toLowerCase()))];
}

function kindItems(words: readonly string[] | undefined, kind: WordKind): StaticItem[] {
  return lowerWords(words).map((label) => ({
    label,
    kind: kind === "function" ? CIK.Function : CIK.Keyword,
    detail: () => t(`compiler.m6502.completion.${kind}` as MessageKey)
  }));
}

let staticItems: StaticItem[] | undefined;

/** Built on first use: the language definition's lists are read once */
function getStaticItems(): StaticItem[] {
  if (staticItems) return staticItems;
  const def = asm6502LanguageProvider.languageDef as unknown as Record<string, readonly string[] | undefined>;
  staticItems = [
    ...M6502_MNEMONICS.map((label) => ({
      label,
      kind: CIK.Keyword,
      detail: () =>
        t(
          (undocumented.has(label)
            ? "compiler.m6502.mnemonic.undocumented"
            : `compiler.m6502.mnemonic.${label}`) as MessageKey
        )
    })),
    ...kindItems(def.pragmas, "pragma"),
    ...kindItems(def.statements, "statement"),
    ...kindItems(def.directives, "directive"),
    ...kindItems(def.functions, "function"),
    ...C64_KERNAL_JUMP_TABLE.map(({ name, address, descriptionKey }) => {
      const hex = `$${address.toString(16).toUpperCase()}`;
      const onVic20 = VIC20_KERNAL_JUMP_TABLE.some((entry) => entry.address === address);
      return {
        label: name,
        kind: CIK.Constant,
        detail: () =>
          t(onVic20 ? "compiler.m6502.completion.kernal" : "compiler.m6502.completion.kernalC64", { address: hex, description: t(descriptionKey as MessageKey) }),
        insertText: hex
      };
    })
  ];
  return staticItems;
}

/**
 * The completion items for the word at the cursor.
 * @param word The word (prefix) at the cursor; empty for all
 * @param triggerChar "." offers the dotted pragmas and statements, "#" the directives
 */
export function computeM6502CompletionItems(
  word: string,
  triggerChar: string | undefined,
  service: Pick<ILanguageIntelService, "getCompletionCandidates">
): CompletionResult[] {
  const lc = word.toLowerCase();
  const results: CompletionResult[] = getStaticItems()
    .filter((item) =>
      triggerChar === "." ? item.label.startsWith(".") : triggerChar === "#" ? item.label.startsWith("#") : true
    )
    .filter((item) => item.label.toLowerCase().startsWith(lc))
    .map((item) => ({
      label: item.label,
      kind: item.kind,
      detail: item.detail(),
      insertText: item.insertText ?? item.label,
      isSnippet: false
    }));
  for (const sym of service.getCompletionCandidates(word)) results.push(symToCompletion(sym));
  return results;
}

/** Registers the 6502 completion provider with Monaco */
export function registerM6502Providers(monaco: any, getService: () => ILanguageIntelService): void {
  monaco.languages.registerCompletionItemProvider(LANG, {
    triggerCharacters: [".", "#"],
    provideCompletionItems(model: any, position: any, context: any) {
      const word = model.getWordAtPosition(position);
      const items = computeM6502CompletionItems(word ? word.word : "", context.triggerCharacter, getService());
      // --- An explicit range, so Monaco knows what to replace (the word, or the trigger just typed)
      const range = word
        ? {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn
          }
        : {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: position.column - (context.triggerCharacter ? 1 : 0),
            endColumn: position.column
          };
      return {
        suggestions: items.map((item) => ({
          label: item.label,
          kind: item.kind,
          detail: item.detail,
          insertText: item.insertText,
          range
        }))
      };
    }
  });
}
