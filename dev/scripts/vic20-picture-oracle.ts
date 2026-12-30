import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

import { vic20Palette } from "../../src/emu/machines/commodore/vic20/vic20Palette";
import { VICE_TESTPROGS } from "../../test/harness/c64/viceTestprogs";
import { cbmRomFile } from "../../test/harness/commodore/roms";
import { VIC20_MODELS } from "../../test/harness/vic20/session";
import {
  klivePicture, PICTURE_CASES, pictureDifferences, PROBE_FRAMES, PROGRAM_FRAMES, XVIC_REFERENCES
} from "../../test/harness/vic20/vicPictures";
import { probeRom, VIC_FRAME, type Probe, type VicChip } from "../../test/harness/vic20/vicProbes";

/*
 * The VIC's pictures on the oracle (`dev/plans/commodore/VIC20.md` step 9e, D-9.6): runs a ROM or a program on xvic 3.9
 * and reads its exit screenshot back as colour indices, every dot of every line. Local only: it needs an installed
 * xvic and never runs in CI (VICE is run, its code is not read).
 */

const ROOT = join(__dirname, "../..");
export const ORACLE_OUT = join(ROOT, ".local/vic20-oracle");
const XVIC = process.env.XVIC ?? "/Applications/vice-arm64-sdl2-3.9/bin/xvic";

export type Picture = { width: number; height: number; pixels: Uint8Array };

/** Runs xvic for `cycles` cycles. Under `script`: VICE 3.9's logger crashes when its output is not a terminal */
export function runXvic(name: string, chip: VicChip, cycles: number, args: string[]): number | null {
  if (!existsSync(XVIC)) throw new Error(`No xvic at ${XVIC}: set XVIC to an installed VICE 3.9 xvic.`);
  mkdirSync(ORACLE_OUT, { recursive: true });
  const all = [
    "-default", "-autostartprgmode", "1", "-sounddev", "dummy", "-warp", "-debugcart", `-${chip}`,
    "-VICborders", "2", "-VICfilter", "0", "-limitcycles", String(cycles), "-exitscreenshot", join(ORACLE_OUT, `${name}.png`), ...args
  ];
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  const log = join(ORACLE_OUT, `${name}.log`);
  const command = process.platform === "darwin" ? ["-q", log, XVIC, ...all] : ["-q", "-c", [XVIC, ...all].join(" "), log];
  return spawnSync("script", command, { env, timeout: 120_000, stdio: "ignore" }).status;
}

