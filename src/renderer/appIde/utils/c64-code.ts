import { MI_C64 } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
import { writeViceLabels } from "@common/commodore/viceLabels";
import {
  describeC64PlacementProblem,
  isC64PlacementProblem,
  placeC64Code,
  type C64Segment
} from "@common/commodore/codePlacement";
import {
  c64DiskFileName,
  c64PrgImage,
  c64ProgramDisk,
  describeC64PrgProblem,
  isC64PrgProblem
} from "@common/commodore/programFiles";
import { kernalTap } from "@emu/machines/commodore/TapFile";
import { CART_BANK_SIZE, CRT_NORMAL, writeCrt, type CrtChip, type CrtImage } from "@emu/machines/commodore/CrtFile";

/*
 * Exporting C64 code (`dev/plans/commodore/IDE_INTEGRATION.md` §4, step 7l), placed by the rules Run uses
 * (`common/commodore/codePlacement.ts`):
 *   - `.prg`: the load address and the bytes from the lowest segment to the end of the highest
 *     (`common/commodore/programFiles.ts`);
 *   - `.d64`: a newly formatted disk with that PRG as its only file, the disk Run from disk loads;
 *     `LOAD"*",8,1` then `RUN` (a `.basicstart` stub) or `SYS <entry>` starts it;
 *   - `.tap` (step 7m): that PRG in the KERNAL's tape format, as its SAVE writes it (`TapFile.ts`); `LOAD` then `RUN`
 *     or `SYS <entry>` starts it;
 *   - `.crt` (step 7n, D-7.17): a normal cartridge from the segments at the cartridge's addresses, not Run's rules:
 *     $8000-$9FFF alone is an 8K cartridge, with $A000-$BFFF a 16K one, and code at $E000-$FFFF makes it Ultimax
 *     (ROML at $8000 kept, $A000 refused). Unused bytes are $FF; the code brings its own start (the CBM80 signature,
 *     or Ultimax's vectors).
 */

/** The Klive 6502 assembler's model ID for the C64 (`CbmModelType.C64`, a const enum of the main process) */
const MODEL_C64 = 101;

export type C64ExportFormat = "prg" | "d64" | "tap" | "crt" | "lbl";

/** The format a C64 build exports as by default: `.prg` for `.model C64`, or no model on a running C64 */
export function c64ExportFormatOf(modelType: number | undefined, machineId: string | undefined): C64ExportFormat | undefined {
  if (modelType === MODEL_C64) return "prg";
  if (modelType === undefined && machineId === MI_C64) return "prg";
  return undefined;
}

/**
 * The bytes of an export
 * @param format `prg`, `d64`, `tap` or `crt`
 * @param build The build's segments and entry point
 * @param name The program's name on the disk (`c64DiskFileName` fits it)
 * @returns the file's bytes, or the reason the build cannot be exported
 */
