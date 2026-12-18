import { describe, expect, it } from "vitest";

import { createScSession } from "../harness/southernCross";
import { SC_MON_ADRESS } from "@emu/machines/southernCross/scMachineInfo";

/*
 * The monitor's boot (`dev/plans/SOUTHERN_CROSS_PLAN.md` §8, milestone a; SCM 1.8, RP §10): it checks the
 * RAM at DALLAS (3F60h, writes 55h and waits for it back), sets the current address to 2000h, beeps, and
 * then scans the display from DISBUF forever, showing the address and its byte.
 */

describe("Southern Cross boot", () => {
  it("passes the RAM check at 3F60h", async () => {
    const s = await createScSession();
    s.runFrames(2);
    expect(s.peek(0x3f60)).toBe(0x55);
  });

  it("shows address 2000h and its byte, the data digits marked by their points", async () => {
    const s = await createScSession();
    s.runFrames(30);
    expect(s.peek(SC_MON_ADRESS) | (s.peek(SC_MON_ADRESS + 1) << 8)).toBe(0x2000);
    expect(s.displayText()).toBe("200000");
    // --- The decimal point (bit 7) marks the two data digits: the monitor is in data mode
    expect(s.displayBuffer().map((pattern) => pattern >> 7)).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it("shows the byte at 2000h", async () => {
    const s = await createScSession();
    s.poke(0x2000, 0xa7);
    s.runFrames(30);
    expect(s.displayText()).toBe("2000A7");
  });

  it("keeps scanning the digits: both latches are written every frame", async () => {
    const s = await createScSession();
    s.runFrames(40);
    const frames = s.wasm.scGetFrames();
    expect(frames - s.wasm.scGetLastSegmentWriteFrame()).toBeLessThanOrEqual(1);
    expect(frames - s.wasm.scGetLastScanWriteFrame()).toBeLessThanOrEqual(1);
    // --- One digit at a time: never two of bits 0-5 of the scan latch at once
    for (let i = 0; i < 200; i++) {
      s.step(1);
      const digits = s.scanLatch & 0x3f;
      expect(digits & (digits - 1)).toBe(0);
    }
  });
});
