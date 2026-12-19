/*
 * Where code may go on a trainer board (`dev/plans/TEC1_PLAN.md` §3.6, §4): the rules as data, one engine. Run,
 * Inject and Export share a board's rules, so what Run executes is what Export writes. Each board keeps its own
 * rules table and its own messages (`common/southernCross/codePlacement.ts`, `common/tec1/codePlacement.ts`).
 *
 * A board's rules are regions of its address space, in any order:
 * - `user`: free for the program;
 * - `stack`: allowed, with a warning (the monitor's stack grows into it);
 * - `monitor`: refused (the monitor's variables, display buffer or stack top);
 * and the ROM's range. Every byte outside a region is ROM (refused as such) or no memory.
 */

export type TrainerSegment = { startAddress: number; emittedCode: ArrayLike<number> };

export type TrainerRegion = { start: number; end: number; kind: "user" | "stack" | "monitor" };

export type TrainerAddressRange = { start: number; end: number };

export type TrainerPlacementRules = {
  readonly regions: readonly TrainerRegion[];
  /**
   * The ROM's addresses (code there is refused as "in ROM"): one range, or several (the TEC-1G's ROM window at
   * C000h and, under an old monitor, its shadow at 0000h)
   */
  readonly rom: TrainerAddressRange | readonly TrainerAddressRange[];
};

/** Why code cannot go into the board: the code's first refused address, and the region it hit (if any) */
export type TrainerPlacementProblem =
  | { code: "empty" }
  | { code: "rom"; address: number }
  | { code: "monitor"; address: number; region: TrainerRegion }
  | { code: "noMemory"; address: number };

export type TrainerPlacement = {
  /** Where the code starts: `.ent`, else the build's entry, else the lowest segment */
  entry: number;
  /** The segments with code, in address order */
  segments: TrainerSegment[];
  /** The lowest address in a stack region the code uses, and that region, if it uses one */
  stackAreaUse?: number;
  stackRegion?: TrainerRegion;
};

/** The ROM's ranges as a list */
export function romRangesOf(rules: TrainerPlacementRules): readonly TrainerAddressRange[] {
  return Array.isArray(rules.rom) ? (rules.rom as readonly TrainerAddressRange[]) : [rules.rom as TrainerAddressRange];
}

/** The region an address is in, if any */
function regionOf(rules: TrainerPlacementRules, address: number): TrainerRegion | undefined {
  return rules.regions.find((r) => address >= r.start && address <= r.end);
}

/**
 * Checks where code goes on a board
 * @returns the placement, or the first problem
 */
export function placeTrainerCode(
  rules: TrainerPlacementRules,
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined
): TrainerPlacement | TrainerPlacementProblem {
  const withCode = [...segments].filter((s) => s.emittedCode.length > 0).sort((a, b) => a.startAddress - b.startAddress);
  if (!withCode.length) return { code: "empty" };
  let stackAreaUse: number | undefined;
  let stackRegion: TrainerRegion | undefined;
  for (const s of withCode) {
    // --- Walk the segment region by region, noting the first byte of each kind of problem; a segment's
    // --- problems rank ROM, then no memory, then the monitor's area
    let rom: number | undefined;
    let noMemory: number | undefined;
    let monitor: { address: number; region: TrainerRegion } | undefined;
    let address = s.startAddress;
    const last = s.startAddress + s.emittedCode.length - 1;
    while (address <= last) {
      const region = regionOf(rules, address);
      if (!region) {
        const romRange = romRangesOf(rules).find((r) => address >= r.start && address <= r.end);
        if (romRange) rom ??= address;
        else noMemory ??= address;
        // --- On to the next region's start, or past the ROM
        const next = rules.regions.filter((r) => r.start > address).reduce((m, r) => Math.min(m, r.start), Infinity);
        address = romRange ? Math.min(romRange.end + 1, next) : next;
        continue;
      }
      if (region.kind === "monitor") monitor ??= { address, region };
      if (region.kind === "stack" && stackAreaUse === undefined) {
        stackAreaUse = address;
        stackRegion = region;
      }
      address = region.end + 1;
    }
    if (rom !== undefined) return { code: "rom", address: rom };
    if (noMemory !== undefined) return { code: "noMemory", address: noMemory };
    if (monitor) return { code: "monitor", ...monitor };
  }
  return { entry: entryAddress ?? withCode[0].startAddress, segments: withCode, stackAreaUse, stackRegion };
}

/** Whether `placeTrainerCode` refused the code */
export function isTrainerPlacementProblem(
  value: TrainerPlacement | TrainerPlacementProblem
): value is TrainerPlacementProblem {
  return "code" in value;
}

/** An address as the placement messages show it */
export const placementHex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;
