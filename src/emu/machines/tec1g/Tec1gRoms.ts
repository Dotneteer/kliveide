/**
 * The TEC-1G's ROM images and the chips Klive composes from them (`dev/plans/TEC1G_PLAN.md` §0.2, §3.4, D2): the one
 * place that names them. `test/machines/tec1g-rom-images.test.ts` checks every bundled image against this table.
 *
 * - DIAGs 1.1 (Craig Hart, GPL-3.0) is bundled as `tec1g-diags.rom` (`src/public/roms/tec1g-roms-readme.txt`).
 * - MON3 v1.6 (Brian Chiha) is **not bundled yet** (D2, open question Q2): the machine loads the user's image
 *   (`MC_TEC1G_MON3_FILE`), checked against the size here. The tests fetch it (`npm run tec1g-roms:fetch`).
 * - The TEC-1's monitors are the TEC-1's own files (`../tec1/Tec1Roms.ts`): the 1G takes them as 2K and 4K chips.
 */

import {
  TEC1_MON1A_ROM,
  TEC1_MON1B2_ROM,
  TEC1_MON1B_ROM,
  TEC1_MON1_ROM,
  TEC1_MON2_ROM,
  type Tec1RomImage
} from "../tec1/Tec1Roms";

/** One 1G image (RP §11): its resource name, size, the CRC32 and SHA-1 it was published with, and its licence */
export type Tec1gRomImage = {
  readonly name: string;
  readonly size: number;
  readonly crc32: number;
  readonly sha1: string;
  readonly licence: "GPL-3.0";
  /** Whether Klive ships it (`src/public/roms/<name>.rom`) */
  readonly bundled: boolean;
};

export const TEC1G_ROM_16K = 0x4000;
export const TEC1G_ROM_32K = 0x8000;
export const TEC1G_ROM_64K = 0x10000;

/** DIAGs 1.1, Craig Hart (`ROMs/DIAGs/DIAG-1G_CH24-11.bin` at MarkJelic/TEC-1G f67f3ca5) */
export const TEC1G_DIAGS_ROM: Tec1gRomImage = {
  name: "tec1g-diags",
  size: TEC1G_ROM_16K,
  crc32: 0x89f20df0,
  sha1: "4f685d3e39433073568eab5107f8c7aa9ea733dc",
  licence: "GPL-3.0",
  bundled: true
};

/** MON3 v1.6, Brian Chiha (`ROMs/MON3/MON3-1G_BC25-16.bin` at the same commit); the user's file until Q2 */
export const TEC1G_MON3_ROM: Tec1gRomImage = {
  name: "tec1g-mon3",
  size: TEC1G_ROM_16K,
  crc32: 0xe9f33245,
  sha1: "90a32688474edcaf939c47aa2be8f33ac867b357",
  licence: "GPL-3.0",
  bundled: false
};

export const TEC1G_ROM_IMAGES: readonly Tec1gRomImage[] = [TEC1G_DIAGS_ROM, TEC1G_MON3_ROM];

/** A ROM choice, as `MC_TEC1G_ROM` stores it (§3.4) */
export type Tec1gRomChoiceId =
  | "mon3diags"
  | "mon3diagsmon1b"
  | "diags"
  | "mon1b"
  | "mon1"
  | "mon1a"
  | "mon2"
  | "mon1b2"
  | "file";

/** What fills one 16K quarter (or the whole of a smaller chip) */
export type Tec1gChipPart =
  | { readonly kind: "mon3" }
  | { readonly kind: "bundled"; readonly name: string }
  | { readonly kind: "tec1"; readonly image: Tec1RomImage }
  | { readonly kind: "blank" };

export type Tec1gRomChoice = {
  readonly id: Tec1gRomChoiceId;
  /** The chip's size in bytes: 2K, 4K, 16K, 32K or 64K; a user's chip is sized by its file */
  readonly size: number;
  /** The chip's contents in order, each part filling `size / parts.length` bytes; empty for a user's chip */
  readonly parts: readonly Tec1gChipPart[];
  /** Whether the chip carries a TEC-1 monitor at its start, which needs JP1 on Keypad (§3.4) */
  readonly tec1Monitor: boolean;
};

