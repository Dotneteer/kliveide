import { CPM_DISK_SIZE, CpmFileSystem } from "@common/diskfs/cpmfs";
import { MBC2_PROGRAM_DISK } from "./cardFiles";
import { t } from "@common/i18n/i18n";
import {
  isTrainerPlacementProblem,
  placementHex,
  placeTrainerCode,
  type TrainerPlacement,
  type TrainerSegment
} from "@common/trainer/codePlacement";

/*
 * Where Z80-MBC2 code may go (`dev/plans/Z80_MBC2_PLAN.md` §3.6, D11): anywhere, since the board is all RAM and has no
 * monitor. IOS starts the Z80 at 0000h, so an entry elsewhere needs a `JP` in 0000h-0002h, which IOS writes before the
 * code (RP §8). One set of rules for Run, Debug, Export and the `.hex` import.
 */

/** Where iLoad sits; it refuses records there and above (RP §8) */
export const MBC2_ILOAD_START = 0xfcf0;

const RULES = { regions: [{ start: 0x0000, end: 0xffff, kind: "user" as const }], rom: [] };

export type Mbc2Placement = Pick<TrainerPlacement, "entry" | "segments">;
export type Mbc2PlacementProblem =
  | { code: "empty" }
  | { code: "beyond"; address: number }
  | { code: "jump"; address: number; entry: number }
  | { code: "iload"; address: number }
  | { code: "cpmEntry"; entry: number }
  | { code: "cpmRange"; address: number };

export function placeMbc2Code(
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined
): Mbc2Placement | Mbc2PlacementProblem {
  for (const s of segments) {
    if (s.startAddress + s.emittedCode.length > 0x10000) return { code: "beyond", address: s.startAddress };
  }
  const placed = placeTrainerCode(RULES, segments, entryAddress);
  if (isTrainerPlacementProblem(placed)) return { code: "empty" };
  const first = placed.segments[0];
  if (placed.entry !== 0 && first.startAddress < 3) return { code: "jump", address: first.startAddress, entry: placed.entry };
  return { entry: placed.entry, segments: placed.segments };
}

export function isMbc2PlacementProblem(value: Mbc2Placement | Mbc2PlacementProblem): value is Mbc2PlacementProblem {
  return "code" in value;
}

export function describeMbc2PlacementProblem(problem: Mbc2PlacementProblem): string {
  switch (problem.code) {
    case "empty":
      return t("emu.mbc2.code.empty");
    case "beyond":
      return t("emu.mbc2.code.beyond", { address: placementHex(problem.address) });
    case "jump":
      return t("emu.mbc2.code.jump", { address: placementHex(problem.address), entry: placementHex(problem.entry) });
    case "cpmEntry":
      return t("emu.mbc2.code.cpmEntry", { start: placementHex(MBC2_CPM_START), entry: placementHex(problem.entry) });
    case "cpmRange":
      return t("emu.mbc2.code.cpmRange", {
        address: placementHex(problem.address),
        start: placementHex(MBC2_CPM_START),
        end: placementHex(MBC2_CPM_END - 1)
      });
    case "iload":
      return t("emu.mbc2.code.iload", { address: placementHex(problem.address), limit: placementHex(MBC2_ILOAD_START) });
  }
}

/**
 * The segments of an Intel HEX file for iLoad: nothing at FCF0h or above, and the entry first, since iLoad starts the
 * program at the first address of the stream. An entry inside a segment splits it there.
 */
export function mbc2HexSegments(placement: Mbc2Placement): TrainerSegment[] | Mbc2PlacementProblem {
  const { entry, segments } = placement;
  const high = segments.find((s) => s.startAddress + s.emittedCode.length > MBC2_ILOAD_START);
  if (high) return { code: "iload", address: Math.max(high.startAddress, MBC2_ILOAD_START) };
  const out: TrainerSegment[] = [];
  let first: TrainerSegment | undefined;
  for (const s of segments) {
    const offset = entry - s.startAddress;
    if (offset < 0 || offset >= s.emittedCode.length) {
      out.push(s);
      continue;
    }
    const code = Array.from(s.emittedCode);
    first = { startAddress: entry, emittedCode: code.slice(offset) };
    if (offset > 0) out.push({ startAddress: s.startAddress, emittedCode: code.slice(0, offset) });
  }
  // --- An entry outside the code: a NOP at 0000h, where it already is, or a JP to it
  if (!first) {
    return [{ startAddress: 0, emittedCode: entry === 0 ? [0x00] : [0xc3, entry & 0xff, entry >> 8] }, ...out];
  }
  return [first, ...out];
}

/** The program as AUTOBOOT.BIN, which IOS loads at 0000h and starts there (RP §6.1): a `JP` first for another entry */
export function mbc2AutobootImage({ entry, segments }: Mbc2Placement): Uint8Array {
  const image = new Uint8Array(Math.max(entry !== 0 ? 3 : 0, ...segments.map((s) => s.startAddress + s.emittedCode.length)));
  if (entry !== 0) image.set([0xc3, entry & 0xff, entry >> 8], 0);
  for (const s of segments) image.set(Array.from(s.emittedCode), s.startAddress);
  return image;
}

/** CP/M loads a program at 0100h and starts it there; its own command processor begins at D200h (RP §6.1) */
export const MBC2_CPM_START = 0x0100;
export const MBC2_CPM_END = 0xd200;
/** The program's name on Klive's disk P: */
export const MBC2_CPM_PROGRAM = "KLIVE";

/** The program as a CP/M `.COM` file: the bytes from 0100h on, gaps as zeros */
export function mbc2ComImage(
  segments: readonly TrainerSegment[],
  entryAddress: number | undefined
): Uint8Array | Mbc2PlacementProblem {
  const placed = placeMbc2Code(segments, entryAddress);
  if (isMbc2PlacementProblem(placed)) return placed.code === "jump" ? { code: "cpmRange", address: placed.address } : placed;
  let end = MBC2_CPM_START;
  for (const { startAddress, emittedCode } of placed.segments) {
    const past = startAddress + emittedCode.length;
    if (startAddress < MBC2_CPM_START) return { code: "cpmRange", address: startAddress };
    if (past > MBC2_CPM_END) return { code: "cpmRange", address: Math.max(startAddress, MBC2_CPM_END) };
    end = Math.max(end, past);
  }
  if (placed.entry !== MBC2_CPM_START) return { code: "cpmEntry", entry: placed.entry };
  const image = new Uint8Array(end - MBC2_CPM_START);
  for (const s of placed.segments) image.set(Array.from(s.emittedCode), s.startAddress - MBC2_CPM_START);
  return image;
}

/** A CP/M 2.2 disk that holds the program alone: what Run gives CP/M as P: */
export function mbc2ProgramDisk(com: Uint8Array): Uint8Array {
  const disk = new CpmFileSystem(new Uint8Array(CPM_DISK_SIZE).fill(0xe5), `DS0N${MBC2_PROGRAM_DISK}.DSK`);
  disk.write({ name: `${MBC2_CPM_PROGRAM}.COM`, kind: "code", data: com });
  return disk.image();
}
