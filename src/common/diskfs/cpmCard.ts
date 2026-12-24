import { readPartitions, SECTOR_SIZE, type BlockDevice, type DiskPartition } from "./blockDevice";
import { CPM_BLOCK_SIZE, CPM_DISK_SIZE, CPM_TRACK_SIZE, CpmFileSystem, type CpmReservedTracks } from "./cpmfs";
import { DiskFsError, type DiskFileAttributes, type DiskFileEntry, type NewDiskFile } from "./types";

/*
 * The RC2014 CP/M kits' Compact Flash card as drives (`dev/research/rc2014/README.md` §9): no partition table, drive n at
 * sector n x 16384, each with the layout `cpmfs.ts` knows. A: has a reserved track with the system. The last drive is a
 * short one, and how short is a number in the card's BIOS, not on the card: 512 blocks as P: of a 128 MB card, 1280 as H: of a
 * 64 MB one. A block past it would run over CP/M's own tables, so the drive ends there however large the image is.
 */

/** A drive's number as a partition of the image: past the IDEDOS ones (`IDEDOS_PARTITION_BASE`) */
export const CPM_DRIVE_BASE = 2000;

const DRIVE_SECTORS = CPM_DISK_SIZE / SECTOR_SIZE;
const SECTORS_64MB = 0x20000;
const SMALL_CARD = { drives: 8, lastBlocks: 1280 };
const LARGE_CARD = { drives: 16, lastBlocks: 512 };
const DIRECTORY_SECTORS = 32;

/** Whether a partition number is a CP/M drive's */
export function isCpmDrive (partition: number | undefined): partition is number {
  return partition !== undefined && partition >= CPM_DRIVE_BASE && partition < CPM_DRIVE_BASE + LARGE_CARD.drives;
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
function drivesOf (device: BlockDevice): DiskPartition[] {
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

/** Whether 16K could be a CP/M directory: names in printable characters, or erased entries */
function isDirectory (bytes: Uint8Array): boolean {
  for (let at = 0; at < bytes.length; at += 32) {
    const user = bytes[at];
    if (user === 0xe5) continue;
    if (user > 33 || (user < 33 && (bytes[at + 1] & 0x7f) <= 0x20)) return false;
  }
  return true;
}

/**
 * The card's drives, or undefined for any other image. A card has no mark of its own: it is one when it has no partition
 * table and no boot sector, and a CP/M directory is where A: has it
 */
export function readCpmCard (device: BlockDevice): DiskPartition[] | undefined {
  const drives = drivesOf(device);
  if (!drives.length || readPartitions(device).length) return undefined;
  return isDirectory(readAll(device, CPM_TRACK_SIZE / SECTOR_SIZE, DIRECTORY_SECTORS)) ? drives : undefined;
}

/**
 * Opens a drive of the card
 * @param partition `CPM_DRIVE_BASE` + the drive's number
 * @throws DiskFsError when the image is no such card, or the drive was never formatted
 */
export function openCpmDrive (device: BlockDevice, partition: number): CpmFileSystem {
  const drive = readCpmCard(device)?.find((d) => d.index === partition);
  if (!drive) throw new DiskFsError("unformatted", "The card has no such CP/M drive.");
  return new CpmCardDrive(device, drive);
}

/** A drive in memory, whose changed sectors go to the card after each edit: the files' first, then the directory's */
class CpmCardDrive extends CpmFileSystem {
  private readonly onCard: Uint8Array;

  constructor (
    private readonly device: BlockDevice,
    private readonly place: DiskPartition
  ) {
    const bytes = readAll(device, place.firstLba, place.sectorCount);
    const reserved: CpmReservedTracks = place.index === CPM_DRIVE_BASE ? 1 : 0;
    super(bytes, "", { reserved, format: `RC2014, ${cpmDriveLetter(place.index)}` });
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
    const directoryEnd = (this.reservedTracks * CPM_TRACK_SIZE) / SECTOR_SIZE + DIRECTORY_SECTORS;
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
