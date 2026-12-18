import { MI_TEC1 } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { t } from "@common/i18n/i18n";
import {
  describeTec1PlacementProblem,
  isTec1PlacementProblem,
  placeTec1Code,
  tec1PlacementOptionsOf
} from "@common/tec1/codePlacement";
import type { TrainerSegment } from "@common/trainer/codePlacement";

/*
 * Exporting TEC-1 code (`dev/plans/TEC1_PLAN.md` §3.6, D9): Intel HEX, what EPROM programmers and the community's
 * loaders take. The placement rules are Run's for the configured monitor (`common/tec1/codePlacement.ts`), so what
 * Export writes is what Run executes.
 */

const MODEL_TEC1 = 12;

/** The format a TEC-1 build exports as: Intel HEX, for `.model TEC1` or no model on a running TEC-1 */
export function tec1ExportFormatOf(modelType: number | undefined, machineId: string | undefined): "hex" | undefined {
  if (modelType === MODEL_TEC1) return "hex";
  if (modelType === undefined && machineId === MI_TEC1) return "hex";
  return undefined;
}

/** Why a TEC-1 build cannot be exported in the format, or undefined */
export function tec1FormatProblem(format: string | undefined): string | undefined {
  if (!format || format === "hex") return undefined;
  return t("commands.compile.tec1Format", { format });
}

/**
 * Why a TEC-1 build cannot be exported at all (Run's placement rules for the machine's configured monitor), or
 * undefined. With no TEC-1 running, MON-1B's rules (the TEC-1D's default) apply.
 */
export function tec1PlacementProblem(
  build: { segments: TrainerSegment[]; entryAddress?: number },
  machine?: { modelId?: string; config?: MachineConfigSet }
): string | undefined {
  const options = tec1PlacementOptionsOf(machine?.modelId, machine?.config);
  const placement = placeTec1Code(options, build.segments, build.entryAddress);
  return isTec1PlacementProblem(placement) ? describeTec1PlacementProblem(options, placement) : undefined;
}
