import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { assemblePrg, startPrg } from "../../../test/harness/c64/demoEffects";

/*
 * The SID's analog part against the oracle (`dev/plans/commodore/SID_STAGE_A.md` D-A3 and A7; C64.md §6.4): Klive's
 * own register programs run on Klive and on x64sc 3.9 (reSID), x64sc's sound recorded to a WAV, both measured the
 * same way, and the tolerances pinned below checked. Local only: it needs an installed x64sc and is never run in CI
 * (COMMODORE_PLAN.md, oracles); only these programs' observed results are compared, nothing of reSID is read.
 *
 * Measures, over the last second of each recording (the program's steady part), after removing the mean:
 * - level: the RMS. The two differ by a gain (Klive's output is about twice x64sc's), so levels are compared as
 *   ratios to the chip's open sawtooth ("tone") on each side.
 * - brightness: the spectral centroid (Hann window, 4096 samples, 0-22 kHz), compared as Klive / x64sc.
 * - distortion (cases with a fundamental `f0`): the 2nd and 3rd harmonics against the fundamental, in dB
 *   (a Blackman-Harris window, one DFT bin at each). A triangle has no even harmonics: its H2 is made by the path.
 *
 * Stage A's and stage B's cases (`SID_STAGE_B.md`: the 6581's non-linear filter) are checked against the
 * tolerances below (B5). The results go to
 * `.local/sid-oracle/results-<chip>.json`, merged with earlier runs' (the 6581 filter fit reads them).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/sid/sid-oracle.ts [6581|8580] [A|B] [--wav]
 *   (`--wav`: Klive's recording of each case is saved too, `<case>-<chip>-klive.wav` beside x64sc's `<case>-<chip>.wav`,
 *   as the core's samples, 16-bit mono, unscaled)
 *   X64SC=<path to x64sc> (default `.local/vice-plain/bin/x64sc`); output in `.local/sid-oracle/`.
 *   Takes about a minute per chip and stage (x64sc runs each program to its exit at full speed).
 */

const ROOT = join(__dirname, "../../..");
const OUT = join(ROOT, ".local/sid-oracle");
const X64SC = process.env.X64SC ?? join(ROOT, ".local/vice-plain/bin/x64sc");
const RATE = 44100;
const COMMON = join(ROOT, "test/c64-hw/effects/common.k6502.asm");

/* --- The tolerances (C64.md §6.4), first fixed after A2-A5's measurement on 2026-12-01 */
const TOLERANCE = {
  /* the low-passed pulse's centroid, Klive / x64sc: 6581 (Klive's own curve, D-A2: real chips differ, the bias
     setting is for that; 25% by the author's decision, FC hi 16 measuring -21%), 8580 */
  brightness: { 6581: 0.25, 8580: 0.1 },
  /* a level relative to the open tone, Klive's ratio / x64sc's */
  level: 0.1,
  /* stage B (B5, the author's decisions of 2026-12-01): the 6581's H2 within 8 dB of x64sc's (floored at -60 dB; the
     8580's filter is linear by decision, so its H2 is not compared), the pulses' brightness within 25%, and the
     levels where the model reaches its limit at their measured error plus 10 points */
  h2Db: 8,
  pulseBrightness: 0.25,
  levelOverrides: {
    6581: {
      /* measured error + 10 points (the author's rule, B5), as of the input-loading refit (2026-12-01) */
      /* the lowest cutoff's level against the input level (+28.1%, -27.0%) */
      "tri1-lp16": 0.39,
      "tri3-lp16": 0.38,
      /* three voices at FC hi 160 (+21.4%) */
      "tri3-lp160": 0.32,
      /* resonance 8 at three voices (+11.3%) */
      "tri3-lp48-res8": 0.22
      /* (three voices at FC hi 48, resonance 15, the pulse at sustain 7 and 11 and one triangle at FC hi 160 are within
         the plain 10% since this refit) */
    },
    /* the 8580's band-pass and high-pass are low in stage A's linear filter (-13%, -20%): to look at later */
    8580: { "tri3-bp48": 0.25, "tri3-hp48": 0.25 }
  } as Record<number, Record<string, number>>
};

