import { createHash } from "node:crypto";
import { join } from "node:path";

import { sectorOffset, sectorsOnTrack } from "@emu/machines/commodore/D64File";

import { testDisk } from "../../drive-hw/test-disk";
import type { VicChip } from "./vicProbes";

/*
 * What the VIC-20 writes to a disk, against the oracle (`dev/plans/commodore/VIC20.md` step 9h): the same BASIC commands typed
 * into Klive and into xvic 3.9 (`dev/scripts/vic20-disk-oracle.ts`) from the same D64, and the two written D64s compared
 * by a hash of every track.
 */

export type DiskCase = { name: string; chip: VicChip; commands: string[] };

/** Files saved, one replaced by the DOS, one scratched and its blocks used again */
const FILES = [
  '10 PRINT"SAVED BY A VIC"',
  'SAVE"FIRST",8',
  '20 FORI=1TO9:PRINTI:NEXT',
  'SAVE"SECOND",8',
  'SAVE"@0:FIRST",8',
  'OPEN15,8,15,"S:HELLO"',
  "CLOSE15",
  'SAVE"THIRD",8',
  'OPEN2,8,2,"NOTES,S,W"',
  "FORI=1TO99:PRINT#2,I;I*I:NEXT",
  "CLOSE2"
];
/** The whole disk formatted (every track written), then a file on it */
const FORMAT = ['OPEN15,8,15,"N:VIC DISK,20"', "CLOSE15", '10 PRINT"ON A NEW DISK"', 'SAVE"NEW",8'];

export const DISK_CASES: DiskCase[] = [
  { name: "files-pal", chip: "pal", commands: FILES },
  { name: "files-ntsc", chip: "ntsc", commands: FILES },
  { name: "format-pal", chip: "pal", commands: FORMAT }
];

export const diskBefore = testDisk;

export const XVIC_DISKS = join(__dirname, "../../vic20-hw/xvic-references/disks.json");

/** What `disks.json` keeps of a D64: a hash of each track's sectors */
export type DiskHashes = Record<string, string>;

export function diskHashes(image: Uint8Array): DiskHashes {
  const hashes: DiskHashes = {};
  for (let track = 1; track <= 35; track++) {
    const at = sectorOffset(track, 0);
    hashes[track] = createHash("sha1").update(image.subarray(at, at + sectorsOnTrack(track) * 256)).digest("hex");
  }
  return hashes;
}
