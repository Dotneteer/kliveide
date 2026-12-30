import { NEUTRAL_LANGUAGE, type DebugLanguageSupport } from "../source/language-support";
import { BASIC_LANGUAGE } from "./basic";
import { C_LANGUAGE } from "./c";
import { LZ80N_LANGUAGE } from "./lz80n";

/**
 * The source-level debugger's language plugins, by `SourceLevelDebugInfo.language`
 *. The only file that imports a plugin: the debugger's
 * core asks here, and a language without a plugin gets the neutral one.
 */
const PLUGINS: Record<string, DebugLanguageSupport> = {
  [BASIC_LANGUAGE.id]: BASIC_LANGUAGE,
  [C_LANGUAGE.id]: C_LANGUAGE,
  [LZ80N_LANGUAGE.id]: LZ80N_LANGUAGE
};

/** The plugin of a language, or the neutral language. */
export function debugLanguageOf(language: string | undefined): DebugLanguageSupport {
  return (language !== undefined ? PLUGINS[language] : undefined) ?? NEUTRAL_LANGUAGE;
}
