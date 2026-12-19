import { t } from "@common/i18n/i18n";
import {
  isTrainerPlacementProblem,
  placementHex,
  placeTrainerCode,
  type TrainerPlacement,
  type TrainerPlacementProblem,
  type TrainerPlacementRules,
  type TrainerSegment
} from "@common/trainer/codePlacement";
import { MC_TEC1_EXP_RAM, MC_TEC1_MON_SELECT, MC_TEC1_MONITOR } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { tec1MonitorFor, type Tec1MonitorId } from "./monitors";

/*
 * Where TEC-1 code may go (`dev/plans/TEC1_PLAN.md` §3.6, D9), keyed by monitor; one set of rules for Run, Inject
 * and Export. The trainers' shared engine applies them (`common/trainer/codePlacement.ts`).
 *
 * - MON-1, 1A, 1B (and the 2732, which runs MON-1B or MON-2): RAM 0800h-0FFFh; the key loop's stack starts at
 *   0FD0h and the variables and display buffer are 0FF1h-0FFBh (RP §10), so 0FD0h-0FFFh is refused; 0FC0h-0FCFh,
 *   just under the stack, is allowed with a warning (Klive's choice: the stack's depth is not documented).
 * - MON-2 and JMON: 0800h-08FFh is the monitor's (variables, stack at 08C0h); code goes from 0900h (RP §10).
 * - SCM 1.8 on the TEC-1F: RAM 2000h-3FFFh with SCM's own layout, as on the Southern Cross (stack area from 3800h,
 *   monitor from 3C00h).
 * - The expansion RAM adds 1000h-17FFh (D6).
 */

export type Tec1PlacementOptions = { monitor: Tec1MonitorId; expansionRam?: boolean };

/** The rules for a monitor and the board's options */
export function tec1PlacementRules({ monitor, expansionRam }: Tec1PlacementOptions): TrainerPlacementRules {
  if (monitor === "scm18") {
    return {
      regions: [
        { start: 0x2000, end: 0x37ff, kind: "user" },
        { start: 0x3800, end: 0x3bff, kind: "stack" },
        { start: 0x3c00, end: 0x3fff, kind: "monitor" }
      ],
      rom: { start: 0x0000, end: 0x1fff }
    };
  }
  const expansion = expansionRam ? [{ start: 0x1000, end: 0x17ff, kind: "user" as const }] : [];
  if (monitor === "mon2" || monitor === "jmon") {
    return {
      regions: [{ start: 0x0800, end: 0x08ff, kind: "monitor" }, { start: 0x0900, end: 0x0fff, kind: "user" }, ...expansion],
      rom: { start: 0x0000, end: 0x07ff }
    };
  }
  return {
    regions: [
      { start: 0x0800, end: 0x0fbf, kind: "user" },
      { start: 0x0fc0, end: 0x0fcf, kind: "stack" },
      { start: 0x0fd0, end: 0x0fff, kind: "monitor" },
      ...expansion
    ],
    rom: { start: 0x0000, end: 0x07ff }
  };
}

export type Tec1Placement = TrainerPlacement;
export type Tec1PlacementProblem = TrainerPlacementProblem;

/** Checks where code goes on a TEC-1 under a monitor */
/**
 * The placement options a machine configuration gives (the IDE's checks before Run, the export): the configured
 * monitor, the 2732's half by the MON SELECT setting, and the expansion RAM. The running machine checks again with
 * the half it booted (`Tec1WasmV2Machine.placeCode`).
 */
export function tec1PlacementOptionsOf(modelId: string | undefined, config: MachineConfigSet | undefined): Tec1PlacementOptions {
  const monitor = tec1MonitorFor(modelId ?? "tec1d", config?.[MC_TEC1_MONITOR] as string | undefined).id;
  const active = monitor === "mon1b2" ? (config?.[MC_TEC1_MON_SELECT] === false ? "mon2" : "mon1b") : monitor;
  return { monitor: active, expansionRam: !!config?.[MC_TEC1_EXP_RAM] && monitor !== "scm18" };
}

export function placeTec1Code(
  options: Tec1PlacementOptions,
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined
): Tec1Placement | Tec1PlacementProblem {
  return placeTrainerCode(tec1PlacementRules(options), segments, entryAddress);
}

export const isTec1PlacementProblem = isTrainerPlacementProblem;

/** The lowest and highest user address under the rules, for the messages */
function userBounds(rules: TrainerPlacementRules): { lowest: number; highest: number } {
  const user = rules.regions.filter((r) => r.kind !== "monitor");
  return { lowest: Math.min(...user.map((r) => r.start)), highest: Math.max(...user.map((r) => r.end)) };
}

/** A placement problem as a sentence in the UI's language (the emulator's output and errors) */
export function describeTec1PlacementProblem(options: Tec1PlacementOptions, problem: Tec1PlacementProblem): string {
  const { lowest, highest } = userBounds(tec1PlacementRules(options));
  switch (problem.code) {
    case "empty":
      return t("emu.tec1.code.empty");
    case "rom":
      return t("emu.tec1.code.rom", { address: placementHex(problem.address), lowest: placementHex(lowest) });
    case "monitor":
      return t("emu.tec1.code.monitor", {
        address: placementHex(problem.address),
        start: placementHex(problem.region.start),
        end: placementHex(problem.region.end)
      });
    case "noMemory":
      return t("emu.tec1.code.noMemory", {
        address: placementHex(problem.address),
        lowest: placementHex(lowest),
        highest: placementHex(highest)
      });
  }
}

/** The warning for code in the monitor's stack area */
export function describeTec1StackAreaUse(placement: Tec1Placement): string {
  const region = placement.stackRegion!;
  return t("emu.tec1.code.stackArea", {
    address: placementHex(placement.stackAreaUse!),
    start: placementHex(region.start),
    end: placementHex(region.end)
  });
}
