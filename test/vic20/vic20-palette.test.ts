import { describe, expect, it } from "vitest";

import { vic20Palette, vic20Yuv } from "@emu/machines/commodore/vic20/vic20Palette";

/* The VIC's palette stage (`dev/plans/commodore/VIC20.md`, D15): computed from the luma levels and hue angles */

const rgb = (word: number) => [word & 0xff, (word >> 8) & 0xff, (word >>> 16) & 0xff];

describe("The VIC-20 palette", () => {
  const palette = vic20Palette();

  it("has black, white and no greys", () => {
    expect(rgb(palette[0])).toEqual([0, 0, 0]);
    expect(rgb(palette[1])).toEqual([255, 255, 255]);
    for (let i = 2; i < 16; i++) expect(new Set(rgb(palette[i])).size, `colour ${i}`).toBeGreaterThan(1);
    expect(new Set(palette).size).toBe(16);
  });

  it("has five luma levels", () => {
    expect(new Set(vic20Yuv().map((c) => c.y)).size).toBe(5);
  });

  it("gives each colour the hue of its name", () => {
    const strongest = (index: number) => {
      const c = rgb(palette[index]);
      return "RGB"[c.indexOf(Math.max(...c))];
    };
    expect([2, 5, 6, 8, 9, 10, 13, 14].map(strongest).join("")).toBe("RGBRRRGB");
    // --- Cyan and yellow lack red and blue; purple lacks green
    const weakest = (index: number) => {
      const c = rgb(palette[index]);
      return "RGB"[c.indexOf(Math.min(...c))];
    };
    expect([3, 4, 7, 11, 12, 15].map(weakest).join("")).toBe("RGBRGB");
  });

  it("makes a light colour of the same hue as its dark one", () => {
    const yuv = vic20Yuv();
    for (const [dark, light] of [[2, 10], [3, 11], [4, 12], [5, 13], [6, 14], [7, 15], [8, 9]]) {
      expect([yuv[light].u, yuv[light].v]).toEqual([yuv[dark].u, yuv[dark].v]);
      expect(yuv[light].y).toBeGreaterThan(yuv[dark].y);
    }
  });
});
