import { translator } from "@common/i18n/i18n";
import { SOURCE_CATALOG } from "@common/i18n/catalogs";

/**
 * The text of a Sinclair BASIC listing diagnostic in the display language
 * (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D4; `dev/ai/i18n-guide.md` rule 4: the reader keeps
 * codes and arguments, the text is made when it is shown). The English is
 * `compiler.sinclair.<code>` in `src/common/i18n/locales/en/compiler.json`.
 * @returns The code itself for a code without a message
 */
// i18n-dynamic: compiler.sinclair.
export function sinclairMessage(code: string, args?: Record<string, string>): string {
  const key = `compiler.sinclair.${code}`;
  if (SOURCE_CATALOG[key] === undefined) return code;
  return translator.t(key, args ?? {});
}
