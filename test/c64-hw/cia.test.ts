import { describe, expect, it } from "vitest";

import { C64_KEYS, createTestRomSession } from "../harness/c64";
import { program, stores } from "../harness/commodore/testRom";

/*
 * The CIAs' skeleton (`dev/plans/commodore/C64.md` §5; C64_SYSTEM.md §3-§4): timers, the interrupt control
 * register, the time-of-day clock and the keyboard matrix on CIA1's ports. Run on Klive's test ROM; the
 * cycle timing is the one fitted to VICE's CIA/ testprogs (the core README).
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

  /*
   * Timer A latch 9, timer B latch 2 counting A's underflows in one-shot mode (CRB $59). Each underflow of A
   * is a single step for B, which counts it in the cycle after A's underflow cycle (the one holding A's latch);
   * B's own underflow from 0 reloads its latch and, one-shot, stops it in the same cycle (the VICE
   * testprogs' CIA-AcountsB dumps of both CIA models)
   */
  it("counts timer A's underflows a cycle late in timer B, showing the latch a cycle early at 0", () => {
    const c64 = createTestRomSession([
      0xa9, 0x09, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, 0x02, 0x8d, 0x06, 0xdc, 0xa9, 0x00, 0x8d, 0x07,
      0xdc, 0xa9, 0x59, 0x8d, 0x0f, 0xdc, 0xa9, 0x11, 0x8d, 0x0e, 0xdc, 0x4c, 0x1e, 0xe0
    ]);
    c64.runTo(0xe01e);
    const trace: string[] = [];
    for (let cycle = 0; cycle < 35; cycle++) {
      trace.push(`${c64.peek(0xdc04)}/${c64.peek(0xdc06)}/${c64.peek(0xdc0f) & 1}`);
      c64.runCycles(1);
    }
    // --- (timer A / timer B / timer B running) from cycle 10: A shows its latch in 11-12, 21-22, 31-32
    expect(trace.slice(10)).toEqual([
      "1/2/1", "9/2/1", "9/2/1", "8/1/1", "7/1/1", "6/1/1", "5/1/1", "4/1/1", "3/1/1", "2/1/1",
      "1/1/1", "9/1/1", "9/1/1", "8/0/1", "7/0/1", "6/0/1", "5/0/1", "4/0/1", "3/0/1", "2/0/1",
      "1/0/1", "9/0/1", "9/2/0", "8/2/0", "7/2/0"
    ]);
  });

  /*
   * Timer A's output on PB6 (CRA bit 1), DDRB all input: the toggle (bit 2) starts high and flips at each
   * underflow, the pulse is high for one cycle there (ciavarious/cia10-13, pb6pb7). PB6 per cycle from the
   * JMP after the start, at latches 9 and 1.
   */
  it("puts timer A's toggle or pulse on PB6", () => {
    const pb6 = (latch: number, cra: number) => {
      const c64 = createTestRomSession([
        0xa9, 0x00, 0x8d, 0x03, 0xdc, 0xa9, latch, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, cra, 0x8d,
        0x0e, 0xdc, 0x4c, 0x14, 0xe0
      ]);
      c64.runTo(0xe014);
      let levels = "";
      for (let cycle = 0; cycle < 30; cycle++) {
        levels += c64.peek(0xdc01) & 0x40 ? "1" : "0";
        c64.runCycles(1);
      }
      return levels;
    };
    expect(pb6(9, 0x17)).toBe("111111111110000000000111111111");
    expect(pb6(9, 0x13)).toBe("000000000001000000000100000000");
    expect(pb6(1, 0x17)).toBe("111001100110011001100110011001");
    expect(pb6(1, 0x13)).toBe("000101010101010101010101010101");
  });

  /*
   * The old 6526's timer B bug: an ICR read in the cycle timer B's flag rises loses the flag. Timer B latch 9
   * started (force load), then LDA $DC0D three times, 7 cycles apart: the second read meets the flag's cycle.
   * The 6526A shows the flag in the third read (ciavarious/cia3, cia3a against cia3new).
   */
  it("loses timer B's flag to an ICR read in its cycle on the old 6526 only", () => {
    const reads = (model: number) => {
      const c64 = createTestRomSession([
        0xa9, 0x09, 0x8d, 0x06, 0xdc, 0xa9, 0x00, 0x8d, 0x07, 0xdc, 0xa9, 0x11, 0x8d, 0x0f, 0xdc, 0xad, 0x0d, 0xdc,
        0x85, 0x02, 0xad, 0x0d, 0xdc, 0x85, 0x03, 0xad, 0x0d, 0xdc, 0x85, 0x04, 0x4c, 0x1e, 0xe0
      ]);
      c64.x.c64SetCiaModel(model);
      c64.runTo(0xe01e);
      return [c64.peek(0x02), c64.peek(0x03), c64.peek(0x04)];
    };
    expect(reads(0)).toEqual([0, 0, 0]);
    expect(reads(1)).toEqual([0, 0, 2]);
  });

  /*
   * Timer A force-loaded with 0 while stopped, then latch 4 written and the timer started (CRA $01, or $11 with
   * a force load): from 0 it reloads and underflows in its first count (CIA/reload0). Timer A per cycle from
   * the JMP after the start.
   */
  it("underflows at once when started at 0", () => {
    const trace = (cra: number) => {
      const c64 = createTestRomSession([
        0xa9, 0x00, 0x8d, 0x04, 0xdc, 0x8d, 0x05, 0xdc, 0xa9, 0x10, 0x8d, 0x0e, 0xdc, 0xa9, 0x04, 0x8d, 0x04, 0xdc,
        0xa9, cra, 0x8d, 0x0e, 0xdc, 0x4c, 0x17, 0xe0
      ]);
      c64.runTo(0xe017);
      const values: number[] = [];
      for (let cycle = 0; cycle < 12; cycle++) {
        values.push(c64.peek(0xdc04));
        c64.runCycles(1);
      }
      return values;
    };
    expect(trace(0x01)).toEqual([0, 4, 4, 3, 2, 1, 4, 4, 3, 2, 1, 4]);
    expect(trace(0x11)).toEqual([0, 4, 4, 3, 2, 1, 4, 4, 3, 2, 1, 4]);
  });

  /*
   * The old 6526's ICR reads around a timer's flag (CIA/cia-timer's dumps): bit 7 also shows an /IRQ asserting
   * in the read's own cycle, and a read in the cycle after the flag cancels the coming /IRQ. Timer A's
   * interrupt enabled (CPU I flag set), latch L started, then LDA $DC0D three times, 7 cycles apart.
   */
  it("shows and cancels a timer's coming /IRQ in ICR reads on the old 6526", () => {
    const reads = (latch: number) => {
      const c64 = createTestRomSession([
        0x78, 0xa9, 0x81, 0x8d, 0x0d, 0xdc, 0xa9, latch, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, 0x11,
        0x8d, 0x0e, 0xdc, 0xad, 0x0d, 0xdc, 0x85, 0x02, 0xad, 0x0d, 0xdc, 0x85, 0x03, 0xad, 0x0d, 0xdc, 0x85, 0x04,
        0x4c, 0x24, 0xe0
      ]);
      c64.x.c64SetCiaModel(0);
      c64.runTo(0xe024);
      return [c64.peek(0x02), c64.peek(0x03), c64.peek(0x04)];
    };
    expect(reads(6)).toEqual([0x00, 0x81, 0x81]);
    expect(reads(7)).toEqual([0x00, 0x81, 0x01]); // --- the second read meets the /IRQ asserting
    expect(reads(8)).toEqual([0x00, 0x01, 0x00]); // --- the second read cancels the coming /IRQ
    expect(reads(14)).toEqual([0x00, 0x00, 0x81]);
    expect(reads(15)).toEqual([0x00, 0x00, 0x01]);
  });

  /*
   * cia-icr-test2's sequence: timer A latch L started one-shot ($19), its interrupt enabled ($81) and at once
   * disabled again ($7F), then LDA $DC0D. An /IRQ already on its way when the mask is cleared still asserts and
   * stays until the read (bit 7, latches 8-9); only a read that cleared the flags turns it into a pulse.
   */
  it("keeps a coming /IRQ asserted when the mask is cleared meanwhile", () => {
    const read = (latch: number) => {
      const c64 = createTestRomSession([
        0x78, 0xa9, latch, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, 0x19, 0x8d, 0x0e, 0xdc, 0xa9, 0x81,
        0x8d, 0x0d, 0xdc, 0xa9, 0x7f, 0x8d, 0x0d, 0xdc, 0xad, 0x0d, 0xdc, 0x85, 0x02, 0x4c, 0x1f, 0xe0
      ]);
      c64.x.c64SetCiaModel(0);
      c64.runTo(0xe01f);
      return c64.peek(0x02);
    };
    expect([7, 8, 9, 10].map(read)).toEqual([0x81, 0x81, 0x81, 0x01]);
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

/*
 * The run/stop pipeline (the CIA/timerbasics dumps, bascan's; core README): a start counts from the second
 * cycle after its write (the third when it also force-loads), a stop lets two more counts through, and a
 * force load into a running timer pauses it for three cycles. Each program writes CRA twice, 26 cycles apart
 * (10 NOPs, LDA #, STA).
 */
describe("CIA1's run/stop pipeline", () => {
  const NOPS = Array(10).fill(0xea);
  const counter = (c64: ReturnType<typeof createTestRomSession>) => c64.peek(0xdc04) | (c64.peek(0xdc05) << 8);
  const run = (...code: number[]) => {
    const c64 = createTestRomSession(program(...stores([0xdc0e, 0x00], [0xdc04, 0xe7], [0xdc05, 0x03]), ...code));
    c64.runCycles(300);
    return counter(c64);
  };

  it("counts from the second cycle after a start and twice more after a stop", () => {
    // --- Start (the counter loaded by the latch's high byte) ... stop: 26 counts, as many cycles as lie
    // --- between the writes
    expect(run(0xa9, 0x01, 0x8d, 0x0e, 0xdc, ...NOPS, 0xa9, 0x00, 0x8d, 0x0e, 0xdc)).toBe(999 - 26);
  });

  it("counts from the third cycle after a start that also force-loads (bascan, ciavarious/cia2)", () => {
    expect(run(0xa9, 0x11, 0x8d, 0x0e, 0xdc, ...NOPS, 0xa9, 0x00, 0x8d, 0x0e, 0xdc)).toBe(999 - 25);
  });

  it("pauses a running timer for three cycles when it is force-loaded", () => {
    // --- Start, then a force load into the running timer, then 26 cycles later a stop: 25 counts
    expect(run(0xa9, 0x01, 0x8d, 0x0e, 0xdc, 0xa9, 0x11, 0x8d, 0x0e, 0xdc, ...NOPS, 0xa9, 0x00, 0x8d, 0x0e, 0xdc)).toBe(
      999 - 25
    );
  });

  it("lets a force load win over the counts a stop lets through", () => {
    expect(run(0xa9, 0x01, 0x8d, 0x0e, 0xdc, ...NOPS, 0xa9, 0x10, 0x8d, 0x0e, 0xdc)).toBe(999);
  });
});

/*
 * The serial shift register in output mode (the cia-sdr-icr references of real machines; core README): the
 * first timer A underflow after the SDR write loads the byte, and the SDR flag rises 3 cycles after the
 * 15th underflow counted from that one. At latch 0 timer A underflows every cycle, too fast for the CNT edges:
 * the byte is never sent (cia-sdr-icr's latch-0 references; VICE's model suppresses such edges).
 */
describe("CIA1's shift register", () => {
  const send = (latch: number) => {
    const code = program(...stores([0xdc0e, 0x00], [0xdc04, latch], [0xdc05, 0x00], [0xdc0e, 0x51], [0xdc0c, 0x55]));
    const c64 = createTestRomSession(code);
    const end = 0xe000 + code.length - 3; // --- the JMP * after the SDR write
    while (c64.pc !== end) c64.runCycles(1);
    return c64;
  };

  for (const latch of [7, 19]) {
    it(`raises the SDR flag 3 cycles after the 15th underflow (latch ${latch})`, () => {
      const c64 = send(latch);
      // --- An underflow is the cycle that holds the latch a second time (the counter never reads 0); the
      // --- force load shows the latch through the start delay, so count once the counter has moved
      let previous = c64.peek(0xdc04);
      let moved = false;
      let underflows = 0;
      let cycle = 0;
      let fifteenth = -1;
      let flag = -1;
      while ((flag < 0 || fifteenth < 0) && cycle < 2000) {
        c64.runCycles(1);
        cycle++;
        const now = c64.peek(0xdc04);
        if (now < latch) moved = true;
        if (moved && now === latch && previous === latch && ++underflows === 15) fifteenth = cycle;
        if (flag < 0 && c64.x.c64Peek(0xdc0d) & 0x08) flag = cycle;
        previous = now;
      }
      expect(fifteenth).toBeGreaterThan(0);
      expect(flag - fifteenth).toBe(3);
    });
  }

  it("sends nothing at latch 0", () => {
    const c64 = send(0);
    c64.runCycles(2000);
    expect(c64.x.c64Peek(0xdc0d) & 0x08).toBe(0);
  });
});

/*
 * The interrupt delay (C64 §3.3), as VICE's CIA/irqdelay tells the chips apart: timer A latch 4 is started
 * by STA $DC0E, then LDA $DC0D; LDA $D020; INC $02. The 6526A's IRQ is taken before the INC, the old 6526's
 * one cycle later, after it (a timer's flag in its reload cycle, /IRQ one cycle on for the 6526A, two for the 6526).
 */
describe("CIA1's interrupt delay", () => {
  const HANDLER = 0xe100;
  const code = program(
    0xad, 0x0d, 0xdc, // --- LDA $DC0D: no stale flags
    ...stores([0xdc0d, 0x81], [0xdc04, 4], [0xdc05, 0], [0x0002, 0]),
    0x58, // --- CLI
    0xa9, 0x91, 0x8d, 0x0e, 0xdc, // --- start, force load
    0xad, 0x0d, 0xdc, 0xad, 0x20, 0xd0, 0xe6, 0x02
  );
  for (const [model, name, incs] of [[0, "the old 6526 takes it after the INC", 1], [1, "the 6526A takes it before the INC", 0]] as const) {
    it(name, () => {
      const c64 = createTestRomSession(code, { irq: HANDLER, extra: [{ address: HANDLER, bytes: [0x4c, 0x00, 0xe1] }] });
      c64.x.c64SetCiaModel(model);
      c64.runCycles(200);
      expect(c64.pc >= HANDLER && c64.pc < HANDLER + 4).toBe(true); // --- in the handler's JMP *
      expect(c64.ram[2]).toBe(incs);
    });
  }
});

describe("CIA1's time-of-day clock", () => {
  // --- TOD at 50 Hz, then the time (hours first, tenths last); 5 power-line ticks a tenth
  const setTime = (hours: number, minutes: number, seconds: number, tenths: number) =>
    createTestRomSession(
      program(...stores([0xdc0e, 0x80], [0xdc0b, hours], [0xdc0a, minutes], [0xdc09, seconds], [0xdc08, tenths]))
    );
  const tenth = () => Math.ceil((985_249 / 50) * 5);

  it("does not run after a reset until tenths is written (CIA/tod's powerup)", () => {
    const c64 = createTestRomSession(program());
    c64.runCycles(3 * tenth());
    expect([c64.x.c64Peek(0xdc0b), c64.x.c64Peek(0xdc0a), c64.x.c64Peek(0xdc09), c64.x.c64Peek(0xdc08)]).toEqual([1, 0, 0, 0]);
  });

  it("counts an invalid tenths digit on to 15, then wraps without a carry (fix-tsec)", () => {
    const c64 = setTime(0x01, 0x00, 0x01, 0x0e);
    c64.runCycles(200);
    const seen: number[] = [];
    for (let i = 0; i < 3 * tenth() && seen.length < 2; i++) {
      const before = c64.x.c64Peek(0xdc08);
      c64.runCycles(1);
      if (c64.x.c64Peek(0xdc08) !== before) seen.push((c64.x.c64Peek(0xdc09) << 8) | c64.x.c64Peek(0xdc08));
    }
    expect(seen.map(v => v.toString(16))).toEqual(["10f", "100"]);
  });

  it("flips AM/PM when 12 is written to the hours", () => {
    const c64 = setTime(0x12, 0x00, 0x00, 0x00);
    c64.runCycles(200);
    expect(c64.x.c64Peek(0xdc0b)).toBe(0x92);
  });

  it("raises the alarm when a write makes the time equal to it (the power-up alarm is 0:00:00.0)", () => {
    const c64 = setTime(0x00, 0x00, 0x00, 0x00);
    c64.runCycles(200);
    expect(c64.x.c64Peek(0xdc0d) & 0x04).toBe(0x04);
  });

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

  it("ghosts the fourth corner of a rectangle of three pressed keys", () => {
    // --- PA1 low: W (PA1 x PB1), S (PA1 x PB5), E (PA1 x PB6) are A's neighbours; R (PA2 x PB1), F (PA2 x PB5)
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xfd, 0x01));
    c64.keyDown(C64_KEYS.W, C64_KEYS.R, C64_KEYS.F).runCycles(50);
    // --- W reads; R joins PB1 to PA2, F joins PA2 to PB5: S's position reads as pressed too
    expect(c64.ram[0x02]).toBe(0xdd);
    c64.keyUp(C64_KEYS.R).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xfd); // --- two keys: no ghost
  });

  it("spreads the low through a chain of keys", () => {
    // --- PA1 -W- PB1 -R- PA2 -T- PB6: T's row reads low with only PA1 driven low
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xfd, 0x01));
    c64.keyDown(C64_KEYS.W, C64_KEYS.R, C64_KEYS.T).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xbd);
  });

  it("lets a key pull a line the CIA drives high low (port A read back)", () => {
    // --- PA all outputs, PA1 low; PB inputs. W (PA1 x PB1) and R (PA2 x PB1): PA2, driven high, reads low
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xfd, 0x00));
    c64.keyDown(C64_KEYS.W, C64_KEYS.R).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xf9);
  });
});
