import { t } from "@common/i18n/i18n";
import {
  VIC20_RAM_3K,
  VIC20_RAM_BLK1,
  VIC20_RAM_BLK2,
  VIC20_RAM_BLK3,
  VIC20_RAM_BLK5,
  VIC20_RAM_PRESETS
} from "@emu/machines/commodore/vic20/vic20MachineInfo";

import { isBasicProgram, type CbmPlacement, type CbmSegment } from "./basicProgram";
import type { CbmPrgProblem } from "./programFiles";

/*
 * Where injected VIC-20 code goes and how Run starts it (`dev/plans/commodore/VIC20.md` §5, D-9.3), one set of rules for Run,
 * Debug, the CLI, the exports and opening a `.prg`. Run works as on the C64 (`codePlacement.ts`); what differs is the memory:
 *
 * - Code goes only where the machine has RAM: $0000-$03FF, $1000-$1FFF, the colour RAM at $9400-$97FF, and the blocks its RAM
 *   expansion fits. Code elsewhere is refused with the expansion it needs; Run never changes the machine.
 * - BASIC's program starts at $1001, with the 3K expansion at $0401, and with BLK1 fitted at $1201, whatever else is
 *   (VIC20 OQ5). So a program with a BASIC stub runs only on a machine whose BASIC starts at the stub.
 * - BASIC's memory ends at $1E00, where the screen is, or with BLK1 at the end of the blocks that follow one another from it.
 */

/** The three addresses BASIC's program can start at */
export const VIC20_BASIC_STARTS = [0x1001, 0x0401, 0x1201] as const;

/** Where BASIC's program starts (TXTTAB after a boot) with the RAM blocks `ram` (`VIC20_RAM_*`) */
export function vic20BasicStart(ram: number): number {
  if (ram & VIC20_RAM_BLK1) return 0x1201;
  return ram & VIC20_RAM_3K ? 0x0401 : 0x1001;
}

/** The first byte after BASIC's memory (MEMSIZ after a boot) with the RAM blocks `ram` */
export function vic20BasicEnd(ram: number): number {
  if (!(ram & VIC20_RAM_BLK1)) return 0x1e00;
  if (!(ram & VIC20_RAM_BLK2)) return 0x4000;
  return ram & VIC20_RAM_BLK3 ? 0x8000 : 0x6000;
}

/** The I/O chips LOAD would write to: the VIC and the two VIAs. The colour RAM above them takes data like any RAM */
export const VIC20_IO_AREA = { from: 0x9000, to: 0x93ff } as const;

/** The memory map's RAM: its end, and the expansion block it needs (0: every VIC-20 has it) */
const RAM_AREAS = [
  { from: 0x0000, to: 0x03ff, block: 0 },
  { from: 0x0400, to: 0x0fff, block: VIC20_RAM_3K },
  { from: 0x1000, to: 0x1fff, block: 0 },
  { from: 0x2000, to: 0x3fff, block: VIC20_RAM_BLK1 },
  { from: 0x4000, to: 0x5fff, block: VIC20_RAM_BLK2 },
  { from: 0x6000, to: 0x7fff, block: VIC20_RAM_BLK3 },
  { from: 0x9400, to: 0x97ff, block: 0 },
  { from: 0xa000, to: 0xbfff, block: VIC20_RAM_BLK5 }
] as const;

export type Vic20RamPreset = (typeof VIC20_RAM_PRESETS)[number];

/** Why code cannot go into a VIC-20, with its message's parameters */
export type Vic20PlacementProblem =
  | { code: "empty" }
  /** No VIC-20 has RAM at the address */
  | { code: "noRam"; address: number }
  /** The address needs an expansion the machine has not; `preset` fits the whole program */
  | { code: "needsRam"; address: number; preset: Vic20RamPreset }
  /** The BASIC program is not where BASIC starts on this machine; with `preset` it is */
  | { code: "basicStart"; address: number; start: number; preset: Vic20RamPreset }
  /** The BASIC program needs RAM at `address`, and with that RAM BASIC starts somewhere else */
  | { code: "basicTooLong"; start: number; address: number }
  /** A cartridge's ROM lies over the RAM the code needs */
  | { code: "cartridge"; address: number };

type AreaProblem = { code: "noRam" | "needsBlock" | "cartridge"; address: number };

/** The first address of the code the machine has no RAM for */
function missingRam(segments: CbmSegment[], ram: number, cartridge: number): AreaProblem | undefined {
  for (const { startAddress, emittedCode } of segments) {
    const end = startAddress + emittedCode.length;
    for (let at = startAddress; at < end; ) {
      const area = RAM_AREAS.find(({ from, to }) => at >= from && at <= to);
      if (!area) return { code: "noRam", address: at };
      if (area.block & cartridge) return { code: "cartridge", address: at };
      if (area.block && !(area.block & ram)) return { code: "needsBlock", address: at };
      at = area.to + 1;
    }
  }
  return undefined;
}

const withCode = (segments: readonly CbmSegment[]) =>
  segments.filter((s) => s.emittedCode.length > 0).sort((a, b) => a.startAddress - b.startAddress);

