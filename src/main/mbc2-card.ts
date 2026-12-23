import fs from "node:fs";
import path from "node:path";

import { MBC2_BOOT_FILE_MAX, MBC2_SECTOR_SIZE, Mbc2CardError, mbc2CardFileName } from "@common/mbc2/cardFiles";

/**
 * The Z80-MBC2's SD card: a host folder that stands for the card's root (`dev/plans/Z80_MBC2_PLAN.md` §5.4, D13). It is
 * asked for files by number (`cardFiles.ts`), so no path ever comes from the emulated machine. It never creates, extends
 * or renames a file, as IOS cannot. Results are the card's own error numbers; nothing here throws.
 */
export class Mbc2CardFolder {
  constructor(
    private readonly folder: string | undefined,
    private readonly writeProtected = false
  ) {}

  /** Is there a card? */
  mount(): Mbc2CardError {
    try {
      return this.folder && fs.statSync(this.folder).isDirectory() ? Mbc2CardError.None : Mbc2CardError.NotReady;
    } catch {
      return Mbc2CardError.NotReady;
    }
  }

  open(file: number): { error: Mbc2CardError; size: number } {
    const mounted = this.mount();
    if (mounted !== Mbc2CardError.None) return { error: mounted, size: 0 };
    const found = this.find(file);
    return found ? { error: Mbc2CardError.None, size: found.size } : { error: Mbc2CardError.NoFile, size: 0 };
  }

  /** Up to `length` bytes from `position`; fewer at the file's end */
  read(file: number, position: number, length: number): { error: Mbc2CardError; data: Uint8Array } {
    const none = new Uint8Array(0);
    const found = this.find(file);
    if (!found || !isCount(position) || !isCount(length) || length > MBC2_BOOT_FILE_MAX) {
      return { error: Mbc2CardError.DiskError, data: none };
    }
    try {
      const handle = fs.openSync(found.path, "r");
      try {
        const data = new Uint8Array(Math.min(length, Math.max(0, found.size - position)));
        const read = fs.readSync(handle, data, 0, data.length, position);
        return { error: Mbc2CardError.None, data: data.subarray(0, read) };
      } finally {
        fs.closeSync(handle);
      }
    } catch {
      return { error: Mbc2CardError.DiskError, data: none };
    }
  }

  /** One whole sector inside the file as it is; anything else is refused */
  writeSector(file: number, sector: number, data: Uint8Array): Mbc2CardError {
    if (this.writeProtected || data?.length !== MBC2_SECTOR_SIZE || !isCount(sector)) return Mbc2CardError.DiskError;
    const found = this.find(file);
    const position = sector * MBC2_SECTOR_SIZE;
    if (!found || position + MBC2_SECTOR_SIZE > found.size) return Mbc2CardError.DiskError;
    try {
      const handle = fs.openSync(found.path, "r+");
      try {
        return fs.writeSync(handle, data, 0, data.length, position) === data.length
          ? Mbc2CardError.None
          : Mbc2CardError.DiskError;
      } finally {
        fs.closeSync(handle);
      }
    } catch {
      return Mbc2CardError.DiskError;
    }
  }

  /** The host file: its name in any case, as on a FAT card, and nothing a link takes out of the folder */
  private find(file: number): { path: string; size: number } | undefined {
    const name = mbc2CardFileName(file);
    if (!name || !this.folder) return undefined;
    try {
      const names = fs.readdirSync(this.folder);
      const found = names.includes(name) ? name : names.find((n) => n.toUpperCase() === name);
      if (!found) return undefined;
      const real = fs.realpathSync(path.join(this.folder, found));
      if (path.dirname(real) !== fs.realpathSync(this.folder)) return undefined;
      const stat = fs.statSync(real);
      return stat.isFile() ? { path: real, size: stat.size } : undefined;
    } catch {
      return undefined;
    }
  }
}

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}
