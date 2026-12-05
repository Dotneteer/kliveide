import fs from "fs";
import path from "path";

/*
 * Where cc65 is (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18): Klive does not download it. The folder
 * that holds `ca65` and `ld65` comes from the `ca65.binFolder` setting, else from PATH, else from the folders
 * package managers put it in (Homebrew on Apple silicon and Intel, the usual Linux ones, cc65's Windows snapshot
 * unpacked to `C:\cc65`).
 */

/** The folder of `ca65` and `ld65` (a user or project setting) */
export const CA65_BIN_FOLDER = "ca65.binFolder";
/** A linker configuration the project names (relative to the project folder, or absolute); else `c64-asm.cfg` */
export const CA65_LINKER_CONFIG = "ca65.linkerConfig";
/** The IDE's language ID of ca65 sources (`.s` files) */
export const CA65_LANGUAGE = "ca65";

export const CC65_WELL_KNOWN_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "C:\\cc65\\bin"];

export function cc65ToolName(tool: "ca65" | "ld65", isWindows = process.platform === "win32"): string {
  return isWindows ? `${tool}.exe` : tool;
}

/** Whether a folder holds both tools */
export function isCc65Folder(folder: string, isWindows = process.platform === "win32", exists = fs.existsSync): boolean {
  return !!folder && exists(path.join(folder, cc65ToolName("ca65", isWindows))) && exists(path.join(folder, cc65ToolName("ld65", isWindows)));
}

/**
 * The folders that hold cc65, the configured one first, then PATH's and the well-known ones (no repeats)
 * @param configured The `ca65.binFolder` setting, if any
 * @param envPath The PATH variable
 */
export function cc65FolderCandidates(
  configured: string | undefined,
  envPath = process.env.PATH ?? "",
  isWindows = process.platform === "win32",
  exists = fs.existsSync
): string[] {
  const all = [configured?.trim() ?? "", ...envPath.split(path.delimiter), ...CC65_WELL_KNOWN_FOLDERS];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const folder of all) {
    if (!folder || seen.has(folder)) continue;
    seen.add(folder);
    if (isCc65Folder(folder, isWindows, exists)) result.push(folder);
  }
  return result;
}

/**
 * The folder Klive builds with: the configured one when it holds the tools (a configured folder that does not is
 * reported, not silently replaced), else the first one found
 * @returns the folder, or `{ missing }` with the configured folder that has no cc65, or "" when none is found
 */
export function resolveCc65Folder(
  configured: string | undefined,
  envPath = process.env.PATH ?? "",
  isWindows = process.platform === "win32",
  exists = fs.existsSync
): string | { missing: string } {
  const folder = configured?.trim();
  if (folder) return isCc65Folder(folder, isWindows, exists) ? folder : { missing: folder };
  return cc65FolderCandidates(undefined, envPath, isWindows, exists)[0] ?? "";
}
