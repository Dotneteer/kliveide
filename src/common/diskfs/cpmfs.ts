import {
  DiskFsError,
  type DiskFileAttributes,
  type DiskFileEntry,
  type DiskFileSystem,
  type DiskFsInfo,
  type DiskSectorRef,
  type DiskSectorRole,
  type NewDiskFile
} from "./types";

/*
 * CP/M on the Z80-MBC2's disks (`dev/plans/Z80_MBC2_PLAN.md` §5.5): the 8 MB `DSxNyy.DSK` files of its SD card. A drive of an
 * RC2014's Compact Flash card has the same layout, but the last one is shorter, and RomWBW's slices have more reserved tracks
 * or a larger directory (`cpmCard.ts`). The layout is `dev/research/z80-mbc2/README.md` §6.2: 512 tracks of 32 sectors of 512 bytes, 4K blocks with 16-bit numbers,
 * 512 directory entries in blocks 0-3, two 16K extents to an entry, and none or one reserved track before the directory.
 *
 * - A file is one user area's: outside user 0 its name carries the area, `3:GAME.COM`, here and in every caller.
 * - CP/M counts a file in 128-byte records, so a file read back is a multiple of 128 long; a new file's last record is
 *   filled with 1Ah, CP/M's end-of-text mark. The directory's S1 byte is written as 0 and never interpreted: the card's
 *   own files hold values there that are not byte counts.
 * - Entries that are not files are kept as they are: the disk label (user 32), CP/M 3's date stamps (33), passwords and
 *   QP/M's date file (16-31). What the last ones point to counts as used. A new file taking an entry clears that entry's
 *   own CP/M 3 stamp, which would otherwise be an erased file's.
 * - `DiskSectorRef` and `layout()` speak of 4K units, 32 to a "track" (8 tracks of the disk): 16,384 sectors would say no
 *   more, since a block is never shared.
 */

export const CPM_TRACKS = 512;
export const CPM_TRACK_SIZE = 32 * 512;
export const CPM_DISK_SIZE = CPM_TRACKS * CPM_TRACK_SIZE;
export const CPM_BLOCK_SIZE = 4096;
/** 4K units in a row of the layout, and the disk's tracks in a row */
export const CPM_UNITS_PER_ROW = 32;
export const CPM_TRACKS_PER_ROW = (CPM_UNITS_PER_ROW * CPM_BLOCK_SIZE) / CPM_TRACK_SIZE;
/** The p-System's disk files on the same card (RP §6.2) */
export const UCSD_DISK_SIZE = 1_261_568;

const RECORD = 128;
const ENTRY_SIZE = 32;
const ENTRIES = 512;
const RECORDS_PER_EXTENT = 128;
const RECORDS_PER_ENTRY = 256;
const ERASED = 0xe5;
const USER_AREAS = 16;
const LABEL = 32;
const DATE_STAMPS = 33;
const END_OF_TEXT = 0x1a;

const EX = 12;
const S2 = 14;
const RC = 15;
const BLOCKS = 16;

/** Reserved tracks before the directory */
export type CpmReservedTracks = 0 | 1;

/** One of the board's disk files, by its size (a +3DOS `.dsk` is never one: it has a header, and other sizes) */
export function isMbc2DiskSize (length: number): boolean {
  return length === CPM_DISK_SIZE || length === UCSD_DISK_SIZE;
}

/** The layout the card's own naming gives a disk: `DS0N00` is Disk Set 0, disk 0 */
export function reservedTracksOfName (fileName: string): CpmReservedTracks | undefined {
  const match = /(?:^|[\\/])DS([0-9])N([0-9]{2})\.DSK$/i.exec(fileName);
  if (!match) return undefined;
  const set = Number(match[1]);
  if (set === 2) return 1;
  if (set > 2) return undefined;
  return Number(match[2]) === 0 ? 1 : 0;
}

