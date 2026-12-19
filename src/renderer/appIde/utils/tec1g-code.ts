import { MI_TEC1G } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { t } from "@common/i18n/i18n";
import {
  describeTec1gPlacementProblem,
  isTec1gPlacementProblem,
  placeTec1gCode,
  tec1gPlacementOptionsOf
} from "@common/tec1g/codePlacement";
import type { TrainerSegment } from "@common/trainer/codePlacement";

/*
 * Exporting TEC-1G code (`dev/plans/TEC1G_PLAN.md` §3.8, D13): Intel HEX, what MON3's Intel HEX Load and EPROM
 * programmers take. The placement rules are Run's for the monitor the configuration starts
 * (`common/tec1g/codePlacement.ts`), so what Export writes is what Run executes.
 */

const MODEL_TEC1G = 13;

/** The format a TEC-1G build exports as: Intel HEX, for `.model TEC1G` or no model on a running TEC-1G */
export function tec1gExportFormatOf(modelType: number | undefined, machineId: string | undefined): "hex" | undefined {
  if (modelType === MODEL_TEC1G) return "hex";
  if (modelType === undefined && machineId === MI_TEC1G) return "hex";
  return undefined;
}

/** Why a TEC-1G build cannot be exported in the format, or undefined */
export function tec1gFormatProblem(format: string | undefined): string | undefined {
  if (!format || format === "hex") return undefined;
  return t("commands.compile.tec1gFormat", { format });
}

/**
 * Why a TEC-1G build cannot be exported at all (Run's placement rules for the machine's monitor), or undefined. With
 * no TEC-1G running, MON3's rules (the default chip's) apply.
 */
export function tec1gPlacementProblem(
  build: { segments: TrainerSegment[]; entryAddress?: number },
  machine?: { config?: MachineConfigSet }
): string | undefined {
  const options = tec1gPlacementOptionsOf(machine?.config);
  const placement = placeTec1gCode(options, build.segments, build.entryAddress);
  return isTec1gPlacementProblem(placement) ? describeTec1gPlacementProblem(options, placement) : undefined;
}