export function c64ExportFile(
  format: C64ExportFormat,
  build: { segments: C64Segment[]; entryAddress?: number },
  name: string
): { data: Uint8Array } | { error: string } {
  if (format === "crt") return c64CartridgeFile(build.segments, name);
  const placement = placeC64Code(build.segments, build.entryAddress);
  if (isC64PlacementProblem(placement)) return { error: describeC64PlacementProblem(placement) };
  const prg = c64PrgImage(placement);
  if (isC64PrgProblem(prg)) return { error: describeC64PrgProblem(prg) };
  if (format === "prg") return { data: prg };
  if (format === "tap") return { data: kernalTap(prg, c64DiskFileName(name)) };
  try {
    return { data: c64ProgramDisk(prg, name) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Why a C64 build cannot be exported in a format of another machine, or undefined */
export function c64FormatProblem(format: string | undefined): string | undefined {
  if (!format || ["prg", "d64", "tap", "crt", "lbl", "hex"].includes(format)) {
    return undefined;
  }
  return t("commands.compile.c64Format", { format });
}

/**
 * The build's labels as a VICE label file (step 7o, D-7.18): `al C:0801 .start`, sorted by address, what VICE's
 * `-moncommands` and its monitor's `load_labels` read
 * @param labels The build's code labels (`compilationLabels`)
 */
export function c64LabelFile(labels: readonly { name: string; address: number }[]): { text: string } | { error: string } {
  if (!labels.length) return { error: t("commands.compile.c64NoLabels") };
  return { text: writeViceLabels(labels) };
}

/** The cartridge's windows: ROML, ROMH at $A000 (16K), ROMH at $E000 (Ultimax) */
const CART_WINDOWS = [0x8000, 0xa000, 0xe000];

/**
 * A normal cartridge (CRT hardware type 0) from a build's segments, 8K chips at the windows the code uses
 * @param segments The build's segments, at the addresses the cartridge shows them
 * @param name The cartridge's name in the CRT header
 */
export function c64CartridgeFile(segments: C64Segment[], name: string): { data: Uint8Array } | { error: string } {
  const built = buildCartridge(segments, name);
  return "error" in built ? built : { data: writeCrt(built) };
}

/** What the KERNAL looks for at $8004 before it starts an 8K or 16K cartridge: "CBM" with bit 7 set, then "80" */
const CBM80 = [0xc3, 0xc2, 0xcd, 0x38, 0x30];

/**
 * The cartridge Run puts into the expansion port: the export's, refused when nothing in it would start the program
 * (no CBM80 signature, or an Ultimax cartridge without a reset vector), as the machine would only show READY or hang
 */
export function c64RunCartridgeFile(segments: C64Segment[], name: string): { data: Uint8Array } | { error: string } {
  const built = buildCartridge(segments, name);
  if ("error" in built) return built;
  const rom = (window: number) => built.chips.find((chip) => chip.address === window)?.data;
  const ultimax = rom(0xe000);
  if (ultimax) {
    if (ultimax[0x1ffc] === 0xff && ultimax[0x1ffd] === 0xff) return { error: t("commands.compile.c64CrtNoResetVector") };
  } else if (!CBM80.every((byte, i) => rom(0x8000)?.[4 + i] === byte)) {
    return { error: t("commands.compile.c64CrtNoSignature") };
  }
  return { data: writeCrt(built) };
}

function buildCartridge(segments: C64Segment[], name: string): CrtImage | { error: string } {
  const windows = new Map<number, Uint8Array>();
  for (const segment of segments) {
    for (let i = 0; i < segment.emittedCode.length; i++) {
      const address = segment.startAddress + i;
      const base = CART_WINDOWS.find((w) => address >= w && address < w + CART_BANK_SIZE);
      if (base === undefined) {
        return { error: t("commands.compile.c64CrtOutside", { address: `$${address.toString(16).toUpperCase().padStart(4, "0")}` }) };
      }
      let window = windows.get(base);
      if (!window) windows.set(base, (window = new Uint8Array(CART_BANK_SIZE).fill(0xff)));
      window[address - base] = segment.emittedCode[i] & 0xff;
    }
  }
  if (windows.size === 0) return { error: t("commands.compile.c64CrtEmpty") };
  const ultimax = windows.has(0xe000);
  if (ultimax && windows.has(0xa000)) return { error: t("commands.compile.c64CrtUltimaxA000") };
  const chips: CrtChip[] = CART_WINDOWS.filter((w) => windows.has(w)).map((address) => ({
    chipType: 0,
    bank: 0,
    address,
    data: windows.get(address)!
  }));
  // --- The lines: Ultimax holds GAME low only; 16K holds both low; 8K holds EXROM low
  const exrom = ultimax ? 1 : 0;
  const game = ultimax || windows.has(0xa000) ? 0 : 1;
  return { hardwareType: CRT_NORMAL, exrom, game, name: c64DiskFileName(name), chips };
}