/** What the caller knows of a drive that is not a file of its own: `CpmFileSystem` then takes any size */
export type CpmDriveLayout = {
  reserved: number;
  /** Directory entries: 512 when not given */
  entries?: number;
  /** What `info()` calls it */
  format: string;
};

export type CpmDirectoryState = "invalid" | "blank" | "used";

function directoryBlocksOf (entries: number): number {
  return (entries * ENTRY_SIZE) / CPM_BLOCK_SIZE;
}

/** What is at the place where a disk's layout has its directory */
function directoryState (disk: Uint8Array, reserved: number, entries = ENTRIES): CpmDirectoryState {
  const directory = disk.subarray(reserved * CPM_TRACK_SIZE);
  return cpmDirectoryState(directory.subarray(0, entries * ENTRY_SIZE), Math.floor(directory.length / CPM_BLOCK_SIZE), directoryBlocksOf(entries));
}

/**
 * Whether bytes can be a CP/M directory, or its first part
 * @param blocks The drive's blocks from the directory on
 * @param directoryBlocks How many of them the whole directory takes
 */
export function cpmDirectoryState (directory: Uint8Array, blocks: number, directoryBlocks: number): CpmDirectoryState {
  let state: CpmDirectoryState = "blank";
  for (let at = 0; at < directory.length; at += ENTRY_SIZE) {
    const e = directory.subarray(at, at + ENTRY_SIZE);
    if (e[0] === ERASED) {
      if (state === "blank" && e.some((b) => b !== ERASED)) state = "used";
      continue;
    }
    if (e[0] > DATE_STAMPS) return "invalid";
    if (e[0] < DATE_STAMPS && (e[1] & 0x7f) <= 0x20) return "invalid";
    if (e[0] < USER_AREAS) {
      if (e[EX] > 31 || e[RC] > RECORDS_PER_EXTENT) return "invalid";
      for (let b = BLOCKS; b < ENTRY_SIZE; b += 2) {
        const block = e[b] | (e[b + 1] << 8);
        if (block !== 0 && (block < directoryBlocks || block >= blocks)) return "invalid";
      }
    }
    state = "used";
  }
  return state;
}

const COLLAPSE_OS = "Collapse OS\0";
/** The Fuzix disk's file system starts at sector 4096; its first word after a boot sector is the magic number */
const FUZIX_SUPERBLOCK = 4097 * 512;

/**
 * Finds a disk's layout from its directory; the name decides only for a disk whose bytes do not
 * @throws DiskFsError saying what the disk is, when it is not CP/M's
 */
function findLayout (bytes: Uint8Array, fileName: string): CpmReservedTracks {
  if (bytes.length === UCSD_DISK_SIZE) throw new DiskFsError("ucsdDisk", "This is a UCSD Pascal disk; Klive reads only CP/M disks.");
  if (bytes.length !== CPM_DISK_SIZE) throw new DiskFsError("unformatted", "This is not a Z80-MBC2 disk.");
  const states = [directoryState(bytes, 0), directoryState(bytes, 1)] as const;
  const named = reservedTracksOfName(fileName);
  const used = ([0, 1] as const).filter((r) => states[r] === "used");
  if (used.length === 1) return used[0];
  if (used.length === 2) return named ?? 0;
  const blank = ([0, 1] as const).filter((r) => states[r] === "blank");
  if (blank.length === 1) return blank[0];
  if (blank.length === 2) {
    if (named !== undefined) return named;
    throw new DiskFsError("unknownLayout", "The disk is blank, and its name does not say which system it is for: name it as on the card (DS2N05.DSK).");
  }
  if (String.fromCharCode(...bytes.subarray(0, COLLAPSE_OS.length)) === COLLAPSE_OS) {
    throw new DiskFsError("collapseOsDisk", "This is a Collapse OS disk; Klive reads only CP/M disks.");
  }
  if (bytes[FUZIX_SUPERBLOCK] === 0xc6 && bytes[FUZIX_SUPERBLOCK + 1] === 0x31) {
    throw new DiskFsError("fuzixDisk", "This is a Fuzix disk; Klive reads only CP/M disks.");
  }
  throw new DiskFsError("unformatted", "The disk has no CP/M directory.");
}

