import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";

import { createTestRomSession, program, stores, type Vic20Session } from "../harness/vic20";
import { createVic20Machine, runMachineFrames } from "../harness/vic20/machine";
import {
  kliveSound, measureSounds, ringPatterns, runsApart, SOUND_CASES, unfiltered, WAVE, XVIC_SOUNDS, type SoundMeasure
} from "../harness/vic20/vicSounds";

/*
 * The VIC's sound (`dev/plans/commodore/VIC20.md` step 9f). No register reads it back, so Klive's own sound tests are
 * compared with what xvic 3.9 played (`xvic-references/README.md`, "Sounds"), and the generators with their description
 * (VIC20 §2.7), cycle by cycle.
 */

/** Pinned from the measurement of 2026-12-29: a voice's swing was at most 1.3 dB off, loudness 0.6 dB, a change 5 cycles */
const TOLERANCE = { swingDb: 1.5, loudnessDb: 0.8, cycles: 8, volumeLevel: 0.016 };
const db = (a: number, b: number) => 20 * Math.log10(a / b);

const xvic: Record<string, SoundMeasure[]> = JSON.parse(readFileSync(XVIC_SOUNDS, "utf8"));

describe("Klive's sound tests as xvic plays them", () => {
  it("has a recording of every one", () => {
    expect(Object.keys(xvic).sort()).toEqual(SOUND_CASES.map((c) => c.name).sort());
  });

  it.each(SOUND_CASES.map((c) => [c.name, c] as const))("%s", (name, c) => {
    const sounds = measureSounds(c, kliveSound(c));
    expect(sounds.length).toBe(xvic[name].length);
    sounds.forEach((sound, i) => {
      const theirs = xvic[name][i];
      const at = `sound ${i}`;
      if (name.startsWith("volume")) {
        expect(Math.abs(sound.high - theirs.high), at).toBeLessThan(TOLERANCE.volumeLevel);
        return;
      }
      expect(Math.abs(db(sound.high - sound.low, theirs.high - theirs.low)), `${at}: swing`).toBeLessThan(TOLERANCE.swingDb);
      expect(Math.abs(db(sound.rms, theirs.rms)), `${at}: loudness`).toBeLessThan(TOLERANCE.loudnessDb);
      expect(theirs.runs.length > 0, at).toBe(!name.startsWith("chords"));
      expect(runsApart(sound.runs, theirs.runs), `${at}: changes`).toBeLessThanOrEqual(TOLERANCE.cycles);
    });
  });
});

describe("The generators", () => {
  /** The lengths of the output's highs and lows, in cycles */
  const runs = (vic: Vic20Session, voice: number, count: number) => {
    const bit = () => vic.x.vic20GetVoiceRing(voice) & 1;
    const result: number[] = [];
    const next = () => {
      const now = bit();
      let cycles = 0;
      do {
        vic.runCycles(1);
        cycles++;
      } while (bit() === now);
      return cycles;
    };
    next();
    while (result.length < count) result.push(next());
    return result;
  };
  const playing = (register: number, value: number) => createTestRomSession(program(...stores([0x900e, 15], [register, value]))).runFrames(3);

  it.each([[0, 0x900a, 16], [1, 0x900b, 8], [2, 0x900c, 4]])("voice %i ($%s): eight steps high, eight low", (voice, register, divider) => {
    for (const [value, steps] of [[0x80, 127], [0xc0, 63], [0xfd, 2], [0xfe, 1], [0xff, 128]]) {
      expect(runs(playing(register, value), voice, 3), value.toString(16)).toEqual(new Array(3).fill(8 * divider * steps));
    }
  });

  it("a voice switched off empties its ring step by step, and stays low", () => {
    // --- The loop turns voice 1 on for about 200 cycles and off for about 200: its ring moves every 16
    const wait = [0xa2, 0x28, 0xca, 0xd0, 0xfd]; // LDX #40; DEX; BNE *-1
    const loop = [...stores([0x900a, 0xfe]), ...wait, ...stores([0x900a, 0x7e]), ...wait, 0x4c, 0x00, 0xe0];
    const vic = createTestRomSession(loop).runFrames(1);
    const seen: number[] = [];
    for (let i = 0; i < 2000; i++) {
      vic.runCycles(1);
      const ring = vic.x.vic20GetVoiceRing(0);
      const before = seen[seen.length - 1];
      if (ring === before) continue;
      if (before !== undefined && !(vic.vic(0xa) & 0x80)) expect(ring).toBe((before << 1) & 0xff);
      seen.push(ring);
    }
    expect(seen).toContain(0xff);
    expect(seen).toContain(0x80);
    expect(seen).toContain(0);
  });

  it("there are 16 patterns a ring can hold, the square one of them", () => {
    expect(ringPatterns()).toHaveLength(16);
    expect(ringPatterns()[0]).toBe(0);
  });

  it("the 16 waveforms sound as their patterns say", () => {
    const c = SOUND_CASES.find((c) => c.name === "waveforms-pal")!;
    const step = (127 - (WAVE.value & 0x7f)) * 8;
    measureSounds(c, kliveSound(c)).forEach((sound, n) => {
      // --- What comes out of a ring: its bits from the top, then their inverses
      const bits = Array.from({ length: 16 }, (_, i) => ((ringPatterns()[n] >> (7 - (i & 7))) & 1) ^ (i >> 3));
      const from = bits.findIndex((b, i) => b !== bits[(i + 15) % 16]);
      const lengths: number[] = [];
      for (let i = 0; i < 16; i++) {
        const at = (from + i) % 16;
        if (i === 0 || bits[at] !== bits[(at + 15) % 16]) lengths.push(0);
        lengths[lengths.length - 1] += step;
      }
      const expected = Array.from({ length: sound.runs.length }, (_, i) => lengths[i % lengths.length]);
      expect(runsApart(sound.runs, expected), `pattern ${ringPatterns()[n].toString(2).padStart(8, "0")}`).toBeLessThanOrEqual(TOLERANCE.cycles);
    });
  });

  it("run the same whether a host listens or not", () => {
    const rings = (rate: number) => {
      const vic = createTestRomSession(program(...stores([0x900e, 15], [0x900a, 0xa3], [0x900b, 0xb7], [0x900c, 0xd1], [0x900d, 0xf8])));
      vic.x.vic20SetAudioSampleRate(rate, 0);
      return Array.from({ length: 40 }, () => {
        vic.runCycles(997);
        return [0, 1, 2, 3].map((v) => vic.x.vic20GetVoiceRing(v));
      });
    };
    expect(rings(48000)).toEqual(rings(0));
  });
});

