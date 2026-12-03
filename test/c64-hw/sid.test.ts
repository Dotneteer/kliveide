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
    const swing = Math.max(...samples) - Math.min(...samples);
    const drops = samples.slice(1).filter((s, i) => samples[i] - s > swing / 2).length;
    expect(drops).toBeGreaterThanOrEqual(8);
    expect(drops).toBeLessThanOrEqual(9);
    // --- (at the 6581's output gain, matched to x64sc's level: 0.5 / 1.74)
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.15);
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

describe("The SID's analog part, stage A (sid-analog.c; SID_STAGE_A.md A2-A5)", () => {
  const RATE = 44100;
  const ALPHA = Math.exp((-2 * Math.PI * 1.4) / RATE);
  const rms = (values: number[]) => Math.sqrt(values.reduce((a, v) => a + v * v, 0) / values.length);
  function run(program: number[], model: number, frames = 15) {
    const c64 = createTestRomSession(program);
    c64.x.c64SetSidModel(model);
    c64.x.c64SetAudioSampleRate(RATE, ALPHA);
    c64.runFrames(frames);
    const count = c64.x.c64GetAudioSampleCount();
    const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
    return Array.from({ length: count }, (_, i) => values[i * 2]);
  }
  const store = (value: number, register: number) => [0xa9, value, 0x8d, register, 0xd4];

  it("builds the 8580's waveform DAC linear and the 6581's uneven (R-2R ladders, ratio 2.0 terminated / 2.2 not)", () => {
    const c64 = createTestRomSession([0x4c, 0x00, 0xe0]);
    const dac = (model: number, n: number) => c64.x.c64GetSidDac(model, 0, n);
    let worst8580 = 0, worst6581 = 0;
    for (let n = 0; n < 4096; n++) {
      worst8580 = Math.max(worst8580, Math.abs(dac(1, n) - n / 4095));
      worst6581 = Math.max(worst6581, Math.abs(dac(0, n) - n / 4095));
    }
    expect(worst8580).toBeLessThan(1e-4);
    expect(worst6581).toBeGreaterThan(0.01);
    expect(dac(0, 4095)).toBeCloseTo(1, 5);
  });

  it("damps a 4 kHz triangle through the low-pass at a low cutoff (8580)", () => {
    // --- Voice 1 triangle ~4 kHz, sustain full, gate; FC = 0 (30 Hz); RES/FILT `filt`; MODE/VOL `mode`
    const tone = (filt: number, mode: number) =>
      run([...store(0x00, 0x00), ...store(0x44, 0x01), ...store(0xf0, 0x06), ...store(0x00, 0x15), ...store(0x00, 0x16),
        ...store(filt, 0x17), ...store(mode, 0x18), ...store(0x11, 0x04), 0x4c, 0x28, 0xe0], 1);
    const open = rms(tone(0x00, 0x1f).slice(200));
    const filtered = rms(tone(0x01, 0x1f).slice(200));
    expect(open).toBeGreaterThan(0.05);
    expect(filtered).toBeLessThan(open / 20);
  });

  it("plays a $D418 digi on the 6581 and a faint one on the 8580 (the voices' DC through the volume DAC; VICE parity)", () => {
    // --- No voice gated: write volume 15 and 0 in turn, ~120 cycles apart (about 4 kHz)
    const digi = [
      0xa9, 0x0f, 0x8d, 0x18, 0xd4, 0xa2, 0x18, 0xca, 0xd0, 0xfd, 0xa9, 0x00, 0x8d, 0x18, 0xd4, 0xa2, 0x18, 0xca, 0xd0, 0xfd, 0x4c, 0x00,
      0xe0
    ];
    const loud6581 = rms(run(digi, 0).slice(200));
    const loud8580 = rms(run(digi, 1).slice(200));
    expect(loud6581).toBeGreaterThan(0.02);
    // --- The 8580's voices carry a small DC (0.07 against the 6581's 0.34, tuned to x64sc's digi): about a sixth
    expect(loud8580).toBeLessThan(loud6581 / 3);
    expect(loud8580).toBeGreaterThan(loud6581 / 12);
  });
});

