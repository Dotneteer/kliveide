import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildViaBareWasm } = require("../../dev/scripts/build-via-bare-wasm.cjs");

/*
 * The VIA 6522 (`src/emu/machines/commodore/common/wasm/via6522.c`; DRIVE_1541.md §3, step 6b), on its bare test core:
 * each statement here is one of the data sheet's facts as the research pack records them (dev/research/commodore/
 * DRIVE_1541.md §2). A "cycle" is an optional register access, then `tick(1)`. The VICE drive testprogs (step 6g)
 * settle the constants the plan calls quirks.
 */

let x: any;
const tick = (n = 1) => x.viaBareTick(n);
const write = (reg: number, value: number) => x.viaBareWrite(reg, value);
const read = (reg: number) => x.viaBareRead(reg);

beforeEach(() => {
  x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(buildViaBareWasm().output)), {}).exports;
  x.viaBarePowerOn();
});

describe("The VIA's registers", () => {
  it("reads port B as ORB on outputs and the pins on inputs, port A as the pins", () => {
    write(0x2, 0xf0); // DDRB: high nibble out
    write(0x0, 0xa5);
    x.viaBareSetPortB(0x3c);
    expect(read(0x0)).toBe((0xa0 & 0xf0) | (0x3c & 0x0f));
    write(0x3, 0xff); // DDRA: all out
    write(0x1, 0xff);
    x.viaBareSetPortA(0x0f); // something outside pulls the high nibble low
    expect(read(0x1)).toBe(0x0f); // port A reads the pins
    expect(read(0xf)).toBe(0x0f);
  });

  it("sets IER bits with bit 7 set, clears them with it clear, and reads them with bit 7 set", () => {
    write(0xe, 0x80 | 0x42);
    expect(read(0xe)).toBe(0x80 | 0x42);
    write(0xe, 0x02);
    expect(read(0xe)).toBe(0x80 | 0x40);
  });

  it("clears IFR bits written as 1, and shows bit 7 while an enabled flag is set", () => {
    write(0x4, 0x00);
    write(0x5, 0x00); // T1 with latch $0000: a flag in two cycles
    tick(3);
    expect(x.viaBareIfr() & 0x40).toBe(0x40);
    expect(x.viaBareIfr() & 0x80).toBe(0); // not enabled
    write(0xe, 0xc0);
    expect(x.viaBareIfr() & 0x80).toBe(0x80);
    write(0xd, 0x40);
    expect(x.viaBareIfr()).toBe(0);
  });

  it("leaves the timers' latches alone at reset", () => {
    write(0x6, 0x34);
    write(0x7, 0x12);
    x.viaBareReset();
    expect(read(0x6)).toBe(0x34);
    expect(read(0x7)).toBe(0x12);
    expect(read(0xb)).toBe(0); // ACR cleared
  });
});

describe("The VIA's timer 1", () => {
  it("raises its one-shot flag N + 2 cycles after T1C-H is written (the data sheet's N + 1.5), once", () => {
    const n = 20;
    write(0x4, n);
    write(0x5, 0); // cycle 0: load and start
    tick(1);
    for (let c = 1; c < n + 2; c++) {
      expect(x.viaBareIfr() & 0x40).toBe(0); // a read in cycle c sees no flag yet
      tick(1);
    }
    expect(x.viaBareIfr() & 0x40).toBe(0x40); // cycle N + 2
    read(0x4); // reading T1C-L clears it
    tick(3 * (n + 2));
    expect(x.viaBareIfr() & 0x40).toBe(0); // one-shot: no second flag until T1C-H is written again
  });

  it("repeats every N + 2 cycles when free-running", () => {
    const n = 15;
    write(0xb, 0x40);
    write(0x4, n);
    write(0x5, 0);
    tick(1);
    const flags: number[] = [];
    for (let c = 1; c < 200 && flags.length < 4; c++) {
      if (x.viaBareIfr() & 0x40) {
        flags.push(c);
        read(0x4);
      }
      tick(1);
    }
    expect(flags[0]).toBe(n + 2);
    expect(flags.slice(1).map((c, i) => c - flags[i])).toEqual([n + 2, n + 2, n + 2]);
  });

  it("raises the IRQ output one cycle after an enabled flag", () => {
    write(0xe, 0xc0);
    write(0x4, 4);
    write(0x5, 0);
    tick(1);
    let flagAt = -1, irqAt = -1;
    for (let c = 1; c < 20; c++) {
      if (flagAt < 0 && x.viaBareIfr() & 0x40) flagAt = c;
      if (irqAt < 0 && x.viaBareIrq()) irqAt = c;
      tick(1);
    }
    expect(irqAt - flagAt).toBe(1);
  });

  it("drives PB7 low through a one-shot and toggles it free-running (ACR bit 7)", () => {
    write(0xb, 0x80); // one-shot with PB7
    expect(x.viaBarePinsB() & 0x80).toBe(0x80);
    write(0x4, 5);
    write(0x5, 0);
    tick(1);
    expect(x.viaBarePinsB() & 0x80).toBe(0);
    tick(10);
    expect(x.viaBarePinsB() & 0x80).toBe(0x80);
    write(0xb, 0xc0); // free-running with PB7
    write(0x4, 5);
    write(0x5, 0);
    const levels: number[] = [];
    for (let c = 0; c < 30; c++) {
      tick(1);
      levels.push(x.viaBarePinsB() >> 7);
    }
    const toggles = levels.slice(1).filter((l, i) => l !== levels[i]).length;
    expect(toggles).toBeGreaterThanOrEqual(3); // every N + 2 = 7 cycles
  });
});

