import { describe, expect, it } from "vitest";

import { decodeTec1Context, describeTec1Context } from "@common/history/contexts/tec1Context";

import { describeHistoryCore, history } from "./historyCoreSuite";
import { tec1Driver } from "./drivers";

/*
 * The TEC-1's execution history (`dev/plans/TEC1_PLAN.md` §6): the shared suite, and the machine's own context -
 * the two display latches and port 0. The board has no maskable interrupt source (INT is pulled up; keys raise NMI).
 */

describeHistoryCore("the TEC-1", { machineId: "tec1", create: () => tec1Driver(), codeBase: 0x0900, interrupts: false });

describe("execution history on the TEC-1", () => {
  it("records the latches the program writes in the context", async () => {
    const d = await tec1Driver();
    // --- LD A,0EBh / OUT (2),A / LD A,01h / OUT (1),A / JR $
    d.poke(0x0900, [0x3e, 0xeb, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0x18, 0xfe]);
    d.machine.pc = 0x0900;
    d.machine.setHistoryEnabled(true);
    d.step(6);
    const [last] = history(d).slice(-1);
    expect(decodeTec1Context(last.context)).toMatchObject({ digits: 0x01, segments: 0xeb });
    expect(describeTec1Context(last.context)).toMatch(/^01h=01h 02h=EBh 00h=[0-9A-F]{2}h$/);
  });
});
