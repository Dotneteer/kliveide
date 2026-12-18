import { describe, expect, it } from "vitest";

import { createScSession, type ScTestSession } from "../harness/southernCross";
import { AUDIO_SAMPLE_RATE, SC_SLOW_CLOCK } from "@emu/machines/machine-props";

/*
 * Timing (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.1, D4, D5, milestone d): the T-state distances between the
 * real monitor's port writes equal the hand counts of the research pack (§3, §7, §9). No contention and no
 * wait states: these are the numbers a learner can count from the listing.
 */

const CODE = 0x2800;
/**
 * Where a latch write lands, counted from the instruction's start: at the end of its I/O cycle (4 T with the
 * automatic wait state), which is where /WR rises and the 74HC273 clocks the byte in. So T 11 of OUT (n),A
 * (4 + 3 + 4) and T 12 of OUT (C),r (4 + 4 + 4). Pinned: the I/O log and the display model use this tact.
 */
const OUT_N_WRITE_TACT = 11;
const OUT_C_WRITE_TACT = 12;

/** Steps instruction by instruction, recording the CPU tact of every speaker edge */
function speakerEdges(s: ScTestSession, maxInstructions: number, maxEdges: number): number[] {
  const w = s.wasm;
  const edges: number[] = [];
  let level = w.scGetSpeakerLevel();
  for (let i = 0; i < maxInstructions && edges.length < maxEdges; i++) {
    s.step(1);
    const now = w.scGetSpeakerLevel();
    if (now !== level) {
      edges.push(w.scGetTacts());
      level = now;
    }
  }
  return edges;
}

/** Steps through the monitor's idle loop, recording each scan-latch write: [frame tact, value] */
function scanWrites(s: ScTestSession, instructions: number): [number, number][] {
  const w = s.wasm;
  const writes: [number, number][] = [];
  let lastTact = w.scGetLastScanWriteTact();
  for (let i = 0; i < instructions; i++) {
    s.step(1);
    const tact = w.scGetLastScanWriteTact();
    if (tact !== lastTact) writes.push([tact, s.scanLatch]);
    lastTact = tact;
  }
  return writes;
}

describe("Southern Cross timing", () => {
  it("runs a 20 ms frame of 80,000 T at 4 MHz", async () => {
    const s = await createScSession();
    expect(s.machine.baseClockFrequency).toBe(4_000_000);
    expect(s.machine.tactsInFrame).toBe(80_000);
  });

  it("scans a digit every 632 T, lit for 138 T, and the six in 4089 T (SCAND, RP §7)", async () => {
    const s = await createScSession();
    s.runFrames(40);
    const writes = scanWrites(s, 3000);
    // --- The leftmost digit on (C OR 40h = 60h) starts a scan
    const start = writes.findIndex(([, v]) => v === 0x60);
    const scan = writes.slice(start, start + 12);
    expect(scan.map(([, v]) => v)).toEqual([0x60, 0x40, 0x50, 0x40, 0x48, 0x40, 0x44, 0x40, 0x42, 0x40, 0x41, 0x40]);
    for (let d = 0; d < 6; d++) {
      expect(scan[2 * d + 1][0] - scan[2 * d][0], `digit ${d} lit`).toBe(138);
      if (d < 5) expect(scan[2 * d + 2][0] - scan[2 * d][0], `digit ${d} period`).toBe(632);
    }
    const next = writes.findIndex(([, v], i) => i > start && v === 0x60);
    expect(writes[next][0] - writes[start][0]).toBe(4089);
  });

  it("beeps twice at power-on in TONE's half-periods, 62*A + 51 T: 2283 T (876 Hz) and 919 T (2176 Hz) (RP §9)", async () => {
    const s = await createScSession();
    const edges = speakerEdges(s, 400_000, 600);
    const halves = edges.slice(1).map((t, i) => t - edges[i]);
    const counts = new Map<number, number>();
    halves.forEach((h) => counts.set(h, (counts.get(h) ?? 0) + 1));
    const common = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([h]) => h).sort((a, b) => a - b);
    expect(common).toEqual([62 * 14 + 51, 62 * 36 + 51]);
    expect(4_000_000 / (2 * 2283)).toBeCloseTo(876, 0);
    expect(4_000_000 / (2 * 919)).toBeCloseTo(2176, 0);
  });

  it("plays the monitor's tunes: Fn 8 and Fn 9 toggle the speaker for many cycles", async () => {
    for (const key of ["8", "9"]) {
      const s = await createScSession();
      s.runFrames(60);
      s.keys(`Fn ${key}`);
      let edges = 0;
      for (let f = 0; f < 50; f++) {
        s.runFrames(1);
        edges += s.wasm.scGetSpeakerEdges();
      }
      expect(edges, `Fn ${key}`).toBeGreaterThan(500);
    }
  });

  it("puts the speaker into the audio samples", async () => {
    const s = await createScSession();
    s.machine.setMachineProperty(AUDIO_SAMPLE_RATE, 48_000);
    let loudest = 0;
    let samples = 0;
    for (let f = 0; f < 20; f++) {
      s.runFrames(1);
      const frame = s.machine.getAudioSamples();
      samples += frame.length;
      for (const { left } of frame) loudest = Math.max(loudest, Math.abs(left));
    }
    // --- 960 samples a 20 ms frame at 48 kHz; the beeps swing the DC-filtered output
    expect(samples).toBe(20 * 960);
    expect(loudest).toBeGreaterThan(0.2);
  });

  it("pins the tact of a port write inside OUT (n),A and OUT (C),r", async () => {
    const s = await createScSession();
    // --- OUT (85h),A; LD BC,0085h; OUT (C),A; JR $
    s.poke(CODE, [0xd3, 0x85, 0x01, 0x85, 0x00, 0xed, 0x79, 0x18, 0xfe]);
    s.machine.pc = CODE;
    const w = s.wasm;
    const before = w.scGetFrameTacts();
    s.step(1);
    const outN = w.scGetLastScanWriteTact() - before;
    expect(w.scGetFrameTacts() - before).toBe(11);
    s.step(1);
    const beforeC = w.scGetFrameTacts();
    s.step(1);
    const outC = w.scGetLastScanWriteTact() - beforeC;
    expect(w.scGetFrameTacts() - beforeC).toBe(12);
    // --- The write lands in the I/O cycle, the instruction's last machine cycle
    expect([outN, outC]).toEqual([OUT_N_WRITE_TACT, OUT_C_WRITE_TACT]);
  });
});