type CpmName = { user: number; base: string; extension: string };

function displayName ({ user, base, extension }: CpmName): string {
  return `${user ? `${user}:` : ""}${base}${extension ? `.${extension}` : ""}`;
}

/** A name without its user area (`3:GAME.COM` is GAME.COM), for a place that has none */
export function cpmNameWithoutUser (name: string): string {
  return name.replace(/^\d{1,2}:/, "");
}

const NAME = /^(?:(\d{1,2}):)?([^.]{1,8})(?:\.([^.]{0,3}))?$/;
const FORBIDDEN = /[^\x21-\x7e]|[<>.,;:=?*[\]|/\\]/;

function parseName (name: string): { user?: number; base: string; extension: string } {
  const match = NAME.exec(name.trim());
  const user = match?.[1] === undefined ? undefined : Number(match[1]);
  const base = match?.[2]?.toUpperCase() ?? "";
  const extension = match?.[3]?.toUpperCase() ?? "";
  if (!match || (user ?? 0) >= USER_AREAS || FORBIDDEN.test(base) || FORBIDDEN.test(extension)) {
    throw new DiskFsError("badName", `"${name}" is not a CP/M file name: up to 8 characters, a dot and 3.`, { name });
  }
  return { user, base, extension };
}

type Found = CpmName & {
  /** Its directory entries' indexes, in file order */
  entries: number[];
  deleted: boolean;
};

export class CpmFileSystem implements DiskFileSystem {
  readonly system = "cpm" as const;
  readonly reservedTracks: number;
  private readonly entryCount: number;
  private readonly directoryBlocks: number;
  private readonly bytes: Uint8Array;
  private readonly directoryAt: number;
  /** Blocks on the disk, the directory's among them */
  private readonly blockCount: number;

  constructor (image: Uint8Array, fileName = "", private readonly drive?: CpmDriveLayout) {
    if (drive && directoryState(image, drive.reserved, drive.entries) === "invalid") throw new DiskFsError("unformatted", "The drive has no CP/M directory.");
    this.reservedTracks = drive?.reserved ?? findLayout(image, fileName);
    this.entryCount = drive?.entries ?? ENTRIES;
    this.directoryBlocks = directoryBlocksOf(this.entryCount);
    this.bytes = image.slice();
    this.directoryAt = this.reservedTracks * CPM_TRACK_SIZE;
    this.blockCount = Math.floor((image.length - this.directoryAt) / CPM_BLOCK_SIZE);
  }

  info (): DiskFsInfo {
    const usedBlocks = this.usedBlocks().size;
    let usedEntries = 0;
    for (let i = 0; i < this.entryCount; i++) if (this.entry(i)[0] !== ERASED) usedEntries++;
    return {
      system: "CP/M",
      format: this.drive ? this.drive.format : this.reservedTracks ? "Z80-MBC2, 1 reserved track" : "Z80-MBC2",
      totalBytes: (this.blockCount - this.directoryBlocks) * CPM_BLOCK_SIZE,
      freeBytes: (this.blockCount - this.directoryBlocks - usedBlocks) * CPM_BLOCK_SIZE,
      blockSize: CPM_BLOCK_SIZE,
      directoryEntries: this.entryCount,
      usedEntries
    };
  }

  list (options: { deleted?: boolean } = {}): DiskFileEntry[] {
    return this.files(!!options.deleted).map((f) => this.describe(f));
  }

