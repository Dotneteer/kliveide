import fs from "fs";

import { CimFile, CLUSTER_BASE_SIZE, SECTOR_SIZE_BYTES, cimGeometry } from "@main/fat32/CimFileManager";
import { Fat32Volume } from "@main/fat32/Fat32Volume";

/*
 * Makes a ZX Spectrum Next SD card image (`.cim`, FAT32) with Klive's own FAT code. The image is put
 * together in memory and written in one go: the file-based `CimFile` flushes the disk twice for every
 * cluster it adds, which is right for a card in use and very slow for thousands of new clusters.
 */

/** The card's size in MB, as Klive's Next cards have always been */
export const NEXT_CARD_SIZE_MB = 2048;

/** A new `.cim` held in memory until `save` */
class MemoryCimFile extends CimFile {
  /** The allocated clusters, in the order they come in the file */
  private readonly clusters: Uint8Array[] = [];
  private readonly sectorsPerCluster: number;

  constructor(filename: string, sizeMb: number) {
    const { clusterSize, clusterCount } = cimGeometry(sizeMb);
    super(filename, sizeMb, clusterSize, clusterCount);
    this.sectorsPerCluster = (clusterSize * CLUSTER_BASE_SIZE) / SECTOR_SIZE_BYTES;
  }

  override readSector(sector: number): Uint8Array {
    const pointer = this.cimInfo.clusterMap[Math.floor(sector / this.sectorsPerCluster)];
    if (pointer === 0xffff) return new Uint8Array(SECTOR_SIZE_BYTES);
    const at = (sector % this.sectorsPerCluster) * SECTOR_SIZE_BYTES;
    return this.clusters[pointer].slice(at, at + SECTOR_SIZE_BYTES);
  }

  override writeSector(sector: number, data: Uint8Array): void {
    const index = Math.floor(sector / this.sectorsPerCluster);
    if (index < 0 || index >= this.cimInfo.clusterCount) throw new Error(`Invalid sector index: ${sector}`);
    if (data.length !== SECTOR_SIZE_BYTES) throw new Error("Invalid data length");
    if (this.cimInfo.clusterMap[index] === 0xffff) {
      this.cimInfo.clusterMap[index] = this.cimInfo.maxClusters++;
      this.clusters.push(new Uint8Array(this.sectorsPerCluster * SECTOR_SIZE_BYTES));
    }
    this.clusters[this.cimInfo.clusterMap[index]].set(data, (sector % this.sectorsPerCluster) * SECTOR_SIZE_BYTES);
  }

  async save(signal?: AbortSignal): Promise<void> {
    const handle = await fs.promises.open(this.filename, "wx");
    try {
      await handle.write(new Uint8Array(CLUSTER_BASE_SIZE));
      for (const cluster of this.clusters) {
        signal?.throwIfAborted();
        await handle.write(cluster);
      }
      await handle.sync();
    } finally {
      await handle.close();
    }
    // --- Last, so an image cut short has no header
    this.writeHeader();
  }
}

export class CardImageBuilder {
  private readonly cim: MemoryCimFile;
  private readonly volume: Fat32Volume;
  private readonly folders = new Set<string>();

  /**
   * @param file The image to make; it must not exist
   * @param label The volume's label
   * @param date The date of every file, folder and of the volume: with a fixed one, the same files give
   * the same image
   */
  constructor(file: string, label: string, date: Date) {
    this.cim = new MemoryCimFile(file, NEXT_CARD_SIZE_MB);
    this.volume = new Fat32Volume(this.cim, () => date);
    this.volume.format(label);
    this.volume.init();
  }

  /** Makes a folder and the ones above it */
  mkdir(folder: string): void {
    const parts = folder.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join("/");
      // --- FAT's names match without regard to case
      if (this.folders.has(path.toLowerCase())) continue;
      this.volume.mkdir(path);
      this.folders.add(path.toLowerCase());
    }
  }

  addFile(path: string, data: Uint8Array): void {
    const slash = path.lastIndexOf("/");
    if (slash > 0) this.mkdir(path.slice(0, slash));
    const file = this.volume.createFile(path);
    if (!file) throw new Error(`Cannot create ${path} on the image.`);
    try {
      if (data.length) file.writeFileData(data);
    } finally {
      file.close();
    }
  }

  save(signal?: AbortSignal): Promise<void> {
    return this.cim.save(signal);
  }
}