describe("The SID's band-limiting to the host rate (sid-decimator.c; SID_STAGE_A.md A6)", () => {
  /*
   * A 3.7 kHz triangle on the 8580, recorded at 44.1 kHz: the power between its harmonics up to 16 kHz against the
   * power on them (a Blackman-Harris window). The CIC + FIR measures about -88 dB; the box filter it replaced -48
   * (its aliases at 11-15 kHz). A triangle, as its harmonics fall as 1/n^2: a sawtooth's own folding at the chip's
   * clock (the SID makes it, -50 dB) would hide the decimator's.
   */
  it("keeps the aliases of a 3.7 kHz triangle below -75 dB", () => {
    const RATE = 44100, N = 8192;
    const freq = Math.round((3700 * 2 ** 24) / 985249);
    const st = (v: number, r: number) => [0xa9, v, 0x8d, r, 0xd4];
    const c64 = createTestRomSession([...st(freq & 0xff, 0), ...st(freq >> 8, 1), ...st(0x00, 5), ...st(0xf0, 6), ...st(0x0f, 0x18),
      ...st(0x11, 4), 0x4c, 0x1e, 0xe0]);
    c64.x.c64SetSidModel(1);
    c64.x.c64SetAudioSampleRate(RATE, 0.99);
    c64.runFrames(5);
    const out: number[] = [];
    while (out.length < N) {
      c64.runFrames(1);
      const count = c64.x.c64GetAudioSampleCount();
      const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
      for (let i = 0; i < count; i++) out.push(values[i * 2]);
    }
    const f0 = (freq * 985249) / 2 ** 24;
    const windowed = out.slice(0, N).map((v, i) => {
      const x = (2 * Math.PI * i) / (N - 1);
      return v * (0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x));
    });
    let on = 0, off = 0;
    for (let k = Math.round((100 * N) / RATE); k < Math.round((16000 * N) / RATE); k++) {
      let re = 0, im = 0;
      for (let i = 0; i < N; i++) {
        const a = (2 * Math.PI * k * i) / N;
        re += windowed[i] * Math.cos(a);
        im -= windowed[i] * Math.sin(a);
      }
      const hz = (k * RATE) / N;
      const harmonic = Math.abs(hz - Math.round(hz / f0) * f0) < (8 * RATE) / N;
      if (harmonic) on += re * re + im * im;
      else off += re * re + im * im;
    }
    expect(on).toBeGreaterThan(0);
    expect(10 * Math.log10(off / on)).toBeLessThan(-75);
  });
});