  read (name: string): Uint8Array {
    const file = this.find(name);
    const data = new Uint8Array(this.recordsOf(file) * RECORD);
    for (const index of file.entries) {
      const start = (this.extentOf(index) >> 1) * RECORDS_PER_ENTRY * RECORD;
      this.blocksOf(index).forEach((block, i) => {
        const at = start + i * CPM_BLOCK_SIZE;
        // --- A block never written (a random-access file's hole) reads as zeros
        if (block === 0 || block >= this.blockCount || at >= data.length) return;
        const from = this.blockAt(block);
        data.set(this.bytes.subarray(from, from + Math.min(CPM_BLOCK_SIZE, data.length - at)), at);
      });
    }
    return data;
  }

  write (file: NewDiskFile): DiskFileEntry {
    const parsed = parseName(file.name);
    const name: CpmName = { ...parsed, user: parsed.user ?? file.user ?? 0 };
    const shown = displayName(name);
    if (name.user < 0 || name.user >= USER_AREAS) throw new DiskFsError("badName", `There is no user area ${name.user}.`, { name: shown });
    if (this.lookUp(name)) throw new DiskFsError("exists", `${shown} is already on the disk.`, { name: shown });

    const records = Math.ceil(file.data.length / RECORD);
    const blocks = this.freeBlocks(Math.ceil((records * RECORD) / CPM_BLOCK_SIZE));
    if (!blocks) throw new DiskFsError("diskFull", `The disk has no room for ${shown}.`, { name: shown });
    const entries = this.freeEntries(Math.max(1, Math.ceil(records / RECORDS_PER_ENTRY)));
    if (!entries) throw new DiskFsError("directoryFull", `The directory has no room for ${shown}.`, { name: shown });

    blocks.forEach((block, i) => {
      const part = file.data.subarray(i * CPM_BLOCK_SIZE, (i + 1) * CPM_BLOCK_SIZE);
      const at = this.blockAt(block);
      this.bytes.fill(END_OF_TEXT, at, at + CPM_BLOCK_SIZE);
      this.bytes.set(part, at);
    });
    entries.forEach((index, i) => {
      const inEntry = Math.min(RECORDS_PER_ENTRY, records - i * RECORDS_PER_ENTRY);
      const second = inEntry > RECORDS_PER_EXTENT;
      const extent = i * 2 + (second ? 1 : 0);
      const e = this.entry(index);
      e.fill(0);
      e[0] = name.user;
      putName(e, name);
      e[EX] = extent & 0x1f;
      e[S2] = extent >> 5;
      e[RC] = second ? inEntry - RECORDS_PER_EXTENT : inEntry;
      blocks.slice(i * 8, i * 8 + 8).forEach((block, b) => {
        e[BLOCKS + b * 2] = block & 0xff;
        e[BLOCKS + b * 2 + 1] = block >> 8;
      });
      this.clearStamp(index);
    });
    return this.describe({ ...name, entries, deleted: false });
  }

  delete (name: string): void {
    const file = this.find(name);
    this.refuseReadOnly(file);
    for (const index of file.entries) this.entry(index)[0] = ERASED;
  }

  /** `newName` stays in the file's user area unless it names one */
  rename (name: string, newName: string): void {
    const file = this.find(name);
    this.refuseReadOnly(file);
    const parsed = parseName(newName);
    this.moveTo(file, { ...parsed, user: parsed.user ?? file.user });
  }

  setUser (name: string, user: number): void {
    const file = this.find(name);
    this.refuseReadOnly(file);
    if (!Number.isInteger(user) || user < 0 || user >= USER_AREAS) throw new DiskFsError("badName", `There is no user area ${user}.`, { name: String(user) });
    this.moveTo(file, { user, base: file.base, extension: file.extension });
  }

  setAttributes (name: string, attributes: Partial<DiskFileAttributes>): void {
    const file = this.find(name);
    const bits = [attributes.readOnly, attributes.system, attributes.archive];
    for (const index of file.entries) {
      const e = this.entry(index);
      bits.forEach((on, i) => {
        if (on !== undefined) e[9 + i] = (e[9 + i] & 0x7f) | (on ? 0x80 : 0);
      });
    }
  }

