/*
 * The ca65 integration's setting keys and language ID (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18),
 * with no Node imports, so the Settings pages (shared with the renderers) can read them.
 */

/** The folder of `ca65` and `ld65` (a user setting); unset, Klive finds cc65 itself */
export const CA65_BIN_FOLDER = "ca65.binFolder";
/** A linker configuration the project names (relative to the project folder, or absolute); else the target's (`ca65-target.ts`) */
export const CA65_LINKER_CONFIG = "ca65.linkerConfig";
/** The IDE's language ID of ca65 sources (`.s` files) */
export const CA65_LANGUAGE = "ca65";
