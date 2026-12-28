import { describe, expect, it } from "vitest";

import { createRc2014Session, ECHO } from "../harness/rc2014";

/** Time on the RC2014: one crystal for the CPU and the serial line (RP §3), no wait states */

describe("RC2014: timing", () => {
  it("has a 20 ms frame of 147,456 T-states", async () => {
    const s = await createRc2014Session({ rom: [0x18, 0xfe] });
    expect([s.machine.baseClockFrequency, s.machine.tactsInFrame]).toEqual([7_372_800, 147_456]);
    const from = s.tacts;
    s.runFrames(50);
    expect(Math.abs(s.tacts - from - 7_372_800)).toBeLessThan(24);
  });

  it("runs memory and ports without wait states", async () => {
    // --- nop; ld a,n; ld hl,nn; ld (hl),a; inc (hl); out (80h),a; in a,(81h); jp nn
    const s = await createRc2014Session({ rom: [0, 0x3e, 1, 0x21, 0, 0x90, 0x77, 0x34, 0xd3, 0x80, 0xdb, 0x81, 0xc3, 0, 0] });
    const steps = Array.from({ length: 8 }, () => {
      const from = s.tacts;
      s.step();
      return s.tacts - from;
    });
    expect(steps).toEqual([4, 7, 10, 7, 11, 11, 11, 10]);
  });

  // --- Divider and word format: the bits of a character with its start, parity and stop bits
  it.each([
    [0x16, 640, 115_200],
    [0x12, 704, 115_200],
    [0x02, 704, 115_200],
    [0x0a, 640, 115_200],
    [0x1a, 704, 115_200],
    [0x15, 160, 460_800]
  ])("sends and receives a character with control %i in %i T-states", async (control, tacts, baud) => {
    const s = await createRc2014Session();
    s.out(0x80, 3).out(0x80, control);
    expect(s.machine.getSerialBaud()).toBe(baud);
    // --- Received: RDRF rises that long after the terminal sent
    s.sendNow("U");
    const start = s.tacts;
    s.idle(12);
    while (!(s.rc2014.AciaGetStatus() & 1)) s.step();
    expect(s.tacts - start).toBeGreaterThanOrEqual(tacts - 11);
    expect(s.tacts - start).toBeLessThan(tacts + 24);
    // --- Sent: 100 characters, the register refilled whenever it is free
    s.clearText();
    const ends: number[] = [];
    let count = 0;
    while (ends.length < 100) {
      if (s.rc2014.AciaGetStatus() & 2) s.out(0x81, 0x55);
      s.idle(12);
      const now = s.text().length;
      if (now !== count) ends.push(s.tacts);
      count = now;
    }
    expect(Math.abs((ends[99] - ends[0]) / 99 - tacts)).toBeLessThan(1);
  });

  it("keeps the line's time to the machine's at another speed of the CPU", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">").runFrames(2);
    s.machine.targetClockMultiplier = 4;
    s.runFrames(2).clearText();
    expect(s.machine.getSerialBaud()).toBe(115_200);
    const text = "The line keeps its speed. ".repeat(20);
    const from = s.frames;
    s.send(text).waitForText(text);
    // --- 520 characters of 10 bits at 115,200 baud take 45 ms
    expect([3, 4, 5]).toContain(s.frames - from);
  });
});
