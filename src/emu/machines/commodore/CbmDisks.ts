import { D64_SECTOR_OK, d64Geometry, d64ToGcr, gcrToD64, HALF_TRACKS, sectorOffset, sectorsOnTrack, type GcrDisk } from "./D64File";
import { g64ToGcr, gcrToG64, isG64 } from "./G64File";
import { isNib, nibToGcr } from "./NibFile";
import { isP64, p64ToGcr } from "./P64File";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";

/*
 * Drive 8 between the media store and the core (`dev/plans/commodore/DRIVE_1541.md` §6, step 6f), as `SamDisks` is
 * for the SAM. A disk arrives as its file's bytes (`MEDIA_DISK_A`): a D64 or a G64 (a blank disk comes as a G64
 * without flux). The tracks are uploaded to the core (`gcr-disk.c`).
 *
 * A change the user makes while the machine runs plays the write-protect sensor's sequence (`c64DiskChange`), so the
 * DOS notices the swap; a disk put in before the machine has run (a project's disk) is there at once. A disk is a
 * D64, a G64, a P64 or a NIB.
 *
 * Write-back: when the drive's motor stops (the DOS has finished a job) or the machine pauses or stops, the written
 * disk is published as its whole new image; a G64 source always as a G64, and so are the read-only P64 and NIB (step
 * 6g4; the main process holds it and offers to save it as a G64). A D64 source (step 6g2): the tracks the
 * drive has not written since the disk went in keep the file's sectors and error bytes as they were; the written ones
 * are decoded, each sector's error byte the code its defect maps to ($01 when it reads). It stays a
 * D64 when every sector reads, or when the file has error bytes and every defect has a code; else it becomes a G64
 * (a plain D64 never grows error bytes on its own). The main process writes it to the disk's file, or asks the user
 * when a `.d64` file would have to hold a G64 (`cbm-disk-save.ts`).
 */

export type CbmDiskExports = {
  memory: WebAssembly.Memory;
  c64GetDriveVia2PortB: () => number;
  c64DiskTrackPtr: (halfTrack: number) => number;
  c64DiskSetTrackBits: (halfTrack: number, bits: number) => void;
  c64DiskInsert: (writeProtected: number) => void;
  c64DiskEject: () => void;
  c64DiskChange: (insert: number, writeProtected: number) => void;
  c64DiskSetWriteProtected: (value: number) => void;
  c64DiskFlush: () => void;
  c64DiskGetTrackBits: (halfTrack: number) => number;
  c64DiskIsDirty: (halfTrack: number) => number;
  c64DiskClearDirty: () => void;
  c64DiskIsInserted: () => number;
};

/** What a disk's file can hold when it is written back */
type DiskSource =
  | { kind: "d64"; tracks: number; sectors: Uint8Array; errorBytes?: Uint8Array }
  | { kind: "g64" | "p64" | "nib" };

/** Reads a disk image's bytes as GCR tracks; a string says why it cannot go in the drive */
export function readCbmDisk(contents: Uint8Array): { disk: GcrDisk; source: DiskSource } | string {
  try {
    if (isG64(contents)) return { disk: g64ToGcr(contents), source: { kind: "g64" } };
    if (isP64(contents)) return { disk: p64ToGcr(contents), source: { kind: "p64" } };
    if (isNib(contents)) return { disk: nibToGcr(contents), source: { kind: "nib" } };
    const geometry = d64Geometry(contents.length);
    if (!geometry) return `Not a D64, G64, P64 or NIB disk image (${contents.length} bytes)`;
    return {
      disk: d64ToGcr(contents),
      source: {
        kind: "d64",
        tracks: geometry.tracks,
        sectors: contents.slice(0, geometry.sectors * 256),
        errorBytes: geometry.errors ? contents.slice(geometry.sectors * 256) : undefined
      }
    };
  } catch (err) {
    return (err as Error).message ?? String(err);
  }
}

export class CbmDisks {
  private contents?: Uint8Array;
  /**
   * The disk came back with a Klive state: its file is detached (state-files plan D11), so the guest's writes are
   * not written back until a disk is inserted again
   */
  private detached = false;
  private source?: DiskSource;
  private motorOn = false;
  private writeProtected = false;
  /** The half-tracks the guest wrote since the disk went in */
  private readonly written = new Set<number>();

  /**
   * @param exports The core's exports, or a function that gives them at each call: a reverse-debugging timeline
   * replaces the runtime's exports object with its journaling wrapper, which the disk's calls must go through
   * @param runtime The core runtime, whose journal (when one is attached) records the uploaded tracks
   * (`coreMemoryWrites.ts`)
   */
  constructor(
    exports: CbmDiskExports | (() => CbmDiskExports),
    private readonly runtime: object = {}
  ) {
    this.exportsOf = typeof exports === "function" ? exports : () => exports;
  }

  private readonly exportsOf: () => CbmDiskExports;

  private get core(): CbmDiskExports {
    return this.exportsOf();
  }

  private bytes(): Uint8Array {
    return new Uint8Array(this.core.memory.buffer);
  }

