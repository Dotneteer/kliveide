import { t } from "@common/i18n/i18n";
import {
  isTrainerPlacementProblem,
  placementHex,
  placeTrainerCode,
  type TrainerPlacement,
  type TrainerPlacementProblem,
  type TrainerPlacementRules,
  type TrainerRegion,
  type TrainerSegment
} from "@common/trainer/codePlacement";
import { tec1PlacementRules } from "@common/tec1/codePlacement";
import {
  MC_TEC1G_MON3_FILE,
  MC_TEC1G_ROM,
  MC_TEC1G_ROM_A14,
  MC_TEC1G_ROM_A15,
  MC_TEC1G_U9
} from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { isTec1MonitorOnTec1g, tec1gActiveMonitor, type Tec1gMonitorId } from "./monitors";

/*
 * Where TEC-1G code may go (`dev/plans/TEC1G_PLAN.md` §3.8, D15), keyed by monitor; one set of rules for Run, Inject
 * and Export, applied by the trainers' shared engine.
 *
 * - MON3 (and DIAGs, which has no Run, for Export): 4000h-7FFFh and 1000h-3FFFh are the user's; 0800h-0FFFh is MON3's
 *   stack (0800-087F), variables (0880-089F), scratch (0900h) and GLCD buffer (0A00-0E19), and 0000h-07FFh its copied
 *   vectors and drive buffers (0100-07FF) (RP §11, M3 86-163): refused. C000h-FFFFh is the ROM window.
 * - The TEC-1 monitors: the TEC-1's rules for the monitor (`common/tec1/codePlacement.ts`), whose ROM is the shadow at
 *   0000h-07FFh, plus 1000h-7FFFh as plain RAM (the TEC-1's expansion socket is the 1G's RAM).
 * - A RAM in U9 adds 8000h-BFFFh (the half EXPAND selects).
 */

export type Tec1gPlacementOptions = { monitor: Tec1gMonitorId; u9Ram?: boolean };

const ROM_WINDOW = { start: 0xc000, end: 0xffff };

export function tec1gPlacementRules({ monitor, u9Ram }: Tec1gPlacementOptions): TrainerPlacementRules {
  const u9: TrainerRegion[] = u9Ram ? [{ start: 0x8000, end: 0xbfff, kind: "user" }] : [];
  if (isTec1MonitorOnTec1g(monitor)) {
    const tec1 = tec1PlacementRules({ monitor: monitor as "mon1" | "mon1a" | "mon1b" | "mon2" });
    return {
      regions: [...tec1.regions, { start: 0x1000, end: 0x7fff, kind: "user" }, ...u9],
      rom: [{ start: 0x0000, end: 0x07ff }, ROM_WINDOW]
    };
  }
  return {
    regions: [
      { start: 0x0000, end: 0x0fff, kind: "monitor" },
      { start: 0x1000, end: 0x7fff, kind: "user" },
      ...u9
    ],
    rom: ROM_WINDOW
  };
}

export type Tec1gPlacement = TrainerPlacement;
export type Tec1gPlacementProblem = TrainerPlacementProblem;

/**
 * The placement options a machine configuration gives (the IDE's checks before Run, the export): the monitor the chip
 * and the switches select, and a RAM in U9. The running machine checks again with the switches it reset with.
 */
export function tec1gPlacementOptionsOf(config: MachineConfigSet | undefined): Tec1gPlacementOptions {
  const monitor = tec1gActiveMonitor({
    rom: config?.[MC_TEC1G_ROM] as string | undefined,
    romA14: !!config?.[MC_TEC1G_ROM_A14],
    romA15: !!config?.[MC_TEC1G_ROM_A15],
    mon3Loaded: !!config?.[MC_TEC1G_MON3_FILE]
  });
  return { monitor, u9Ram: config?.[MC_TEC1G_U9] === "ram" };
}

export function placeTec1gCode(
  options: Tec1gPlacementOptions,
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined
): Tec1gPlacement | Tec1gPlacementProblem {
  return placeTrainerCode(tec1gPlacementRules(options), segments, entryAddress);
}

export const isTec1gPlacementProblem = isTrainerPlacementProblem;

function userBounds(rules: TrainerPlacementRules): { lowest: number; highest: number } {
  const user = rules.regions.filter((r) => r.kind !== "monitor");
  return { lowest: Math.min(...user.map((r) => r.start)), highest: Math.max(...user.map((r) => r.end)) };
}

/** A placement problem as a sentence in the UI's language */
export function describeTec1gPlacementProblem(options: Tec1gPlacementOptions, problem: Tec1gPlacementProblem): string {
  const { lowest, highest } = userBounds(tec1gPlacementRules(options));
  switch (problem.code) {
    case "empty":
      return t("emu.tec1g.code.empty");
    case "rom":
      return t("emu.tec1g.code.rom", { address: placementHex(problem.address), lowest: placementHex(lowest) });
    case "monitor":
      return t("emu.tec1g.code.monitor", {
        address: placementHex(problem.address),
        start: placementHex(problem.region.start),
        end: placementHex(problem.region.end)
      });
    case "noMemory":
      return t("emu.tec1g.code.noMemory", {
        address: placementHex(problem.address),
        lowest: placementHex(lowest),
        highest: placementHex(highest)
      });
  }
}

/** The warning for code in the monitor's stack area */
export function describeTec1gStackAreaUse(placement: Tec1gPlacement): string {
  const region = placement.stackRegion!;
  return t("emu.tec1g.code.stackArea", {
    address: placementHex(placement.stackAreaUse!),
    start: placementHex(region.start),
    end: placementHex(region.end)
  });
}
