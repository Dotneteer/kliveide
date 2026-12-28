import { readPartitions, SECTOR_SIZE, type BlockDevice, type DiskPartition } from "./blockDevice";
import { CPM_BLOCK_SIZE, CPM_DISK_SIZE, CPM_TRACK_SIZE, CpmFileSystem, cpmDirectoryState, type CpmDriveLayout } from "./cpmfs";
import { DiskFsError, type DiskFileAttributes, type DiskFileEntry, type NewDiskFile } from "./types";

/*
 * The RC2014 CP/M kits' Compact Flash card as drives (`dev/research/rc2014/README.md` §9): no partition table, drive n at
 * sector n x 16384, each with the layout `cpmfs.ts` knows. A: has a reserved track with the system. The last drive is a
 * short one, and how short is a number in the card's BIOS, not on the card: 512 blocks as P: of a 128 MB card, 1280 as H: of a
 * 64 MB one. A block past it would run over CP/M's own tables, so the drive ends there however large the image is.
 *
 * RomWBW, the other system for these kits, divides a disk into up to 256 "slices" of 8 MB, in two layouts (same section):
 * the new one is a partition of its own type with a directory of 1024 entries, the old one starts at the disk's first sector
 * and has 128K reserved. Which drive letter a slice gets is up to RomWBW's boot, so here a slice has its number.
 */

/** A drive's number as a partition of the image: past the IDEDOS ones (`IDEDOS_PARTITION_BASE`) */
export const CPM_DRIVE_BASE = 2000;

const DRIVE_SECTORS = CPM_DISK_SIZE / SECTOR_SIZE;
const SECTORS_64MB = 0x20000;
const SMALL_CARD = { drives: 8, lastBlocks: 1280 };
const LARGE_CARD = { drives: 16, lastBlocks: 512 };
const DIRECTORY_SECTORS = 32;

/** A RomWBW slice's number as a partition of the image: after the drives by letter */
export const CPM_SLICE_BASE = 2100;
export const CPM_SLICES = 256;
/** The partition type RomWBW has for its new layout */
const SLICES_PARTITION_TYPE = 0x2e;

type SliceLayout = { name: string; sectors: number; reserved: number; entries: number };
const NEW_SLICES: SliceLayout = { name: "hd1k", sectors: 16_384, reserved: 1, entries: 1024 };
const OLD_SLICES: SliceLayout = { name: "hd512", sectors: 16_640, reserved: 8, entries: 512 };

/** Whether a partition number is a CP/M drive's or a slice's */
export function isCpmDrive (partition: number | undefined): partition is number {
  return partition !== undefined && ((partition >= CPM_DRIVE_BASE && partition < CPM_DRIVE_BASE + LARGE_CARD.drives) || cpmSliceOf(partition) !== undefined);
}

/** The slice's number, or undefined for a partition number that is no slice's */
export function cpmSliceOf (partition: number): number | undefined {
  return partition >= CPM_SLICE_BASE && partition < CPM_SLICE_BASE + CPM_SLICES ? partition - CPM_SLICE_BASE : undefined;
}

/** `A:` for a drive's partition number */
export function cpmDriveLetter (partition: number): string {
  return `${String.fromCharCode(65 + partition - CPM_DRIVE_BASE)}:`;
}

function readAll (device: BlockDevice, firstLba: number, count: number): Uint8Array {
  if (device.readSectors) return device.readSectors(firstLba, count);
  const bytes = new Uint8Array(count * SECTOR_SIZE);
  for (let i = 0; i < count; i++) bytes.set(device.readSector(firstLba + i), i * SECTOR_SIZE);
  return bytes;
}

