import { isDskImage } from "@emu/machines/disk/disk-changes";
import { MicrodriveFileSystem } from "./mdrfs";
import { Plus3DosFileSystem } from "./plus3dos";
import { MgtFileSystem } from "./mgtfs";
import { CbmDosFileSystem } from "./cbmdos";
import { CpmFileSystem, isMbc2DiskSize } from "./cpmfs";
import { TapeFileSystem } from "./tapefs";
import { TrdosFileSystem } from "./trdos";
import { DiskFsError, type DiskFileSystem } from "./types";

/** The kinds of disk image the file-system layer opens */
export type DiskImageKind = "dsk" | "trd" | "scl" | "mdr" | "d64" | "cpm";

/** The image kind a file's name (or, failing that, its bytes) says */
export function diskImageKind (fileName: string, bytes?: Uint8Array): DiskImageKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".scl")) return "scl";
  if (lower.endsWith(".trd")) return "trd";
  // --- A `.dsk` is +3DOS's unless it is one of the Z80-MBC2's disk files: plain sectors, of two sizes only
  if (lower.endsWith(".dsk")) return bytes && isMbc2DiskSize(bytes.length) && !isDskImage(bytes) ? "cpm" : "dsk";
  if (lower.endsWith(".mdr")) return "mdr";
  if (lower.endsWith(".d64")) return "d64";
  return bytes && isDskImage(bytes) ? "dsk" : "trd";
}

/** Opens the file system of a disk image: +3DOS on a `.dsk` (CP/M on the Z80-MBC2's), TR-DOS on a `.trd` or `.scl`, a Microdrive cartridge on an `.mdr`, a tape on a `.tap` or `.tzx` */
export function openDiskFileSystem (bytes: Uint8Array, fileName: string): DiskFileSystem {
  // --- Tapes are files of the File Manager only (`dev/ai/file-manager.md`); the Disk
  // --- Explorer and `disk` never see them, so `diskImageKind` does not name them
  if (/\.tap$/i.test(fileName)) return new TapeFileSystem(bytes, "tap");
  if (/\.tzx$/i.test(fileName)) return new TapeFileSystem(bytes, "tzx");
  // --- MGT +D / DISCiPLE disks (Phase 9): the File Manager's too
  if (/\.mgt$/i.test(fileName)) return new MgtFileSystem(bytes);
  // --- The 1541's D64 disks (DRIVE_1541.md step 6f): the File Manager's, and the Disk Explorer's since
  // --- IDE_INTEGRATION.md step 7l
  if (/\.d64$/i.test(fileName)) return new CbmDosFileSystem(bytes);
  const kind = diskImageKind(fileName, bytes);
  if (kind === "cpm") return new CpmFileSystem(bytes, fileName);
  if (kind === "dsk") return new Plus3DosFileSystem(bytes);
  if (kind === "trd" || kind === "scl") return new TrdosFileSystem(bytes);
  if (kind === "mdr") return new MicrodriveFileSystem(bytes);
  throw new DiskFsError("unsupported", `${fileName} is not a disk image Klive can open.`, { name: fileName });
}

/** The bytes to write back for a file system opened from `fileName` (an `.scl` stays an `.scl`) */
export function diskImageBytes (fs: DiskFileSystem, fileName: string): Uint8Array {
  if (fs instanceof TrdosFileSystem && diskImageKind(fileName) === "scl") return fs.scl();
  return fs.image();
}
