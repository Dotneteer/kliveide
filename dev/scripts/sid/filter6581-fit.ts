import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createTestRomSession } from "../../../test/harness/c64";

/*
 * Fits Klive's own model of the 6581's non-linear filter (`dev/plans/commodore/SID_STAGE_B.md` B2, decision D-B2 (a))
 * to the oracle's measurements of Klive's own programs (`sid-oracle.ts`, `.local/sid-oracle/results-6581.json`:
 * run it with `6581 A` and `6581 B` first). Only the fitted parameters leave this tool, into `sid-analog.c`.
 *
 * The model, written from SID §4.1 (self-biased NMOS inverters as the active stages, FETs as voltage-controlled
 * resistors) and the textbook MOSFET triode equation, per cycle, in voice units:
 *   in  = the filtered voices (their DC included) - V0              (V0: the stages' operating point)
 *   hp  = sat(in - lp - d * bp)                                     (the summer; d = D0 / (1 + D1 * RES / 15): the
 *                                                                    resonance network's Q grows with RES)
 *   bp  = sat(bp + c * hp * (1 + a * hp))                           (an integrator: its VCR's current is square-law
 *   lp  = sat(lp + c * bp * (1 + a * bp))                            in the voltage across it; a = A (1 kHz / fc)^P:
 *                                                                    the signal weighs more where the gate's
 *                                                                    overdrive, the cutoff, is low)
 *   out = G * (lp + GB * bp + GH * hp, as the mode bits select)     (the mixer's paths)
 *   with the summer's output scaled by gs(N) and the mixer's by gm(M), their gains falling with the number of
 *   inputs connected (AS, AM; see `simulate`)
 * where sat(x) = S * tanh(x / S) (the inverters' limited swing, the core's rational tanh) and c = 2 pi fc / clock,
 * fc from the cutoff curve 220 + (TOP - 220) * (1 + tanh((FC / 2047 - MID) * SLOPE)) / 2 Hz.
 *
 * The filter and the output stage run every STEP cycles on the voices' level averaged over the step, at the step's
 * rate, the result held between steps, as `sid-analog.c` runs them (SID_ANALOG_STEP: 2, half rate; the parameters
 * belong to the step they were fitted at). Each case is simulated from the chip's own waveform and envelope DACs (read from the core),
 * box-averaged to clock / 11, and measured as `sid-oracle.ts` measures: the RMS relative to the open sawtooth's,
 * the spectral centroid (pulse cases), the 2nd and 3rd harmonics against the fundamental (triangle cases).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/sid/filter6581-fit.ts [evaluations] [continue]
 *   (`continue`: start from the last `params.json`, without the random search)
 *   -> the best parameters, each case's model against x64sc, `.local/sid-filter-fit/params.json`
 */

const ROOT = join(__dirname, "../../..");
const RESULTS = join(ROOT, ".local/sid-oracle/results-6581.json");
const OUT = join(ROOT, ".local/sid-filter-fit");
export const CLOCK = 985249;
export const DECIMATE = 11; /* about 90 kHz: a box over 11 cycles keeps the audio band flat (the core's FIR is) */
const RATE = CLOCK / DECIMATE;
const VOICE_DC = 0.34;
/* The analog step (`SID_ANALOG_STEP` in `sid-analog.c`); `SID_ANALOG_STEP=1` in the environment fits full rate */
export const STEP = Number(process.env.SID_ANALOG_STEP ?? 2);
const WAVE_ZERO = 0x380;

export type Measures = { rms: number; centroid: number; h2?: number; h3?: number };
export type Spec = {
  name: string;
  wave: "saw" | "tri" | "pulse";
  freq: number;
  voices: number;
  sustain: number;
  filtered: boolean;
  res: number;
  mode: number; // $10 LP, $20 BP, $40 HP
  fcHi: number;
  harmonics: boolean;
  brightness: boolean;
};

