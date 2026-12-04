import { d64Geometry, sectorOffset, sectorsOnTrack } from "@emu/machines/commodore/D64File";

import {
  DiskFsError,
  type CbmFacts,
  type CbmFileType,
  type DiskFileAttributes,
  type DiskFileEntry,
  type DiskFileSystem,
  type DiskFsInfo,
  type DiskSectorRole,
  type NewDiskFile
} from "./types";

/*
 * The 1541's file system (CBM DOS 2.6) on a `.d64` image (`dev/plans/commodore/DRIVE_1541.md` §6, step 6f;
 * `dev/ai/file-manager.md`). Klive's own code, from the format's published description (research
 * `dev/research/commodore/DRIVE_1541.md` §6.2, Peter Schepers' D64 document).
 *
 * - Sectors of 256 bytes; tracks 1-17 have 21, 18-24 19, 25-30 18, 31 on 17 (`sectorsOnTrack`). A 40- or 42-track
 *   image is read whole; the BAM (and so a new file) covers tracks 1-35, as DOS 2.6's does.
 * - Track 18 sector 0 is the BAM: the directory's first sector (18/1) at 0-1, the format letter "A" at 2; per track
 *   1-35 at 4 x track: the free count and a 24-bit map (bit set = free); the disk name at $90 (16 bytes, $A0-padded),
 *   the ID at $A2-$A3, "2A" at $A5-$A6.
 * - The directory is a chain of sectors on track 18, eight 32-byte entries each: the type at 2 (bits 0-2: DEL, SEQ,
 *   PRG, USR, REL; bit 6 locked; bit 7 closed, a file left open is a "splat" file), the first sector at 3-4, the name
 *   at 5-20, the REL file's side sector and record length at 21-23, the size in blocks at 30-31. A scratched entry
 *   has type 0.
 * - Each sector of a chain links on with its first two bytes (track, sector); the last has track 0 and, in the second
 *   byte, the index of its last byte used: a block holds 254 bytes.
 * - New files are placed as DOS 2.6 places them, in spirit: the first block on the free track nearest the directory
 *   (17, 19, 16, 20, ...), the next ones ten sectors on (the interleave), on the next track out when a track is full;
 *   directory sectors three apart on track 18.
 *
 * Names are PETSCII: the codes ASCII shares ($20-$5D) show as themselves, any other as `{$xx}`, which a name typed
 * the same way gives back. A new name is upper-cased; characters the DOS reads as wildcards or separators
 * (`*?,:="` and anything PETSCII has not) become `-`.
 */

const BLOCK = 254;
const DIR_TRACK = 18;
const BAM_TRACKS = 35;
const NAME_LENGTH = 16;
const PAD = 0xa0;
const DATA_INTERLEAVE = 10;
const DIR_INTERLEAVE = 3;
const ENTRY = 32;

const TYPES: CbmFileType[] = ["DEL", "SEQ", "PRG", "USR", "REL"];

/** A PETSCII name as Klive shows it */
export function petsciiToName (bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    out += c >= 0x20 && c <= 0x5d && c !== 0x5c ? String.fromCharCode(c) : `{$${c.toString(16).padStart(2, "0")}}`;
  }
  return out;
}

/** A name as PETSCII (at most 16 characters): `{$xx}` gives the code back, the rest is fitted */
export function nameToPetscii (name: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < name.length && out.length < NAME_LENGTH; i++) {
    const escape = /^\{\$([0-9a-fA-F]{2})\}/.exec(name.slice(i));
    if (escape) {
      out.push(parseInt(escape[1], 16));
      i += escape[0].length - 1;
      continue;
    }
    const c = name[i].toUpperCase().charCodeAt(0);
    out.push(c >= 0x20 && c <= 0x5d && c !== 0x5c && !'*?,:="'.includes(name[i]) ? c : 0x2d);
  }
  return out;
}

