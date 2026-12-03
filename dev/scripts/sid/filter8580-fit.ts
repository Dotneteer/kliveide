import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createTestRomSession } from "../../../test/harness/c64";
import { CLOCK, DECIMATE, measure, type Measures, N, nelderMead, SETTLE, type Spec, SPECS, STEP, type Target } from "./filter6581-fit";

/*
 * Fits the 8580's linear filter in `sid-analog.c` to the oracle's measurements of Klive's own programs on the 8580
 * (`sid-oracle.ts 8580`, `.local/sid-oracle/results-8580.json`), the cases and measures of `filter6581-fit.ts`.
 * The model, per analog step: hp = in - lp - d bp, bp += c hp, lp += c bp; out = G lp + GB bp + GH hp, as the mode bits
 * select. The resonance is reSID's mapping from the 8580's die (read for facts only, D1): 1/Q = 2^((4 - RES) / 8);
 * the cutoff a line, F0 + FS x FC (Hz); G, GB and GH the mixer's paths. The 8580 is linear by design (stage B does
 * not touch it): only levels and brightness are fitted.
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/sid/filter8580-fit.ts [evaluations]
 *   -> the parameters, each case against x64sc, `.local/sid-filter-fit/params-8580.json`
 */

const ROOT = join(__dirname, "../../..");
const RESULTS = join(ROOT, ".local/sid-oracle/results-8580.json");
const OUT = join(ROOT, ".local/sid-filter-fit");
const VOICE_DC = 0.07;
const WAVE_ZERO = 0x800;

type Params = { F0: number; FS: number; G: number; GB: number; GH: number };
const NAMES: (keyof Params)[] = ["F0", "FS", "G", "GB", "GH"];
const RANGES: Record<keyof Params, [number, number]> = { F0: [0, 400], FS: [2, 14], G: [0.5, 1.5], GB: [0.5, 2], GH: [0.5, 2] };
/* Stage A's 8580: 30 Hz + 10 Hz per step, unity gains */
const START: Params = { F0: 30, FS: 10, G: 1, GB: 1, GH: 1 };

const session = createTestRomSession([0x4c, 0x00, 0xe0]);
const waveDac = Float64Array.from({ length: 4096 }, (_, n) => session.x.c64GetSidDac(1, 0, n));
const envDac = Float64Array.from({ length: 256 }, (_, n) => session.x.c64GetSidDac(1, 1, n));
const zero = waveDac[WAVE_ZERO];

function voiceLevel(spec: Spec, cycle: number): number {
  const acc = (cycle * spec.freq) & 0xffffff;
  let w: number;
  if (spec.wave === "saw") w = acc >> 12;
  else if (spec.wave === "tri") w = (((acc & 0x800000) ? ~acc : acc) >> 11) & 0xffe;
  else w = (acc >> 12) >= 0x800 ? 0xfff : 0;
  return VOICE_DC + (waveDac[w] - zero) * envDac[spec.sustain * 17];
}

function simulate(spec: Spec, p: Params): number[] {
  const fc = p.F0 + p.FS * spec.fcHi * 8;
  const stepRate = CLOCK / STEP;
  const c = (2 * Math.PI * fc) / stepRate;
  const d = Math.pow(2, (4 - spec.res) / 8);
  const outA = (2 * Math.PI * 16000) / stepRate / (1 + (2 * Math.PI * 16000) / stepRate);
  let lp = 0, bp = 0, outLp = 0, acc = 0, sum = 0, k = 0;
  const out: number[] = [];
  for (let t = 0; t < SETTLE + N * DECIMATE; t++) {
    sum += spec.voices * voiceLevel(spec, t);
    if (++k >= STEP) {
      const level = sum / STEP;
      sum = 0;
      k = 0;
      let mix = level;
      if (spec.filtered) {
        const hp = level - lp - d * bp;
        bp += c * hp;
        lp += c * bp;
        mix = (spec.mode & 0x10 ? p.G * lp : 0) + (spec.mode & 0x20 ? p.GB * bp : 0) + (spec.mode & 0x40 ? p.GH * hp : 0);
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

/* Levels and (pulse) brightness in dB; the 8580's harmonics are not fitted (linear by design) */
function evaluate(p: Params, targets: Target, report = false): number {
  const tone = measure(simulate(SPECS[0], p), SPECS[0]).rms;
  const toneX = targets.tone.x64sc.rms;
  let error = 0;
  for (const spec of SPECS.slice(1)) {
    const t = targets[spec.name]?.x64sc as Measures | undefined;
    if (!t) continue;
    const m = measure(simulate(spec, p), { ...spec, harmonics: false });
    const level = 20 * Math.log10((m.rms / tone) / (t.rms / toneX));
    const bright = spec.brightness ? 20 * Math.log10(m.centroid / t.centroid) : 0;
    error += level * level + bright * bright;
    if (report) console.log(spec.name.padEnd(18), `level ${level.toFixed(1).padStart(6)} dB`, spec.brightness ? `brightness ${bright.toFixed(1)} dB` : "");
  }
  return error;
}

if (!existsSync(RESULTS)) {
  console.error(`No ${RESULTS}: run sid-oracle.ts 8580 first.`);
  process.exit(2);
}
const targets: Target = JSON.parse(readFileSync(RESULTS, "utf8"));
const evaluations = Number(process.argv[2] ?? 200);
const toParams = (v: number[]) => Object.fromEntries(NAMES.map((k, i) => [k, Math.min(RANGES[k][1], Math.max(RANGES[k][0], v[i]))])) as Params;
const f = (v: number[]) => evaluate(toParams(v), targets);
let best = NAMES.map((k) => START[k]);
console.log(`stage A's 8580: error ${f(best).toFixed(1)}`);
evaluate(START, targets, true);
for (let round = 0; round < 3; round++) {
  best = nelderMead(f, best, NAMES.map((k) => (RANGES[k][1] - RANGES[k][0]) * 0.1 / (round + 1)), evaluations);
  console.log(`Nelder-Mead round ${round + 1}: error ${f(best).toFixed(1)}`);
}
const params = toParams(best);
console.log(JSON.stringify(params));
evaluate(params, targets, true);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "params-8580.json"), JSON.stringify({ params, error: f(best) }, null, 2));
