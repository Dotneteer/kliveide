/*
 * The TEC-1's 16-byte history context (`tec1HistoryContext` in `tec1.c`, `dev/plans/TEC1_PLAN.md` §6):
 *   0    the digit latch (port 1): bits 0-5 the digits (bit 0 the rightmost), bit 7 the speaker
 *   1    the segment latch (port 2): the segments and the decimal point
 *   2    port 0 as the CPU would read it: the key code, Shift (bit 5) and /DA where the JMON resistor is (bit 6)
 * There is no banking: no address is in a partition.
 */

export type Tec1HistoryContext = {
  digits: number;
  segments: number;
  keys: number;
};

export function decodeTec1Context(context: Uint8Array): Tec1HistoryContext {
  return { digits: context[0], segments: context[1], keys: context[2] };
}

export function tec1PartitionFor(_context: Uint8Array, _address: number): number | undefined {
  return undefined;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function describeTec1Context(context: Uint8Array): string {
  const c = decodeTec1Context(context);
  return `01h=${hex2(c.digits)}h 02h=${hex2(c.segments)}h 00h=${hex2(c.keys)}h`;
}