/* --- The cases, as `sid-oracle.ts` writes them (voices in phase) */
export const SPECS: Spec[] = [
  { name: "tone", wave: "saw", freq: 7493, voices: 1, sustain: 15, filtered: false, res: 0, mode: 0, fcHi: 0, harmonics: false, brightness: false },
  ...[16, 48, 96, 160, 224].map((fc) => ({ name: `lowpass-fc${fc}`, wave: "pulse" as const, freq: 3747, voices: 1, sustain: 15, filtered: true, res: 8, mode: 0x10, fcHi: fc, harmonics: true, brightness: true })),
  ...[1, 2, 3].map((v) => ({ name: `tri${v}-lp48`, wave: "tri" as const, freq: 7493, voices: v, sustain: 15, filtered: true, res: 0, mode: 0x10, fcHi: 48, harmonics: true, brightness: false })),
  ...[1, 3].map((v) => ({ name: `tri${v}-lp16`, wave: "tri" as const, freq: 7493, voices: v, sustain: 15, filtered: true, res: 0, mode: 0x10, fcHi: 16, harmonics: true, brightness: false })),
  ...[1, 3].map((v) => ({ name: `tri${v}-lp160`, wave: "tri" as const, freq: 7493, voices: v, sustain: 15, filtered: true, res: 0, mode: 0x10, fcHi: 160, harmonics: true, brightness: false })),
  ...[8, 15].map((r) => ({ name: `tri3-lp48-res${r}`, wave: "tri" as const, freq: 7493, voices: 3, sustain: 15, filtered: true, res: r, mode: 0x10, fcHi: 48, harmonics: true, brightness: false })),
  { name: "tri3-bp48", wave: "tri", freq: 7493, voices: 3, sustain: 15, filtered: true, res: 0, mode: 0x20, fcHi: 48, harmonics: true, brightness: false },
  { name: "tri3-hp48", wave: "tri", freq: 7493, voices: 3, sustain: 15, filtered: true, res: 0, mode: 0x40, fcHi: 48, harmonics: true, brightness: false },
  ...[3, 7, 11].map((s) => ({ name: `pulse-lp48-sus${s}`, wave: "pulse" as const, freq: 3747, voices: 1, sustain: s, filtered: true, res: 8, mode: 0x10, fcHi: 48, harmonics: false, brightness: true }))
];

export type Params = { MID: number; SLOPE: number; TOP: number; A: number; P: number; S: number; V0: number; D0: number; D1: number; G: number; GB: number; GH: number; AS: number; AM: number };
const NAMES: (keyof Params)[] = ["MID", "SLOPE", "TOP", "A", "P", "S", "V0", "D0", "D1", "G", "GB", "GH", "AS", "AM"];
const RANGES: Record<keyof Params, [number, number]> = {
  MID: [0, 0.8], SLOPE: [1, 12], TOP: [6000, 20000], A: [-1.5, 1.5], P: [-1.5, 1.5], S: [0.3, 20], V0: [-1, 3], D0: [0.2, 3], D1: [0, 100], G: [0.1, 3], GB: [0.2, 4], GH: [0.2, 4], AS: [0.5, 200], AM: [0.5, 200]
};

/* --- The chip's DACs, from the core (`c64GetSidDac`) */
const session = createTestRomSession([0x4c, 0x00, 0xe0]);
const waveDac = Float64Array.from({ length: 4096 }, (_, n) => session.x.c64GetSidDac(0, 0, n));
const envDac = Float64Array.from({ length: 256 }, (_, n) => session.x.c64GetSidDac(0, 1, n));
const zero = waveDac[WAVE_ZERO];

/* The core's rational tanh (`sidTanh`) */
const tanh = (x: number) => (x > 4 ? 1 : x < -4 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));