const MON3: Tec1gChipPart = { kind: "mon3" };
const DIAGS: Tec1gChipPart = { kind: "bundled", name: TEC1G_DIAGS_ROM.name };
const tec1 = (image: Tec1RomImage): Tec1gChipPart => ({ kind: "tec1", image });

/**
 * The chips of §3.4. The 32K chip is the layout of `TEC-1G_ROM-32-16.bin` (MON3 low, DIAGs high); the 64K chip is the
 * 48K image's (MON3, DIAGs, MON-1B padded to 16K) with its last quarter blank (RP §11).
 */
export const TEC1G_ROM_CHOICES: readonly Tec1gRomChoice[] = [
  { id: "mon3diags", size: TEC1G_ROM_32K, parts: [MON3, DIAGS], tec1Monitor: false },
  {
    id: "mon3diagsmon1b",
    size: TEC1G_ROM_64K,
    parts: [MON3, DIAGS, tec1(TEC1_MON1B_ROM), { kind: "blank" }],
    tec1Monitor: false
  },
  { id: "diags", size: TEC1G_ROM_16K, parts: [DIAGS], tec1Monitor: false },
  { id: "mon1b", size: TEC1_MON1B_ROM.size, parts: [tec1(TEC1_MON1B_ROM)], tec1Monitor: true },
  { id: "mon1", size: TEC1_MON1_ROM.size, parts: [tec1(TEC1_MON1_ROM)], tec1Monitor: true },
  { id: "mon1a", size: TEC1_MON1A_ROM.size, parts: [tec1(TEC1_MON1A_ROM)], tec1Monitor: true },
  { id: "mon2", size: TEC1_MON2_ROM.size, parts: [tec1(TEC1_MON2_ROM)], tec1Monitor: true },
  { id: "mon1b2", size: TEC1_MON1B2_ROM.size, parts: [tec1(TEC1_MON1B2_ROM)], tec1Monitor: true },
  { id: "file", size: 0, parts: [], tec1Monitor: false }
];

/** The chip sizes the socket takes (RP §4.3) */
export const TEC1G_CHIP_SIZES: readonly number[] = [0x0800, 0x1000, 0x2000, 0x4000, 0x8000, 0x10000];

export function isTec1gChipSize(size: number): boolean {
  return TEC1G_CHIP_SIZES.includes(size);
}

/** The choice with the id, or the default (`mon3diags`, D10) */
export function tec1gRomChoiceOf(id: string | undefined): Tec1gRomChoice {
  return TEC1G_ROM_CHOICES.find((c) => c.id === id) ?? TEC1G_ROM_CHOICES[0];
}

/** Whether a choice needs the user's MON3 image */
export function tec1gNeedsMon3(choice: Tec1gRomChoice): boolean {
  return choice.parts.some((p) => p.kind === "mon3");
}

/**
 * Builds a chip from its parts, given a reader for each part's bytes. A part shorter than its slice is padded with
 * 00h (the 1G repository's images pad MON-1B with zeros, RP §11); a blank part is FFh, an erased EPROM.
 */
export async function composeTec1gChip(
  choice: Tec1gRomChoice,
  readPart: (part: Exclude<Tec1gChipPart, { kind: "blank" }>) => Promise<Uint8Array>
): Promise<Uint8Array> {
  const chip = new Uint8Array(choice.size);
  const slice = choice.size / Math.max(1, choice.parts.length);
  for (let i = 0; i < choice.parts.length; i++) {
    const part = choice.parts[i];
    if (part.kind === "blank") {
      chip.fill(0xff, i * slice, (i + 1) * slice);
      continue;
    }
    const bytes = await readPart(part);
    chip.set(bytes.subarray(0, slice), i * slice);
  }
  return chip;
}
