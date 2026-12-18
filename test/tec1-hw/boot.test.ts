import { describe, expect, it } from "vitest";

import { createTec1Session } from "../harness/tec1";

/*
 * Each MON-1 family monitor boots to its key loop and shows 0800 and the byte there (TE10 p58: "after reset
 * MON-1 shows 0800"; RAM is zero at power-on, so the byte is 00). `dev/plans/TEC1_PLAN.md` §8, boot.
 */

describe("TEC-1 boot", () => {
  for (const [model, monitor] of [
    ["tec1", "mon1"],
    ["tec1", "mon1a"],
    ["tec1b", "mon1b"],
    ["tec1d", "mon1b2"]
  ] as const) {
    it(`${monitor} on the ${model} reaches GETKEY and shows 0800 00`, async () => {
      const s = await createTec1Session({ model, monitor });
      s.bootToPrompt();
      expect(s.machine.pc).toBe(0x0131);
      s.runFrames(20);
      expect(s.displayText()).toBe("0800 00");
    });
  }

  it("scans the display: the digit latch selects each of the six digits in turn", async () => {
    const s = (await createTec1Session({ model: "tec1", monitor: "mon1" })).bootToPrompt();
    const seen = new Set<number>();
    for (let i = 0; i < 4000 && seen.size < 6; i++) {
      s.step();
      const digits = s.digitLatch & 0x3f;
      if (digits && (digits & (digits - 1)) === 0) seen.add(digits);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([0x01, 0x02, 0x04, 0x08, 0x10, 0x20]);
  });
});
