import { cbmYuvToRgba, type CbmYuv } from "../cbmColour";

/*
 * The VIC's palette stage (`dev/plans/commodore/VIC20.md`, decision D15): the core emits colour indices, and this turns
 * them into RGBA. Klive computes the colours from what the chip puts out (`dev/research/commodore/VIC20.md` §8.6): a
 * luma level in quarters and a hue angle that is a multiple of 22.5° for each colour, never from an emulator's palette
 * file. Every colour has the same saturation, as on the VIC-II; its amount is the display's, so the settings and the
 * conversion are those of the C64's palette (`c64Palette.ts`, `cbmColour.ts`).
 */

/** Per colour index: the luma in quarters of white, and the hue angle in steps of 22.5° (undefined: no chroma) */
const COLOURS: readonly { luma: number; hue?: number }[] = [
  { luma: 0 }, // --- black
  { luma: 4 }, // --- white
  { luma: 1, hue: 5 }, // --- red
  { luma: 3, hue: 13 }, // --- cyan
  { luma: 2, hue: 2 }, // --- purple
  { luma: 2, hue: 10 }, // --- green
  { luma: 1, hue: 0 }, // --- blue
  { luma: 3, hue: 8 }, // --- yellow
  { luma: 2, hue: 6 }, // --- orange
  { luma: 3, hue: 6 }, // --- light orange
  { luma: 2, hue: 5 }, // --- light red (pink)
  { luma: 4, hue: 13 }, // --- light cyan
  { luma: 3, hue: 2 }, // --- light purple
  { luma: 3, hue: 10 }, // --- light green
  { luma: 2, hue: 0 }, // --- light blue
  { luma: 4, hue: 8 } // --- light yellow
];

const WHITE = 255;
/** The u/v amplitude: the C64 palette's default saturation at its default contrast (40 × 1.2) */
const SATURATION = 48;

/** The y, u, v of the 16 colours, before the matrix */
export function vic20Yuv(): CbmYuv[] {
  return COLOURS.map(({ luma, hue }) => {
    const angle = ((hue ?? 0) * 22.5 * Math.PI) / 180;
    const amplitude = hue === undefined ? 0 : SATURATION;
    return { y: (WHITE * luma) / 4, u: Math.cos(angle) * amplitude, v: Math.sin(angle) * amplitude };
  });
}

/** The 16 colours as RGBA words */
export function vic20Palette(): Uint32Array {
  return Uint32Array.from(vic20Yuv().map(cbmYuvToRgba));
}