/** The type a file name's extension asks for on a CBM disk (`.prg`, `.seq`, `.usr`, `.rel`), or undefined */
export function cbmTypeOfExtension (extension: string): CbmFileType | undefined {
  const type = extension.toUpperCase();
  return type === "PRG" || type === "SEQ" || type === "USR" || type === "REL" ? type : undefined;
}

/**
 * A newly formatted 35-track D64, as the 1541's `NEW` writes it: an empty directory (18/1), every block free but
 * the BAM's and the directory's, the disk's name and ID in the BAM, `2A` as the DOS version
 * @param name The disk's name (PETSCII as `nameToPetscii` fits it, at most 16 characters)
 * @param id The disk's two-character ID
 */
export function createFormattedD64 (name: string, id = "KL"): Uint8Array {
  const image = new Uint8Array(d64Geometry(174848)!.sectors * 256);
  const bam = image.subarray(sectorOffset(DIR_TRACK, 0), sectorOffset(DIR_TRACK, 0) + 256);
  bam[0] = DIR_TRACK;
  bam[1] = 1;
  bam[2] = 0x41;
  for (let track = 1; track <= BAM_TRACKS; track++) {
    const count = sectorsOnTrack(track);
    let map = (1 << count) - 1;
    // --- The BAM (18/0) and the directory's first sector (18/1) are in use
    if (track === DIR_TRACK) map &= ~0b11;
    let free = 0;
    for (let s = 0; s < count; s++) free += (map >> s) & 1;
    bam.set([free, map & 0xff, (map >> 8) & 0xff, (map >> 16) & 0xff], track * 4);
  }
  bam.fill(PAD, 0x90, 0xab);
  bam.set(nameToPetscii(name), 0x90);
  bam.set(nameToPetscii(id).concat([0x20, 0x20]).slice(0, 2), 0xa2);
  bam.set([0x32, 0x41], 0xa5);
  const directory = sectorOffset(DIR_TRACK, 1);
  image[directory + 1] = 0xff;
  return image;
}

type Slot = { sector: number; index: number; offset: number };

export class CbmDosFileSystem implements DiskFileSystem {
  readonly system = "cbmdos";
  private readonly bytes: Uint8Array;
  private readonly tracks: number;
  private readonly errorBytes?: Uint8Array;

  constructor (image: Uint8Array) {
    const geometry = d64Geometry(image.length);
    if (!geometry) throw new DiskFsError("unformatted", `Not a D64 image (${image.length} bytes).`);
    this.tracks = geometry.tracks;
    this.bytes = image.slice(0, geometry.sectors * 256);
    if (geometry.errors) this.errorBytes = image.slice(geometry.sectors * 256);
    const bam = this.sector(DIR_TRACK, 0);
    if (bam[0] !== DIR_TRACK || bam[1] >= sectorsOnTrack(DIR_TRACK)) {
      throw new DiskFsError("unformatted", "The disk has no CBM DOS directory (it is not formatted).");
    }
  }

  private sector (track: number, sector: number): Uint8Array {
    if (track < 1 || track > this.tracks || sector >= sectorsOnTrack(track)) {
      throw new DiskFsError("notFound", `The disk has no sector ${track}/${sector}.`, { name: `${track}/${sector}` });
    }
    const at = sectorOffset(track, sector);
    return this.bytes.subarray(at, at + 256);
  }

  // --- The BAM

  private isFree (track: number, sector: number): boolean {
    if (track > BAM_TRACKS) return false;
    const bam = this.sector(DIR_TRACK, 0);
    return ((bam[track * 4 + 1 + (sector >> 3)] >> (sector & 7)) & 1) === 1;
  }

  private setFree (track: number, sector: number, free: boolean): void {
    if (track > BAM_TRACKS || this.isFree(track, sector) === free) return;
    const bam = this.sector(DIR_TRACK, 0);
    const at = track * 4 + 1 + (sector >> 3);
    bam[at] ^= 1 << (sector & 7);
    bam[track * 4] += free ? 1 : -1;
  }

