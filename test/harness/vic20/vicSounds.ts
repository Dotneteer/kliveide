import { join } from "node:path";

import { buildTestRom } from "../commodore/testRom";
import { VIC20_RAM, Vic20Session } from "./session";
import { poke, wait, type VicChip } from "./vicProbes";

/*
 * Klive's own sound tests for the VIC (`dev/plans/commodore/VIC20.md` step 9f): ROMs in the KERNAL's place that write the
 * sound registers at exact cycles from power-on, so Klive and xvic play the same thing. No register reads the sound back,
 * so xvic's recordings are the only judge: `dev/scripts/vic20-sound-oracle.ts` makes them and keeps what it measured in
 * `test/vic20-hw/xvic-references/sound.json`.
 */

export const SOUND_RATE = 96000;
export const VIC_CLOCK = { pal: 1108405, ntsc: 1022727 } as const;
export const VOICES = { low: 0x900a, middle: 0x900b, high: 0x900c, noise: 0x900d } as const;
const VOLUME = 0x900e;
export const XVIC_SOUNDS = join(__dirname, "../../vic20-hw/xvic-references/sound.json");
/** Cycles before the first sound: xvic's output needs a moment to start */
const LEAD = 30_000;
/** The ROM's code before it: CPU reset and the registers' clearing */
const SETUP = 120;

/** A write, `cycle` cycles after the lead's end */
type Write = { cycle: number; address: number; value: number };
/** `each`: the cycles from one sound of the case to the next */
export type SoundCase = { name: string; chip: VicChip; cycles: number; each: number; code: number[] };

const DELAY_CODE = [0xca, 0xd0, 0xfd, 0x60]; // DEX; BNE *-1; RTS

/** A longer one: `LDY #n; JSR` takes 1286n + 13 cycles */
const LONG_DELAY = 0xff08;
const LONG_DELAY_CODE = [0xa2, 0x00, 0xca, 0xd0, 0xfd, 0x88, 0xd0, 0xf8, 0x60]; // LDX #0; DEX; BNE *-1; DEY; BNE *-6; RTS

/** Code that takes exactly `cycles` cycles */
function pause(cycles: number): number[] {
  const code: number[] = [];
  while (cycles > 1400) {
    const turns = Math.min(255, Math.floor((cycles - 100) / 1286));
    code.push(0xa0, turns, 0x20, LONG_DELAY & 0xff, LONG_DELAY >> 8);
    cycles -= turns * 1286 + 13;
  }
  return cycles ? [...code, ...wait(cycles)] : code;
}

/** Writes at least 6 cycles apart */
function writes(list: Write[], cycles: number): number[] {
  const code: number[] = [];
  let at = 0;
  for (const w of list) {
    code.push(...pause(w.cycle - at), ...poke(w.address, w.value));
    at = w.cycle + 6;
  }
  return [...code, ...pause(cycles - at)];
}

const sequence = (chip: VicChip, name: string, cycles: number, each: number, list: Write[]): SoundCase => ({
  name: `${name}-${chip}`, chip, cycles, each, code: writes(list, cycles)
});

/** One voice through several values, each for `each` cycles */
const voice = (chip: VicChip, name: keyof typeof VOICES, values: number[], each: number): SoundCase =>
  sequence(chip, name, values.length * each, each, [
    { cycle: 0, address: VOLUME, value: 8 },
    ...values.map((value, i) => ({ cycle: i * each + 6, address: VOICES[name], value }))
  ]);

/** The noise at one pitch from power-on: its register starts empty, so its bits are the same every time */
const noise = (chip: VicChip, value: number): SoundCase =>
  sequence(chip, `noise-${value.toString(16)}`, 200_000, 200_000, [
    { cycle: 0, address: VOLUME, value: 8 },
    { cycle: 6, address: VOICES.noise, value }
  ]);

/**
 * The patterns a ring of eight bits can circulate, each once: a bit comes back inverted, so 256 patterns fall into groups
 * of 16 steps. There are 16 (viznut's 15 new waveforms and the square)
 */
export function ringPatterns(): number[] {
  const seen = new Set<number>();
  const found: number[] = [];
  for (let first = 0; first < 256; first++) {
    if (seen.has(first)) continue;
    found.push(first);
    for (let i = 0, ring = first; i < 16; i++) {
      seen.add(ring);
      ring = ((ring << 1) & 0xff) | ((ring >> 7) ^ 1);
    }
  }
  return found;
}

