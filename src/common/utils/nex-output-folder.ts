import type { MessageKey } from "@common/i18n/keys.generated";

/*
 * The folder a ZX Spectrum Next build saves its `.nex` file in: a path relative to the project
 * folder (`SETTING_IDE_NEX_OUTPUT_FOLDER`). The Settings dialog refuses a bad path as it is typed,
 * and the build checks it again, because the settings file can be edited by hand.
 *
 * The rules are the same on every platform: the setting may travel with the user's settings, and a
 * `C:\out` accepted on macOS would create a folder of that name.
 */

/** A folder of its own, so a build does not overwrite a `.nex` file kept in the project's root */
export const DEFAULT_NEX_OUTPUT_FOLDER = "build";

/** Characters Windows folder names cannot have (the colon also covers drive letters) */
const INVALID_CHARS = /[<>:"|?*\u0000-\u001f]/;

/** Names Windows reserves, with or without an extension */
const RESERVED_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

const MAX_SEGMENT_LENGTH = 255;

/** The path's folder names; both separators count, and `.` and empty ones are dropped */
function segmentsOf(path: string): string[] {
  return path
    .trim()
    .split(/[\\/]/)
    .filter((s) => s !== "" && s !== ".");
}

/** What is wrong with the path, as a translation key; undefined when it can be used. Empty is valid. */
export function nexOutputFolderProblem(path: string): MessageKey | undefined {
  const text = path.trim();
  if (/^([\\/]|~([\\/]|$)|[A-Za-z]:)/.test(text)) return "settings.general.nexOutputFolder.error.absolute";
  const segments = segmentsOf(text);
  if (segments.includes("..")) return "settings.general.nexOutputFolder.error.outside";
  const invalid = segments.some(
    (s) =>
      INVALID_CHARS.test(s) ||
      RESERVED_NAME.test(s) ||
      // --- Windows drops a trailing dot or space, so the folder would get another name
      /[. ]$/.test(s) ||
      s.length > MAX_SEGMENT_LENGTH
  );
  return invalid ? "settings.general.nexOutputFolder.error.invalid" : undefined;
}

/** A valid path as it is stored: forward slashes, no `.` parts and no slash at the end */
export function normalizeNexOutputFolder(path: string): string {
  return segmentsOf(path).join("/");
}
