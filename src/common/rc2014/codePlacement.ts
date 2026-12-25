import { CPM_PROGRAM_START, cpmComImage, type CpmPlacementProblem } from "@common/cpm/comProgram";
import { t } from "@common/i18n/i18n";
import {
  isTrainerPlacementProblem,
  placementHex,
  placeTrainerCode,
  type TrainerPlacement,
  type TrainerPlacementRules,
  type TrainerSegment
} from "@common/trainer/codePlacement";

/*
 * Where RC2014 code may go (`dev/plans/RC2014_PLAN.md` §3.7, D11). Code below 8000h is a ROM: it starts at 0000h, where the
 * CPU does, and Run plugs it into the socket. Any other code goes into RAM and is started by the Small Computer Monitor,
 * whose own data begins at FC00h (RP §11). One set of rules for Run, Debug, Inject, Export and the `.hex` import.
 */

/** The ROM window at 0000h: 8K, and on some kits up to 16K or 32K (`rc2014Profiles.ts`) */
export const RC2014_ROM_WINDOW = 0x2000;
export const RC2014_RAM_START = 0x8000;
/** The monitor's data */
export const RC2014_MONITOR_START = 0xfc00;

const RAM_RULES: TrainerPlacementRules = {
  regions: [
    { start: RC2014_RAM_START, end: RC2014_MONITOR_START - 1, kind: "user" },
    { start: RC2014_MONITOR_START, end: 0xffff, kind: "monitor" }
  ],
  rom: []
};
const romRules = (size: number): TrainerPlacementRules => ({ regions: [{ start: 0, end: size - 1, kind: "user" }], rom: [] });

export type Rc2014Placement = Pick<TrainerPlacement, "entry" | "segments"> & {
  /** Through the monitor, in RAM; or as the ROM chip */
  target: "ram" | "rom";
};
export type Rc2014PlacementProblem =
  | CpmPlacementProblem
  | { code: "injectRom" | "binNeedsRom" }
  | { code: "mixed" | "monitor" | "noMemory" | "romStart"; address: number }
  | { code: "romEnd"; size: number }
  | { code: "romEntry"; entry: number };

/** @param romSize The largest ROM window the kit's jumpers allow */
export function placeRc2014Code(
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined,
  romSize = RC2014_ROM_WINDOW
): Rc2014Placement | Rc2014PlacementProblem {
  const withCode = segments.filter((s) => s.emittedCode.length > 0);
  if (!withCode.length) return { code: "empty" };
  const low = withCode.filter((s) => s.startAddress < RC2014_RAM_START);
  const high = withCode.filter((s) => s.startAddress >= RC2014_RAM_START);
  if (low.length && high.length) return { code: "mixed", address: Math.min(...high.map((s) => s.startAddress)) };
  const target = low.length ? "rom" : "ram";
  const placed = placeTrainerCode(target === "rom" ? romRules(romSize) : RAM_RULES, withCode, entryAddress);
  if (isTrainerPlacementProblem(placed)) {
    if (placed.code === "monitor") return { code: "monitor", address: placed.address };
    // --- A ROM that goes on past its window, against code that is nowhere near one
    if (low.some((s) => s.startAddress < romSize)) return { code: "romEnd", size: romSize };
    return { code: "noMemory", address: "address" in placed ? placed.address : 0xffff };
  }
  if (target === "rom") {
    const first = placed.segments[0].startAddress;
    if (first !== 0) return { code: "romStart", address: first };
    // --- Without an entry of its own the program starts where the CPU does
    if (entryAddress !== undefined && entryAddress !== 0) return { code: "romEntry", entry: entryAddress };
    return { target, entry: 0, segments: placed.segments };
  }
  return { target, entry: placed.entry, segments: placed.segments };
}

export function isRc2014PlacementProblem(
  value: Rc2014Placement | Rc2014PlacementProblem
): value is Rc2014PlacementProblem {
  return "code" in value;
}

export function describeRc2014PlacementProblem(problem: Rc2014PlacementProblem): string {
  switch (problem.code) {
    case "empty":
      return t("emu.rc2014.code.empty");
    case "injectRom":
      return t("emu.rc2014.code.injectRom");
    case "binNeedsRom":
      return t("emu.rc2014.code.binNeedsRom");
    case "mixed":
      return t("emu.rc2014.code.mixed", { address: placementHex(problem.address) });
    case "monitor":
      return t("emu.rc2014.code.monitor", {
        address: placementHex(problem.address),
        start: placementHex(RC2014_MONITOR_START)
      });
    case "noMemory":
      return t("emu.rc2014.code.noMemory", { address: placementHex(problem.address) });
    case "romStart":
      return t("emu.rc2014.code.romStart", { address: placementHex(problem.address) });
    case "romEnd":
      return t("emu.rc2014.code.romEnd", { size: problem.size / 1024, end: placementHex(problem.size - 1) });
    case "cpmEntry":
      return t("emu.rc2014.code.cpmEntry", { start: placementHex(CPM_PROGRAM_START), entry: placementHex(problem.entry) });
    case "cpmRange":
      return t("emu.rc2014.code.cpmRange", {
        address: placementHex(problem.address),
        start: placementHex(CPM_PROGRAM_START),
        end: placementHex(RC2014_CPM_END - 1)
      });
    case "romEntry":
      return t("emu.rc2014.code.romEntry", { entry: placementHex(problem.entry) });
  }
}

/** The first address of CP/M's command processor (RP §9) */
export const RC2014_CPM_END = 0xd000;

/** The program as a CP/M `.COM` file: what Run gives CP/M, and an export */
export function rc2014ComImage(segments: readonly TrainerSegment[], entryAddress: number | undefined): Uint8Array | Rc2014PlacementProblem {
  return cpmComImage(segments, entryAddress, RC2014_CPM_END);
}

/** Why a program for RAM cannot be run: the kit's ROM holds no monitor, or the kit cannot run it */
export function rc2014RunRefusal(kit: { runsMonitor: boolean }): string {
  return t(kit.runsMonitor ? "emu.rc2014.run.needsMonitor" : "emu.rc2014.run.romOnly");
}

/** The program as a ROM chip of 8K, 16K or 32K; what it does not use reads FFh, as in an erased EPROM */
export function rc2014RomImage(placement: Rc2014Placement): Uint8Array {
  const last = placement.segments[placement.segments.length - 1];
  let size = RC2014_ROM_WINDOW;
  while (size < last.startAddress + last.emittedCode.length) size *= 2;
  const image = new Uint8Array(size).fill(0xff);
  for (const { startAddress, emittedCode } of placement.segments) image.set(Array.from(emittedCode), startAddress);
  return image;
}

/** The kits' ROM chip, a 27C512: eight banks */
export const RC2014_CHIP_BANKS = 8;

/**
 * A file for an EPROM programmer: the whole 64K chip, with the program in the bank the jumpers will choose. A program of 16K
 * or 32K starts at a multiple of its size, below the bank
 */
export function rc2014EpromImage(placement: Rc2014Placement, bank: number): Uint8Array {
  const chip = new Uint8Array(RC2014_CHIP_BANKS * RC2014_ROM_WINDOW).fill(0xff);
  const image = rc2014RomImage(placement);
  chip.set(image, (bank * RC2014_ROM_WINDOW) & ~(image.length - 1));
  return chip;
}