type Chip = 6581 | 8580;
type Case = {
  name: string;
  /* the program's body after `Quiet()`, then it waits `frames` frames and exits */
  body: string;
  frames: number;
  check: "tone" | "brightness" | "level" | "report";
  /* the stage whose case it is; stage B's are reported, not checked */
  stage?: "A" | "B";
  /* the fundamental in Hz, for the distortion measures */
  f0?: number;
};

const store = (pairs: [number, number][]) => pairs.map(([v, r]) => `  lda #$${v.toString(16)}\n  sta $d4${r.toString(16).padStart(2, "0")}`).join("\n");

/* Voice 1 sawtooth at 440 Hz, open: the level reference */
const TONE = store([[0x45, 0x00], [0x1d, 0x01], [0x00, 0x05], [0xf0, 0x06], [0x0f, 0x18], [0x21, 0x04]]);
/* Voice 1 pulse at 220 Hz (PW 50%) through the low-pass, RES 8, FC hi `fc` */
const LOWPASS = (fc: number) =>
  store([[0xa3, 0x00], [0x0e, 0x01], [0x00, 0x02], [0x08, 0x03], [0xf0, 0x06], [0x81, 0x17], [0x1f, 0x18], [0x00, 0x15], [fc, 0x16], [0x41, 0x04]]);
/* Voice 1 triangle at 440 Hz, open */
const TRIANGLE = store([[0x45, 0x00], [0x1d, 0x01], [0x00, 0x05], [0xf0, 0x06], [0x0f, 0x18], [0x11, 0x04]]);
/* A $D418 digi: volume 15 and 0 in turn at about 4 kHz, no voice gated, for about 2.5 s (it exits itself) */
const DIGI = `  ldy #0
  lda #0
  sta $03
DigiLoop:
  lda #$0f
  sta $d418
  ldx #$18
  dex
  bne * - 1
  lda #$00
  sta $d418
  ldx #$18
  dex
  bne * - 1
  dey
  bne DigiLoop
  inc $03
  lda $03
  cmp #40
  bne DigiLoop`;

/* Stage B's input: a triangle at 440 Hz on `voices` voices (in phase), RES `res`, mode bits `mode` ($10 LP,
   $20 BP, $40 HP), FC hi `fc`, sustain `sustain` */
const TRI = (voices: number, res: number, mode: number, fc: number, sustain = 15) => {
  const regs: [number, number][] = [];
  for (let v = 0; v < voices; v++) regs.push([0x45, 7 * v], [0x1d, 7 * v + 1], [0x00, 7 * v + 5], [sustain << 4, 7 * v + 6]);
  regs.push([(res << 4) | ((1 << voices) - 1), 0x17], [mode | 0x0f, 0x18], [0x00, 0x15], [fc, 0x16]);
  for (let v = 0; v < voices; v++) regs.push([0x11, 7 * v + 4]);
  return store(regs);
};
/* Stage B: the low-passed 220 Hz pulse at FC hi 48 and sustain `sustain` (the cutoff's shift with level) */
const PULSE_SUSTAIN = (sustain: number) =>
  store([[0xa3, 0x00], [0x0e, 0x01], [0x00, 0x02], [0x08, 0x03], [sustain << 4, 0x06], [0x81, 0x17], [0x1f, 0x18], [0x00, 0x15], [48, 0x16], [0x41, 0x04]]);
const F_TRI = (7493 * 985249) / 2 ** 24;
const F_PULSE = (3747 * 985249) / 2 ** 24;

