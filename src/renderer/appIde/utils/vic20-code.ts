import { t } from "@common/i18n/i18n";
import type { CbmSegment } from "@common/commodore/basicProgram";
import { cbmDiskFileName, cbmPrgImage, cbmProgramDisk, isCbmPrgProblem } from "@common/commodore/programFiles";
import {
  describeVic20PlacementProblem,
  describeVic20PrgProblem,
  isVic20PlacementProblem,
  placeVic20Export,
  VIC20_BASIC_STARTS,
  VIC20_IO_AREA
} from "@common/commodore/vic20CodePlacement";
import { kernalTap, TAP_PLATFORM_VIC20 } from "@emu/machines/commodore/TapFile";
import { vic20RomStartsItself, writeVic20Crt, type Vic20CartImage } from "@emu/machines/commodore/vic20/Vic20CartFile";

import type { CbmProgramFormat, FileOrError } from "./cbm-code";

/*
 * Exporting VIC-20 code (`dev/plans/commodore/VIC20.md` step 9k), in the C64's formats (`c64-code.ts`). The `.prg`, `.d64` and
 * `.tap` need a VIC-20 with some RAM expansion that fits the code, not the one running now. The `.crt` is a generic ROM cartridge
 * (D-9.4) from the segments at $2000-$7FFF and $A000-$BFFF, 8K chips with $FF in the unused bytes; the code brings its own start.
 */

/** The bytes of an export, or the reason the build cannot be exported */
export function vic20ExportFile(
  format: CbmProgramFormat,
  build: { segments: CbmSegment[]; entryAddress?: number },
  name: string
): FileOrError {
  if (format === "crt") return vic20CartridgeFile(build.segments, name);
  const placement = placeVic20Export(build.segments, build.entryAddress);
  if (isVic20PlacementProblem(placement)) return { error: describeVic20PlacementProblem(placement) };
  const prg = cbmPrgImage(placement, VIC20_IO_AREA);
  if (isCbmPrgProblem(prg)) return { error: describeVic20PrgProblem(prg) };
  if (format === "prg") return { data: prg };
  if (format === "tap") return { data: kernalTap(prg, cbmDiskFileName(name), TAP_PLATFORM_VIC20, VIC20_BASIC_STARTS) };
  try {
    return { data: cbmProgramDisk(prg, name) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** The 8K blocks a cartridge's ROMs lie in: BLK1, 2, 3 and 5 */
const CART_BLOCKS = [0x2000, 0x4000, 0x6000, 0xa000];
const BLOCK_SIZE = 0x2000;

/** A generic cartridge from a build's segments, an 8K chip in each block the code uses */
function vic20CartridgeFile(segments: CbmSegment[], name: string): FileOrError {
  const built = buildCartridge(segments, name);
  return "error" in built ? built : { data: writeVic20Crt(built) };
}

/**
 * The cartridge Run puts into the expansion port: the export's, refused when the KERNAL would not start it (no "A0CBM"
 * signature at $A004), as the machine would only show READY
 */
export function vic20RunCartridgeFile(segments: CbmSegment[], name: string): FileOrError {
  const built = buildCartridge(segments, name);
  if ("error" in built) return built;
  const rom = built.chips.find((chip) => chip.address === 0xa000)?.data;
  if (!rom || !vic20RomStartsItself(rom)) return { error: t("commands.compile.vic20CrtNoSignature") };
  return { data: writeVic20Crt(built) };
}

function buildCartridge(segments: CbmSegment[], name: string): Vic20CartImage | { error: string } {
  const blocks = new Map<number, Uint8Array>();
  for (const { startAddress, emittedCode } of segments) {
    for (let i = 0; i < emittedCode.length; i++) {
      const address = startAddress + i;
      const start = CART_BLOCKS.find((b) => address >= b && address < b + BLOCK_SIZE);
      if (start === undefined) {
        return { error: t("commands.compile.vic20CrtOutside", { address: `$${address.toString(16).toUpperCase().padStart(4, "0")}` }) };
      }
      let block = blocks.get(start);
      if (!block) blocks.set(start, (block = new Uint8Array(BLOCK_SIZE).fill(0xff)));
      block[address - start] = emittedCode[i] & 0xff;
    }
  }
  if (!blocks.size) return { error: t("commands.compile.c64CrtEmpty") };
  const chips = CART_BLOCKS.filter((b) => blocks.has(b)).map((address) => ({ address, data: blocks.get(address)! }));
  return { name: cbmDiskFileName(name), chips };
}
