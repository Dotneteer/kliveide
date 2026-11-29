/*
 * The VIC-II's palette stage (`dev/plans/commodore/C64.md` §4, decision D15): the core emits colour indices,
 * and this turns them into RGBA. Klive's own code, computing the colours from Pepto's published model
 * ("Calculating the color palette of the VIC II", 2017, https://www.pepto.de/projects/colorvic/; the facts
 * are restated in `dev/research/commodore/C64_VIC_II.md` §7), never from an emulator's palette file.
 *
 * The model, per colour index:
 *   - luma: a level on a 0-32 scale from the chip's luma set (the first revisions, 6569R1 and 6567R56A,
 *     have five levels; the later ones nine), times 8, plus the brightness offset;
 *   - chroma: none for black, white and the three greys; otherwise one saturation for every colour at the
 *     hue angle 11.25° + k × 22.5° (16 sectors, k per colour);
 *   - y, u and v are scaled by contrast + 1/5 (Pepto's "screen" constant), converted with the PAL YUV
 *     matrix, clamped to 0-255, and taken from the PAL source gamma (2.8) to sRGB's (2.2).
 * Pepto's example settings are the defaults: brightness 50, contrast 100, saturation 50 (each 0-100).
 *
 * The optional PAL delay line (VIC-II §7.3): a PAL decoder averages each line's chroma with the previous
 * line's, so the blend keeps a pixel's luma and averages its u/v with the pixel above. Klive's own
 * approximation of that stage; the phase error behind Hanover bars is not modelled.
 */

export type C64LumaSet = "first" | "later";

export type C64PaletteSettings = {
  brightness: number;
  contrast: number;
  saturation: number;
};

export const C64_PALETTE_DEFAULTS: C64PaletteSettings = { brightness: 50, contrast: 100, saturation: 50 };

/** Luma levels per colour index on the 0-32 scale (Pepto's "mc" and "fr" tables) */
const LUMA: Record<C64LumaSet, readonly number[]> = {
  later: [0, 32, 10, 20, 12, 16, 8, 24, 12, 8, 16, 10, 15, 24, 15, 20],
  first: [0, 32, 8, 24, 16, 16, 8, 24, 16, 8, 16, 8, 16, 24, 16, 24]
};

/** The hue sector k of each colour; -1 for black, white and the greys, which have no chroma */
const HUE_SECTOR = [-1, -1, 4, 12, 2, 10, 15, 7, 5, 6, 4, -1, -1, 10, 15, -1];

/** Pepto's "screen" constant: added to the contrast factor, and 1 minus it scales the saturation */
const SCREEN = 1 / 5;
const SOURCE_GAMMA = 2.8; // --- PAL
const TARGET_GAMMA = 2.2; // --- sRGB

type Yuv = { y: number; u: number; v: number };

/** The scaled y, u, v of the 16 colours, before the matrix */
export function c64Yuv(lumaSet: C64LumaSet, settings: C64PaletteSettings = C64_PALETTE_DEFAULTS): Yuv[] {
  const brightness = settings.brightness - 50;
  const scale = settings.contrast / 100 + SCREEN;
  const saturation = settings.saturation * (1 - SCREEN);
  return LUMA[lumaSet].map((level, index) => {
    let u = 0;
    let v = 0;
    if (HUE_SECTOR[index] >= 0) {
      const angle = ((11.25 + HUE_SECTOR[index] * 22.5) * Math.PI) / 180;
      u = Math.cos(angle) * saturation;
      v = Math.sin(angle) * saturation;
    }
    return { y: (8 * level + brightness) * scale, u: u * scale, v: v * scale };
  });
}

function channel(value: number): number {
  const c = Math.max(0, Math.min(255, value));
  const linear = Math.pow(255, 1 - SOURCE_GAMMA) * Math.pow(c, SOURCE_GAMMA);
  return Math.round(Math.pow(255, 1 - 1 / TARGET_GAMMA) * Math.pow(linear, 1 / TARGET_GAMMA));
}

/** One colour as a 0xAABBGGRR word, the byte order of the IDE's pixel buffers (RGBA in memory) */
export function c64YuvToRgba({ y, u, v }: Yuv): number {
  const r = channel(y + 1.14 * v);
  const g = channel(y - 0.396 * u - 0.581 * v);
  const b = channel(y + 2.029 * u);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

/** The 16 colours as RGBA words */
export function c64Palette(lumaSet: C64LumaSet, settings?: C64PaletteSettings): Uint32Array {
  return Uint32Array.from(c64Yuv(lumaSet, settings).map(c64YuvToRgba));
}

/**
 * The delay-line palette: entry `above << 4 | index` is colour `index` with its chroma averaged with the
 * colour of the pixel above it
 */
export function c64BlendedPalette(lumaSet: C64LumaSet, settings?: C64PaletteSettings): Uint32Array {
  const yuv = c64Yuv(lumaSet, settings);
  const table = new Uint32Array(256);
  for (let above = 0; above < 16; above++) {
    for (let index = 0; index < 16; index++) {
      table[(above << 4) | index] = c64YuvToRgba({
        y: yuv[index].y,
        u: (yuv[index].u + yuv[above].u) / 2,
        v: (yuv[index].v + yuv[above].v) / 2
      });
    }
  }
  return table;
}
