import { MI_SOUTHERN_CROSS } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
import {
  describeScPlacementProblem,
  isScPlacementProblem,
  placeScCode,
  type ScSegment
} from "@common/southernCross/codePlacement";

/*
 * Exporting Southern Cross code (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5): Intel HEX, the format the
 * board's own tools load (an EPROM programmer, the monitor's serial loader). The placement rules are
 * Run's (`common/southernCross/codePlacement.ts`), so what Export writes is what Run executes.
 */

const MODEL_SOUTHERN_CROSS = 11;

/** The format a Southern Cross build exports as by default: Intel HEX, for `.model SouthernCross` or no model on a running Southern Cross */
export function scExportFormatOf(modelType: number | undefined, machineId: string | undefined): "hex" | undefined {
  if (modelType === MODEL_SOUTHERN_CROSS) return "hex";
  if (modelType === undefined && machineId === MI_SOUTHERN_CROSS) return "hex";
  return undefined;
}

/** Why a Southern Cross build cannot be exported in the format, or undefined */
export function scFormatProblem(format: string | undefined): string | undefined {
  if (!format || format === "hex") return undefined;
  return t("commands.compile.scFormat", { format });
}

/** Why a Southern Cross build cannot be exported at all (Run's placement rules), or undefined */
export function scPlacementProblem(build: { segments: ScSegment[]; entryAddress?: number }): string | undefined {
  const placement = placeScCode(build.segments, build.entryAddress);
  return isScPlacementProblem(placement) ? describeScPlacementProblem(placement) : undefined;
}