  layout (): Map<number, DiskSectorRole> {
    const roles = new Map<number, DiskSectorRole>();
    const reserved = this.unitOf(0);
    const units = this.bytes.length / CPM_BLOCK_SIZE;
    for (let u = 0; u < units; u++) {
      const role = u < reserved ? "system" : u < reserved + this.directoryBlocks ? "directory" : "free";
      roles.set(unitKey(u), { role });
    }
    // --- Blocks held by what is not a listed file (QP/M's date file)
    for (const block of this.usedBlocks()) roles.set(unitKey(this.unitOf(block)), { role: "system" });
    for (const file of this.files(false)) {
      const shown = displayName(file);
      for (const block of this.fileBlocks(file)) roles.set(unitKey(this.unitOf(block)), { role: "file", file: shown });
    }
    return roles;
  }

  image (): Uint8Array {
    return this.bytes;
  }

  /** Where the directory ends on the drive, and the files' blocks begin */
  protected get filesAt (): number {
    return this.blockAt(this.directoryBlocks);
  }

  // -----------------------------------------------------------------------------------------------
  // The directory

  private entry (index: number): Uint8Array {
    const at = this.directoryAt + index * ENTRY_SIZE;
    return this.bytes.subarray(at, at + ENTRY_SIZE);
  }

  /** The number of the last 16K extent an entry holds, from the file's start */
  private extentOf (index: number): number {
    const e = this.entry(index);
    return (e[S2] & 0x3f) * 32 + (e[EX] & 0x1f);
  }

  private blocksOf (index: number): number[] {
    const e = this.entry(index);
    return Array.from({ length: 8 }, (_, i) => e[BLOCKS + i * 2] | (e[BLOCKS + i * 2 + 1] << 8));
  }

  private files (deleted: boolean): Found[] {
    const found = new Map<string, Found>();
    for (let i = 0; i < this.entryCount; i++) {
      const e = this.entry(i);
      const erased = e[0] === ERASED;
      if (erased ? !deleted : e[0] >= USER_AREAS) continue;
      const name: CpmName = { user: erased ? 0 : e[0], base: textOf(e, 1, 8), extension: textOf(e, 9, 3) };
      // --- An entry never used, or an erased one of something that was not a file
      if (erased && (FORBIDDEN.test(name.base + name.extension) || !name.base || e.subarray(1, 12).every((b) => b === ERASED))) continue;
      const key = `${erased ? "x" : ""}${displayName(name)}`;
      const file = found.get(key);
      if (!file) {
        found.set(key, { ...name, entries: [i], deleted: erased });
      } else if (!file.entries.some((other) => this.extentOf(other) >> 1 === this.extentOf(i) >> 1)) {
        file.entries.push(i);
      }
    }
    const files = [...found.values()];
    for (const f of files) f.entries.sort((a, b) => this.extentOf(a) - this.extentOf(b));
    return files;
  }

  private lookUp (name: CpmName): Found | undefined {
    const wanted = displayName(name);
    const files = this.files(false);
    return files.find((f) => displayName(f) === wanted) ?? files.find((f) => displayName(f).toUpperCase() === wanted.toUpperCase());
  }

  /** By the name as listed, which on an old disk need not be one CP/M would take today */
  private find (name: string): Found {
    const files = this.files(false);
    const wanted = name.trim().replace(/^0{1,2}:/, "");
    const file =
      files.find((f) => displayName(f) === wanted) ??
      files.find((f) => displayName(f).toUpperCase() === wanted.toUpperCase());
    if (!file) throw new DiskFsError("notFound", `${name} is not on the disk.`, { name });
    return file;
  }

  private moveTo (file: Found, name: CpmName): void {
    const shown = displayName(name);
    const same = this.lookUp(name);
    if (same && same.entries[0] !== file.entries[0]) throw new DiskFsError("exists", `${shown} is already on the disk.`, { name: shown });
    for (const index of file.entries) {
      const e = this.entry(index);
      e[0] = name.user;
      putName(e, name);
    }
  }

