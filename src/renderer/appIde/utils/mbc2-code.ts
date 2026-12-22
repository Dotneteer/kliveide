import { MI_MBC2 } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
import { writeIntelHex } from "@common/utils/intelHex";
import {
  describeMbc2PlacementProblem,
  isMbc2PlacementProblem,
  mbc2AutobootImage,
  mbc2ComImage,
  mbc2HexSegments,
  placeMbc2Code
} from "@common/mbc2/codePlacement";
import type { TrainerSegment } from "@common/trainer/codePlacement";

/*
 * Exporting Z80-MBC2 code (`dev/plans/Z80_MBC2_PLAN.md` §3.6, D11): Intel HEX for the board's iLoad (boot mode 5), with the
 * entry first, or AUTOBOOT.BIN, which boot mode 4 loads at 0000h from the SD card, or a CP/M `.COM` file. The placement rules are Run's
 * (`common/mbc2/codePlacement.ts`).
 */

const MODEL_Z80MBC2 = 14;

export type Mbc2ExportFormat = "hex" | "bin" | "com";

/** The default format of a Z80-MBC2 build: Intel HEX, for `.model Z80MBC2` or no model on a running Z80-MBC2 */
export function mbc2ExportFormatOf(modelType: number | undefined, machineId: string | undefined): Mbc2ExportFormat | undefined {
  if (modelType === MODEL_Z80MBC2) return "hex";
  if (modelType === undefined && machineId === MI_MBC2) return "hex";
  return undefined;
}

/** Why a Z80-MBC2 build cannot be exported in the format, or undefined */
export function mbc2FormatProblem(format: string | undefined): string | undefined {
  if (!format || format === "hex" || format === "bin" || format === "com") return undefined;
  return t("commands.compile.mbc2Format", { format });
}

export function mbc2ExportFile(
  format: Mbc2ExportFormat,
  build: { segments: TrainerSegment[]; entryAddress?: number }
): { text: string } | { data: Uint8Array } | { error: string } {
  if (format === "com") {
    const com = mbc2ComImage(build.segments, build.entryAddress);
    return "code" in com ? { error: describeMbc2PlacementProblem(com) } : { data: com };
  }
  const placement = placeMbc2Code(build.segments, build.entryAddress);
  if (isMbc2PlacementProblem(placement)) return { error: describeMbc2PlacementProblem(placement) };
  if (format === "bin") return { data: mbc2AutobootImage(placement) };
  const segments = mbc2HexSegments(placement);
  if ("code" in segments) return { error: describeMbc2PlacementProblem(segments) };
  return { text: writeIntelHex(segments.map((s) => ({ address: s.startAddress, data: Array.from(s.emittedCode) }))) };
}
