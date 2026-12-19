/*
 * The TEC-1G's 16-byte history context (`tec1gHistoryContext` in `tec1g.c`, `dev/plans/TEC1G_PLAN.md` §5.4):
 *   0    the digit latch (port 01h): bits 0-5 the digits, bit 6 serial TX and the disco LEDs, bit 7 the speaker
 *   1    the segment latch (port 02h)
 *   2    port 00h as the CPU would read it: the key code, Fn (bit 5)
 *   3    the system latch (port FFh): /SHADOW, PROTECT, EXPAND, FF-D3..D6, CAPS
 *   4    port 03h as the CPU would read it: CONFIG K P E, EXPAND, CART, G.INPUT, /KDA, RX
 *   5    the LCD's address counter
 * The memory map is fixed but for the shadow and U9's half, which breakpoints do not bank: no address is in a
 * partition.
 */

export type Tec1gHistoryContext = {
  digits: number;
  segments: number;
  keys: number;
  systemLatch: number;
  systemInput: number;
  lcdAddress: number;
};

export function decodeTec1gContext(context: Uint8Array): Tec1gHistoryContext {
  return {
    digits: context[0],
    segments: context[1],
    keys: context[2],
    systemLatch: context[3],
    systemInput: context[4],
    lcdAddress: context[5]
  };
}

export function tec1gPartitionFor(_context: Uint8Array, _address: number): number | undefined {
  return undefined;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function describeTec1gContext(context: Uint8Array): string {
  const c = decodeTec1gContext(context);
  return `01h=${hex2(c.digits)}h 02h=${hex2(c.segments)}h FFh=${hex2(c.systemLatch)}h 03h=${hex2(c.systemInput)}h LCD=${hex2(c.lcdAddress)}h`;
}
