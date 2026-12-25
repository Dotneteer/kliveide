import { rc2014PartitionOf, type Rc2014MemoryView } from "@emu/machines/rc2014/rc2014Partitions";
import { RC2014_MEMORY, rc2014HasPageRegister } from "@emu/machines/rc2014/rc2014Profiles";

/*
 * The RC2014's 16-byte history context (`rc2014HistoryContext` in `rc2014.c`):
 *   0    the 8K bank of the ROM chip at 0000h
 *   1    the memory module's number (bits 0-3), the ROM window's 8K pages (bits 4-6), PAGE (bit 7), on the Zed: paging is on
 *   2    bit 0: RTS is high, bit 1: port B's RTS is high, bit 5: the serial chip is a 16C550, bit 6: the SIO,
 *        bit 7: /INT is low
 *   3    the Digital I/O module's LEDs
 *   4-6  the 68B50's control and status registers and the last character it received; or the SIO's port A: RR0, RR1 and the
 *        character it has to read
 *   4-8  with a 16C550: its IIR, LSR and the character it has to read, and the second one's IIR and LSR
 *   12-15 the Zed's page numbers, a window each
 *   10   the Compact Flash card's status, 11 its error register; both 0 without a card
 *   7-9  the SIO's port B: RR0 and RR1, and the interrupt causes under service
 */

function viewOf(context: Uint8Array): Rc2014MemoryView {
  return {
    romBank: context[0],
    memory: context[1] & 0x0f,
    romPages: (context[1] >> 4) & 7,
    page: (context[1] & 0x80) !== 0,
    windows: Array.from(context.subarray(12, 16))
  };
}

export function rc2014PartitionFor(context: Uint8Array, address: number): number | undefined {
  return rc2014PartitionOf(address & 0xffff, viewOf(context));
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function describeRc2014Context(context: Uint8Array): string {
  const { memory, romBank, page, windows } = viewOf(context);
  const zed = memory === RC2014_MEMORY.zed;
  const paging = rc2014HasPageRegister(memory) ? ` PAGE=${page ? 1 : 0}` : "";
  const lines =
    (context[2] & 1 ? " RTS=1" : "") + (context[2] & 2 ? " RTSB=1" : "") + (context[2] & 0x80 ? " INT" : "");
  const uart = `UART A=${hex2(context[4])}h/${hex2(context[5])}h RX=${hex2(context[6])}h B=${hex2(context[7])}h/${hex2(context[8])}h`;
  const chip = context[2] & 0x20
    ? uart
    : context[2] & 0x40
      ? `SIO A=${hex2(context[4])}h/${hex2(context[5])}h RX=${hex2(context[6])}h B=${hex2(context[7])}h/${hex2(context[8])}h`
      : `ACIA CR=${hex2(context[4])}h SR=${hex2(context[5])}h RX=${hex2(context[6])}h`;
  const card = context[10] ? ` CF=${hex2(context[10])}h${context[10] & 1 ? `/${hex2(context[11])}h` : ""}` : "";
  // --- Off, all four windows show ROM page 0
  const map = zed ? `PAGES=${page ? windows!.map((w) => `${hex2(w)}h`).join(",") : "off"}` : `ROM=${romBank}${paging}`;
  return `${map} ${chip}${lines}${card} OUT=${hex2(context[3])}h`;
}