  /**
   * Puts the file's bytes into drive 8, or takes the disk out when there are none
   * @param withSequence play the sensor's disk-change sequence (the machine is running)
   * @returns why the image cannot go in, or undefined
   */
  insert(contents: unknown, writeProtected: boolean, withSequence: boolean): string | undefined {
    this.writeProtected = writeProtected;
    if (contents === this.contents && contents) {
      this.setWriteProtected(writeProtected);
      return undefined;
    }
    const read = contents instanceof Uint8Array && contents.length ? readCbmDisk(contents) : undefined;
    if (!read || typeof read === "string") {
      if (withSequence && this.contents) this.core.c64DiskChange(0, 0);
      else this.core.c64DiskEject();
      this.contents = undefined;
      this.source = undefined;
      this.detached = false;
      return typeof read === "string" ? read : undefined;
    }
    const memory = this.bytes();
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) {
      const track = read.disk.halfTracks[halfTrack];
      if (track) writeCoreBytes(this.runtime, memory, track.bytes, this.core.c64DiskTrackPtr(halfTrack));
      this.core.c64DiskSetTrackBits(halfTrack, track ? track.bits : 0);
    }
    if (withSequence) this.core.c64DiskChange(1, writeProtected ? 1 : 0);
    else this.core.c64DiskInsert(writeProtected ? 1 : 0);
    this.contents = contents as Uint8Array;
    this.source = read.source;
    this.detached = false;
    this.written.clear();
    return undefined;
  }

  /**
   * A Klive state replaced the core's memory, the disk in the drive included: the host forgets the file it had, so
   * the restored disk's writes never reach it (D11), and takes the motor's state from the restored drive
   */
  afterStateLoad(): void {
    this.contents = undefined;
    this.source = undefined;
    this.detached = this.core.c64DiskIsInserted() !== 0;
    this.written.clear();
    this.motorOn = (this.core.c64GetDriveVia2PortB() & 0x04) !== 0;
  }

  /** Whether the disk in the drive came with a Klive state, detached from any file */
  get isDetached(): boolean {
    return this.detached;
  }

  setWriteProtected(value: boolean): void {
    this.writeProtected = value;
    this.core.c64DiskSetWriteProtected(value ? 1 : 0);
  }

  /** After a power-on: a disk whose change sequence was cut short is in the drive at once */
  settle(): void {
    if (this.source && !this.core.c64DiskIsInserted()) this.core.c64DiskInsert(this.writeProtected ? 1 : 0);
    this.motorOn = false;
  }

  /** The disk in the drive now, a write in progress included */
  private readDisk(): GcrDisk {
    this.core.c64DiskFlush();
    const memory = this.bytes();
    const halfTracks: GcrDisk["halfTracks"] = [];
    let tracks = 0;
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) {
      const bits = this.core.c64DiskGetTrackBits(halfTrack);
      const pointer = this.core.c64DiskTrackPtr(halfTrack);
      halfTracks.push(bits ? { bytes: memory.slice(pointer, pointer + Math.ceil(bits / 8)), bits } : undefined);
      if (bits && !(halfTrack & 1)) tracks = halfTrack / 2 + 1;
    }
    return { halfTracks, tracks };
  }

  /** The disk as an image its file can hold (`DiskSource`), or a G64 when it is no longer a D64 */
  image(): Uint8Array | undefined {
    const source = this.source;
    if (!source) return undefined;
    const disk = this.readDisk();
    if (source.kind !== "d64") return gcrToG64(disk);
    this.noteWritten();
    const decoded = gcrToD64(disk, source.tracks);
    const image = decoded.image;
    const errorBytes = source.errorBytes?.slice() ?? new Uint8Array(image.length / 256).fill(D64_SECTOR_OK);
    const written = (track: number) => this.written.has((track - 1) * 2);
    for (let track = 1; track <= source.tracks; track++) {
      const from = sectorOffset(track, 0);
      const count = sectorsOnTrack(track);
      // --- A track the drive did not write keeps the file's own sectors and error bytes; a written one reads well
      // --- but for the defects below
      if (written(track)) errorBytes.fill(D64_SECTOR_OK, from / 256, from / 256 + count);
      else image.set(source.sectors.subarray(from, from + count * 256), from);
    }
    for (const { track, sector, code } of decoded.errors) {
      if (!written(track)) continue;
      if (code === undefined || !source.errorBytes) return gcrToG64(disk);
      errorBytes[sectorOffset(track, sector) / 256] = code;
    }
    if (!source.errorBytes) return image;
    const withErrors = new Uint8Array(image.length + errorBytes.length);
    withErrors.set(image);
    withErrors.set(errorBytes, image.length);
    return withErrors;
  }

  /** The half-tracks written since the last look into `written` */
  private noteWritten(): void {
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) {
      if (this.core.c64DiskIsDirty(halfTrack)) this.written.add(halfTrack);
    }
  }

  /** Whether the guest wrote the disk since it went in or was last published */
  private isDirty(): boolean {
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) if (this.core.c64DiskIsDirty(halfTrack)) return true;
    return false;
  }

  /**
   * The disk's whole new image when it should be written back: after a frame in which the motor stopped, or when
   * `force`d (a pause or a stop), and only if the guest wrote it
   */
  publish(force: boolean): Uint8Array | undefined {
    const motorOn = (this.core.c64GetDriveVia2PortB() & 0x04) !== 0;
    const stopped = this.motorOn && !motorOn;
    this.motorOn = motorOn;
    if (!(stopped || force) || !this.source) return undefined;
    // --- A write in progress is in a track only after the flush `image` does, so check after it
    this.core.c64DiskFlush();
    if (!this.isDirty()) return undefined;
    const image = this.image();
    this.core.c64DiskClearDirty();
    return image;
  }
}
