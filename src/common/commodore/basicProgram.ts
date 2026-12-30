/*
 * What Run shares between the Commodore machines with BASIC V2, whose zero page is the same: the BASIC stub
 * `10 SYS <entry>`, the command that starts the code, and the pointers a LOAD leaves. Where code can go is each machine's own:
 * `codePlacement.ts` (C64), `vic20CodePlacement.ts` (VIC-20).
 */

/** The BASIC token of `SYS` (the BASIC V2 keyword table, the Programmer's Reference Guide's appendix) */
export const CBM_TOKEN_SYS = 0x9e;
/** The pointers a LOAD leaves: start of variables, of arrays, end of arrays, end of the load */
export const CBM_BASIC_POINTERS = { vartab: 0x2d, arytab: 0x2f, strend: 0x31, loadEnd: 0xae } as const;

export type CbmSegment = { startAddress: number; emittedCode: ArrayLike<number> };

export type CbmPlacement = {
  /** Where `SYS` starts the code: `.ent`, else the build's entry, else the lowest segment */
  entry: number;
  /** The segments with code, in address order */
  segments: CbmSegment[];
  /** The code starts with a BASIC program where BASIC's program starts: Run types `RUN` */
  basicProgram: boolean;
  /** The byte after the highest code in BASIC's program space; undefined when no code lies there */
  basicEnd?: number;
};

/** The command Run types at READY (with the RETURN that enters it) */
export function cbmRunCommand(placement: CbmPlacement): string {
  return placement.basicProgram ? "RUN\r" : `SYS ${placement.entry}\r`;
}

/** The pointer bytes Run writes after the code, as [address, value] pairs; none when no code is in BASIC's space */
export function cbmBasicPointerBytes(placement: CbmPlacement): [number, number][] {
  const end = placement.basicEnd;
  if (end === undefined) return [];
  const bytes: [number, number][] = [];
  for (const address of Object.values(CBM_BASIC_POINTERS)) {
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
 * The one-line BASIC program `<line> SYS <entry>` for `address` (where BASIC starts), with the end-of-program
 * link; when `entry` is omitted, the code starts right after the stub (`10 SYS 2061` at $0801,
 * C64_SYSTEM.md §9.4). The digits' count changes the stub's length, so the entry is found by iteration.
 */
export function cbmBasicStub(address: number, entry?: number, line = 10): Uint8Array {
  const build = (target: number): number[] => {
    const digits = [...String(target)].map((c) => c.charCodeAt(0));
    const text = [line & 0xff, line >> 8, CBM_TOKEN_SYS, ...digits, 0];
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
