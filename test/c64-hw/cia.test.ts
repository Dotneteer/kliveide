import { describe, expect, it } from "vitest";

import { C64_KEYS, createTestRomSession } from "../harness/c64";

/*
 * The CIAs' skeleton (`dev/plans/commodore/C64.md` §5; C64_SYSTEM.md §3-§4): timers, the interrupt control
 * register, the time-of-day clock and the keyboard matrix on CIA1's ports. Run on Klive's test ROM; the
 * exact start/stop pipeline and the old/new interrupt delays are Phase 5's.
 */

/*
 * Timer A latch 999, timer B latch 9 counting A's underflows, both forced to load and started:
 * LDA #$E7; STA $DC04; LDA #$03; STA $DC05; LDA #$09; STA $DC06; LDA #$00; STA $DC07;
 * LDA #$51; STA $DC0F; LDA #cra; STA $DC0E; JMP *
 */
function timerProgram(cra: number): number[] {
  return [
    0xa9, 0xe7, 0x8d, 0x04, 0xdc, 0xa9, 0x03, 0x8d, 0x05, 0xdc, 0xa9, 0x09, 0x8d, 0x06, 0xdc, 0xa9, 0x00, 0x8d, 0x07,
    0xdc, 0xa9, 0x51, 0x8d, 0x0f, 0xdc, 0xa9, cra, 0x8d, 0x0e, 0xdc, 0x4c, 0x1e, 0xe0
  ];
}

describe("CIA1's timers", () => {
  /*
   * The counter never reads 0: from 1 it shows the latch at once and holds it for the underflow cycle, then
   * counts on (period latch + 1; the VICE testprogs' CIA/timerbasics dumps of a real machine)
   */
  it("count down once a cycle and reload from the latch every latch + 1 cycles", () => {
    const c64 = createTestRomSession(timerProgram(0x11));
    c64.runTo(0xe01e).runCycles(10); // --- past the start delay
    const ta = () => c64.peek(0xdc04) | (c64.peek(0xdc05) << 8);
    const reloads: number[] = [];
    let previous = ta();
    for (let cycle = 1; cycle <= 3500; cycle++) {
      c64.runCycles(1);
      const now = ta();
      expect(now).not.toBe(0);
      if (now > previous) {
        expect([previous, now]).toEqual([1, 999]);
        reloads.push(cycle);
      } else if (now === previous) {
        expect(now).toBe(999); // --- the underflow cycle holds the latch
      } else {
        expect(now).toBe(previous - 1);
      }
      previous = now;
    }
    expect(reloads.length).toBe(3);
    expect(reloads[1] - reloads[0]).toBe(1000);
    expect(reloads[2] - reloads[1]).toBe(1000);
    // --- Timer B counted the three underflows of timer A; both flags are latched in the ICR
    expect(c64.peek(0xdc06)).toBe(6);
    expect(c64.peek(0xdc0d) & 0x03).toBe(0x01);
  });

  it("stops after one underflow in one-shot mode", () => {
    const c64 = createTestRomSession(timerProgram(0x19));
    c64.runTo(0xe01e).runCycles(2500);
    expect(c64.peek(0xdc0e) & 0x01).toBe(0);
    expect(c64.peek(0xdc04) | (c64.peek(0xdc05) << 8)).toBe(999);
    expect(c64.peek(0xdc0d) & 0x01).toBe(1);
  });

  it("asserts /IRQ when an enabled source is flagged, and a read of the ICR releases it", () => {
    // --- Timer A latch 999; LDA #$81; STA $DC0D (enable timer A's interrupt); start it; JMP *
    const program = [
      0xa9, 0xe7, 0x8d, 0x04, 0xdc, 0xa9, 0x03, 0x8d, 0x05, 0xdc, 0xa9, 0x81, 0x8d, 0x0d, 0xdc, 0xa9, 0x11, 0x8d, 0x0e,
      0xdc, 0x4c, 0x14, 0xe0
    ];
    const c64 = createTestRomSession(program);
    c64.runTo(0xe014);
    expect(c64.x.c64GetCpuIrqLine()).toBe(0);
    c64.runCycles(1100);
    expect(c64.x.c64GetCpuIrqLine()).toBe(1);
    expect(c64.peek(0xdc0d)).toBe(0x81);
  });
});

describe("CIA1's time-of-day clock", () => {
  it("counts tenths from the 50 Hz power line", () => {
    // --- LDA #$80; STA $DC0E (TOD at 50 Hz); LDA #0; STA $DC0B; STA $DC0A; STA $DC09; STA $DC08; JMP *
    const c64 = createTestRomSession([
      0xa9, 0x80, 0x8d, 0x0e, 0xdc, 0xa9, 0x00, 0x8d, 0x0b, 0xdc, 0x8d, 0x0a, 0xdc, 0x8d, 0x09, 0xdc, 0x8d, 0x08, 0xdc,
      0x4c, 0x13, 0xe0
    ]);
    c64.runTo(0xe013).runFrames(100); // --- 100 PAL frames: 1.995 s
    const tenths = c64.peek(0xdc09) * 10 + c64.peek(0xdc08);
    expect(tenths).toBeGreaterThanOrEqual(19);
    expect(tenths).toBeLessThanOrEqual(20);
  });
});

describe("The keyboard matrix on CIA1", () => {
  /* LDA #rowsDdr; STA $DC02; LDA #colsDdr; STA $DC03; LDA #out; STA <port>; loop: LDA <in>; STA $02; JMP loop */
  function scan(paDdr: number, pbDdr: number, outRegister: number, out: number, inRegister: number): number[] {
    return [0xa9, paDdr, 0x8d, 0x02, 0xdc, 0xa9, pbDdr, 0x8d, 0x03, 0xdc, 0xa9, out, 0x8d, outRegister, 0xdc, 0xad, inRegister, 0xdc, 0x85, 0x02, 0x4c, 0x0f, 0xe0];
  }

  it("reads a pressed key on port B when its port A line is driven low", () => {
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xfd, 0x01));
    c64.runCycles(200);
    expect(c64.ram[0x02]).toBe(0xff);
    c64.keyDown(C64_KEYS.A).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xfb); // --- A: PA1 x PB2
    c64.keyUp(C64_KEYS.A).keyDown(C64_KEYS.Q).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xff); // --- Q is on PA7, not driven
  });

  it("reads the matrix the other way round: port B driven, port A read", () => {
    const c64 = createTestRomSession(scan(0x00, 0xff, 0x01, 0xfb, 0x00));
    c64.keyDown(C64_KEYS.A).runCycles(200);
    expect(c64.ram[0x02]).toBe(0xfd);
  });
});