describe("The VIA's timers against VICE's drive/viavarious on real 1541s (step 6g)", () => {
  it("reloads T1 in one-shot mode too, but flags only while armed: a timed-out one-shot made free-running stays silent", () => {
    write(0x4, 0);
    write(0x5, 0); // one-shot from $0000, armed
    tick(3);
    expect(x.viaBareIfr() & 0x40).toBe(0x40);
    write(0xd, 0x40);
    tick(10);
    expect([0, 0xffff]).toContain(x.viaBareT1()); // it reloads $0000 from the latch (via1 A, B read $00)
    write(0x6, 1); // latch $0001
    write(0xb, 0x40); // free-running, not armed: no T1C-H since the time-out (via3a B)
    tick(100);
    expect(x.viaBareIfr() & 0x40).toBe(0);
    write(0x5, 0); // T1C-H arms it: a flag every N + 2 = 3 cycles
    tick(4);
    expect(x.viaBareIfr() & 0x40).toBe(0x40);
  });

  it("toggles PB7 at a one-shot's time-out: entered high after T1C-H, it goes low (via10 D)", () => {
    write(0x4, 5);
    write(0x5, 0);
    tick(1);
    write(0xb, 0x80); // one-shot with PB7, after the timer started: PB7 high
    tick(1);
    expect(x.viaBarePinsB() & 0x80).toBe(0x80);
    tick(10);
    expect(x.viaBarePinsB() & 0x80).toBe(0);
  });

  it("reads PB7 under T1 as the timer's output with DDRB bit 7 an input (via10 C reads $9F)", () => {
    write(0x2, 0x00);
    write(0xb, 0x80);
    x.viaBareSetPortB(0x7f); // outside pulls PB7 low (the 1541's SYNC)
    expect(read(0x0) & 0x80).toBe(0x80);
    write(0xb, 0x00);
    expect(read(0x0) & 0x80).toBe(0);
  });

  it("switches T2 between timed and pulse counting a cycle late, both ways (via1 G, via9)", () => {
    write(0xb, 0x20);
    write(0x8, 0x00);
    write(0x9, 0x10);
    tick(5);
    expect(x.viaBareT2()).toBe(0x1000); // no PB6 edges
    write(0xb, 0x00);
    tick(1);
    expect(x.viaBareT2()).toBe(0x1000); // still counting pulses in the write's cycle
    tick(1);
    expect(x.viaBareT2()).toBe(0x0fff);
    write(0xb, 0x20);
    tick(1);
    expect(x.viaBareT2()).toBe(0x0ffe); // still timed in the write's cycle
    tick(5);
    expect(x.viaBareT2()).toBe(0x0ffe);
  });

  it("reloads T2's low byte under the shift register and flags when the high byte passes 0 (via20, via21)", () => {
    write(0xb, 0x10); // SR mode 4: shifting out free-running at T2's rate
    write(0x8, 0x14);
    write(0x9, 0x01); // $0114: two low-byte time-outs, not 276 cycles, to the flag
    let flagged = 0;
    for (let c = 1; c <= 100 && !flagged; c++) {
      tick(1);
      if (x.viaBareIfr() & 0x20) flagged = c;
    }
    expect(flagged).toBeGreaterThan(21);
    expect(flagged).toBeLessThan(50);
    // --- Past 0 as ever, then the low byte alone takes its latch (`VIC20/via_wrap/via_T2wrap2a`)
    expect(x.viaBareT2()).toBe(0xffff);
    tick(1);
    expect(x.viaBareT2()).toBe(0xff14);
  });
});

describe("The VIA's timer 2", () => {
  it("flags once N + 2 cycles after T2C-H, then keeps counting without a reload", () => {
    write(0x8, 10);
    write(0x9, 0);
    tick(11);
    expect(x.viaBareIfr() & 0x20).toBe(0);
    tick(1);
    expect(x.viaBareIfr() & 0x20).toBe(0x20);
    expect(x.viaBareT2()).toBe(0xffff);
    tick(5);
    expect(x.viaBareT2()).toBe(0xfffa);
  });

  it("counts PB6's negative edges in pulse-counting mode (ACR bit 5)", () => {
    write(0xb, 0x20);
    write(0x8, 3);
    write(0x9, 0);
    tick(10);
    expect(x.viaBareT2()).toBe(3); // no edges, no count
    for (let p = 0; p < 4; p++) {
      x.viaBareSetPortB(0xbf);
      tick(1);
      x.viaBareSetPortB(0xff);
      tick(1);
    }
    expect(x.viaBareIfr() & 0x20).toBe(0x20);
  });
});

