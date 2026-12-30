import { useSyncExternalStore } from "react";

import { readViceLabels } from "@common/commodore/viceLabels";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";

import type { MachineLabel } from "./symbolResolver";

/*
 * The labels a project imports from VICE label files (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18): the
 * C64 or VIC-20 project's setting `c64.labelFiles` lists them (relative to the project folder, or absolute), and the shared
 * resolver takes their names as its "imported" source, below the build's own labels. They are read when the project
 * loads or the list changes, and again when the main process reports a file changed on disk (`IdeApi.labelFileChanged`).
 *
 * A module singleton, like the active annotation set: one IDE window owns it.
 */

/** The project setting that lists the imported label files */
export const C64_LABEL_FILES_SETTING = "c64.labelFiles";

export type LabelFileIo = {
  read: (filePath: string) => Promise<string>;
  watch?: (filePath: string) => void;
  unwatch?: (filePath: string) => void;
};

let io: LabelFileIo | undefined;
let files: string[] = [];
const byFile = new Map<string, MachineLabel[]>();
let snapshot: readonly MachineLabel[] = [];
const listeners = new Set<() => void>();

function publish(): void {
  snapshot = files.flatMap((file) => byFile.get(file) ?? []);
  listeners.forEach((listener) => listener());
}

/** The file name of a path, the label's origin in a tooltip */
function fileNameOf(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || filePath;
}

/** Whether a path is absolute on any of Klive's platforms (the renderer has no `path`) */
function isAbsolute(filePath: string): boolean {
  return filePath.startsWith("/") || filePath.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(filePath);
}

/** The setting's entries as absolute paths, the project folder joined to a relative one */
export function labelFilePaths(setting: unknown, projectFolder: string | undefined): string[] {
  const entries = Array.isArray(setting) ? setting : typeof setting === "string" && setting ? [setting] : [];
  const paths = entries
    .filter((e): e is string => typeof e === "string" && !!e.trim())
    .map((e) => e.trim())
    .map((e) => (isAbsolute(e) || !projectFolder ? e : `${projectFolder.replace(/[\\/]+$/, "")}/${e}`));
  return [...new Set(paths)];
}

/** Reads one file's labels; an unreadable file names nothing */
async function readFile(filePath: string): Promise<MachineLabel[]> {
  if (!io) return [];
  try {
    const origin = fileNameOf(filePath);
    return readViceLabels(await io.read(filePath)).map(({ name, address }) => ({ name, address, origin }));
  } catch {
    return [];
  }
}

/** Follow these files (an empty list: none); each is read now and followed for changes */
export async function setImportedLabelFiles(paths: readonly string[], fileIo: LabelFileIo | undefined): Promise<void> {
  const next = [...paths];
  if (fileIo !== io) {
    files.forEach((file) => io?.unwatch?.(file));
    files = [];
    byFile.clear();
    io = fileIo;
  }
  files.filter((file) => !next.includes(file)).forEach((file) => {
    io?.unwatch?.(file);
    byFile.delete(file);
  });
  const added = next.filter((file) => !files.includes(file));
  files = next;
  added.forEach((file) => io?.watch?.(file));
  await Promise.all(added.map(async (file) => byFile.set(file, await readFile(file))));
  publish();
}

/** A followed file changed on disk: read it again */
export async function reloadImportedLabelFile(filePath: string): Promise<void> {
  if (!files.includes(filePath)) return;
  byFile.set(filePath, await readFile(filePath));
  publish();
}

/** The imported labels, every file's, in the setting's order */
export function getImportedLabels(): readonly MachineLabel[] {
  return snapshot;
}

/** The imported labels the resolver takes for a machine: a C64's or a VIC-20's (the setting keeps the C64's name) */
export function importedLabelsFor(machineId: string | undefined, labels = snapshot): readonly MachineLabel[] | undefined {
  return (machineId === MI_C64 || machineId === MI_VIC20) && labels.length ? labels : undefined;
}

export function subscribeImportedLabels(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useImportedLabels(): readonly MachineLabel[] {
  return useSyncExternalStore(subscribeImportedLabels, getImportedLabels, getImportedLabels);
}
