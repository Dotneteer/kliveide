import { t } from "@common/i18n/i18n";

/*
 * Where Southern Cross code may go (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5, D11). One set of rules for
 * Run, Inject and Export, so what Run executes is what Export writes.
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

export type ScSegment = { startAddress: number; emittedCode: ArrayLike<number> };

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
  const withCode = [...segments].filter((s) => s.emittedCode.length > 0).sort((a, b) => a.startAddress - b.startAddress);
  if (!withCode.length) return { code: "empty" };
  let stackAreaUse: number | undefined;
  for (const s of withCode) {
    const last = s.startAddress + s.emittedCode.length - 1;
    if (s.startAddress < SC_CODE_START) return { code: "rom", address: s.startAddress };
    if (last > SC_RAM_END) return { code: "noMemory", address: Math.max(s.startAddress, SC_RAM_END + 1) };
    if (last >= SC_MONITOR_AREA_START) return { code: "monitor", address: Math.max(s.startAddress, SC_MONITOR_AREA_START) };
    if (last >= SC_STACK_AREA_START && stackAreaUse === undefined) stackAreaUse = Math.max(s.startAddress, SC_STACK_AREA_START);
  }
  return { entry: entryAddress ?? withCode[0].startAddress, segments: withCode, stackAreaUse };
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
