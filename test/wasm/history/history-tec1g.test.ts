import { describe, expect, it } from "vitest";

import { decodeTec1gContext, describeTec1gContext, tec1gPartitionFor } from "@common/history/contexts/tec1gContext";

import { describeHistoryCore, history } from "./historyCoreSuite";
import { tec1gDriver } from "./drivers";

/*
 * The TEC-1G's execution history (`dev/plans/TEC1G_PLAN.md` §6): the shared suite, and the machine's own context -
 * the display latches, port 00h, the system latch, port 03h and the LCD's address counter. Without a card the board
 * has no maskable interrupt source (keys raise NMI through JP1).
 */

describeHistoryCore("the TEC-1G", { machineId: "tec1g", create: () => tec1gDriver(), codeBase: 0x0900, interrupts: false });

describe("execution history on the TEC-1G", () => {
  it("records the latches, the system latch and the LCD's address counter in the context", async () => {
    const d = await tec1gDriver();
    // --- LD A,0EBh / OUT (2),A / LD A,01h / OUT (1),A / LD A,07h / OUT (0FFh),A / LD A,0C4h / OUT (4),A / JR $
    d.poke(0x0900, [0x3e, 0xeb, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0x3e, 0x07, 0xd3, 0xff, 0x3e, 0xc4, 0xd3, 0x04, 0x18, 0xfe]);
    d.machine.pc = 0x0900;
    d.machine.setHistoryEnabled(true);
    d.step(10);
    const [last] = history(d).slice(-1);
    expect(decodeTec1gContext(last.context)).toMatchObject({ digits: 0x01, segments: 0xeb, systemLatch: 0x07, lcdAddress: 0x44, u9: 0 });
    expect(describeTec1gContext(last.context)).toMatch(/^01h=01h 02h=EBh FFh=07h 03h=[0-9A-F]{2}h LCD=44h$/);
    // --- The shadow is off (/SHADOW, bit 0, set), so 0000h is RAM bank 0; U9 is empty, so 8000h has no partition
    expect(tec1gPartitionFor(last.context, 0x8000)).toBeUndefined();
    expect(tec1gPartitionFor(last.context, 0x0100)).toBe(0);
  });
});
