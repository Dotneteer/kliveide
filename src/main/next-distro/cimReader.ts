import fs from "fs";

import { SECTOR_SIZE, type BlockDevice } from "@common/diskfs/blockDevice";
import { FatFileSystem } from "@common/diskfs/fat";
import { CIM_HEADER, CLUSTER_BASE_SIZE, MAX_CLUSTERS } from "@main/fat32/CimFileManager";
import { NextDistroError } from "./distroError";

/*
 * Reads a base image without ever opening it for writing. It reads the header and the clusters it is
 * asked for, a cluster at a time; `CimFile` and `CimHandler` load the whole image to read its header,
 * and open it for writing when they can.
 */
export class CimReader implements BlockDevice {
  readonly sectorCount: number;
  private readonly fd: number;
  private readonly clusterMap: DataView;
  private readonly clusterBytes: number;
  private cached: { pointer: number; data: Buffer } | undefined;

  constructor(readonly file: string) {
    this.fd = fs.openSync(file, "r");
    try {
      const header = Buffer.alloc(CLUSTER_BASE_SIZE);
      const read = fs.readSync(this.fd, header, 0, header.length, 0);
      const clusterCount = header.readUInt16LE(7);
      const clusterSize = header.readUInt8(9);
      const allocated = header.readUInt16LE(10);
      const sizeMb = header.readUInt16LE(12);
      this.clusterBytes = clusterSize * CLUSTER_BASE_SIZE;
      if (
        read !== header.length ||
        header.toString("latin1", 0, 4) !== CIM_HEADER ||
        header.readUInt8(6) !== 1 ||
        !clusterSize ||
        clusterCount > MAX_CLUSTERS ||
        fs.fstatSync(this.fd).size !== CLUSTER_BASE_SIZE + allocated * this.clusterBytes
      ) {
        throw new NextDistroError("damaged", `${file} is not a complete .cim image.`);
      }
      this.clusterMap = new DataView(header.buffer, header.byteOffset + 16, clusterCount * 2);
      for (let i = 0; i < clusterCount; i++) {
        const pointer = this.clusterMap.getUint16(i * 2, true);
        if (pointer !== 0xffff && pointer >= allocated) {
          throw new NextDistroError("damaged", `${file} has a cluster outside the image.`);
        }
      }
      this.sectorCount = Math.min(sizeMb * 2048, (clusterCount * this.clusterBytes) / SECTOR_SIZE);
    } catch (err) {
      fs.closeSync(this.fd);
      throw err;
    }
  }

  readSector(lba: number): Uint8Array {
    if (!(lba >= 0 && lba < this.sectorCount)) throw new RangeError(`Sector ${lba} is outside ${this.file}`);
    const sectorsPerCluster = this.clusterBytes / SECTOR_SIZE;
    const pointer = this.clusterMap.getUint16(Math.floor(lba / sectorsPerCluster) * 2, true);
    if (pointer === 0xffff) return new Uint8Array(SECTOR_SIZE);
    if (this.cached?.pointer !== pointer) {
      const data = Buffer.alloc(this.clusterBytes);
      fs.readSync(this.fd, data, 0, data.length, CLUSTER_BASE_SIZE + pointer * this.clusterBytes);
      this.cached = { pointer, data };
    }
    const at = (lba % sectorsPerCluster) * SECTOR_SIZE;
    return new Uint8Array(this.cached.data.subarray(at, at + SECTOR_SIZE));
  }

  writeSector(): void {
    throw new Error(`${this.file} is never written to.`);
  }

  close(): void {
    fs.closeSync(this.fd);
  }
}

/** Runs `action` on an image's file system */
export function withImage<T>(file: string, action: (volume: FatFileSystem) => T): T {
  const reader = new CimReader(file);
  try {
    return action(FatFileSystem.open(reader));
  } finally {
    reader.close();
  }
}
