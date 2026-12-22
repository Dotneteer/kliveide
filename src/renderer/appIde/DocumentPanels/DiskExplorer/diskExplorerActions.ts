import type { DiskImageEditStart } from "@common/messaging/MainApi";
import { hostFileToDiskFiles } from "@common/diskfs/importFiles";
import { cpmNameWithoutUser } from "@common/diskfs/cpmfs";
import { DiskFsError, type DiskFileEntry, type DiskFsKind, type NewDiskFile } from "@common/diskfs/types";
import { applyDiskEdit, readDiskFile, type DiskEdit } from "@common/diskfs/edit";
import { convertFile, DEFAULT_TRANSFER_OPTIONS } from "@common/fileManager/fmTransfer";
import { fmErrorCodeOf } from "@common/fileManager/fmTypes";

/*
 * What the Disk Explorer does with the user's actions (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md,
 * B4), React-free: every edit goes through the main process's begin/commit pair (D4: a running
 * machine with the disk in a drive is paused, the file re-read, the edit written safely and the disk
 * inserted again), and every outside effect is a port, so the flows are tested without rendering.
 */

/** Why an action did not happen, for the view to word */
export type DiskActionFailure = { code: string; args: Record<string, string | number> };

export type DiskExplorerPorts = {
  beginEdit(filePath: string): Promise<DiskImageEditStart>;
  commitEdit(filePath: string, contents: Uint8Array, start: Omit<DiskImageEditStart, "contents">): Promise<void>;
  cancelEdit(start: Omit<DiskImageEditStart, "contents">): Promise<void>;
  /** The explorer shows the file again */
  reload(): Promise<void>;
  pickHostFile(): Promise<string | undefined>;
  readHostFile(path: string): Promise<Uint8Array>;
  pickSavePath(defaultName: string): Promise<string | undefined>;
  writeHostFile(path: string, contents: Uint8Array): Promise<void>;
  confirm(kind: "delete" | "replace" | "compact", names: string[]): Promise<boolean>;
  askName(oldName: string): Promise<string | undefined>;
  /** Where headerless code loads (asked when a plain binary is added) */
  askCodeStart(fileName: string): Promise<number | undefined>;
  reportFailure(failure: DiskActionFailure): void;
};

/** A failure as the view reports it */
export function failureOf (err: unknown): DiskActionFailure {
  if (err instanceof DiskFsError) return { code: err.code, args: err.args };
  // --- A refusal of the main process (the disk is on the running machine's SD card)
  if (fmErrorCodeOf(err) === "machineRunning") return { code: "machineRunning", args: {} };
  return { code: "io", args: { message: String((err as Error)?.message ?? err) } };
}

/**
 * Runs one edit: begin, apply to the file's current bytes, commit; on a refusal the edit is
 * abandoned (the machine runs on) and the failure reported
 * @returns true when the edit was written
 */
export async function runDiskEdit (ports: DiskExplorerPorts, filePath: string, edit: DiskEdit): Promise<boolean> {
  let start: DiskImageEditStart | undefined;
  try {
    start = await ports.beginEdit(filePath);
    const { contents, ...rest } = start;
    const edited = applyDiskEdit(contents, filePath, edit);
    await ports.commitEdit(filePath, edited, rest);
    await ports.reload();
    return true;
  } catch (err) {
    if (start) {
      const { contents: _contents, ...rest } = start;
      await ports.cancelEdit(rest).catch(() => {});
    }
    ports.reportFailure(failureOf(err));
    return false;
  }
}

/** Adds host files: picked when none are given; an existing name is replaced only when confirmed */
export async function addHostFiles (
  ports: DiskExplorerPorts,
  filePath: string,
  system: DiskFsKind,
  existing: DiskFileEntry[],
  hostPaths?: string[]
): Promise<boolean> {
  const paths = hostPaths ?? [await ports.pickHostFile()].filter((p): p is string => !!p);
  if (paths.length === 0) return false;
  const files: NewDiskFile[] = [];
  try {
    for (const hostPath of paths) {
      const bytes = await ports.readHostFile(hostPath);
      // --- A CBM DOS disk (a D64) or a CP/M one takes a file as the File Manager copies it: no Spectrum code start to ask for
      if (system === "cbmdos" || system === "cpm") {
        const name = hostPath.replace(/^.*[\\/]/, "");
        for (const out of convertFile({ name, data: bytes }, "host", system, DEFAULT_TRANSFER_OPTIONS)) {
          files.push({ name: out.name, kind: out.kind, data: out.data, cbmType: out.cbmType });
        }
        continue;
      }
      const lower = hostPath.toLowerCase();
      const plain = !/\.(tap|scr|bas)$/.test(lower) || (lower.endsWith(".scr") && bytes.length !== 6912);
      const codeStart = plain ? await ports.askCodeStart(hostPath) : undefined;
      if (plain && codeStart === undefined) return false;
      files.push(...hostFileToDiskFiles(hostPath, bytes, { system, codeStart }));
    }
  } catch (err) {
    ports.reportFailure(failureOf(err));
    return false;
  }
  const clashes = files.filter((f) => existing.some((e) => e.name.toUpperCase() === f.name.toUpperCase())).map((f) => f.name);
  if (clashes.length > 0 && !(await ports.confirm("replace", clashes))) return false;
  return runDiskEdit(ports, filePath, { kind: "add", files, replace: clashes.length > 0 });
}

/** Saves a file's contents to the host */
export async function extractFile (ports: DiskExplorerPorts, filePath: string, contents: Uint8Array, file: DiskFileEntry) {
  // --- A CP/M name carries its user area
  const name = file.user === undefined ? file.name : cpmNameWithoutUser(file.name);
  const target = await ports.pickSavePath(name.replace(/[\\/:*?"<>|]/g, "_"));
  if (!target) return false;
  try {
    await ports.writeHostFile(target, readDiskFile(contents, filePath, file.name));
    return true;
  } catch (err) {
    ports.reportFailure(failureOf(err));
    return false;
  }
}

export async function deleteFiles (ports: DiskExplorerPorts, filePath: string, names: string[]) {
  if (names.length === 0 || !(await ports.confirm("delete", names))) return false;
  return runDiskEdit(ports, filePath, { kind: "delete", names });
}

export async function renameFile (ports: DiskExplorerPorts, filePath: string, name: string) {
  const newName = await ports.askName(name);
  if (!newName || newName === name) return false;
  return runDiskEdit(ports, filePath, { kind: "rename", name, newName });
}

export async function compactDisk (ports: DiskExplorerPorts, filePath: string) {
  if (!(await ports.confirm("compact", []))) return false;
  return runDiskEdit(ports, filePath, { kind: "compact" });
}