/** Cycles a waveform plays, and the value it plays at */
export const WAVE = { each: 24_000, value: 0xe0 };

/**
 * The middle voice with every waveform: at $FE its ring moves every 8 cycles, so eight writes 8 cycles apart put a pattern
 * in, bit by bit, by turning the voice on and off; the ninth sets the pitch. The ring is emptied first, with the voice off
 */
function waveforms(chip: VicChip): SoundCase {
  const patterns = ringPatterns();
  const list: Write[] = [{ cycle: 0, address: VOLUME, value: 8 }];
  patterns.forEach((pattern, n) => {
    // --- The start is a multiple of 8 cycles from the last pattern's, so all of them meet the divider alike
    const start = 8 + n * WAVE.each;
    list.push({ cycle: start, address: VOICES.middle, value: 0x7e });
    for (let bit = 0; bit < 8; bit++) {
      list.push({ cycle: start + 2000 + bit * 8, address: VOICES.middle, value: 0x7e | (pattern & (0x80 >> bit) ? 0x80 : 0) });
    }
    list.push({ cycle: start + 2064, address: VOICES.middle, value: WAVE.value });
  });
  return sequence(chip, "waveforms", patterns.length * WAVE.each + 8, WAVE.each, list);
}

/** The volume alone: no voice sounds, and every change is a click */
const volumes = (chip: VicChip): SoundCase =>
  sequence(chip, "volume", 15 * 10_000, 10_000, Array.from({ length: 15 }, (_, i) => ({ cycle: i * 10_000, address: VOLUME, value: i + 1 })));

/** Four voices join one after the other, at volume 5, 10 and 15 */
const chords = (chip: VicChip): SoundCase =>
  sequence(chip, "chords", 3 * 4 * 80_000, 80_000, [5, 10, 15].flatMap((volume, i) => [
    { cycle: i * 320_000, address: VOLUME, value: volume },
    ...[[VOICES.low, 0xc3], [VOICES.middle, 0xcf], [VOICES.high, 0xd7], [VOICES.noise, 0xf0]].map(([address, value], v) => ({
      cycle: i * 320_000 + v * 80_000 + 6, address, value
    })),
    ...[VOICES.low, VOICES.middle, VOICES.high, VOICES.noise].map((address, v) => ({ cycle: (i + 1) * 320_000 - 60 + v * 6, address, value: 0 }))
  ]));

export const SOUND_CASES: SoundCase[] = (["pal", "ntsc"] as const).flatMap((chip) => [
  voice(chip, "low", [0x80, 0xc0, 0xe7, 0xf5, 0xfe, 0xff], 80_000),
  voice(chip, "middle", [0x80, 0xc0, 0xe7, 0xf5, 0xfd, 0xff], 80_000),
  voice(chip, "high", [0x80, 0xc0, 0xe7, 0xf5, 0xfa, 0xff], 80_000),
  ...[0xc0, 0xf0, 0xfa, 0xff].map((value) => noise(chip, value)),
  waveforms(chip),
  volumes(chip),
  chords(chip)
]);

/** The case's ROM: every VIC register 0, the lead, the case, then VICE's debug cartridge, which ends xvic's run */
export function soundRom({ code }: SoundCase): Uint8Array {
  const all = [
    0x78, 0xd8, 0xa2, 0xff, 0x9a, // SEI; CLD; LDX #$FF; TXS
    ...Array.from({ length: 16 }, (_, r) => poke(0x9000 + r, 0)).flat(),
    ...pause(LEAD), ...code, ...poke(0x910f, 0)
  ];
  const end = 0xe000 + all.length;
  return buildTestRom([...all, 0x4c, end & 0xff, end >> 8], {
    extra: [{ address: 0xff00, bytes: DELAY_CODE }, { address: LONG_DELAY, bytes: LONG_DELAY_CODE }]
  });
}