describe("The SID's analog invariants (sid-analog.c; SID_STAGE_A.md A7)", () => {
  const RATE = 44100;
  /* `n` host samples from a test-ROM program after 5 frames to settle, on chip `model` (0 6581, 1 8580) */
  function record(program: number[], model: number, n: number): number[] {
    const c64 = createTestRomSession(program);
    c64.x.c64SetSidModel(model);
    c64.x.c64SetAudioSampleRate(RATE, 0.99);
    c64.runFrames(5);
    const out: number[] = [];
    while (out.length < n) {
      c64.runFrames(1);
      const count = c64.x.c64GetAudioSampleCount();
      const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
      for (let i = 0; i < count; i++) out.push(values[i * 2]);
    }
    return out.slice(0, n);
  }
  const st = (v: number, r: number) => [0xa9, v, 0x8d, r, 0xd4];
  /* The amplitude at `hz` (a Blackman-Harris window, one DFT bin at that frequency) */
  function amplitude(x: number[], hz: number): number {
    const N = x.length;
    let re = 0, im = 0, wsum = 0;
    for (let i = 0; i < N; i++) {
      const t = (2 * Math.PI * i) / (N - 1);
      const w = 0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t);
      const a = (2 * Math.PI * hz * i) / RATE;
      re += w * x[i] * Math.cos(a);
      im -= w * x[i] * Math.sin(a);
      wsum += w;
    }
    return (2 * Math.hypot(re, im)) / wsum;
  }
  /* A square wave's height: the mean of the samples above the median minus that of those below */
  function height(x: number[]): number {
    const sorted = [...x].sort((a, b) => a - b);
    const half = sorted.length >> 1;
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    return mean(sorted.slice(half)) - mean(sorted.slice(0, half));
  }

  it("puts the 8580's low-pass -3 dB point at 30 Hz + 10 Hz per FC step, -12 dB an octave above (RES 0)", () => {
    // --- FC 197 ($18 hi, 5 lo): 2,000 Hz. A triangle at `hz` on voice 1, routed to the filter (`filt` 1) or not
    const tone = (hz: number, filt: number) => {
      const freq = Math.round((hz * 2 ** 24) / 985249);
      const x = record([...st(freq & 0xff, 0), ...st(freq >> 8, 1), ...st(0x00, 5), ...st(0xf0, 6), ...st(0x05, 0x15),
        ...st(0x18, 0x16), ...st(filt, 0x17), ...st(0x1f, 0x18), ...st(0x11, 4), 0x4c, 0x2d, 0xe0], 1, 8192);
      return amplitude(x, (freq * 985249) / 2 ** 24);
    };
    const db = (hz: number) => 20 * Math.log10(tone(hz, 0x01) / tone(hz, 0x00));
    expect(db(2000)).toBeGreaterThan(-4);
    expect(db(2000)).toBeLessThan(-2);
    expect(db(4000)).toBeGreaterThan(-14);
    expect(db(4000)).toBeLessThan(-10.5);
  });

  /* A $D418 digi at about 500 Hz: volume `a` and `b` in turn (bit 7 3OFF), no voice gated */
  const digi = (a: number, b: number) =>
    record([0xa9, a, 0x8d, 0x18, 0xd4, 0xa2, 0xc0, 0xca, 0xd0, 0xfd, 0xa9, b, 0x8d, 0x18, 0xd4, 0xa2, 0xc0, 0xca, 0xd0, 0xfd,
      0x4c, 0x00, 0xe0], 0, 4410);

  it("steps a 6581 digi by the voices' DC / 15 per volume step, the same at every volume", () => {
    // --- Three voices at DC 0.34 of a voice, x the 6581's output gain 0.5 / 1.74: 0.293 for 0 <-> 15, a fifteenth a step
    const expected = (3 * 0.34 * 0.5) / 1.74;
    const full = height(digi(0x0f, 0x00));
    const step = height(digi(0x08, 0x07));
    expect(full).toBeGreaterThan(expected * 0.95);
    expect(full).toBeLessThan(expected * 1.05);
    expect(step * 15).toBeGreaterThan(full * 0.95);
    expect(step * 15).toBeLessThan(full * 1.05);
  });

  it("carries each 6581 voice's DC through a loaded mixer: 3OFF leaves about three quarters of a digi", () => {
    // --- Voice 3's DC leaves (two thirds would remain), and with it one of the mixer's inputs, so the other two gain a
    // --- little (the mixer's loading): x64sc measures 0.745, Klive 0.78 (`sid-oracle.ts` digi-3off)
    const all = height(digi(0x0f, 0x00));
    const without3 = height(digi(0x8f, 0x80));
    expect(without3 / all).toBeGreaterThan(0.7);
    expect(without3 / all).toBeLessThan(0.82);
  });
});