  /** Free blocks, the directory's track left out (as the DOS counts BLOCKS FREE) */
  private freeBlocks (): number {
    const bam = this.sector(DIR_TRACK, 0);
    let free = 0;
    for (let track = 1; track <= BAM_TRACKS; track++) if (track !== DIR_TRACK) free += bam[track * 4];
    return free;
  }

  /** The next free sector on a track from `start` on (wrapping), or -1 */
  private freeOnTrack (track: number, start: number): number {
    const count = sectorsOnTrack(track);
    for (let i = 0; i < count; i++) {
      const sector = (start + i) % count;
      if (this.isFree(track, sector)) return sector;
    }
    return -1;
  }

  /** Where a file's next block goes: after `previous` (interleave), else the free track nearest the directory */
  private allocate (previous?: { track: number; sector: number }): { track: number; sector: number } {
    const order: number[] = [];
    if (previous) {
      order.push(previous.track);
      const step = previous.track < DIR_TRACK ? -1 : 1;
      for (let t = previous.track + step; t >= 1 && t <= BAM_TRACKS; t += step) if (t !== DIR_TRACK) order.push(t);
    }
    for (let d = 1; d < BAM_TRACKS; d++) {
      for (const t of [DIR_TRACK - d, DIR_TRACK + d]) if (t >= 1 && t <= BAM_TRACKS && !order.includes(t)) order.push(t);
    }
    for (const track of order) {
      const start = previous && track === previous.track ? previous.sector + DATA_INTERLEAVE : 0;
      const sector = this.freeOnTrack(track, start);
      if (sector >= 0) {
        this.setFree(track, sector, false);
        return { track, sector };
      }
    }
    throw new DiskFsError("diskFull", "The disk is full.");
  }

  // --- Chains

