import {
  isTrainerPlacementProblem,
  placeTrainerCode,
  type TrainerPlacementRules,
  type TrainerSegment
} from "@common/trainer/codePlacement";

/*
 * A CP/M 2.2 program from a build: the `.COM` file that Run puts on Klive's own drive and that Export writes. CP/M loads it at
 * 0100h and starts it there; where its command processor begins is the machine's.
 */

export const CPM_PROGRAM_START = 0x0100;
/** The program's name on the drive Run gives CP/M */
export const CPM_PROGRAM_NAME = "KLIVE";

/** Such a prompt, alone up to the cursor, is CP/M waiting for a command */
export const CPM_PROMPT = /^[A-P]\d*>$/;

const RULES: TrainerPlacementRules = { regions: [{ start: 0x0000, end: 0xffff, kind: "user" }], rom: [] };

export type CpmPlacementProblem =
  | { code: "empty" }
  | { code: "cpmEntry"; entry: number }
  | { code: "cpmRange"; address: number };

/**
 * The bytes from 0100h on, gaps as zeros
 * @param end The first address the program cannot use
 */
export function cpmComImage(
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined,
  end: number
): Uint8Array | CpmPlacementProblem {
  const withCode = segments.filter((s) => s.emittedCode.length > 0);
  if (!withCode.length) return { code: "empty" };
  let last = CPM_PROGRAM_START;
  for (const { startAddress, emittedCode } of [...withCode].sort((a, b) => a.startAddress - b.startAddress)) {
    if (startAddress < CPM_PROGRAM_START) return { code: "cpmRange", address: startAddress };
    if (startAddress + emittedCode.length > end) return { code: "cpmRange", address: Math.max(startAddress, end) };
    last = Math.max(last, startAddress + emittedCode.length);
  }
  const placed = placeTrainerCode(RULES, withCode, entryAddress);
  if (isTrainerPlacementProblem(placed)) return { code: "empty" };
  if (placed.entry !== CPM_PROGRAM_START) return { code: "cpmEntry", entry: placed.entry };
  const image = new Uint8Array(last - CPM_PROGRAM_START);
  for (const s of placed.segments) image.set(Array.from(s.emittedCode), s.startAddress - CPM_PROGRAM_START);
  return image;
}
