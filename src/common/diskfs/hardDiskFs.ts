import type { BlockDevice } from "./blockDevice";
import { isCpmDrive, openCpmDrive, readCpmCard } from "./cpmCard";
import { FatFileSystem } from "./fat";
import { IDEDOS_PARTITION_BASE, openIdedosPartition } from "./idedos";
import type { DiskFileSystem } from "./types";

/*
 * The file system of a hard-disk image's partition (`dev/ai/file-manager.md`): a FAT
 * partition by its MBR index, or an IDEDOS +3DOS partition by `IDEDOS_PARTITION_BASE` + its table
 * index, so the two kinds never share a number on one image. A CP/M drive of an RC2014's card is `CPM_DRIVE_BASE` + its
 * number, a RomWBW slice `CPM_SLICE_BASE` + its own; without a number such a card opens its first.
 */
export function openHardDiskFs (device: BlockDevice, partition?: number): DiskFileSystem {
  if (isCpmDrive(partition)) return openCpmDrive(device, partition);
  if (partition !== undefined && partition >= IDEDOS_PARTITION_BASE) {
    return openIdedosPartition(device, partition - IDEDOS_PARTITION_BASE);
  }
  const cpm = partition === undefined && readCpmCard(device);
  if (cpm) return openCpmDrive(device, cpm[0].index);
  return FatFileSystem.open(device, partition);
}