describe("The output", () => {
  it("nothing sounds at volume 0, and a volume change alone is heard", () => {
    const silent = createTestRomSession(program(...stores([0x900a, 0xf0])));
    silent.x.vic20SetAudioSampleRate(44100, 0);
    silent.runFrames(3);
    const samples = (vic: Vic20Session) =>
      new Float64Array(vic.x.memory.buffer, vic.x.vic20AudioSamplesPtr(), vic.x.vic20GetAudioSampleCount() * 2).slice();
    expect(samples(silent).every((v) => v === 0)).toBe(true);
    const click = createTestRomSession(program(...stores([0x900e, 15])));
    click.x.vic20SetAudioSampleRate(44100, 0);
    click.runFrames(1);
    expect(Math.max(...samples(click))).toBeGreaterThan(0.05);
  });

  it("the filter taken off a recording gives flat levels back", () => {
    const c = SOUND_CASES.find((c) => c.name === "volume-pal")!;
    const level = unfiltered(kliveSound(c));
    const last = level.subarray(level.length - 2500, level.length - 2000);
    expect(Math.max(...last) - Math.min(...last)).toBeLessThan(0.002);
  });
});

describe("The machine's sound in the IDE", () => {
  it("plays each frame's samples at the host's rate", async () => {
    const machine = await createVic20Machine();
    machine.setMachineProperty(AUDIO_SAMPLE_RATE, 48000);
    runMachineFrames(machine, 1);
    let count = 0;
    for (let i = 0; i < 100; i++) {
      runMachineFrames(machine, 1);
      count += machine.getAudioSamples().length;
    }
    // --- 100 frames of 312 x 71 cycles
    expect(Math.abs(count - (100 * 312 * 71 * 48000) / 1108405)).toBeLessThan(3);
  });

  it("keeps the pace of interlaced NTSC fields", async () => {
    const machine = await createVic20Machine({}, "vic20-ntsc");
    runMachineFrames(machine, 2);
    expect(machine.tactsInFrame).toBe(261 * 65);
    // --- The KERNAL's init writes $9000 once: set bit 7 after it, through a POKE of the machine's own
    runMachineFrames(machine, 150);
    machine.typeText("POKE36864,133\r");
    const lengths = new Set<number>();
    for (let i = 0; i < 60; i++) {
      runMachineFrames(machine, 1);
      lengths.add(machine.tactsInFrame);
    }
    expect([...lengths].sort()).toEqual([16965, 17062, 17063]);
    const cycles = machine.runtime!.exports.vic20GetCpuCycles(0);
    let announced = 0;
    for (let i = 0; i < 20; i++) {
      announced += machine.tactsInFrame;
      runMachineFrames(machine, 1);
    }
    expect(Math.abs(Number(machine.runtime!.exports.vic20GetCpuCycles(0)) - Number(cycles) - announced)).toBeLessThan(10);
  });
});
