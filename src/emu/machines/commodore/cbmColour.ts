/*
 * From a video chip's luma and chroma to the IDE's pixels (decision D15): what the Commodores' palette stages share. A
 * machine's palette module computes y, u and v for each colour index from its chip's facts; this converts them with
 * the PAL YUV matrix, clamps to 0-255 and takes the result from the PAL source gamma (2.8) to sRGB's (2.2), as
 * Pepto's published model does (https://www.pepto.de/projects/colorvic/).
 */

const SOURCE_GAMMA = 2.8; // --- PAL
const TARGET_GAMMA = 2.2; // --- sRGB

/** A colour before the matrix, on a 0-255 scale */
export type CbmYuv = { y: number; u: number; v: number };

function channel(value: number): number {
  const c = Math.max(0, Math.min(255, value));
  const linear = Math.pow(255, 1 - SOURCE_GAMMA) * Math.pow(c, SOURCE_GAMMA);
  return Math.round(Math.pow(255, 1 - 1 / TARGET_GAMMA) * Math.pow(linear, 1 / TARGET_GAMMA));
}

/** One colour as a 0xAABBGGRR word, the byte order of the IDE's pixel buffers (RGBA in memory) */
export function cbmYuvToRgba({ y, u, v }: CbmYuv): number {
  const r = channel(y + 1.14 * v);
  const g = channel(y - 0.396 * u - 0.581 * v);
  const b = channel(y + 2.029 * u);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}