const CASES: Case[] = [
  { name: "tone", body: TONE, frames: 100, check: "tone" },
  { name: "triangle", body: TRIANGLE, frames: 100, check: "level" },
  ...[16, 48, 96, 160, 224].map((fc) => ({ name: `lowpass-fc${fc}`, body: LOWPASS(fc), frames: 60, check: "brightness" as const, f0: F_PULSE })),
  { name: "digi", body: DIGI, frames: 0, check: "level" },
  /* the same with 3OFF: voice 3 leaves the mixer, its DC and its input (the mixer's loading) */
  { name: "digi-3off", body: DIGI.replace("lda #$0f", "lda #$8f").replace("lda #$00\n  sta $d418", "lda #$80\n  sta $d418"), frames: 0, check: "level" },
  // --- Stage B (B1): the input level, resonance, modes, the cutoff's shift with level
  ...[1, 2, 3].map((v) => ({ name: `tri${v}-lp48`, body: TRI(v, 0, 0x10, 48), frames: 100, check: "report" as const, stage: "B" as const, f0: F_TRI })),
  ...[1, 3].map((v) => ({ name: `tri${v}-lp16`, body: TRI(v, 0, 0x10, 16), frames: 100, check: "report" as const, stage: "B" as const, f0: F_TRI })),
  ...[1, 3].map((v) => ({ name: `tri${v}-lp160`, body: TRI(v, 0, 0x10, 160), frames: 100, check: "report" as const, stage: "B" as const, f0: F_TRI })),
  ...[8, 15].map((r) => ({ name: `tri3-lp48-res${r}`, body: TRI(3, r, 0x10, 48), frames: 100, check: "report" as const, stage: "B" as const, f0: F_TRI })),
  { name: "tri3-bp48", body: TRI(3, 0, 0x20, 48), frames: 100, check: "report", stage: "B", f0: F_TRI },
  { name: "tri3-hp48", body: TRI(3, 0, 0x40, 48), frames: 100, check: "report", stage: "B", f0: F_TRI },
  ...[3, 7, 11].map((s) => ({ name: `pulse-lp48-sus${s}`, body: PULSE_SUSTAIN(s), frames: 60, check: "report" as const, stage: "B" as const, f0: F_PULSE }))
];

function source(c: Case): string {
  const wait = c.frames
    ? `  lda #${c.frames}\n  sta $02\nWait:\n  WaitFrameStart()\n  dec $02\n  bne Wait\n`
    : "";
  return `#include "${COMMON}"\n  BasicStub()\n  .org $0810\n  Quiet()\n${c.body}\n${wait}  Exit()\n`;
}

type Measures = { rms: number; centroid: number; h2?: number; h3?: number };

/* The amplitude at `hz` (Blackman-Harris window, one DFT bin) */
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

function measure(x: number[], f0?: number): Measures {
  const tail = x.slice(Math.max(0, x.length - RATE));
  const mean = tail.reduce((a, v) => a + v, 0) / tail.length;
  const y = tail.map((v) => v - mean);
  const rms = Math.sqrt(y.reduce((a, v) => a + v * v, 0) / y.length);
  const N = 4096, o = Math.max(0, Math.floor(y.length / 2 - N / 2));
  let num = 0, den = 0;
  for (let k = 1; k < N / 2; k++) {
    let re = 0, im = 0;
    for (let t = 0; t < N; t++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / N);
      const a = (2 * Math.PI * k * t) / N;
      re += w * y[o + t] * Math.cos(a);
      im -= w * y[o + t] * Math.sin(a);
    }
    const m = Math.hypot(re, im);
    num += (m * k * RATE) / N;
    den += m;
  }
  const result: Measures = { rms, centroid: den ? num / den : 0 };
  if (f0) {
    const h1 = amplitude(y, f0);
    result.h2 = 20 * Math.log10(amplitude(y, 2 * f0) / h1);
    result.h3 = 20 * Math.log10(amplitude(y, 3 * f0) / h1);
  }
  return result;
}

