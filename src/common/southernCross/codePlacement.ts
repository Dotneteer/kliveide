import { t } from "@common/i18n/i18n";
import {
  isTrainerPlacementProblem,
  placeTrainerCode,
  type TrainerPlacementRules,
  type TrainerSegment
} from "@common/trainer/codePlacement";

/*
 * Where Southern Cross code may go (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5, D11). One set of rules for
 * Run, Inject and Export, so what Run executes is what Export writes; the trainers' shared engine applies them.
 *
 * The stock board has 8K of RAM at 2000h-3FFFh (research pack §4); the monitor owns its top:
 * - 2000h-37FFh: the user's;
 * - 3800h-3BFFh: below the monitor's stack (SP starts at 3C00h and grows down): allowed, with a warning;
 * - 3C00h-3FFFh: the monitor's display buffer and variables (DISBUF 3F31h, ADRESS 3F3Bh): refused;
 * - 0000h-1FFFh is the ROM and 4000h-FFFFh has no memory: refused.
 */

export const SC_CODE_START = 0x2000;
export const SC_STACK_AREA_START = 0x3800;
export const SC_MONITOR_AREA_START = 0x3c00;
export const SC_RAM_END = 0x3fff;

export type ScSegment = TrainerSegment;

/** The Southern Cross's rules for the trainers' shared placement engine (`common/trainer/codePlacement.ts`) */
export const SC_PLACEMENT_RULES: TrainerPlacementRules = {
  regions: [
    { start: SC_CODE_START, end: SC_STACK_AREA_START - 1, kind: "user" },
    { start: SC_STACK_AREA_START, end: SC_MONITOR_AREA_START - 1, kind: "stack" },
    { start: SC_MONITOR_AREA_START, end: SC_RAM_END, kind: "monitor" }
  ],
  rom: { start: 0x0000, end: SC_CODE_START - 1 }
};

/** Why code cannot go into a Southern Cross, with its message's parameters */
export type ScPlacementProblem =
  | { code: "empty" }
  | { code: "rom"; address: number }
  | { code: "monitor"; address: number }
  | { code: "noMemory"; address: number };

export type ScPlacement = {
  /** Where the code starts: `.ent`, else the build's entry, else the lowest segment */
  entry: number;
  /** The segments with code, in address order */
  segments: ScSegment[];
  /** The lowest address in the monitor's stack area the code uses, if it uses it */
  stackAreaUse?: number;
};

/**
 * Checks where code goes on a Southern Cross
 * @returns the placement, or the first problem
 */
export function placeScCode(segments: readonly ScSegment[], entryAddress: number | undefined): ScPlacement | ScPlacementProblem {
  const placed = placeTrainerCode(SC_PLACEMENT_RULES, segments, entryAddress);
  if (isTrainerPlacementProblem(placed)) {
    return placed.code === "empty" ? placed : { code: placed.code, address: placed.address };
  }
  return { entry: placed.entry, segments: placed.segments, stackAreaUse: placed.stackAreaUse };
}

/** Whether `placeScCode` refused the code */
export function isScPlacementProblem(value: ScPlacement | ScPlacementProblem): value is ScPlacementProblem {
  return "code" in value;
}

const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;

/** A placement problem as a sentence in the UI's language (the emulator's output and errors) */
export function describeScPlacementProblem(problem: ScPlacementProblem): string {
  switch (problem.code) {
    case "empty":
      return t("emu.scross.code.empty");
    case "rom":
      return t("emu.scross.code.rom", { address: hex(problem.address), lowest: hex(SC_CODE_START) });
    case "monitor":
      return t("emu.scross.code.monitor", { address: hex(problem.address), highest: hex(SC_MONITOR_AREA_START - 1) });
    case "noMemory":
      return t("emu.scross.code.noMemory", { address: hex(problem.address), highest: hex(SC_RAM_END) });
  }
}

/** The warning for code in the monitor's stack area */
export function describeScStackAreaUse(address: number): string {
  return t("emu.scross.code.stackArea", {
    address: hex(address),
    lowest: hex(SC_STACK_AREA_START),
    top: hex(SC_MONITOR_AREA_START)
  });
}