/** Every drive whose sectors are on the device, formatted or not */
function drivesOf (device: Pick<BlockDevice, "sectorCount">): DiskPartition[] {
  const { drives, lastBlocks } = device.sectorCount <= SECTORS_64MB ? SMALL_CARD : LARGE_CARD;
  const found: DiskPartition[] = [];
  for (let n = 0; n < drives; n++) {
    const firstLba = n * DRIVE_SECTORS;
    const sectorCount = n === drives - 1 ? (lastBlocks * CPM_BLOCK_SIZE) / SECTOR_SIZE : DRIVE_SECTORS;
    if (firstLba + sectorCount > device.sectorCount) break;
    const index = CPM_DRIVE_BASE + n;
    found.push({ index, type: 0, firstLba, sectorCount, whole: false, label: cpmDriveLetter(index) });
  }
  return found;
}

/** The files of a drive in memory, whose place on the card is only a number */
export type CpmProgramDrive = { partition: number; firstLba: number; image: Uint8Array };

/**
 * A drive that holds one program, to stand in for the card's last one while CP/M runs a build
 * @returns Undefined for a card too small to have a drive besides A:
 */
export function cpmProgramDrive (sectorCount: number, program: NewDiskFile): CpmProgramDrive | undefined {
  const drive = drivesOf({ sectorCount }).at(-1);
  if (!drive || drive.index === CPM_DRIVE_BASE) return undefined;
  const empty = new Uint8Array(drive.sectorCount * SECTOR_SIZE).fill(0xe5);
  const files = new CpmFileSystem(empty, "", { reserved: 0, format: "" });
  files.write(program);
  return { partition: drive.index, firstLba: drive.firstLba, image: files.image() };
}

/** Whether 16K could be a CP/M directory: names in printable characters, or erased entries */
function isDirectory (bytes: Uint8Array): boolean {
  for (let at = 0; at < bytes.length; at += 32) {
    const user = bytes[at];
    if (user === 0xe5) continue;
    if (user > 33 || (user < 33 && (bytes[at + 1] & 0x7f) <= 0x20)) return false;
  }
  return true;
}

/** A slice's directory: a look at its first sector is enough for most places that have none */
function sliceState (device: BlockDevice, firstLba: number, { sectors, reserved, entries }: SliceLayout) {
  const at = (reserved * CPM_TRACK_SIZE) / SECTOR_SIZE;
  const blocks = ((sectors - at) * SECTOR_SIZE) / CPM_BLOCK_SIZE;
  const count = (entries * 32) / SECTOR_SIZE;
  const look = (n: number) => cpmDirectoryState(readAll(device, firstLba + at, n), blocks, (count * SECTOR_SIZE) / CPM_BLOCK_SIZE);
  return look(1) === "invalid" ? "invalid" : look(count);
}

type Slices = { layout: SliceLayout; slices: DiskPartition[] };

/** RomWBW's formatted slices; a disk may have FAT partitions after them */
function readSlices (device: BlockDevice, partitions: DiskPartition[]): Slices | undefined {
  const own = partitions.find((p) => p.type === SLICES_PARTITION_TYPE);
  const layout = own ? NEW_SLICES : OLD_SLICES;
  const from = own?.firstLba ?? 0;
  // --- An image may end long before the partition its table promises
  const end = Math.min(device.sectorCount, own ? own.firstLba + own.sectorCount : Math.min(...partitions.map((p) => p.firstLba), Infinity));
  if (from + layout.sectors > end) return undefined;
  if (!own) {
    // --- Nothing marks the old layout: its first slice has files, and the CP/M kits' A: has none where its directory is
    const kitsA = cpmDirectoryState(readAll(device, CPM_TRACK_SIZE / SECTOR_SIZE, DIRECTORY_SECTORS), DRIVE_SECTORS / 8, 4);
    if (kitsA === "used" || sliceState(device, 0, layout) !== "used") return undefined;
  }
  const slices: DiskPartition[] = [];
  for (let n = 0; n < CPM_SLICES; n++) {
    const firstLba = from + n * layout.sectors;
    if (firstLba + layout.sectors > end) break;
    if (sliceState(device, firstLba, layout) === "invalid") continue;
    slices.push({ index: CPM_SLICE_BASE + n, type: own?.type ?? 0, firstLba, sectorCount: layout.sectors, whole: false, slice: n });
  }
  return slices.length ? { layout, slices } : undefined;
}

