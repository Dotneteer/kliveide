import { MI_RC2014 } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
import { writeIntelHex } from "@common/utils/intelHex";
import {
  describeRc2014PlacementProblem,
  isRc2014PlacementProblem,
  placeRc2014Code,
  rc2014ComImage,
  rc2014EpromImage
} from "@common/rc2014/codePlacement";
import { rc2014RomSizeOf } from "@emu/machines/rc2014/rc2014Profiles";
import type { TrainerSegment } from "@common/trainer/codePlacement";

/*
 * Exporting RC2014 code (`dev/plans/RC2014_PLAN.md` §3.7, D12): Intel HEX, which the Small Computer Monitor loads when it is
 * sent to its prompt, the 64K image of a ROM chip with the program in the bank the user picks, or a CP/M `.COM` file. The placement rules are
 * Run's (`common/rc2014/codePlacement.ts`).
 */

const MODEL_RC2014 = 15;

export type Rc2014ExportFormat = "hex" | "bin" | "com";

/** Whether a build is the RC2014's: `.model RC2014`, or no model on a running RC2014 */
export function isRc2014Build(modelType: number | undefined, machineId: string | undefined): boolean {
  return modelType === MODEL_RC2014 || (modelType === undefined && machineId === MI_RC2014);
}

/** Why an RC2014 build cannot be exported in the format, or undefined */
export function rc2014FormatProblem(format: string | undefined): string | undefined {
  if (!format || format === "hex" || format === "bin" || format === "com") return undefined;
  return t("commands.compile.rc2014Format", { format });
}

export function rc2014ExportFile(
  format: Rc2014ExportFormat,
  build: { segments: TrainerSegment[]; entryAddress?: number },
  options: { bank?: number; modelId?: string } = {}
): { text: string } | { data: Uint8Array } | { error: string } {
  if (format === "com") {
    const com = rc2014ComImage(build.segments, build.entryAddress);
    return "code" in com ? { error: describeRc2014PlacementProblem(com) } : { data: com };
  }
  const placement = placeRc2014Code(build.segments, build.entryAddress, rc2014RomSizeOf(options.modelId));
  if (isRc2014PlacementProblem(placement)) return { error: describeRc2014PlacementProblem(placement) };
  if (format === "bin") {
    if (placement.target !== "rom") return { error: describeRc2014PlacementProblem({ code: "binNeedsRom" }) };
    return { data: rc2014EpromImage(placement, options.bank ?? 0) };
  }
  return {
    text: writeIntelHex(placement.segments.map((s) => ({ address: s.startAddress, data: Array.from(s.emittedCode) })))
  };
}
