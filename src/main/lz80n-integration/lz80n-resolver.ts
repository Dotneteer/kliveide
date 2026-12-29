import path from "path";

import { LZ80N_EXECUTABLE_PATH, LZ80N_INSTALL_FOLDER } from "./lz80n-config";

export type Lz80nSettingsReader = { readSetting(key: string): any };

/** The compiler's file name on this system. */
export function getLz80nExecutableName(isWindows = process.platform === "win32"): string {
  return isWindows ? "lz80nc.exe" : "lz80nc";
}

/** The configured `lz80nc`, with forward slashes; empty when none is set up. */
export function resolveLz80nExecutable(settings: Lz80nSettingsReader, isWindows = process.platform === "win32"): string {
  const read = (key: string) => {
    const value = settings.readSetting(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const executable = read(LZ80N_EXECUTABLE_PATH);
  if (executable) return executable.replaceAll("\\", "/");
  const folder = read(LZ80N_INSTALL_FOLDER);
  return folder ? path.join(folder, getLz80nExecutableName(isWindows)).replaceAll("\\", "/") : "";
}
