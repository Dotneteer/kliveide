import { MBC2_DISK_SETS } from "./bootModes";

/*
 * The files IOS uses on the SD card (`dev/research/z80-mbc2/README.md` §6.1), all in its root folder. The core and the
 * emulator process name a file by its number, never by a path: only the main process turns it into a host file
 * (`src/main/mbc2-card.ts`), from this fixed list.
 */

/** A disk's file number is its Disk Set times this, plus the disk */
export const MBC2_DISKS_PER_SET = 100;
/** The boot files' numbers start here, in the order of `MBC2_BOOT_FILES` */
export const MBC2_BOOT_FILE_BASE = 1000;

/** Run under CP/M 2.2: Klive's own disk P: of Disk Set 0, which is in memory and never on the card (`mbc2-disk.c`) */
export const MBC2_PROGRAM_DISK = 15;
export const MBC2_PROGRAM_DISK_FILE = 2000 + MBC2_PROGRAM_DISK;

/** Basic, Forth, the Disk Sets' systems 0-5, the user's program: the core's order (`mbc2-boot.c`) */
export const MBC2_BOOT_FILES = [
  "BASIC47.BIN",
  "FORTH13.BIN",
  "CPM22.BIN",
  "QPMLDR.BIN",
  "CPMLDR.COM",
  "UCSDLDR.BIN",
  "COS.BIN",
  "FUZIX.BIN",
  "AUTOBOOT.BIN"
] as const;

/** Petit FatFs's results, as ERRDISK and SDMOUNT give them (RP §6.3) */
export const enum Mbc2CardError {
  None = 0,
  DiskError = 1,
  NotReady = 2,
  NoFile = 3
}

export const MBC2_SECTOR_SIZE = 512;
/** A disk file's track: what the emulator process reads at a time */
export const MBC2_TRACK_SIZE = 32 * MBC2_SECTOR_SIZE;
/** The largest boot program: the Z80's address space */
export const MBC2_BOOT_FILE_MAX = 0x10000;

/** The name of a file on the card, or undefined for a number IOS never asks for */
export function mbc2CardFileName(file: number): string | undefined {
  if (!Number.isInteger(file) || file < 0) return undefined;
  if (file >= MBC2_BOOT_FILE_BASE) return MBC2_BOOT_FILES[file - MBC2_BOOT_FILE_BASE];
  const set = Math.floor(file / MBC2_DISKS_PER_SET);
  if (set >= MBC2_DISK_SETS) return undefined;
  return `DS${set}N${String(file % MBC2_DISKS_PER_SET).padStart(2, "0")}.DSK`;
}