/* The voice's level per cycle over one period of its accumulator, then repeated (in phase, so n voices = n x) */
function voiceLevel(spec: Spec, cycle: number): number {
  const acc = (cycle * spec.freq) & 0xffffff;
  let w: number;
  if (spec.wave === "saw") w = acc >> 12;
  else if (spec.wave === "tri") w = (((acc & 0x800000) ? ~acc : acc) >> 11) & 0xffe;
  else w = (acc >> 12) >= 0x800 ? 0xfff : 0;
  return VOICE_DC + (waveDac[w] - zero) * envDac[spec.sustain * 17];
}

export const SETTLE = Math.round(0.06 * CLOCK);
export const N = 16384;

function simulate(spec: Spec, p: Params): number[] {
  const fc = 220 + (p.TOP - 220) * 0.5 * (1 + tanh((spec.fcHi * 8 / 2047 - p.MID) * p.SLOPE));
  const c = (2 * Math.PI * fc) / (CLOCK / STEP);
  const d = p.D0 / (1 + (p.D1 * spec.res) / 15);
  const a = p.A * Math.pow(1000 / fc, p.P);
  const sat = (x: number) => p.S * tanh(x / p.S);
  /* --- The input loading (reSID's summer and mixer, read for facts only, D1: finite-gain stages whose gain falls with
     the number of inputs connected): the summer's N = the routed voices + the band-pass and low-pass feedback; the
     mixer's M = the voices not routed (silent ones too: they stay connected) + the selected filter outputs; the mixer's
     gain normalised to M = 3 (the open sawtooth, the level reference) */
  const summerInputs = spec.filtered ? spec.voices + 2 : 0;
  const mixerInputs = spec.filtered ? 3 - spec.voices + ((spec.mode >> 4) & 1) + ((spec.mode >> 5) & 1) + ((spec.mode >> 6) & 1) : 3;
  const gs = (1 + 3 / p.AS) / (1 + summerInputs / p.AS);
  const gm = (1 + 4 / p.AM) / (1 + (mixerInputs + 1) / p.AM);
  const stepRate = CLOCK / STEP;
  const outA = (2 * Math.PI * 16000) / stepRate / (1 + (2 * Math.PI * 16000) / stepRate);
  let lp = 0, bp = 0, outLp = 0, acc = 0, sum = 0, k = 0;
  const out: number[] = [];
  const total = SETTLE + N * DECIMATE;
  for (let t = 0; t < total; t++) {
    sum += spec.voices * voiceLevel(spec, t);
    if (++k >= STEP) {
      const level = sum / STEP;
      sum = 0;
      k = 0;
      let mix: number;
      if (spec.filtered) {
        const hp = sat(gs * (level - p.V0 - lp - d * bp));
        bp = sat(bp + c * hp * Math.min(4, Math.max(0, 1 + a * hp)));
        lp = sat(lp + c * bp * Math.min(4, Math.max(0, 1 + a * bp)));
        mix = gm * p.G * ((spec.mode & 0x10 ? lp : 0) + (spec.mode & 0x20 ? p.GB * bp : 0) + (spec.mode & 0x40 ? p.GH * hp : 0));
      } else {
        mix = level;
      }
      outLp += outA * (mix - outLp);
    }
    if (t >= SETTLE) {
      acc += outLp;
      if ((t - SETTLE) % DECIMATE === DECIMATE - 1) {
        out.push(acc / DECIMATE);
        acc = 0;
      }
    }
  }
  return out;
}

/* --- Measures, as `sid-oracle.ts` takes them */
function fftMagnitudes(x: number[]): Float64Array {
  const n = x.length;
  const re = Float64Array.from(x), im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ar = re[i + k + len / 2], ai = im[i + k + len / 2];
        const tr = ar * wr - ai * wi, ti = ar * wi + ai * wr;
        re[i + k + len / 2] = re[i + k] - tr;
        im[i + k + len / 2] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
      }
    }
  }
  return Float64Array.from({ length: n / 2 }, (_, k) => Math.hypot(re[k], im[k]));
}

