/*
 * `.nxp` files: a ZX Spectrum Next palette as raw bytes, without a header. Pure. The size tells the
 * variant (`dev/research/next-graphics-assets/README.md`):
 *
 * - 512 bytes: 256 entries of two bytes in NextReg $44 order, `RRRGGGBB` then `P000000B` - a `.pal` file.
 * - 256 bytes: 256 entries of one byte, `RRRGGGBB` (Gfx2Next `-pal-rgb332`).
 * - 32 bytes: 16 entries of two bytes (zxnext_bmp_tools `-4bit`).
 */
import { paletteCodeFromRgb332 } from "@emu/machines/zxNext/palette";

export type NxpVariant = "full" | "rgb332" | "fourBit";

export type NxpFile = {
  variant: NxpVariant;
  /** The file's 256 or 16 entries, in the register layout (`@emu/machines/zxNext/palette`) */
  palette: number[];
};

/** Reads an `.nxp` file; `undefined` when no variant has its size. */
export function parseNxpFile(contents: Uint8Array): NxpFile | undefined {
  switch (contents.length) {
    case 512:
      return { variant: "full", palette: readTwoByteEntries(contents) };
    case 256:
      return { variant: "rgb332", palette: Array.from(contents, paletteCodeFromRgb332) };
    case 32:
      return { variant: "fourBit", palette: readTwoByteEntries(contents) };
    default:
      return undefined;
  }
}

const readTwoByteEntries = (contents: Uint8Array): number[] =>
  Array.from({ length: contents.length / 2 }, (_, i) => contents[i * 2] | (contents[i * 2 + 1] << 8));
