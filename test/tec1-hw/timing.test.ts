import { describe, expect, it } from "vitest";

import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import { TEC1_CLOCK_1F, TEC1_CLOCK_CRYSTAL, TEC1_RC_CLOCKS } from "@emu/machines/tec1/tec1MachineInfo";
import { createTec1Session, type Tec1TestSession } from "../harness/tec1";

/*
 * Timing (`dev/plans/TEC1_PLAN.md` §3.1, D4, D5, milestone d): the T-state distances between MON-1's port writes
 * equal the research pack's hand counts (§7, §9). No contention and no wait states: these are the numbers a
 * learner can count from the listing, and they do not change with the clock.
 */

const CODE = 0x0900;
/** Where a latch write lands inside OUT (n),A: in its I/O cycle, the last of 4 + 3 + 4 T */
const OUT_N_WRITE_TACT = 11;

/** Steps instruction by instruction, recording the CPU tact of every speaker edge */
function speakerEdges(s: Tec1TestSession, maxInstructions: number, maxEdges: number): number[] {
  const edges: number[] = [];
  let level = s.core.GetSpeakerLevel();
  for (let i = 0; i < maxInstructions && edges.length < maxEdges; i++) {
    s.step(1);
    const now = s.core.GetSpeakerLevel();
    if (now !== level) {
      edges.push(s.core.GetTacts() >>> 0);
      level = now;
    }
  }
  return edges;
}

/** Steps through the monitor's key loop, recording each digit-latch write: [CPU tact, value] */
function digitWrites(s: Tec1TestSession, instructions: number): [number, number][] {
  const writes: [number, number][] = [];
  let last = `${s.core.GetLastDigitWriteFrame()}:${s.core.GetLastDigitWriteTact()}`;
  for (let i = 0; i < instructions; i++) {
    s.step(1);
    const now = `${s.core.GetLastDigitWriteFrame()}:${s.core.GetLastDigitWriteTact()}`;
    if (now !== last) writes.push([s.core.GetTacts() >>> 0, s.digitLatch]);
    last = now;
  }
  return writes;
}