describe("The VIA's handshake lines", () => {
  it("flags CA1 on its active edge and latches port A there (ACR bit 0)", () => {
    write(0xb, 0x01);
    x.viaBareSetPortA(0x5a);
    x.viaBareSetCa1(0); // negative edge: active with PCR bit 0 = 0
    x.viaBareSetPortA(0xff);
    expect(x.viaBareIfr() & 0x02).toBe(0x02);
    expect(read(0x1)).toBe(0x5a);
    expect(x.viaBareIfr() & 0x02).toBe(0); // the read of register 1 cleared it
  });

  it("does not clear CA1 through register F", () => {
    x.viaBareSetCa1(0);
    read(0xf);
    expect(x.viaBareIfr() & 0x02).toBe(0x02);
  });

  it("drives CA2 low on a port A access in handshake mode, high again on CA1's active edge", () => {
    write(0xc, 0x08); // CA2 mode 4: handshake output
    expect(x.viaBareCa2()).toBe(1);
    read(0x1);
    expect(x.viaBareCa2()).toBe(0);
    x.viaBareSetCa1(0);
    expect(x.viaBareCa2()).toBe(1);
  });

  it("pulses CA2 low for a cycle after a port A access in pulse mode", () => {
    write(0xc, 0x0a); // CA2 mode 5
    write(0x1, 0);
    expect(x.viaBareCa2()).toBe(0);
    tick(1);
    expect(x.viaBareCa2()).toBe(0);
    tick(1);
    expect(x.viaBareCa2()).toBe(1);
  });

  it("drives CA2 and CB2 as manual outputs (the 1541's SOE and MODE lines)", () => {
    write(0xc, 0xcc); // CA2 mode 6 (low), CB2 mode 6 (low)
    expect([x.viaBareCa2(), x.viaBareCb2()]).toEqual([0, 0]);
    write(0xc, 0xee); // both mode 7 (high)
    expect([x.viaBareCa2(), x.viaBareCb2()]).toEqual([1, 1]);
  });
});

describe("The VIA's shift register", () => {
  it("shifts a byte out MSB first on CB2 under phi2 and flags after eight bits", () => {
    write(0xb, 0x18); // mode 6: shift out under phi2
    write(0xa, 0xa6);
    const bits: number[] = [];
    let lastClock = x.viaBareCb1();
    for (let c = 0; c < 40 && !(x.viaBareIfr() & 0x04); c++) {
      tick(1);
      const clock = x.viaBareCb1();
      if (clock && !lastClock) bits.push(x.viaBareCb2()); // the receiver takes the bit on the rising edge
      lastClock = clock;
    }
    expect(bits).toEqual([1, 0, 1, 0, 0, 1, 1, 0]);
    expect(x.viaBareIfr() & 0x04).toBe(0x04);
  });

  it("shifts a byte in from CB2 on an external CB1 clock", () => {
    write(0xb, 0x0c); // mode 3: shift in on CB1
    read(0xa); // starts a byte
    for (const bit of [0, 1, 1, 0, 1, 1, 0, 1]) {
      x.viaBareSetCb2(bit);
      x.viaBareSetCb1(0);
      x.viaBareSetCb1(1);
    }
    expect(x.viaBareSr()).toBe(0b01101101);
    expect(x.viaBareIfr() & 0x04).toBe(0x04);
  });

  it("clocks a byte out by T2: an edge every N + 2 cycles, its low byte reloading from the latch (VIC20/via_sr on a real VIC-20)", () => {
    write(0xb, 0x14); // mode 5: shift out 8 bits at T2's rate
    write(0x8, 0x07);
    write(0x9, 0x00);
    write(0xa, 0xa6);
    const edges: number[] = [];
    const bits: number[] = [];
    let lastClock = x.viaBareCb1();
    for (let c = 1; c <= 300 && !(x.viaBareIfr() & 0x04); c++) {
      tick(1);
      const clock = x.viaBareCb1();
      if (clock !== lastClock) edges.push(c);
      if (clock && !lastClock) bits.push(x.viaBareCb2());
      lastClock = clock;
    }
    expect(bits).toEqual([1, 0, 1, 0, 0, 1, 1, 0]);
    expect(edges.length).toBe(16);
    expect(edges.slice(1).map((c, i) => c - edges[i])).toEqual(Array(15).fill(9));
  });

  it("does not restart a byte in progress when SR is read", () => {
    write(0xb, 0x18);
    write(0xa, 0x01);
    let flagged = 0;
    for (let c = 1; c <= 60 && !flagged; c++) {
      if (c % 7 === 0) read(0xa);
      tick(1);
      if (x.viaBareIfr() & 0x04) flagged = c;
    }
    expect(flagged).toBeGreaterThan(14);
    expect(flagged).toBeLessThan(21);
  });
});
