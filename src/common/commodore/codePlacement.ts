import { t } from "@common/i18n/i18n";

import { isBasicProgram, type CbmPlacement, type CbmSegment } from "./basicProgram";

/*
 * Where injected Commodore 64 code goes and how Run starts it (`dev/plans/commodore/IDE_INTEGRATION.md` §4,
 * decision D11). One set of rules for Run, Debug, the CLI and the tests, so what Run executes is what a later
 * PRG export writes. What the VIC-20 does the same way is in `basicProgram.ts`.
 *
 * Run boots to READY, writes the code into RAM (under the ROMs and I/O where it lies there: the RAM is what a
 * LOAD writes too), sets BASIC's pointers as a LOAD would and types one command:
 *
 * - `RUN` when the code starts with a BASIC program at $0801 (the `.basicstart` stub, `10 SYS 2061`,
 *   C64_SYSTEM.md §9.4);
 * - `SYS <entry>` otherwise, the entry being `.ent` (or the build's entry), else the lowest segment.
 *
 * The pointers (C64_SYSTEM.md §9.5, VICE's `mem_set_basic_text`, read for facts): when code lies in BASIC's
 * program space ($0801-$9FFF), the start of variables ($2D), of arrays ($2F), the end of arrays ($31) and the
 * end of the load ($AE) move to the byte after the highest such code, so BASIC's variables and strings (which
 * grow down from $A000 to the end of the arrays) never reach it. Code elsewhere leaves them alone.
 */

/** Where BASIC's program starts (TXTTAB after a boot) */
export const C64_BASIC_START = 0x0801;
/** The first byte after BASIC's program space (MEMSIZ after a boot: BASIC's ROM starts here) */
export const C64_BASIC_END = 0xa000;

/** Why code cannot go into a C64, with its message's parameters */
export type C64PlacementProblem = { code: "empty" } | { code: "processorPort"; address: number };

export type C64Placement = CbmPlacement;

/**
 * Checks where code goes on a C64
 * @returns the placement, or the first problem
 */
export function placeC64Code(
  segments: readonly CbmSegment[],
  entryAddress: number | undefined
): C64Placement | C64PlacementProblem {
  const withCode = [...segments].filter((s) => s.emittedCode.length > 0).sort((a, b) => a.startAddress - b.startAddress);
  if (!withCode.length) return { code: "empty" };
  let basicEnd: number | undefined;
  for (const s of withCode) {
    // --- $0000/$0001 are the 6510's port: a write there changes the memory map, not RAM
    if (s.startAddress < 2) return { code: "processorPort", address: s.startAddress };
    const last = Math.min(s.startAddress + s.emittedCode.length - 1, C64_BASIC_END - 1);
    if (s.startAddress < C64_BASIC_END && last >= C64_BASIC_START) basicEnd = Math.max(basicEnd ?? 0, last + 1);
  }
  const first = withCode[0];
  const basicProgram = first.startAddress === C64_BASIC_START && isBasicProgram(first.emittedCode, C64_BASIC_START);
  return {
    entry: entryAddress ?? first.startAddress,
    segments: withCode,
    basicProgram,
    basicEnd
  };
}

/** Whether `placeC64Code` refused the code */
export function isC64PlacementProblem(value: C64Placement | C64PlacementProblem): value is C64PlacementProblem {
  return "code" in value;
}

/** A placement problem as a sentence in the UI's language (the emulator's output and errors) */
export function describeC64PlacementProblem(problem: C64PlacementProblem): string {
  const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;
  switch (problem.code) {
    case "empty":
      return t("emu.c64.code.empty");
    case "processorPort":
      return t("emu.c64.code.processorPort", { address: hex(problem.address) });
  }
}
