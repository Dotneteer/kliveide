/*
 * The Southern Cross's 16-byte history context (`scHistoryContext` in `sc.c`,
 * `dev/plans/SOUTHERN_CROSS_PLAN.md`):
 *   0    the segment latch (84h): bits 0-7 = segments a-g and the decimal point
 *   1    the scan latch (85h): bits 0-5 the digits (bit 0 the rightmost), bit 6 TX, bit 7 the speaker
 *   2    the keypad buffer (86h) as the CPU would read it
 * There is no banking: no address is in a partition.
 */

export type ScHistoryContext = {
  segments: number;
  scan: number;
  keypad: number;
};

export function decodeScContext(context: Uint8Array): ScHistoryContext {
  return { segments: context[0], scan: context[1], keypad: context[2] };
}

export function scPartitionFor(_context: Uint8Array, _address: number): number | undefined {
  return undefined;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function describeScContext(context: Uint8Array): string {
  const c = decodeScContext(context);
  return `84h=${hex2(c.segments)}h 85h=${hex2(c.scan)}h 86h=${hex2(c.keypad)}h`;
}