describe("The 6581's non-linear filter (sid-analog.c; SID_STAGE_B.md B2-B3)", () => {
  const RATE = 44100;
  const st = (v: number, r: number) => [0xa9, v, 0x8d, r, 0xd4];
  /* `n` samples of a test-ROM program on chip `model`, the 6581's filter Accurate (1) or Linear (0) */
  function record(program: number[], model: number, quality: number, n = 8192): number[] {
    const c64 = createTestRomSession(program);
    c64.x.c64SetSidModel(model);
    c64.x.c64SetSidFilterQuality(quality);
    c64.x.c64SetAudioSampleRate(RATE, 0.99);
    c64.runFrames(5);
    const out: number[] = [];
    while (out.length < n) {
      c64.runFrames(1);
      const count = c64.x.c64GetAudioSampleCount();
      const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
      for (let i = 0; i < count; i++) out.push(values[i * 2]);
    }
    return out.slice(0, n);
  }
  /* A 440 Hz triangle on `voices` voices through the low-pass at FC hi 48, RES 0; JMP * */
  function triangles(voices: number): number[] {
    const regs: number[] = [];
    for (let v = 0; v < voices; v++) regs.push(...st(0x45, 7 * v), ...st(0x1d, 7 * v + 1), ...st(0x00, 7 * v + 5), ...st(0xf0, 7 * v + 6));
    regs.push(...st((1 << voices) - 1, 0x17), ...st(0x1f, 0x18), ...st(0x00, 0x15), ...st(48, 0x16));
    for (let v = 0; v < voices; v++) regs.push(...st(0x11, 7 * v + 4));
    const at = 0xe000 + regs.length;
    return [...regs, 0x4c, at & 0xff, at >> 8];
  }
  /* A 220 Hz pulse (PW 50%) at sustain `sustain` through the low-pass at FC hi 48, RES 8 */
  function pulse(sustain: number): number[] {
    const regs = [...st(0xa3, 0), ...st(0x0e, 1), ...st(0x00, 2), ...st(0x08, 3), ...st(sustain << 4, 6), ...st(0x81, 0x17),
      ...st(0x1f, 0x18), ...st(0x00, 0x15), ...st(48, 0x16), ...st(0x41, 4)];
    const at = 0xe000 + regs.length;
    return [...regs, 0x4c, at & 0xff, at >> 8];
  }
  function bin(x: number[], hz: number): number {
    let re = 0, im = 0;
    for (let i = 0; i < x.length; i++) {
      const t = (2 * Math.PI * i) / (x.length - 1);
      const w = 0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t);
      re += w * x[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
      im -= w * x[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    }
    return Math.hypot(re, im);
  }
  const F0 = (7493 * 985249) / 2 ** 24;
  const h2 = (x: number[]) => 20 * Math.log10(bin(x, 2 * F0) / bin(x, F0));
  /* The spectral centroid up to 8 kHz, from bins every 20 Hz */
  function centroid(x: number[]): number {
    let num = 0, den = 0;
    for (let hz = 40; hz < 8000; hz += 20) {
      const m = bin(x, hz);
      num += m * hz;
      den += m;
    }
    return num / den;
  }

  it("distorts more as the level rises (even harmonics; x64sc: H2 -17.5 dB at one voice, -9.1 at three)", () => {
    const one = h2(record(triangles(1), 0, 1));
    const three = h2(record(triangles(3), 0, 1));
    expect(one).toBeGreaterThan(-25);
    expect(one).toBeLessThan(-12);
    expect(three).toBeGreaterThan(one + 4);
  });

  it("raises the cutoff with the level (a low-passed pulse at sustain 3 and 11)", () => {
    const quiet = centroid(record(pulse(3), 0, 1));
    const loud = centroid(record(pulse(11), 0, 1));
    expect(loud).toBeGreaterThan(quiet * 1.05);
  });

  it("raises the level with resonance (B3; x64sc: +33% from RES 0 to 15 at FC hi 48, three voices)", () => {
    const rms = (x: number[]) => {
      const m = x.reduce((a, v) => a + v, 0) / x.length;
      return Math.sqrt(x.reduce((a, v) => a + (v - m) ** 2, 0) / x.length);
    };
    const withRes = (res: number) => {
      const program = triangles(3);
      // --- RES in $D417's upper nibble: patch the value stored there (LDA #imm before STA $D417)
      const at = program.findIndex((b, i) => b === 0x8d && program[i + 1] === 0x17 && program[i + 2] === 0xd4);
      program[at - 1] |= res << 4;
      return rms(record(program, 0, 1));
    };
    const rise = withRes(15) / withRes(0);
    expect(rise).toBeGreaterThan(1.2);
    expect(rise).toBeLessThan(1.5);
  });

  it("keeps stage A's linear filter on the Linear setting, and the 8580 on either", () => {
    expect(h2(record(triangles(3), 0, 0))).toBeLessThan(-80);
    const accurate = record(triangles(3), 1, 1, 2048);
    const linear = record(triangles(3), 1, 0, 2048);
    expect(accurate).toEqual(linear);
  });
});