describe("Southern Cross SLOW clock (D5, an assumed 100 kHz)", () => {
  it("switches at the next frame: the frame stays 20 ms with 2000 T, and back", async () => {
    const s = await createScSession();
    s.runFrames(2);
    s.machine.setMachineProperty(SC_SLOW_CLOCK, true);
    s.runFrames(2);
    expect(s.machine.baseClockFrequency).toBe(100_000);
    expect(s.machine.tactsInFrame).toBe(2_000);
    const tacts = s.wasm.scGetTacts();
    s.runFrames(5);
    expect(s.wasm.scGetTacts() - tacts).toBeGreaterThanOrEqual(5 * 2000);
    expect(s.wasm.scGetTacts() - tacts).toBeLessThan(5 * 2000 + 30);
    s.machine.setMachineProperty(SC_SLOW_CLOCK, false);
    s.runFrames(2);
    expect(s.machine.baseClockFrequency).toBe(4_000_000);
    expect(s.machine.tactsInFrame).toBe(80_000);
  });

  /**
   * The T-states from a `CALL` at CODE+setup to its return, the CALL included: `setup` loads the routine's
   * argument, the CALL follows it and a `JR $` stops the program
   */
  function callTacts(s: ScTestSession, setup: number[], routine: number): number {
    const call = CODE + setup.length;
    s.poke(CODE, [...setup, 0xcd, routine & 0xff, routine >> 8, 0x18, 0xfe]);
    s.machine.pc = CODE;
    while (s.machine.pc !== call) s.step(1);
    const start = s.wasm.scGetTacts();
    for (let i = 0; i < 100_000 && s.machine.pc !== call + 3; i++) s.step(1);
    expect(s.machine.pc).toBe(call + 3);
    return s.wasm.scGetTacts() - start;
  }

  it("delays 3997 T per millisecond in MSDELAY ($0821), as the listing counts", async () => {
    const s = await createScSession();
    s.runFrames(40);
    // --- Per millisecond: PUSH 11 + LD 7 + 233 NOPs (4) and DJNZs (232 x 13 + 8) + POP 10 + DJNZ 13 = 3997;
    // --- the last DJNZ falls through (8, so -5) and RET adds 10; the CALL is 17
    for (const ms of [1, 2, 5]) {
      expect(callTacts(s, [0x06, ms], 0x0821)).toBe(17 + 3997 * ms - 5 + 10);
    }
  });

  it("delays 25 x HL + 104 T in BITIME ($0883) with carry clear, 25 less with carry set", async () => {
    const s = await createScSession();
    s.runFrames(40);
    // --- PUSH HL 11 + PUSH DE 11 + LD DE 10, HL + 1 rounds of SBC HL,DE (15) and JP NC (10), POP 10 + POP 10
    // --- + RET 10, and the CALL's 17: 25 x HL + 104. 9600 baud's constant (000BH) is 379 T, 94.8 us at 4 MHz.
    // --- BITIME does not clear the carry before its first SBC: a carry set on entry subtracts 2 in the first
    // --- round, so it takes HL rounds, 25 T less (found on the core; the listing's count assumes carry clear)
    for (const hl of [0x000b, 0x001b, 0x0080, 0x0220]) {
      const load = [0x21, hl & 0xff, hl >> 8];
      expect(callTacts(s, [...load, 0xb7], 0x0883), `HL=${hl}, OR A`).toBe(25 * hl + 104);
      expect(callTacts(s, [...load, 0x37], 0x0883), `HL=${hl}, SCF`).toBe(25 * hl + 79);
    }
  });

  it("makes the multiplex visible: the digits flicker from frame to frame", async () => {
    const s = await createScSession();
    s.runFrames(40);
    expect(s.displayText()).toBe("200000");
    s.machine.setMachineProperty(SC_SLOW_CLOCK, true);
    s.runFrames(5);
    const levels = new Set<number>();
    for (let f = 0; f < 20; f++) {
      s.runFrames(1);
      levels.add(s.machine.getIndicatorBuffer()[40]); // --- the leftmost digit's segment a
    }
    // --- At FAST it is a steady 255; at SLOW one scan spans two frames, so it rises and fades
    expect(Math.min(...levels)).toBeLessThan(200);
    expect(Math.max(...levels)).toBeGreaterThan(Math.min(...levels));
  });
});
