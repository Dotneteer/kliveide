import { t } from "@common/i18n/i18n";

/*
 * Where injected Commodore 64 code goes and how Run starts it (`dev/plans/commodore/IDE_INTEGRATION.md` §4,
 * decision D11). One set of rules for Run, Debug, the CLI and the tests, so what Run executes is what a later
 * PRG export writes.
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
/** The BASIC token of `SYS` (the BASIC V2 keyword table, the Programmer's Reference Guide's appendix) */
export const C64_TOKEN_SYS = 0x9e;
/** The pointers a LOAD leaves: start of variables, of arrays, end of arrays, end of the load */
export const C64_BASIC_POINTERS = { vartab: 0x2d, arytab: 0x2f, strend: 0x31, loadEnd: 0xae } as const;

export type C64Segment = { startAddress: number; emittedCode: ArrayLike<number> };

/** Why code cannot go into a C64, with its message's parameters */
export type C64PlacementProblem = { code: "empty" } | { code: "processorPort"; address: number };

export type C64Placement = {
  /** Where `SYS` starts the code: `.ent`, else the build's entry, else the lowest segment */
  entry: number;
  /** The segments with code, in address order */
  segments: C64Segment[];
  /** The code starts with a BASIC program at $0801: Run types `RUN` */
  basicProgram: boolean;
  /** The byte after the highest code in BASIC's program space; undefined when no code lies there */
  basicEnd?: number;
};

/**
 * Checks where code goes on a C64
 * @returns the placement, or the first problem
 */
export function placeC64Code(
  segments: readonly C64Segment[],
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

/** The command Run types at READY (with the RETURN that enters it) */
export function c64RunCommand(placement: C64Placement): string {
  return placement.basicProgram ? "RUN\r" : `SYS ${placement.entry}\r`;
}

/** The pointer bytes Run writes after the code, as [address, value] pairs; none when no code is in BASIC's space */
export function c64BasicPointerBytes(placement: C64Placement): [number, number][] {
  const end = placement.basicEnd;
  if (end === undefined) return [];
  const bytes: [number, number][] = [];
  for (const address of Object.values(C64_BASIC_POINTERS)) {
    bytes.push([address, end & 0xff], [address + 1, end >> 8]);
  }
  return bytes;
}

/**
 * Whether `code`, loaded at `address`, starts with a BASIC program: lines whose links each point past the
 * line's end-of-line zero, ending with a zero link, all inside the code
 */
export function isBasicProgram(code: ArrayLike<number>, address: number): boolean {
  let at = 0;
  let lines = 0;
  for (;;) {
    if (at + 1 >= code.length) return false;
    const link = code[at] | (code[at + 1] << 8);
    if (link === 0) return lines > 0;
    // --- A line: link, number, at least one byte of text, the zero that ends it
    const next = link - address;
    if (next <= at + 5 || next > code.length) return false;
    let end = at + 4;
    while (end < next && code[end] !== 0) end++;
    if (end !== next - 1) return false;
    at = next;
    lines++;
  }
}

/**
 * The one-line BASIC program `<line> SYS <entry>` for `address` ($0801 normally), with the end-of-program
 * link; when `entry` is omitted, the code starts right after the stub (`10 SYS 2061` at $0801,
 * C64_SYSTEM.md §9.4). The digits' count changes the stub's length, so the entry is found by iteration.
 */
export function c64BasicStub(address: number, entry?: number, line = 10): Uint8Array {
  const build = (target: number): number[] => {
    const digits = [...String(target)].map((c) => c.charCodeAt(0));
    const text = [line & 0xff, line >> 8, C64_TOKEN_SYS, ...digits, 0];
    const link = address + 2 + text.length;
    return [link & 0xff, link >> 8, ...text, 0, 0];
  };
  if (entry !== undefined) return new Uint8Array(build(entry));
  let target = address + build(address).length;
  for (;;) {
    const stub = build(target);
    if (address + stub.length === target) return new Uint8Array(stub);
    target = address + stub.length;
  }
}