function amplitude(y: number[], hz: number): number {
  let re = 0, im = 0;
  for (let i = 0; i < y.length; i++) {
    const t = (2 * Math.PI * i) / (y.length - 1);
    const w = 0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t);
    const a = (2 * Math.PI * hz * i) / RATE;
    re += w * y[i] * Math.cos(a);
    im -= w * y[i] * Math.sin(a);
  }
  return Math.hypot(re, im);
}

export function measure(x: number[], spec: Spec): Measures {
  const mean = x.reduce((a, v) => a + v, 0) / x.length;
  const y = x.map((v) => v - mean);
  const rms = Math.sqrt(y.reduce((a, v) => a + v * v, 0) / y.length);
  const result: Measures = { rms, centroid: 0 };
  if (spec.brightness) {
    /* --- Over 0-22.05 kHz, as the oracle's 44.1 kHz recording is measured */
    const M = 8192;
    const mags = fftMagnitudes(y.slice(0, M).map((v, t) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / M))));
    let num = 0, den = 0;
    for (let k = 1; k < Math.min(M / 2, (22050 * M) / RATE); k++) {
      num += (mags[k] * k * RATE) / M;
      den += mags[k];
    }
    result.centroid = den ? num / den : 0;
  }
  if (spec.harmonics) {
    const f0 = (spec.freq * CLOCK) / 2 ** 24;
    const h1 = amplitude(y, f0);
    result.h2 = 20 * Math.log10(amplitude(y, 2 * f0) / h1);
    result.h3 = 20 * Math.log10(amplitude(y, 3 * f0) / h1);
  }
  return result;
}

/* --- The error: levels and brightness in dB, H2 and H3 in dB over their scales (floored at -60 dB: below it is
   noise), the resonance cases' levels weighted (the author's listening, 2026-12-01: x64sc's stronger octave on the low-passed
   triangles, its louder resonance, Klive's more metallic pulse at the lowest cutoff) */
/* The weights (environment: FIT_H2_SCALE, FIT_H3_SCALE, FIT_RES_WEIGHT): a harmonic's dB difference is divided by its
   scale, the resonance cases' squared level error multiplied by their weight */
/* (the defaults are the "middle" weighting the author chose by ear on 2026-12-01; the shipped parameters) */
const H2_SCALE = Number(process.env.FIT_H2_SCALE ?? 1.6);
const H3_SCALE = Number(process.env.FIT_H3_SCALE ?? 2.5);
const RES_WEIGHT = Number(process.env.FIT_RES_WEIGHT ?? 2);
export type Target = Record<string, { x64sc: Measures }>;
function evaluate(p: Params, targets: Target, report = false): number {
  const tone = measure(simulate(SPECS[0], p), SPECS[0]).rms;
  const toneX = targets.tone.x64sc.rms;
  let error = 0;
  for (const spec of SPECS.slice(1)) {
    const t = targets[spec.name]?.x64sc;
    if (!t) continue;
    const m = measure(simulate(spec, p), spec);
    const level = 20 * Math.log10((m.rms / tone) / (t.rms / toneX));
    let e = (spec.res >= 8 && spec.wave === "tri" ? RES_WEIGHT : 1) * level * level;
    let bright = 0, h2 = 0, h3 = 0;
    if (spec.brightness) {
      bright = 20 * Math.log10(m.centroid / t.centroid);
      e += bright * bright;
    }
    if (spec.harmonics) {
      const f = (v?: number) => Math.max(-60, v ?? -60);
      h2 = (f(m.h2) - f(t.h2)) / H2_SCALE;
      h3 = (f(m.h3) - f(t.h3)) / H3_SCALE;
      e += h2 * h2 + h3 * h3;
    }
    error += e;
    if (report) {
      console.log(spec.name.padEnd(18), `level ${level.toFixed(1).padStart(6)} dB`,
        spec.brightness ? `brightness ${bright.toFixed(1).padStart(6)} dB (${m.centroid.toFixed(0)} / ${t.centroid.toFixed(0)} Hz)` : "",
        spec.harmonics ? `H2 ${(m.h2 ?? 0).toFixed(1)} / ${(t.h2 ?? 0).toFixed(1)}  H3 ${(m.h3 ?? 0).toFixed(1)} / ${(t.h3 ?? 0).toFixed(1)}` : "");
    }
  }
  return error;
}