/** Klive's own recording: the core's samples to the debug cartridge's write, with drive 8 off */
export function kliveSound(c: SoundCase, rate = SOUND_RATE): Float64Array {
  const { x } = new Vic20Session(c.chip, VIC20_RAM.none, soundRom(c));
  x.vic20SetDrive8(0);
  x.vic20SetAudioSampleRate(rate, 0);
  x.vic20SetDebugCart(1);
  const parts: number[] = [];
  while (!x.vic20GetDebugExit()) {
    x.vic20ExecuteFrame();
    const samples = new Float64Array(x.memory.buffer, x.vic20AudioRawSamplesPtr(), x.vic20GetAudioSampleCount() * 2);
    for (let i = 0; i < samples.length; i += 2) parts.push(samples[i]);
  }
  return Float64Array.from(parts);
}

/** The level before the output's filter (a low-pass at 0.1 ms, a high-pass at 1 ms), from a recording at `rate` */
export function unfiltered(recording: ArrayLike<number>, rate = SOUND_RATE): Float64Array {
  const low = 1e-4 * rate, high = 1e-3 * rate; // --- time constants in samples
  const a = low / (low + 1), h = high / (high + 1);
  const out = new Float64Array(recording.length);
  let passed = 0, before = 0;
  for (let i = 0; i < recording.length; i++) {
    const next = passed + recording[i] / h - before;
    out[i] = (next - passed * a) / (1 - a);
    passed = next;
    before = recording[i];
  }
  return out;
}

/** What is compared of one of a case's sounds */
export type SoundMeasure = {
  /** The lowest and the highest level it keeps, before the output's filter; 1 is full scale */
  low: number;
  high: number;
  /** The root mean square after the filter: how loud it is */
  rms: number;
  /** The cycles between the changes of level, the first ones; empty where several voices sound */
  runs: number[];
};

const RUNS_KEPT = 64;

/**
 * Measures each of a case's sounds. The start of each is left out: there the last sound's filter tail and a counter still
 * on its old value (`vic20-audio.c`) blur it
 */
export function measureSounds(c: SoundCase, recording: ArrayLike<number>, rate = SOUND_RATE): SoundMeasure[] {
  const perSample = VIC_CLOCK[c.chip] / rate;
  const level = unfiltered(recording, rate);
  const start = SETUP + LEAD;
  const settle = Math.min(3000, c.each * 0.15);
  return Array.from({ length: Math.floor(c.cycles / c.each) }, (_, n) => {
    const from = Math.floor((start + n * c.each + settle) / perSample);
    const to = Math.min(level.length, Math.floor((start + (n + 1) * c.each - 300) / perSample));
    const part = level.subarray(from, to);
    const ordered = Float64Array.from(part).sort();
    const low = ordered[Math.floor(ordered.length * 0.02)];
    const high = ordered[Math.floor(ordered.length * 0.98)];
    let sum = 0;
    for (let i = from; i < to; i++) sum += recording[i] ** 2;
    const runs: number[] = [];
    if (high - low > 0.05 && !c.name.startsWith("chords")) {
      const middle = (low + high) / 2;
      let last: number | undefined;
      for (let i = 1; i < part.length && runs.length < RUNS_KEPT; i++) {
        if (part[i] > middle === part[i - 1] > middle) continue;
        const at = (i - 1 + (middle - part[i - 1]) / (part[i] - part[i - 1])) * perSample;
        if (last !== undefined) runs.push(Math.round(at - last));
        last = at;
      }
    }
    return { low: round(low), high: round(high), rms: round(Math.sqrt(sum / (to - from))), runs };
  });
}
const round = (v: number) => Math.round(v * 10_000) / 10_000;

/**
 * How far `runs` are from `expected`, in cycles, when lined up best. A waveform repeats after at most 8 runs and starts
 * where the last sound left its counter, so either list may begin up to 7 later; at least half of the shorter is compared
 */
export function runsApart(runs: number[], expected: number[]): number {
  const enough = Math.min(runs.length, expected.length) / 2;
  let best = runs.length === expected.length ? 0 : Infinity;
  if (enough) best = Infinity;
  for (let shift = -7; shift <= 7; shift++) {
    const a = runs.slice(Math.max(0, shift)), b = expected.slice(Math.max(0, -shift));
    const n = Math.min(a.length, b.length);
    if (n && n >= enough) best = Math.min(best, Math.max(...a.slice(0, n).map((v, i) => Math.abs(v - b[i]))));
  }
  return best;
}