  private refuseReadOnly (file: Found): void {
    if (this.attributesOf(file).readOnly) {
      const name = displayName(file);
      throw new DiskFsError("readOnly", `${name} is read-only.`, { name });
    }
  }

  private attributesOf (file: Found): DiskFileAttributes {
    const e = this.entry(file.entries[0]);
    return { readOnly: e[9] >= 0x80, system: e[10] >= 0x80, archive: e[11] >= 0x80 };
  }

  private recordsOf (file: Found): number {
    return Math.max(...file.entries.map((i) => this.extentOf(i) * RECORDS_PER_EXTENT + Math.min(RECORDS_PER_EXTENT, this.entry(i)[RC])));
  }

  private fileBlocks (file: Found): number[] {
    return file.entries.flatMap((i) => this.blocksOf(i)).filter((b) => b >= this.directoryBlocks && b < this.blockCount);
  }

  private describe (file: Found): DiskFileEntry {
    const blocks = this.fileBlocks(file);
    return {
      name: displayName(file),
      baseName: file.base,
      extension: file.extension,
      user: file.deleted ? undefined : file.user,
      kind: "raw",
      size: this.recordsOf(file) * RECORD,
      allocated: blocks.length * CPM_BLOCK_SIZE,
      attributes: this.attributesOf(file),
      deleted: file.deleted,
      sectors: blocks.map((b): DiskSectorRef => {
        const unit = this.unitOf(b);
        return { trackIndex: Math.floor(unit / CPM_UNITS_PER_ROW), sectorIndex: unit % CPM_UNITS_PER_ROW };
      })
    };
  }

  /** A stamp entry follows every three others, 10 bytes for each, on a disk CP/M 3 prepared for dates */
  private clearStamp (index: number): void {
    const stamps = this.entry(index | 3);
    if (stamps[0] === DATE_STAMPS) stamps.fill(0, 1 + (index & 3) * 10, 11 + (index & 3) * 10);
  }

  // -----------------------------------------------------------------------------------------------
  // Blocks

  private unitOf (block: number): number {
    return block + this.directoryAt / CPM_BLOCK_SIZE;
  }

  private blockAt (block: number): number {
    return this.directoryAt + block * CPM_BLOCK_SIZE;
  }

  private usedBlocks (): Set<number> {
    const used = new Set<number>();
    for (let i = 0; i < this.entryCount; i++) {
      if (this.entry(i)[0] >= LABEL) continue;
      for (const b of this.blocksOf(i)) if (b >= this.directoryBlocks && b < this.blockCount) used.add(b);
    }
    return used;
  }

  private freeBlocks (count: number): number[] | undefined {
    const used = this.usedBlocks();
    const free: number[] = [];
    for (let b = this.directoryBlocks; b < this.blockCount && free.length < count; b++) if (!used.has(b)) free.push(b);
    return free.length === count ? free : undefined;
  }

  private freeEntries (count: number): number[] | undefined {
    const free: number[] = [];
    for (let i = 0; i < this.entryCount && free.length < count; i++) if (this.entry(i)[0] === ERASED) free.push(i);
    return free.length === count ? free : undefined;
  }
}

function unitKey (unit: number): number {
  return Math.floor(unit / CPM_UNITS_PER_ROW) * 256 + (unit % CPM_UNITS_PER_ROW);
}

/** A name field without its attribute bits and padding */
function textOf (entry: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...entry.subarray(at, at + length).map((b) => b & 0x7f)).trimEnd();
}

/** Writes a name, keeping the attribute bits already there */
function putName (entry: Uint8Array, name: CpmName): void {
  const text = name.base.padEnd(8) + name.extension.padEnd(3);
  for (let i = 0; i < 11; i++) entry[1 + i] = (entry[1 + i] & 0x80) | text.charCodeAt(i);
}