function runKlive(prg: Uint8Array, chip: Chip): number[] {
  const c64 = startPrg(prg, chip === 8580 ? 3 : 0);
  c64.x.c64SetSidModel(chip === 8580 ? 1 : 0);
  c64.x.c64SetAudioSampleRate(RATE, 0);
  const out: number[] = [];
  for (let f = 0; f < 400 && !c64.x.c64GetDebugExit(); f++) {
    c64.x.c64RunUntilExit(19656);
    const count = c64.x.c64GetAudioSampleCount();
    const v = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioRawSamplesPtr(), count * 2);
    for (let i = 0; i < count; i++) out.push(v[i * 2]);
  }
  return out;
}

/* A 16-bit mono WAV of samples in -1..1 */
function writeWav(file: string, samples: number[]): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([header, data]));
}

/* x64sc under `script` (VICE 3.9's logger crashes when its output is not a terminal), its sound to a WAV */
function runX64sc(prgFile: string, chip: Chip, stem: string): number[] {
  const wav = `${stem}.wav`;
  const args = ["-default", "-pal", "-VICIImodel", chip === 8580 ? "1" : "0", "-sidenginemodel", chip === 8580 ? "257" : "256",
    "-autostartprgmode", "1", "-sounddev", "wav", "-soundarg", wav, "-soundrate", String(RATE), "-debugcart",
    "-limitcycles", "40000000", prgFile];
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  const run = process.platform === "darwin"
    ? spawnSync("script", ["-q", `${stem}.log`, X64SC, ...args], { env, timeout: 300_000, stdio: "ignore" })
    : spawnSync("script", ["-q", "-c", [X64SC, ...args].join(" "), `${stem}.log`], { env, timeout: 300_000, stdio: "ignore" });
  if (run.error || !existsSync(wav)) throw new Error(`x64sc made no recording for ${stem} (see ${stem}.log)`);
  const buf = readFileSync(wav);
  const at = buf.indexOf("data") + 8;
  const channels = buf.readUInt16LE(22);
  const out: number[] = [];
  for (let o = at; o + 2 <= buf.length; o += 2 * channels) out.push(buf.readInt16LE(o) / 32768);
  return out;
}