describe("TEC-1 timing", () => {
  it("runs a 20 ms frame at each clock: 20,000 T at 1 MHz, 35,795 T on the crystal, 80,000 T at 4 MHz", async () => {
    const expected: [number, number][] = [
      [250_000, 5_000],
      [500_000, 10_000],
      [1_000_000, 20_000],
      [2_000_000, 40_000],
      [TEC1_CLOCK_CRYSTAL, 35_795],
      [TEC1_CLOCK_1F, 80_000]
    ];
    for (const [clock, frame] of expected) {
      const s = await createTec1Session({ model: "tec1", monitor: "mon1", clock });
      expect(s.machine.baseClockFrequency, `${clock}`).toBe(clock);
      expect(s.machine.tactsInFrame, `${clock}`).toBe(frame);
    }
    expect(TEC1_RC_CLOCKS).toEqual([250_000, 500_000, 1_000_000, 2_000_000]);
  });

  it("scans a digit every 238 T, lit for 170 T, and the six in 1,536 T (MON-1 SCANDISP, RP §7)", async () => {
    const s = (await createTec1Session({ model: "tec1", monitor: "mon1" })).bootToPrompt();
    s.runFrames(5);
    const writes = digitWrites(s, 3000);
    // --- The rightmost digit on (01h) starts a pass: 01, 0, 02, 0, ... 20h, 0
    const start = writes.findIndex(([, v]) => v === 0x01);
    const pass = writes.slice(start, start + 13);
    expect(pass.map(([, v]) => v)).toEqual([0x01, 0, 0x02, 0, 0x04, 0, 0x08, 0, 0x10, 0, 0x20, 0, 0x01]);
    for (let d = 0; d < 6; d++) {
      expect(pass[2 * d + 1][0] - pass[2 * d][0], `digit ${d} lit`).toBe(170);
      if (d < 5) expect(pass[2 * d + 2][0] - pass[2 * d][0], `digit ${d} period`).toBe(238);
    }
    expect(pass[12][0] - pass[0][0]).toBe(1536);
  });

  it("beeps twice at power-on in PLAYTONE's half-periods, 13 * C + 44 T: 174 T for 160 halves, 460 T for 96 (RP §9)", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    const edges = speakerEdges(s, 400_000, 258);
    const halves = edges.slice(1).map((t, i) => t - edges[i]);
    // --- C = 0Ah, HL = 50h doubled: 160 half-periods (159 between edges); then the pause between the beeps;
    // --- then C = 20h, HL = 30h doubled: 96
    expect(halves.slice(0, 159).every((h) => h === 13 * 0x0a + 44)).toBe(true);
    expect(halves[159]).not.toBe(174);
    expect(halves.slice(160, 160 + 95).every((h) => h === 13 * 0x20 + 44)).toBe(true);
    // --- 1 MHz: 2,874 Hz and 1,087 Hz
    expect(1_000_000 / (2 * 174)).toBeCloseTo(2874, 0);
    expect(1_000_000 / (2 * 460)).toBeCloseTo(1087, 0);
  });

  it("selects every digit with blank segments while it beeps (PLAYTONE writes 0 to port 2)", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    speakerEdges(s, 400_000, 20);
    expect(s.segmentLatch).toBe(0);
    expect(s.digitLatch & 0x3f).toBe(0x3f);
  });

  for (const [address, name] of [
    ["0028", "TUNE1 (RST 28h)"],
    ["0030", "TUNE2 (RST 30h)"]
  ] as const) {
    it(`plays ${name}: AD ${address} GO GO toggles the speaker for many cycles`, async () => {
      const s = (await createTec1Session({ model: "tec1", monitor: "mon1" })).bootToPrompt();
      s.runFrames(5);
      s.keysIn(`AD ${address} GO GO`);
      // --- The core counts the edges of the last frame
      let edges = 0;
      for (let f = 0; f < 50; f++) {
        s.runFrames(1);
        edges += s.speakerEdges();
      }
      expect(edges).toBeGreaterThan(500);
    });
  }

  it("puts the speaker into the audio samples", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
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

  it("pins the tact of a port write inside OUT (n),A", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- OUT (1),A; JR $
    s.poke(CODE, [0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    const before = s.core.GetFrameTacts() >>> 0;
    s.step(1);
    expect((s.core.GetFrameTacts() >>> 0) - before).toBe(11);
    expect((s.core.GetLastDigitWriteTact() >>> 0) - before).toBe(OUT_N_WRITE_TACT);
  });
});

describe("TEC-1 clock setting (D5)", () => {
  it("switches at the next frame boundary: the frame stays 20 ms, and the counts stay the same", async () => {
    const s = (await createTec1Session({ model: "tec1d" })).bootToPrompt();
    expect(s.machine.tactsInFrame).toBe(35_795);
    await s.machine.executeCustomCommand("clock:250000");
    s.runFrames(2);
    expect(s.machine.baseClockFrequency).toBe(250_000);
    expect(s.machine.tactsInFrame).toBe(5_000);
    const tacts = s.core.GetTacts() >>> 0;
    s.runFrames(5);
    // --- A frame ends with the instruction that crosses its boundary, so five frames are 25,000 T give or take one
    expect(Math.abs((s.core.GetTacts() >>> 0) - tacts - 5 * 5000)).toBeLessThan(30);
    // --- The scan's counts are T-states, so they do not change with the clock
    const writes = digitWrites(s, 3000);
    const start = writes.findIndex(([, v]) => v === 0x01);
    expect(writes[start + 2][0] - writes[start][0]).toBe(238);
    await s.machine.executeCustomCommand(`clock:${TEC1_CLOCK_CRYSTAL}`);
    s.runFrames(2);
    expect(s.machine.tactsInFrame).toBe(35_795);
  });

  it("keeps MON-1's display steady at 250 kHz, about 163 passes a second (§3.2)", async () => {
    // --- A 5,000 T frame holds 3.26 passes of 1,536 T, so a digit is lit 510 T or more in every frame: 10.2 %,
    // --- over IND_DUTY_REF
    const s = (await createTec1Session({ model: "tec1", monitor: "mon1", clock: 250_000 })).bootToPrompt();
    s.runFrames(20);
    expect(250_000 / 1536).toBeCloseTo(163, 0);
    const levels = new Set<number>();
    for (let f = 0; f < 10; f++) {
      s.runFrames(1);
      levels.add(s.machine.getIndicatorBuffer()[0]);
    }
    expect([...levels]).toEqual([255]);
  });
});