  /** A chain's sectors, and the bytes they hold (each block's 254 or, the last, as many as it says) */
  private chain (track: number, sector: number): { sectors: { track: number; sector: number }[]; data: Uint8Array } {
    const sectors: { track: number; sector: number }[] = [];
    const parts: Uint8Array[] = [];
    const seen = new Set<string>();
    while (track) {
      const key = `${track}/${sector}`;
      if (seen.has(key)) throw new DiskFsError("unformatted", `The chain loops at ${key}.`);
      seen.add(key);
      const block = this.sector(track, sector);
      sectors.push({ track, sector });
      if (block[0]) parts.push(block.subarray(2));
      else parts.push(block.subarray(2, Math.max(2, block[1] + 1)));
      [track, sector] = [block[0], block[1]];
    }
    const data = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const p of parts) {
      data.set(p, at);
      at += p.length;
    }
    return { sectors, data };
  }

  // --- The directory

  private directorySectors (): number[] {
    const sectors: number[] = [];
    let [track, sector] = [this.sector(DIR_TRACK, 0)[0], this.sector(DIR_TRACK, 0)[1]];
    while (track === DIR_TRACK && !sectors.includes(sector)) {
      sectors.push(sector);
      const block = this.sector(DIR_TRACK, sector);
      [track, sector] = [block[0], block[1]];
    }
    return sectors;
  }

  private slots (): Slot[] {
    return this.directorySectors().flatMap((sector) =>
      Array.from({ length: 8 }, (_, index) => ({ sector, index, offset: sectorOffset(DIR_TRACK, sector) + index * ENTRY }))
    );
  }

  private entryOf (slot: Slot): DiskFileEntry | undefined {
    const e = this.bytes.subarray(slot.offset, slot.offset + ENTRY);
    const typeByte = e[2];
    const deleted = typeByte === 0;
    if (deleted && e[3] === 0) return undefined;
    const nameBytes = [...e.subarray(5, 5 + NAME_LENGTH)];
    while (nameBytes.length && nameBytes[nameBytes.length - 1] === PAD) nameBytes.pop();
    const name = petsciiToName(nameBytes);
    const cbm: CbmFacts = {
      type: TYPES[typeByte & 7] ?? "DEL",
      blocks: e[30] | (e[31] << 8),
      locked: (typeByte & 0x40) !== 0,
      closed: (typeByte & 0x80) !== 0
    };
    let size = 0;
    let sectors: DiskFileEntry["sectors"] = [];
    if (!deleted && e[3]) {
      try {
        const chain = this.chain(e[3], e[4]);
        size = chain.data.length;
        sectors = chain.sectors.map(({ track, sector }) => ({ trackIndex: track - 1, sectorIndex: sector }));
      } catch {
        // --- A broken chain: listed, unreadable
      }
    }
    return {
      name,
      baseName: name,
      extension: cbm.type,
      kind: "raw",
      size,
      allocated: cbm.blocks * 256,
      attributes: { readOnly: cbm.locked, system: false, archive: false },
      deleted,
      sectors,
      cbm
    };
  }

  private find (name: string): { slot: Slot; entry: DiskFileEntry } {
    const wanted = petsciiToName(nameToPetscii(name));
    for (const slot of this.slots()) {
      const entry = this.entryOf(slot);
      if (entry && !entry.deleted && entry.name === wanted) return { slot, entry };
    }
    throw new DiskFsError("notFound", `${name} is not on the disk.`, { name });
  }

  /** A free directory slot, a new directory sector chained on when every one is used */
  private freeSlot (): Slot {
    for (const slot of this.slots()) if (this.bytes[slot.offset + 2] === 0) return slot;
    const sectors = this.directorySectors();
    const last = sectors[sectors.length - 1];
    const sector = this.freeOnTrack(DIR_TRACK, (last + DIR_INTERLEAVE) % sectorsOnTrack(DIR_TRACK));
    if (sector < 0) throw new DiskFsError("directoryFull", "The directory is full.");
    this.setFree(DIR_TRACK, sector, false);
    const block = this.sector(DIR_TRACK, sector);
    block.fill(0);
    block[1] = 0xff;
    const previous = this.sector(DIR_TRACK, last);
    previous[0] = DIR_TRACK;
    previous[1] = sector;
    return { sector, index: 0, offset: sectorOffset(DIR_TRACK, sector) };
  }

  // --- DiskFileSystem

  info (): DiskFsInfo {
    const bam = this.sector(DIR_TRACK, 0);
    const nameBytes = [...bam.subarray(0x90, 0x90 + NAME_LENGTH)];
    while (nameBytes.length && nameBytes[nameBytes.length - 1] === PAD) nameBytes.pop();
    const id = petsciiToName(bam.subarray(0xa2, 0xa4));
    const entries = this.slots();
    let total = 0;
    for (let track = 1; track <= BAM_TRACKS; track++) if (track !== DIR_TRACK) total += sectorsOnTrack(track);
    return {
      system: "CBM DOS",
      format: `1541 (${this.tracks} tracks)`,
      label: `${petsciiToName(nameBytes)},${id}`,
      totalBytes: total * BLOCK,
      freeBytes: this.freeBlocks() * BLOCK,
      blockSize: BLOCK,
      directoryEntries: 144,
      usedEntries: entries.filter((s) => this.bytes[s.offset + 2] !== 0).length
    };
  }

  list (options?: { deleted?: boolean }): DiskFileEntry[] {
    const out: DiskFileEntry[] = [];
    for (const slot of this.slots()) {
      const entry = this.entryOf(slot);
      if (entry && (!entry.deleted || options?.deleted)) out.push(entry);
    }
    return out;
  }

  read (name: string): Uint8Array {
    const { slot } = this.find(name);
    const e = this.bytes.subarray(slot.offset, slot.offset + ENTRY);
    return e[3] ? this.chain(e[3], e[4]).data.slice() : new Uint8Array(0);
  }

  write (file: NewDiskFile): DiskFileEntry {
    const type = file.cbmType ?? "PRG";
    if (type === "REL" || type === "DEL") {
      throw new DiskFsError("unsupported", `Klive does not write ${type} files.`, { name: file.name });
    }
    const name = nameToPetscii(file.name);
    if (!name.length) throw new DiskFsError("badName", "A file needs a name.", { name: file.name });
    const shown = petsciiToName(name);
    if (this.list().some((e) => e.name === shown)) throw new DiskFsError("exists", `${shown} is already on the disk.`, { name: shown });
    const blocks = Math.max(1, Math.ceil(file.data.length / BLOCK));
    if (blocks > this.freeBlocks()) throw new DiskFsError("diskFull", "The disk is full.", { name: shown });
    const slot = this.freeSlot();
    // --- The chain
    const sectors: { track: number; sector: number }[] = [];
    for (let n = 0; n < blocks; n++) sectors.push(this.allocate(sectors[n - 1]));
    sectors.forEach(({ track, sector }, n) => {
      const block = this.sector(track, sector);
      const chunk = file.data.subarray(n * BLOCK, n * BLOCK + BLOCK);
      block.fill(0);
      block.set(chunk, 2);
      if (n < blocks - 1) block.set([sectors[n + 1].track, sectors[n + 1].sector]);
      else block.set([0, chunk.length + 1]);
    });
    // --- The entry
    const e = this.bytes.subarray(slot.offset, slot.offset + ENTRY);
    e.fill(0, 2);
    e[2] = 0x80 | TYPES.indexOf(type);
    e[3] = sectors[0].track;
    e[4] = sectors[0].sector;
    e.fill(PAD, 5, 5 + NAME_LENGTH);
    e.set(name, 5);
    e[30] = blocks & 0xff;
    e[31] = blocks >> 8;
    return this.entryOf(slot)!;
  }

  delete (name: string): void {
    const { slot, entry } = this.find(name);
    if (entry.cbm?.locked) throw new DiskFsError("readOnly", `${entry.name} is locked.`, { name: entry.name });
    const e = this.bytes.subarray(slot.offset, slot.offset + ENTRY);
    for (const { trackIndex, sectorIndex } of entry.sectors) this.setFree(trackIndex + 1, sectorIndex, true);
    e[2] = 0;
  }

  rename (name: string, newName: string): void {
    const { slot, entry } = this.find(name);
    const bytes = nameToPetscii(newName);
    if (!bytes.length) throw new DiskFsError("badName", "A file needs a name.", { name: newName });
    const shown = petsciiToName(bytes);
    if (shown !== entry.name && this.list().some((e) => e.name === shown)) {
      throw new DiskFsError("exists", `${shown} is already on the disk.`, { name: shown });
    }
    this.bytes.fill(PAD, slot.offset + 5, slot.offset + 5 + NAME_LENGTH);
    this.bytes.set(bytes, slot.offset + 5);
  }

  setAttributes (name: string, attributes: Partial<DiskFileAttributes>): void {
    const { slot } = this.find(name);
    if (attributes.readOnly !== undefined) {
      this.bytes[slot.offset + 2] = (this.bytes[slot.offset + 2] & ~0x40) | (attributes.readOnly ? 0x40 : 0);
    }
  }

  layout (): Map<number, DiskSectorRole> {
    const roles = new Map<number, DiskSectorRole>();
    const key = (track: number, sector: number) => (track - 1) * 256 + sector;
    for (let track = 1; track <= this.tracks; track++) {
      for (let sector = 0; sector < sectorsOnTrack(track); sector++) {
        roles.set(key(track, sector), this.isFree(track, sector) ? { role: "free" } : { role: "unused" });
      }
    }
    roles.set(key(DIR_TRACK, 0), { role: "system" });
    for (const sector of this.directorySectors()) roles.set(key(DIR_TRACK, sector), { role: "directory" });
    for (const entry of this.list()) {
      for (const { trackIndex, sectorIndex } of entry.sectors) roles.set(trackIndex * 256 + sectorIndex, { role: "file", file: entry.name });
    }
    return roles;
  }

  image (): Uint8Array {
    if (!this.errorBytes) return this.bytes.slice();
    const out = new Uint8Array(this.bytes.length + this.errorBytes.length);
    out.set(this.bytes);
    out.set(this.errorBytes, this.bytes.length);
    return out;
  }
}
