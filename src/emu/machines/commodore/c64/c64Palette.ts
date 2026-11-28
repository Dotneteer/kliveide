/*
 * The C64's 16 colours as RGBA (`dev/plans/commodore/C64.md` §4, decision D15): computed from Pepto's
 * luma/hue model (`dev/research/commodore/C64_VIC_II.md` §7.1-§7.2), never copied from an emulator's table.
 *
 * Phase 3's palette: the later revisions' luma levels (0-32), the hue sectors of the 2017 model (11.25° +
 * k × 22.5°), one saturation for every colour and the standard PAL YUV -> RGB matrix, without the gamma
 * step. Phase 4's palette stage replaces it with one palette per luma set and the PAL delay-line blend.
 */

/** Luma per colour index on the 0-32 scale (VIC-II §7.1, later revisions) */
const LUMA = [0, 32, 10, 20, 12, 16, 8, 24, 12, 8, 16, 10, 15, 24, 15, 20];

/** The hue sector k of each colour; -1 for the greys, which have no chroma (VIC-II §7.2) */
const HUE_SECTOR = [-1, -1, 4, 12, 2, 10, 15, 7, 5, 6, 4, -1, -1, 10, 15, -1];

/** The chroma amplitude, chosen so the colours match their names by eye; Phase 4 fits it */
const SATURATION = 0.2;

function toByte(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 255);
}

/** The palette as 0xAABBGGRR words, the byte order of the IDE's pixel buffers (RGBA in memory) */
export const C64_PALETTE_RGBA: readonly number[] = LUMA.map((luma, index) => {
  const y = luma / 32;
  let u = 0;
  let v = 0;
  if (HUE_SECTOR[index] >= 0) {
    const angle = ((11.25 + HUE_SECTOR[index] * 22.5) * Math.PI) / 180;
    u = SATURATION * Math.cos(angle);
    v = SATURATION * Math.sin(angle);
  }
  const r = toByte(y + 1.14 * v);
  const g = toByte(y - 0.396 * u - 0.581 * v);
  const b = toByte(y + 2.029 * u);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
});