/** xvic's screenshot as 24-bit colours, one a dot (it draws every dot twice) */
async function readColours(name: string): Promise<{ width: number; height: number; rgb: Uint32Array }> {
  const { data, info } = await sharp(join(ORACLE_OUT, `${name}.png`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = info.width / 2;
  const rgb = new Uint32Array(width * info.height);
  for (let i = 0; i < rgb.length; i++) {
    const at = (Math.floor(i / width) * info.width + (i % width) * 2) * info.channels;
    rgb[i] = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
  }
  return { width, height: info.height, rgb };
}

const palettes = new Map<VicChip, Map<number, number>>();

/** xvic's colours by index: a probe that shows every background colour for 8 lines */
async function palette(chip: VicChip): Promise<Map<number, number>> {
  const known = palettes.get(chip);
  if (known) return known;
  const bars: Probe = {
    name: `palette-${chip}`,
    chip,
    registers: { 0: chip === "pal" ? 12 : 5, 1: 38, 2: 0x96, 3: 0x2e, 5: 0xff, 0xf: 0x08 },
    matrix: [0], colors: [0], characters: [0],
    writes: Array.from({ length: 17 }, (_, i) => ({ line: 80 + i * 8, cycle: 10, address: 0x900f, value: ((i & 15) << 4) | 8 }))
  };
  runProbe(bars);
  const { width, rgb } = await readColours(bars.name);
  const map = new Map<number, number>();
  const column = 100;
  const seen: number[] = [];
  for (let y = 0; y * width < rgb.length; y++) {
    const colour = rgb[y * width + column];
    if (colour !== seen[seen.length - 1]) seen.push(colour);
  }
  // --- From the border: black (the border's and the first bars'), then 1 to 15, and black again below
  const at = seen.findIndex((c) => c === 0);
  for (let i = 0; i < 16; i++) map.set(seen[at + i], i);
  if (map.size !== 16) throw new Error(`xvic shows ${map.size} colours, not 16: ${seen.map((c) => c.toString(16))}`);
  palettes.set(chip, map);
  return map;
}

export function runProbe(probe: Probe, frames = 12): void {
  const rom = join(ORACLE_OUT, `${probe.name}.rom`);
  mkdirSync(ORACLE_OUT, { recursive: true });
  writeFileSync(rom, probeRom(probe));
  const { cycles, lines } = VIC_FRAME[probe.chip];
  runXvic(probe.name, probe.chip, frames * cycles * lines, ["-memory", "none", "-kernal", rom]);
}

/** xvic's last picture named `name`, as colour indices */
export async function xvicPicture(name: string, chip: VicChip): Promise<Picture> {
  const map = await palette(chip);
  const { width, height, rgb } = await readColours(name);
  const pixels = Uint8Array.from(rgb, (colour) => {
    const index = map.get(colour);
    if (index === undefined) throw new Error(`${name}: unknown colour ${colour.toString(16)}`);
    return index;
  });
  return { width, height, pixels };
}

/** xvic's picture in the core's frame: the same lines, its first dot elsewhere */
const FIRST_DOT = { pal: 11, ntsc: 260 + 11 } as const;
export function inKliveFrame(chip: VicChip, { pixels }: Picture): Uint8Array {
  const size = pixels.length;
  return Uint8Array.from({ length: size }, (_, i) => pixels[(i - FIRST_DOT[chip] + size) % size]);
}

/**
 * Records the reference pictures (`test/vic20-hw/xvic-references/`, read its README):
 *
 *   npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-picture-oracle.ts [filter]
 *
 * With COMPARE=1 it writes nothing there and only says how Klive's pictures differ. SHEET=1 writes, for each case, both
 * pictures side by side and in colour to `.local/vic20-oracle/sheets/`, for a check by eye.
 */
async function main(): Promise<void> {
  const cases = PICTURE_CASES.filter((c) => c.id.includes(process.argv[2] ?? ""));
  for (const c of cases) {
    const name = c.id.replace("/", "-");
    if (c.probe) runProbe({ ...c.probe, name }, PROBE_FRAMES);
    else {
      const file = join(VICE_TESTPROGS, c.program!);
      const { cycles, lines } = VIC_FRAME[c.chip];
      // --- The boot and the autostart come before the program's own frames
      runXvic(name, c.chip, (PROGRAM_FRAMES + 600) * cycles * lines, ["-memory", "none", "-kernal", cbmRomFile(VIC20_MODELS[c.chip].kernal), "-autostart", file]);
    }
    const picture = await xvicPicture(name, c.chip);
    const pixels = inKliveFrame(c.chip, picture);
    const { width, height } = picture;
    const ours = klivePicture(c, pixels)?.pixels;
    const { count, first } = ours ? pictureDifferences(c.chip, width, ours, pixels) : { count: -1, first: "not run" };
    console.log(`${count ? "DIFF" : "ok  "} ${c.id}${count ? `  ${count} dots, ${first}` : ""}`);
    if (!process.env.COMPARE) {
      const file = join(XVIC_REFERENCES, `${c.id}.png`);
      mkdirSync(dirname(file), { recursive: true });
      await sharp(Uint8Array.from(pixels, (v) => v * 17), { raw: { width, height, channels: 1 } })
        .png({ palette: true, colours: 16, compressionLevel: 9 })
        .toFile(file);
    }
    if (process.env.SHEET && ours) {
      const sheets = join(ORACLE_OUT, "sheets");
      mkdirSync(sheets, { recursive: true });
      const colours = vic20Palette();
      const rgba = new Uint32Array(width * 2 * height);
      for (let i = 0; i < pixels.length; i++) {
        const row = Math.floor(i / width) * width * 2;
        rgba[row + (i % width)] = colours[ours[i]];
        rgba[row + width + (i % width)] = colours[pixels[i]];
      }
      await sharp(new Uint8Array(rgba.buffer), { raw: { width: width * 2, height, channels: 4 } }).png().toFile(join(sheets, `${name}.png`));
    }
  }
}

if (process.argv[1]?.endsWith("vic20-picture-oracle.ts")) void main();
