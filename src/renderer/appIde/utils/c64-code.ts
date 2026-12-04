import { MI_C64 } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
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

/*
 * Exporting C64 code (`dev/plans/commodore/IDE_INTEGRATION.md` §4, step 7l), placed by the rules Run uses
 * (`common/commodore/codePlacement.ts`):
 *   - `.prg`: the load address and the bytes from the lowest segment to the end of the highest
 *     (`common/commodore/programFiles.ts`);
 *   - `.d64`: a newly formatted disk with that PRG as its only file, the disk Run from disk loads;
 *     `LOAD"*",8,1` then `RUN` (a `.basicstart` stub) or `SYS <entry>` starts it;
 *   - `.tap` (step 7m): that PRG in the KERNAL's tape format, as its SAVE writes it (`TapFile.ts`); `LOAD` then `RUN`
 *     or `SYS <entry>` starts it.
 */

/** The Klive 6502 assembler's model ID for the C64 (`CbmModelType.C64`, a const enum of the main process) */
const MODEL_C64 = 101;

export type C64ExportFormat = "prg" | "d64" | "tap";

/** The format a C64 build exports as by default: `.prg` for `.model C64`, or no model on a running C64 */
export function c64ExportFormatOf(modelType: number | undefined, machineId: string | undefined): C64ExportFormat | undefined {
  if (modelType === MODEL_C64) return "prg";
  if (modelType === undefined && machineId === MI_C64) return "prg";
  return undefined;
}

/**
 * The bytes of an export
 * @param format `prg`, `d64` or `tap`
 * @param build The build's segments and entry point
 * @param name The program's name on the disk (`c64DiskFileName` fits it)
 * @returns the file's bytes, or the reason the build cannot be exported
 */
export function c64ExportFile(
  format: C64ExportFormat,
  build: { segments: C64Segment[]; entryAddress?: number },
  name: string
): { data: Uint8Array } | { error: string } {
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
  if (!format || format === "prg" || format === "d64" || format === "tap" || format === "hex") return undefined;
  return t("commands.compile.c64Format", { format });
}
