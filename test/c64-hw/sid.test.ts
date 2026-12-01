import { describe, expect, it } from "vitest";

import { createTestRomSession } from "../harness/c64";

/*
 * The SID's digital part (`src/emu/machines/commodore/common/wasm/sid.c`; C64.md §6.1, SID.md §1-§5): what the
 * CPU reads back. The VICE testprogs' SID/ folder covers it in the slow tier; these pin a few basics.
 */

describe("The SID's digital part", () => {
  it("steps ENV3 every 9 cycles in an attack at rate 0", () => {
    // --- AD = SR = 0, gate off; a wait; gate on ($E015); JMP *
    const c64 = createTestRomSession([
      0xa9, 0x00, 0x8d, 0x13, 0xd4, 0x8d, 0x14, 0xd4, 0x8d, 0x12, 0xd4, 0xa2, 0x00, 0xa0, 0x10, 0xca, 0xd0, 0xfd, 0x88, 0xd0, 0xfa,
      0xa9, 0x01, 0x8d, 0x12, 0xd4, 0x4c, 0x1a, 0xe0
    ]);
    c64.runTo(0xe015).step(2);
    const changes: number[] = [];
    let last = c64.peek(0xd41c);
    for (let cycle = 0; cycle < 60; cycle++) {
      c64.runCycles(1);
      const env = c64.peek(0xd41c);
      if (env !== last) changes.push(cycle);
      last = env;
    }
    // --- The first step comes when the free-running rate counter next matches (the gate pipeline decides
    // --- which match: the testprogs' SID/env_test pin that); from there one every 9 cycles
    expect(changes.slice(2).map((c, i) => c - changes[i + 1])).toEqual([9, 9, 9, 9, 9]);
  });

  it("reads $FF from OSC3 for a ring-modulated triangle at frequency 0 (the testprogs' SID/ringmod)", () => {
    // --- Voice 3: TEST then triangle + RING ($14); LDA $D41B; STA $02; JMP *
    const c64 = createTestRomSession([0xa9, 0x08, 0x8d, 0x12, 0xd4, 0xa9, 0x14, 0x8d, 0x12, 0xd4, 0xad, 0x1b, 0xd4, 0x85, 0x02, 0x4c, 0x0f, 0xe0]);
    c64.runTo(0xe00f);
    expect(c64.ram[0x02]).toBe(0xff);
  });

  it("returns the last value written from a write-only register, until the bus fades", () => {
    // --- LDA #$5A; STA $D400; LDA $D401; STA $02; JMP *
    const c64 = createTestRomSession([0xa9, 0x5a, 0x8d, 0x00, 0xd4, 0xad, 0x01, 0xd4, 0x85, 0x02, 0x4c, 0x0a, 0xe0]);
    c64.runTo(0xe00a);
    expect(c64.ram[0x02]).toBe(0x5a);
    c64.runCycles(0x2000); // --- the 6581's bus holds about $1D00 cycles
    expect(c64.peek(0xd401)).toBe(0);
  });
});

describe("The SID's simple audio path (c64-audio.c)", () => {
  const RATE = 44100;
  const ALPHA = Math.exp((-2 * Math.PI * 1.4) / RATE);
  /* Voice 1 sawtooth at FREQ `freq`, AD = $00, SR = $F0 (full sustain), volume 15, gate on; JMP * */
  function tone(freq: number, modeVol = 0x0f) {
    const c64 = createTestRomSession([
      ...[0x00, 0x00, 0x05, 0xf0, 0x06].flatMap((v, i) => [0xa9, [freq & 0xff, freq >> 8, 0x00, 0xf0, modeVol][i], 0x8d, [0x00, 0x01, 0x05, 0x06, 0x18][i], 0xd4]),
      0xa9, 0x21, 0x8d, 0x04, 0xd4, 0x4c, 0x23, 0xe0
    ]);
    c64.x.c64SetAudioSampleRate(RATE, ALPHA);
    return c64;
  }
  const raw = (c64: ReturnType<typeof tone>) => {
    const count = c64.x.c64GetAudioSampleCount();
    const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
    return Array.from({ length: count }, (_, i) => values[i * 2]);
  };
  const heard = (c64: ReturnType<typeof tone>) => {
    const count = c64.x.c64GetAudioSampleCount();
    const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioSamplesPtr(), count * 2);
    return Array.from({ length: count }, (_, i) => values[i * 2]);
  };

  it("makes the host's rate of samples per frame", () => {
    const c64 = tone(0).runFrames(3);
    // --- 19,656 cycles a PAL frame at 985,249 Hz: 879.8 samples at 44.1 kHz
    expect([879, 880]).toContain(c64.x.c64GetAudioSampleCount());
  });

  it("plays a sawtooth at FREQ x clock / 2^24", () => {
    const c64 = tone(7493).runFrames(20); // --- 440 Hz on the PAL clock
    const samples = raw(c64);
    // --- A sawtooth falls once a period: count the big drops in one frame (879.8 samples = 19.95 ms)
    const drops = samples.slice(1).filter((s, i) => samples[i] - s > 0.2).length;
    expect(drops).toBeGreaterThanOrEqual(8);
    expect(drops).toBeLessThanOrEqual(9);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.3);
  });

  it("is silent at volume 0", () => {
    const samples = raw(tone(7493, 0x00).runFrames(20));
    expect(Math.max(...samples.map(Math.abs))).toBeLessThan(0.01);
  });

  it("mutes a voice in the heard mix only, through the mixer's gain", () => {
    const c64 = tone(7493);
    c64.x.c64AudioSetChannelGain(0, 0);
    c64.runFrames(20);
    expect(Math.max(...raw(c64).map(Math.abs))).toBeGreaterThan(0.1);
    expect(Math.max(...heard(c64).map(Math.abs))).toBeLessThan(0.01);
  });
});

describe("The SID's combined waveforms (Klive's fitted model, SID_STAGE_A.md A1)", () => {
  /* Voice 3: FREQ $1000, TEST, then waveform `wf`; 256 OSC3 samples, one every 4 cycles, into $1000 */
  function samples(wf: number, model: number): number[] {
    const c64 = createTestRomSession([
      0xa9, 0x00, 0x8d, 0x0e, 0xd4, 0xa9, 0x10, 0x8d, 0x0f, 0xd4, 0xa9, 0x08, 0x8d, 0x12, 0xd4, 0xa9, wf, 0x8d, 0x12, 0xd4, 0x4c,
      0x14, 0xe0
    ]);
    c64.x.c64SetSidModel(model);
    c64.runTo(0xe014);
    const out: number[] = [];
    for (let i = 0; i < 256; i++) {
      out.push(c64.peek(0xd41b));
      c64.runCycles(16);
    }
    return out;
  }

  it("makes the 6581's saw+tri nearly silent and the 8580's not (the testprogs' SID/detect)", () => {
    const loud = (values: number[]) => values.filter(v => v !== 0).length;
    expect(loud(samples(0x30, 0))).toBe(0);
    expect(loud(samples(0x30, 1))).toBeGreaterThan(20);
  });

  it("never sets a bit the logical AND of its waveforms clears", () => {
    // --- saw+tri at state n: tri = n << 1 (unfolded with saw), saw = n; OSC3 its top 8 bits
    for (const model of [0, 1]) {
      samples(0x30, model).forEach((v, i) => {
        const n = (i * 16 + 4) & 0xfff;
        expect(v & ~((((n << 1) & 0xffe) & n) >> 4)).toBe(0);
      });
    }
  });
});
