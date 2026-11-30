import { describe, expect, it } from "vitest";

import { c64BlendedPalette, c64Palette, c64Yuv } from "@emu/machines/commodore/c64/c64Palette";

/*
 * The VIC-II's palette stage (`dev/plans/commodore/C64.md` §4, D15): Pepto's 2017 model, computed by Klive.
 * The later revisions' default palette is pinned to the values Pepto's model is published with (colodore's
 * defaults), which this code reproduces exactly; the first revision's has its five luma levels.
 */

const hex = (word: number) =>
  "#" + [word & 0xff, (word >> 8) & 0xff, (word >>> 16) & 0xff].map(c => c.toString(16).padStart(2, "0")).join("");

describe("The C64 palette", () => {
  it("computes the later revisions' 16 colours of Pepto's model", () => {
    expect([...c64Palette("later")].map(hex)).toEqual([
      "#000000", // --- black
      "#ffffff", // --- white
      "#813338", // --- red
      "#75cec8", // --- cyan
      "#8e3c97", // --- purple
      "#56ac4d", // --- green
      "#2e2c9b", // --- blue
      "#edf171", // --- yellow
      "#8e5029", // --- orange
      "#553800", // --- brown
      "#c46c71", // --- light red
      "#4a4a4a", // --- dark grey
      "#7b7b7b", // --- medium grey
      "#a9ff9f", // --- light green
      "#706deb", // --- light blue
      "#b2b2b2" // --- light grey
    ]);
  });

  it("gives the first revisions five luma levels", () => {
    const luma = c64Yuv("first").map(c => c.y);
    expect(new Set(luma).size).toBe(5);
    // --- Red, blue, brown and dark grey share a level; so do cyan, yellow, light green and light grey
    expect(luma[2]).toBe(luma[6]);
    expect(luma[9]).toBe(luma[11]);
    expect(luma[3]).toBe(luma[7]);
    expect(luma[13]).toBe(luma[15]);
    expect(hex(c64Palette("first")[11])).toBe("#373737");
  });

  it("has no chroma in black, white and the greys", () => {
    for (const index of [0, 1, 11, 12, 15]) {
      const word = c64Palette("later")[index];
      expect(word & 0xff).toBe((word >> 8) & 0xff);
      expect(word & 0xff).toBe((word >>> 16) & 0xff);
    }
  });

  it("follows the brightness setting", () => {
    const darker = c64Palette("later", { brightness: 40, contrast: 100, saturation: 50 });
    expect(darker[12] & 0xff).toBeLessThan(c64Palette("later")[12] & 0xff);
  });
});

describe("The PAL delay line", () => {
  it("leaves a colour above the same colour unchanged", () => {
    const palette = c64Palette("later");
    const blended = c64BlendedPalette("later");
    for (let index = 0; index < 16; index++) expect(blended[(index << 4) | index]).toBe(palette[index]);
  });

  it("averages the chroma of two lines and keeps each line's luma", () => {
    const blended = c64BlendedPalette("later");
    // --- Under a grey, red keeps half its chroma: it moves towards the grey of its own luma
    const red = c64Palette("later")[2];
    const redUnderGrey = blended[(12 << 4) | 2];
    const darkGrey = c64Palette("later")[11]; // --- red's luma level, no chroma
    expect(redUnderGrey & 0xff).toBeLessThan(red & 0xff);
    expect(redUnderGrey & 0xff).toBeGreaterThan(darkGrey & 0xff);
    // --- Purple and green are eight hue sectors (180°) apart: two lines of them cancel to a grey
    const greenUnderPurple = blended[(4 << 4) | 5];
    expect(greenUnderPurple & 0xff).toBe((greenUnderPurple >> 8) & 0xff);
    expect(greenUnderPurple & 0xff).toBe((greenUnderPurple >>> 16) & 0xff);
  });
});
