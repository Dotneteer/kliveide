import { describe, expect, it } from "vitest";

import { decodeScContext, describeScContext } from "@common/history/contexts/scContext";

import { describeHistoryCore, history } from "./historyCoreSuite";
import { scDriver } from "./drivers";

/*
 * The Southern Cross's execution history (`dev/plans/SOUTHERN_CROSS_PLAN.md`): the shared suite, and the
 * machine's own context - the two display latches and the keypad buffer. The board has no interrupt
 * source.
 */

describeHistoryCore("the Southern Cross", { machineId: "scross", create: () => scDriver(), codeBase: 0x2000, interrupts: false });

describe("execution history on the Southern Cross", () => {
  it("records the latches the program writes in the context", async () => {
    const d = await scDriver();
    // --- LD A,5Bh / OUT (84h),A / LD A,41h / OUT (85h),A / JR $
    d.poke(0x2000, [0x3e, 0x5b, 0xd3, 0x84, 0x3e, 0x41, 0xd3, 0x85, 0x18, 0xfe]);
    d.machine.pc = 0x2000;
    d.machine.setHistoryEnabled(true);
    d.step(6);
    const [last] = history(d).slice(-1);
    expect(decodeScContext(last.context)).toMatchObject({ segments: 0x5b, scan: 0x41 });
    expect(describeScContext(last.context)).toMatch(/^84h=5Bh 85h=41h 86h=[0-9A-F]{2}h$/);
  });
});
