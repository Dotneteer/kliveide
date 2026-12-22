import { CPM_DISK_SIZE, CPM_TRACK_SIZE } from "../../src/common/diskfs/cpmfs";

/* Z80-MBC2 disks made here, so no test needs the board's own card (`cpmfs.ts`) */

/** A blank CP/M disk, as CP/M itself sees one: E5h all over */
export function blankCpmDisk (): Uint8Array {
  return new Uint8Array(CPM_DISK_SIZE).fill(0xe5);
}

/** A disk whose reserved track holds something (a system), so the directory can only be after it */
export function systemCpmDisk (): Uint8Array {
  const disk = blankCpmDisk();
  for (let i = 0; i < CPM_TRACK_SIZE; i++) disk[i] = (i * 13 + 7) & 0xff;
  return disk;
}

/** A disk CP/M 3 prepared for dates: a label first, a stamp entry after every three others */
export function datedCpmDisk (stamp = 0xe5): Uint8Array {
  const disk = blankCpmDisk();
  const label = entryAt(disk, 1, 0);
  label.fill(0);
  label[0] = 32;
  label.set([..."KLIVE      "].map((c) => c.charCodeAt(0)), 1);
  label[12] = 0x11;
  for (let i = 3; i < 512; i += 4) entryAt(disk, 1, i).fill(stamp)[0] = 33;
  return disk;
}

/** A directory entry's bytes, with `reserved` tracks before the directory */
export function entryAt (disk: Uint8Array, reserved: number, index: number): Uint8Array {
  const at = reserved * CPM_TRACK_SIZE + index * 32;
  return disk.subarray(at, at + 32);
}
