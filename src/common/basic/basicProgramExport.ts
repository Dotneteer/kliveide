import { createBlankDsk } from "@emu/machines/disk/blank-dsk";
import { createBlankTrd } from "@emu/machines/disk/trd/trdImage";
import { createFormattedMdr } from "@emu/machines/microdrive/mdrImage";
import { TzxHeader } from "@emu/machines/tape/TzxHeader";
import { TzxStandardSpeedBlock } from "@emu/machines/tape/TzxStandardSpeedBlock";
import { BinaryWriter } from "@common/utils/BinaryWriter";
import { tapeFileBlocks } from "@common/diskfs/tapefs";
import { Plus3DosFileSystem } from "@common/diskfs/plus3dos";
import { TrdosFileSystem } from "@common/diskfs/trdos";
import { MicrodriveFileSystem } from "@common/diskfs/mdrfs";
import type { DiskFileSystem } from "@common/diskfs/types";

/*
 * A Sinclair BASIC build as a file (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md §7, Export): a tape with
 * the program (header with the tape name and the autostart line, then the program block), or a disk
 * whose own boot loads it - `DISK` on a +3 (the Loader), `boot` under TR-DOS, `run` on a Microdrive
 * cartridge (RUN with no program loads it). The variables area is empty, as after a fresh build.
 */

export type BasicExportFormat = "tap" | "tzx" | "dsk" | "trd" | "mdr";

export const BASIC_EXPORT_FORMATS: BasicExportFormat[] = ["tap", "tzx", "dsk", "trd", "mdr"];

export type BasicExportProgram = {
  /** The tape name (10 characters at most) or the disk's label */
  name: string;
  /** The program's lines as the ROM stores them */
  bytes: number[];
  /** The line it starts from when loaded; it only loads without one */
  autostart?: number;
};

/** The program as a file of the format */
export function basicProgramExportFile (format: BasicExportFormat, program: BasicExportProgram): Uint8Array {
  const data = Uint8Array.from(program.bytes);
  const name = (program.name.trim() || "program").slice(0, 10);
  if (format === "tap" || format === "tzx") {
    return tapeImage(format, tapeFileBlocks(name, "basic", data, program.autostart ?? 0x8000, data.length));
  }
  const fs: DiskFileSystem =
    format === "dsk"
      ? new Plus3DosFileSystem(createBlankDsk("sse"))
      : format === "mdr"
        ? new MicrodriveFileSystem(createFormattedMdr(name))
        : new TrdosFileSystem(createBlankTrd({ cylinders: 80, sides: 2 }, name.slice(0, 8)));
  fs.write({
    name: format === "dsk" ? "DISK" : format === "mdr" ? "run" : "boot.B",
    kind: "basic",
    data,
    start: program.autostart ?? 0x8000,
    variablesOffset: data.length
  });
  return fs.image();
}

/** Tape blocks (flag, data, checksum) as a `.tap` or a `.tzx` of standard-speed blocks */
export function tapeImage (format: "tap" | "tzx", blocks: Uint8Array[]): Uint8Array {
  const writer = new BinaryWriter();
  if (format === "tzx") {
    new TzxHeader().writeTo(writer);
    for (const block of blocks) {
      const tzxBlock = new TzxStandardSpeedBlock();
      tzxBlock.data = block;
      tzxBlock.dataLength = block.length & 0xffff;
      tzxBlock.writeTo(writer);
    }
  } else {
    for (const block of blocks) {
      writer.writeUint16(block.length & 0xffff);
      writer.writeBytes(block);
    }
  }
  return writer.buffer;
}