/** The BASIC program the code starts with, at one of the addresses BASIC can start at: its address, else undefined */
function basicProgramAt(segments: CbmSegment[]): number | undefined {
  const { startAddress, emittedCode } = segments[0];
  const starts = (VIC20_BASIC_STARTS as readonly number[]).includes(startAddress) && isBasicProgram(emittedCode, startAddress);
  return starts ? startAddress : undefined;
}

/**
 * Checks where code goes on a VIC-20
 * @param ram The RAM blocks fitted (`VIC20_RAM_*`)
 * @param cartridge The blocks a cartridge in the port covers, in the same bits
 * @returns the placement, or the first problem
 */
export function placeVic20Code(
  segments: readonly CbmSegment[],
  entryAddress: number | undefined,
  ram: number,
  cartridge = 0
): CbmPlacement | Vic20PlacementProblem {
  const code = withCode(segments);
  if (!code.length) return { code: "empty" };
  const basic = basicProgramAt(code);
  const start = vic20BasicStart(ram);
  const missing = missingRam(code, ram, cartridge);
  if (missing && missing.code !== "needsBlock") return { code: missing.code, address: missing.address };
  if (missing || (basic !== undefined && basic !== start)) {
    const preset = vic20PresetFor(code);
    if (!preset) {
      // --- Only a BASIC program: other code fits a machine with everything
      const over = missingRam(code, VIC20_RAM_PRESETS.find((p) => vic20BasicStart(p.blocks) === basic)!.blocks, 0);
      return { code: "basicTooLong", start: basic!, address: over!.address };
    }
    return missing
      ? { code: "needsRam", address: missing.address, preset }
      : { code: "basicStart", address: basic!, start, preset };
  }

  const memoryEnd = vic20BasicEnd(ram);
  let basicEnd: number | undefined;
  for (const { startAddress, emittedCode } of code) {
    const end = Math.min(startAddress + emittedCode.length, memoryEnd);
    if (startAddress < memoryEnd && end > start) basicEnd = Math.max(basicEnd ?? 0, end);
  }
  return { entry: entryAddress ?? code[0].startAddress, segments: code, basicProgram: basic !== undefined, basicEnd };
}

/** The smallest RAM expansion the code runs with, its BASIC program where BASIC starts; undefined when none does */
export function vic20PresetFor(segments: readonly CbmSegment[]): Vic20RamPreset | undefined {
  const code = withCode(segments);
  if (!code.length) return undefined;
  const basic = basicProgramAt(code);
  return VIC20_RAM_PRESETS.find(
    ({ blocks }) => !missingRam(code, blocks, 0) && (basic === undefined || basic === vic20BasicStart(blocks))
  );
}

/**
 * Where an export puts the code: on a machine with the smallest expansion that fits it, so a file does not depend on the
 * machine running now
 */
export function placeVic20Export(segments: readonly CbmSegment[], entryAddress: number | undefined) {
  return placeVic20Code(segments, entryAddress, vic20PresetFor(segments)?.blocks ?? 0);
}

/**
 * What opening a program file fits into the machine (D-9.5), unlike Run, which never changes it: a program at $A000 is a
 * cartridge; another keeps the RAM the machine has when it runs with it, else it gets the smallest expansion it runs with
 */
export function vic20FitForProgram(program: CbmSegment, ram: number): { cartridge: true } | { ram: number } | Vic20PlacementProblem {
  if (program.startAddress === 0xa000) return { cartridge: true };
  const placement = placeVic20Code([program], undefined, ram);
  if (!isVic20PlacementProblem(placement)) return { ram };
  const preset = vic20PresetFor([program]);
  return preset ? { ram: preset.blocks } : placement;
}

/** Whether `placeVic20Code` refused the code */
export function isVic20PlacementProblem(value: object): value is Vic20PlacementProblem {
  return "code" in value;
}

const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;

/** An expansion's name as Settings › Machine shows it */
const presetName = (preset: Vic20RamPreset) => t(`settings.option.vic20Ram.${preset.id}`);

/** A placement problem as a sentence in the UI's language */
export function describeVic20PlacementProblem(problem: Vic20PlacementProblem): string {
  switch (problem.code) {
    case "empty":
      return t("emu.vic20.code.empty");
    case "noRam":
      return t("emu.vic20.code.noRam", { address: hex(problem.address) });
    case "needsRam":
      return t("emu.vic20.code.needsRam", { address: hex(problem.address), ram: presetName(problem.preset) });
    case "basicStart":
      return t("emu.vic20.code.basicStart", {
        address: hex(problem.address),
        start: hex(problem.start),
        ram: presetName(problem.preset)
      });
    case "basicTooLong":
      return t("emu.vic20.code.basicTooLong", { start: hex(problem.start), address: hex(problem.address) });
    case "cartridge":
      return t("emu.vic20.code.cartridge", { address: hex(problem.address) });
  }
}

/** Why a build cannot become a PRG, as a sentence in the UI's language */
export function describeVic20PrgProblem(problem: CbmPrgProblem): string {
  return t("emu.vic20.code.ioArea", { from: hex(problem.from), to: hex(problem.to) });
}
