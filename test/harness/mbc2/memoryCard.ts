import { MBC2_SECTOR_SIZE, Mbc2CardError, mbc2CardFileName } from "@common/mbc2/cardFiles";
import type { Mbc2CardStore } from "@emu/machines/mbc2/Mbc2Card";

/**
 * An SD card in memory for the Z80-MBC2: files by name, as `Mbc2CardFolder` has them in a host folder. It answers at once, so
 * the session can serve the board between two frames or steps.
 */
export class Mbc2MemoryCard implements Mbc2CardStore {
  /** Every request the board made, in order: `mount`, `open DS0N00.DSK`, `read DS0N00.DSK 33`, `write ...` */
  readonly log: string[] = [];
  present = true;
  writeProtected = false;
  /** Files whose reads fail */
  readonly broken = new Set<string>();

  constructor(readonly files: Record<string, Uint8Array> = {}) {}

  mount(): Mbc2CardError {
    this.log.push("mount");
    return this.present ? Mbc2CardError.None : Mbc2CardError.NotReady;
  }

  open(file: number): { error: Mbc2CardError; size: number } {
    this.log.push(`open ${mbc2CardFileName(file)}`);
    if (!this.present) return { error: Mbc2CardError.NotReady, size: 0 };
    const found = this.fileOf(file);
    return found ? { error: Mbc2CardError.None, size: found.length } : { error: Mbc2CardError.NoFile, size: 0 };
  }

  read(file: number, position: number, length: number): { error: Mbc2CardError; data: Uint8Array } {
    this.log.push(`read ${mbc2CardFileName(file)} ${position / MBC2_SECTOR_SIZE}`);
    const found = this.fileOf(file);
    if (!found || this.broken.has(mbc2CardFileName(file)!)) return { error: Mbc2CardError.DiskError, data: new Uint8Array(0) };
    return { error: Mbc2CardError.None, data: found.slice(position, position + length) };
  }

  writeSector(file: number, sector: number, data: Uint8Array): Mbc2CardError {
    this.log.push(`write ${mbc2CardFileName(file)} ${sector}`);
    const found = this.fileOf(file);
    const position = sector * MBC2_SECTOR_SIZE;
    if (!found || this.writeProtected || position + MBC2_SECTOR_SIZE > found.length) return Mbc2CardError.DiskError;
    found.set(data, position);
    return Mbc2CardError.None;
  }

  private fileOf(file: number): Uint8Array | undefined {
    return this.present ? this.files[mbc2CardFileName(file) ?? ""] : undefined;
  }
}

/** A disk file of `sectors` sectors; every sector's bytes are its number's low byte plus the byte's place */
export function patternDisk(sectors: number): Uint8Array {
  return Uint8Array.from({ length: sectors * MBC2_SECTOR_SIZE }, (_, i) => ((i >> 9) + i) & 0xff);
}
