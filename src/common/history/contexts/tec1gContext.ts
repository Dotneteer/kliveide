/*
 * The TEC-1G's 16-byte history context (`tec1gHistoryContext` in `tec1g.c`, `dev/plans/TEC1G_PLAN.md` §5.4):
 *   0    the digit latch (port 01h): bits 0-5 the digits, bit 6 serial TX and the disco LEDs, bit 7 the speaker
 *   1    the segment latch (port 02h)
 *   2    port 00h as the CPU would read it: the key code, Fn (bit 5)
 *   3    the system latch (port FFh): /SHADOW, PROTECT, EXPAND, FF-D3..D6, CAPS
 *   4    port 03h as the CPU would read it: CONFIG K P E, EXPAND, CART, G.INPUT, /KDA, RX
 *   5    the LCD's address counter
 *   6    what socket U9 holds: 0 nothing, 1 RAM, 2 ROM
 *   7    the ROM chip's 16K quarter the CPU sees (SW3/SW4 at the last RESET, folded by the chip's size)
 * An address's partition (`tec1gPartitions.ts`) follows: the ROM quarter at C000h-FFFFh and under the shadow, the RAM
 * banks, and U9's half by EXPAND when U9 holds a chip.
 */

export type Tec1gHistoryContext = {
  digits: number;
  segments: number;
  keys: number;
  systemLatch: number;
  systemInput: number;
  lcdAddress: number;
  u9: number;
  romQuarter: number;
};

export function decodeTec1gContext(context: Uint8Array): Tec1gHistoryContext {
  return {
    digits: context[0],
    segments: context[1],
    keys: context[2],
    systemLatch: context[3],
    systemInput: context[4],
    lcdAddress: context[5],
    u9: context[6],
    romQuarter: context[7]
  };
}

export function tec1gPartitionFor(context: Uint8Array, address: number): number | undefined {
  const a = address & 0xffff;
  const latch = context[3];
  const rom = -1 - (context[7] & 0x03);
  if (a < 0x0800 && !(latch & 0x01)) return rom;
  if (a < 0x8000) return a >> 14;
  if (a < 0xc000) return context[6] === 0 ? undefined : latch & 0x04 ? 3 : 2;
  return rom;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function describeTec1gContext(context: Uint8Array): string {
  const c = decodeTec1gContext(context);
  return `01h=${hex2(c.digits)}h 02h=${hex2(c.segments)}h FFh=${hex2(c.systemLatch)}h 03h=${hex2(c.systemInput)}h LCD=${hex2(c.lcdAddress)}h`;
}