(async () => {
  if (!existsSync(X64SC)) {
    console.error(`No x64sc at ${X64SC}: set X64SC to an installed VICE 3.9 x64sc.`);
    process.exit(2);
  }
  mkdirSync(OUT, { recursive: true });
  const chipArg = process.argv.slice(2).find((a) => a === "6581" || a === "8580");
  const stageArg = process.argv.slice(2).find((a) => a === "A" || a === "B");
  const chips: Chip[] = chipArg ? [Number(chipArg) as Chip] : [6581, 8580];
  /* the tone is every level's reference, so it always runs */
  const cases = CASES.filter((c) => c.name === "tone" || !stageArg || (c.stage ?? "A") === stageArg);
  const db = (v?: number) => (v === undefined ? "" : v.toFixed(1));
  let failures = 0;
  for (const chip of chips) {
    const results: Record<string, { klive: Measures; x64sc: Measures }> = {};
    for (const c of cases) {
      const asm = join(OUT, `${c.name}.k6502.asm`);
      writeFileSync(asm, source(c));
      const { prg } = await assemblePrg(asm);
      const prgFile = join(OUT, `${c.name}.prg`);
      writeFileSync(prgFile, prg);
      const klive = runKlive(prg, chip);
      if (process.argv.includes("--wav")) writeWav(join(OUT, `${c.name}-${chip}-klive.wav`), klive);
      results[c.name] = {
        klive: measure(klive, c.f0),
        x64sc: measure(runX64sc(prgFile, chip, join(OUT, `${c.name}-${chip}`)), c.f0)
      };
    }
    const tone = results.tone;
    console.log(`\n${chip}: Klive's level ${(tone.klive.rms / tone.x64sc.rms).toFixed(2)}x x64sc's (the gain; levels below are relative to the tone)`);
    console.log("case".padEnd(18), "Klive rms/tone".padStart(15), "x64sc rms/tone".padStart(15), "Klive Hz".padStart(9), "x64sc Hz".padStart(9),
      "K H2".padStart(7), "X H2".padStart(7), "K H3".padStart(7), "X H3".padStart(7), "  check");
    for (const c of cases) {
      const r = results[c.name];
      const kLevel = r.klive.rms / tone.klive.rms, vLevel = r.x64sc.rms / tone.x64sc.rms;
      let verdict = "";
      if (c.check === "brightness") {
        const off = r.klive.centroid / r.x64sc.centroid - 1;
        let ok = Math.abs(off) <= TOLERANCE.brightness[chip];
        verdict = `brightness ${(100 * off).toFixed(1)}% (<= ${100 * TOLERANCE.brightness[chip]}%)`;
        /* --- The 6581's pulses: their 2nd harmonic too (the listening refit removed an extra one at high cutoffs) */
        if (chip === 6581 && r.klive.h2 !== undefined && r.x64sc.h2 !== undefined) {
          const h2 = Math.max(-60, r.klive.h2) - Math.max(-60, r.x64sc.h2);
          ok &&= Math.abs(h2) <= TOLERANCE.h2Db;
          verdict += `, H2 ${h2.toFixed(1)} dB (<= ${TOLERANCE.h2Db})`;
        }
        verdict += ok ? " ok" : " FAIL";
        if (!ok) failures++;
      } else if (c.check === "level") {
        // --- (The 8580's digi too, since its voices got their DC for VICE parity, 2026-12-01)
        const off = kLevel / vLevel - 1;
        const ok = Math.abs(off) <= TOLERANCE.level;
        verdict = `level ${(100 * off).toFixed(1)}% (<= ${100 * TOLERANCE.level}%) ${ok ? "ok" : "FAIL"}`;
        if (!ok) failures++;
      } else if (c.stage === "B") {
        const parts: string[] = [];
        let ok = true;
        const levelTolerance = TOLERANCE.levelOverrides[chip]?.[c.name] ?? TOLERANCE.level;
        const levelOff = kLevel / vLevel - 1;
        ok &&= Math.abs(levelOff) <= levelTolerance;
        parts.push(`level ${(100 * levelOff).toFixed(1)}% (<= ${Math.round(100 * levelTolerance)}%)`);
        if (c.name.startsWith("pulse")) {
          const off = r.klive.centroid / r.x64sc.centroid - 1;
          ok &&= Math.abs(off) <= TOLERANCE.pulseBrightness;
          parts.push(`brightness ${(100 * off).toFixed(1)}% (<= ${100 * TOLERANCE.pulseBrightness}%)`);
        } else if (chip === 6581 && r.klive.h2 !== undefined && r.x64sc.h2 !== undefined) {
          const off = Math.max(-60, r.klive.h2) - Math.max(-60, r.x64sc.h2);
          ok &&= Math.abs(off) <= TOLERANCE.h2Db;
          parts.push(`H2 ${off.toFixed(1)} dB (<= ${TOLERANCE.h2Db})`);
        }
        verdict = `${parts.join(", ")} ${ok ? "ok" : "FAIL"}`;
        if (!ok) failures++;
      } else {
        verdict = "reference";
      }
      console.log(c.name.padEnd(18), kLevel.toFixed(3).padStart(15), vLevel.toFixed(3).padStart(15),
        r.klive.centroid.toFixed(0).padStart(9), r.x64sc.centroid.toFixed(0).padStart(9),
        db(r.klive.h2).padStart(7), db(r.x64sc.h2).padStart(7), db(r.klive.h3).padStart(7), db(r.x64sc.h3).padStart(7), " ", verdict);
    }
    /* --- Merged with earlier runs' results (a run of one stage keeps the other's) */
    const file = join(OUT, `results-${chip}.json`);
    const earlier = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    writeFileSync(file, JSON.stringify({ ...earlier, ...results }, null, 2));
  }
  console.log(failures ? `\n${failures} outside the tolerances` : "\nAll within the tolerances");
  process.exit(failures ? 1 : 0);
})();
