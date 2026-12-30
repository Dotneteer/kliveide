import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  kliveSound, measureSounds, runsApart, SOUND_CASES, SOUND_RATE, soundRom, XVIC_SOUNDS, type SoundCase, type SoundMeasure
} from "../../test/harness/vic20/vicSounds";
import { ORACLE_OUT, runXvic } from "./vic20-picture-oracle";

/*
 * The VIC's sound on the oracle (`dev/plans/commodore/VIC20.md` step 9f): plays Klive's own sound tests
 * (`test/harness/vic20/vicSounds.ts`) on xvic 3.9, records them, measures the recordings and keeps the measures in
 * `test/vic20-hw/xvic-references/sound.json`, which `test/vic20-hw/vic-sound.test.ts` compares Klive with. Prints both sides.
 * Local only: it needs an installed xvic and never runs in CI (VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-sound-oracle.ts [filter]
 *   COMPARE=1 leaves sound.json alone. Both recordings of each case are kept, to listen to:
 *   `.local/vic20-oracle/sound/<case>.wav` (xvic) and `<case>-klive.wav`.
 */

const OUT = join(ORACLE_OUT, "sound");

/** xvic's recording. Not in warp mode, where it writes no sound; a recording device does not wait for real time anyway */
function xvicSound(c: SoundCase): Float64Array {
  const wav = join(OUT, `${c.name}.wav`), rom = join(OUT, `${c.name}.rom`);
  if (existsSync(wav)) rmSync(wav);
  writeFileSync(rom, soundRom(c));
  runXvic(`sound/${c.name}`, c.chip, 20_000_000, [
    "-memory", "none", "-kernal", rom, "+warp", "-sounddev", "wav", "-soundarg", wav, "-soundrate", String(SOUND_RATE), "-soundoutput", "1"
  ]);
  if (!existsSync(wav)) throw new Error(`xvic made no recording for ${c.name} (see ${c.name}.log)`);
  const file = readFileSync(wav);
  const from = file.indexOf("data") + 8;
  const samples = new Float64Array((file.length - from) >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = file.readInt16LE(from + i * 2) / 32768;
  if (!samples.length) throw new Error(`xvic's recording of ${c.name} is empty`);
  return samples;
}

function writeWav(file: string, samples: Float64Array): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // --- PCM, one channel, 16 bits
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SOUND_RATE, 24);
  header.writeUInt32LE(SOUND_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([header, data]));
}

const db = (a: number, b: number) => (a > 0 && b > 0 ? (20 * Math.log10(a / b)).toFixed(1) : "-");

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const filter = process.argv[2] ?? "";
  const kept: Record<string, SoundMeasure[]> = existsSync(XVIC_SOUNDS) ? JSON.parse(readFileSync(XVIC_SOUNDS, "utf8")) : {};
  for (const c of SOUND_CASES.filter(c => c.name.includes(filter))) {
    const klive = kliveSound(c);
    writeWav(join(OUT, `${c.name}-klive.wav`), klive);
    const ours = measureSounds(c, klive);
    const theirs = measureSounds(c, xvicSound(c));
    kept[c.name] = theirs;
    console.log(c.name);
    ours.forEach((k, i) => {
      const x = theirs[i];
      console.log(
        `  ${String(i).padStart(2)}  low ${k.low} (xvic ${x.low})  high ${k.high} (${x.high})  swing ${db(k.high - k.low, x.high - x.low)} dB` +
        `  loudness ${db(k.rms, x.rms)} dB  changes ${k.runs.length} (${x.runs.length}), ${runsApart(k.runs, x.runs)} cycles apart at most`
      );
    });
  }
  if (process.env.COMPARE) return;
  // --- One sound a line
  const text = Object.entries(kept).map(([name, sounds]) => `  ${JSON.stringify(name)}: [\n${sounds.map(s => `    ${JSON.stringify(s)}`).join(",\n")}\n  ]`);
  writeFileSync(XVIC_SOUNDS, `{\n${text.join(",\n")}\n}\n`);
}

main();