/* --- Random search, then Nelder-Mead from the best */
export function nelderMead(f: (v: number[]) => number, start: number[], steps: number[], iterations: number): number[] {
  const n = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + steps[i] : v)))].map((v) => ({ v, f: f(v) }));
  for (let it = 0; it < iterations; it++) {
    simplex.sort((a, b) => a.f - b.f);
    const centroid = Array.from({ length: n }, (_, i) => simplex.slice(0, n).reduce((a, s) => a + s.v[i], 0) / n);
    const worst = simplex[n];
    const at = (k: number) => centroid.map((c, i) => c + k * (worst.v[i] - c));
    const r = { v: at(-1), f: 0 };
    r.f = f(r.v);
    if (r.f < simplex[0].f) {
      const e = { v: at(-2), f: 0 };
      e.f = f(e.v);
      simplex[n] = e.f < r.f ? e : r;
    } else if (r.f < simplex[n - 1].f) {
      simplex[n] = r;
    } else {
      const c = { v: at(0.5), f: 0 };
      c.f = f(c.v);
      if (c.f < worst.f) simplex[n] = c;
      else simplex = simplex.map((s, k) => (k === 0 ? s : { v: s.v.map((x, i) => simplex[0].v[i] + 0.5 * (x - simplex[0].v[i])), f: 0 })).map((s, k) => (k === 0 ? s : { ...s, f: f(s.v) }));
    }
  }
  simplex.sort((a, b) => a.f - b.f);
  return simplex[0].v;
}

if (require.main === module) {
  if (!existsSync(RESULTS)) {
    console.error(`No ${RESULTS}: run sid-oracle.ts 6581 A and 6581 B first.`);
    process.exit(2);
  }
  const targets: Target = JSON.parse(readFileSync(RESULTS, "utf8"));
  const evaluations = Number(process.argv[2] ?? 300);
  const toParams = (v: number[]) => Object.fromEntries(NAMES.map((k, i) => [k, Math.min(RANGES[k][1], Math.max(RANGES[k][0], v[i]))])) as Params;
  const f = (v: number[]) => evaluate(toParams(v), targets);
  const t0 = performance.now();
  const resume = process.argv[3] === "continue" && existsSync(join(OUT, "params.json"));
  let best = resume
    ? NAMES.map((k) => (JSON.parse(readFileSync(join(OUT, "params.json"), "utf8")).params[k] as number) ?? ({ TOP: 18000, P: 0, GB: 1, GH: 1, AS: 100, AM: 100 } as Record<string, number>)[k] ?? 0)
    : NAMES.map((k) => (RANGES[k][0] + RANGES[k][1]) / 2);
  let bestF = f(best);
  console.log(`one evaluation: ${((performance.now() - t0) / 1000).toFixed(2)} s, error ${bestF.toFixed(1)}`);
  for (let i = 0; i < (resume ? 0 : evaluations); i++) {
    const v = NAMES.map((k) => RANGES[k][0] + Math.random() * (RANGES[k][1] - RANGES[k][0]));
    const e = f(v);
    if (e < bestF) {
      best = v;
      bestF = e;
    }
  }
  console.log(`random search: error ${bestF.toFixed(1)}`);
  for (let round = 0; round < 3; round++) {
    best = nelderMead(f, best, NAMES.map((k) => (RANGES[k][1] - RANGES[k][0]) * 0.1 / (round + 1)), evaluations);
    console.log(`Nelder-Mead round ${round + 1}: error ${f(best).toFixed(1)}`);
  }
  const params = toParams(best);
  console.log(JSON.stringify(params));
  evaluate(params, targets, true);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "params.json"), JSON.stringify({ params, error: f(best) }, null, 2));
}