/**
 * The CP/M drives of a card, or undefined for any other image: the kits' own by letter, or RomWBW's formatted slices. The
 * kits' card has no mark of its own: it is one when it has no partition table and no boot sector, and a CP/M directory is
 * where A: has it
 */
export function readCpmCard (device: BlockDevice): DiskPartition[] | undefined {
  const partitions = readPartitions(device);
  return readSlices(device, partitions)?.slices ?? readKitCard(device, partitions);
}

/** A disk's partitions beside its slices, whose own partition holds nothing else */
export function besideCpmSlices (partitions: DiskPartition[]): DiskPartition[] {
  return partitions.filter((p) => p.type !== SLICES_PARTITION_TYPE);
}

function readKitCard (device: BlockDevice, partitions: DiskPartition[]): DiskPartition[] | undefined {
  const drives = drivesOf(device);
  if (!drives.length || partitions.length) return undefined;
  return isDirectory(readAll(device, CPM_TRACK_SIZE / SECTOR_SIZE, DIRECTORY_SECTORS)) ? drives : undefined;
}

/**
 * Opens a drive of the card
 * @param partition `CPM_DRIVE_BASE` + the drive's number, or `CPM_SLICE_BASE` + the slice's
 * @throws DiskFsError when the image is no such card, or the drive was never formatted
 */
export function openCpmDrive (device: BlockDevice, partition: number): CpmFileSystem {
  const partitions = readPartitions(device);
  const sliced = readSlices(device, partitions);
  const drive = (sliced?.slices ?? readKitCard(device, partitions))?.find((d) => d.index === partition);
  if (!drive) throw new DiskFsError("unformatted", "The card has no such CP/M drive.");
  const layout: CpmDriveLayout = sliced
    ? { reserved: sliced.layout.reserved, entries: sliced.layout.entries, format: `RomWBW ${sliced.layout.name}, slice ${drive.slice}` }
    : { reserved: partition === CPM_DRIVE_BASE ? 1 : 0, format: `RC2014, ${cpmDriveLetter(partition)}` };
  return new CpmCardDrive(device, drive, layout);
}

/** A drive in memory, whose changed sectors go to the card after each edit: the files' first, then the directory's */
class CpmCardDrive extends CpmFileSystem {
  private readonly onCard: Uint8Array;

  constructor (
    private readonly device: BlockDevice,
    private readonly place: DiskPartition,
    layout: CpmDriveLayout
  ) {
    const bytes = readAll(device, place.firstLba, place.sectorCount);
    super(bytes, "", layout);
    this.onCard = bytes;
  }

  override write (file: NewDiskFile): DiskFileEntry {
    const entry = super.write(file);
    this.save();
    return entry;
  }

  override delete (name: string): void {
    super.delete(name);
    this.save();
  }

  override rename (name: string, newName: string): void {
    super.rename(name, newName);
    this.save();
  }

  override setUser (name: string, user: number): void {
    super.setUser(name, user);
    this.save();
  }

  override setAttributes (name: string, attributes: Partial<DiskFileAttributes>): void {
    super.setAttributes(name, attributes);
    this.save();
  }

  private save (): void {
    const bytes = this.image();
    const directoryEnd = this.filesAt / SECTOR_SIZE;
    const store = (from: number, to: number) => {
      for (let sector = from; sector < to; sector++) {
        const at = sector * SECTOR_SIZE;
        let i = at;
        while (i < at + SECTOR_SIZE && bytes[i] === this.onCard[i]) i++;
        if (i === at + SECTOR_SIZE) continue;
        const data = bytes.slice(at, at + SECTOR_SIZE);
        this.device.writeSector(this.place.firstLba + sector, data);
        this.onCard.set(data, at);
      }
    };
    store(directoryEnd, this.place.sectorCount);
    store(0, directoryEnd);
  }
}
