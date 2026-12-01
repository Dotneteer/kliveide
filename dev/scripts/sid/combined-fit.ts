import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
/*
 * Fits Klive's combined-waveform model (dev/plans/commodore/SID_STAGE_A.md A1) to the real-chip OSC3 dumps in the
 * VICE testprogs (resid-test oscsample{0,1}-{6581,8580}wf{30,50,60,70}.dat: index n = the accumulator's upper 12
 * bits, value = OSC3; oscsample0 with PW 0, oscsample1 with PW $100). Only the fitted parameters leave this tool.
 *
 * The model: the selected waveforms each drive their 12 lines (a bit value 0/1 per line); with two or more
 * selected the lines are joined, so line i's level is the weighted average of every driver on lines j with weight
 * 1 / (1 + a * |i - j|^p) (1 on its own line); a selected pulse drives every line with strength P at its level;
 * bit i reads 1 when the level exceeds T, and never where the logical AND is 0.
 *
 * Usage: npx tsx dev/scripts/sid/combined-fit.ts <6581|8580> [iterations] (needs `npm run cbm-tests:fetch -- vice`); then combined-emit.ts   -> prints the best (a, p, P, T) per combination and the bit errors
 */
const ROOT = join(__dirname, "../../..");
const DIR = join(ROOT, ".local/commodore/vice-testprogs/SID/resid-test");
const chip = process.argv[2] ?? "6581";
const iterations = Number(process.argv[3] ?? 20000);

const dump = (file: number, wf: number) => readFileSync(`${DIR}/oscsample${file}-${chip}wf${wf.toString(16)}.dat`).subarray(2);

/* The pure waveforms' 12-bit outputs for state n (triangle without its fold when sawtooth is selected) */
const saw = (n: number) => n;
const tri = (n: number, withSaw: boolean) => {
  const acc = n << 12;
  const invert = !withSaw && (acc & 0x800000) !== 0;
  return ((invert ? ~acc : acc) >> 11) & 0xffe;
};
const pulse = (n: number, pw: number) => (n >= pw ? 0xfff : 0);

type Params = { a: number; p: number; P: number; T: number };

/* The model's 12-bit output for waveform bits `wf` (1 tri, 2 saw, 4 pulse) at state n */
function model(wf: number, n: number, pw: number, q: Params): number {
  const drivers: number[] = [];
  if (wf & 1) drivers.push(tri(n, (wf & 2) !== 0));
  if (wf & 2) drivers.push(saw(n));
  const pulseLevel = wf & 4 ? (pulse(n, pw) ? 1 : 0) : -1;
  let and = 0xfff;
  for (const d of drivers) and &= d;
  if (pulseLevel === 0) return 0;
  let out = 0;
  for (let i = 0; i < 12; i++) {
    if (!((and >> i) & 1)) continue;
    let sum = 0;
    let weight = 0;
    for (const d of drivers) {
      for (let j = 0; j < 12; j++) {
        const w = i === j ? 1 : 1 / (1 + q.a * Math.abs(i - j) ** q.p);
        sum += w * ((d >> j) & 1);
        weight += w;
      }
    }
    if (pulseLevel === 1) {
      sum += q.P;
      weight += q.P;
    }
    if (sum / weight > q.T) out |= 1 << i;
  }
  return out;
}

const popcount = (x: number) => {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
};

/* Bit errors of the upper 8 bits against both dumps (the first 8 states left out: the dumps' start-up) */
function score(wf: number, q: Params): number {
  let errors = 0;
  for (const [file, pw] of [[0, 0], [1, 0x100]] as const) {
    const d = dump(file, wf << 4);
    for (let n = 8; n < 4096; n++) errors += popcount((model(wf, n, pw, q) >> 4) ^ d[n]);
  }
  return errors;
}

const results: Record<string, Params & { errors: number }> = {};
for (const wf of [3, 5, 6, 7]) {
  // --- Random search, then local refinement around the best
  let best: Params = { a: 1, p: 1, P: 1, T: 0.5 };
  let bestScore = score(wf, best);
  const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
  for (let it = 0; it < iterations; it++) {
    const local = it > iterations / 3;
    const s = local ? 0.1 * (1 - it / iterations) + 0.005 : 1;
    const q: Params = local
      ? { a: Math.max(0, best.a * (1 + rnd(-s, s))), p: Math.max(0.1, best.p + rnd(-s, s)), P: Math.max(0, best.P * (1 + rnd(-s, s))), T: Math.min(0.999, Math.max(0.001, best.T + rnd(-s, s) * 0.2)) }
      : { a: 10 ** rnd(-2, 2), p: rnd(0.3, 4), P: 10 ** rnd(-2, 1.5), T: rnd(0.05, 0.98) };
    const sc = score(wf, q);
    if (sc < bestScore) {
      best = q;
      bestScore = sc;
    }
  }
  results[wf.toString(16)] = { ...best, errors: bestScore };
  const total = 2 * (4096 - 8) * 8;
  console.log(`${chip} wf${wf.toString(16)}0: a ${best.a.toFixed(4)} p ${best.p.toFixed(3)} P ${best.P.toFixed(4)} T ${best.T.toFixed(4)} -> ${bestScore} of ${total} bits wrong (${((100 * bestScore) / total).toFixed(2)}%), AND gives ${score(wf, { a: 1e9, p: 1, P: 0, T: 0 })}`);
}
mkdirSync(join(ROOT, ".local/sid-combined"), { recursive: true });
writeFileSync(join(ROOT, ".local/sid-combined", `${chip}.json`), JSON.stringify(results, null, 2));
