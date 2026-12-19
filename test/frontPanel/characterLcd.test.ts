import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { allFrontPanels } from "@common/frontPanel/frontPanelRegistry";
import { characterLcdCellRows, characterLcdGeometry } from "@common/frontPanel/frontPanelGeometry";
import { createFrontPanelRaster } from "@common/frontPanel/frontPanelRaster";
import type { CharacterLcd, CharacterLcdState, FrontPanel } from "@common/frontPanel/frontPanelTypes";
import { HD44780_A00, hd44780Glyph } from "@common/frontPanel/hd44780Font";
import { TEC1G_FRONT_PANEL } from "@emu/machines/tec1g/tec1gFrontPanel";

/*
 * The character LCD element (`dev/plans/TEC1G_PLAN.md` §3.5, G5) and the HD44780 A00 font it draws: the font's
 * provenance check, the glyphs MON3 prints, the geometry inside its bezel, and the rasterizer drawing what the
 * state says.
 */

const rows = (...lines: string[]) => lines.map((l) => parseInt(l.replace(/\./g, "0").replace(/#/g, "1"), 2));

function state(text: string, extra: Partial<CharacterLcdState> = {}): CharacterLcdState {
  const cells = new Uint8Array(80).fill(0x20);
  [...text].forEach((ch, i) => (cells[i] = ch.charCodeAt(0)));
  return { cells, cgram: new Uint8Array(64), displayOn: true, cursorCell: -1, cursorOn: false, blinkOn: false, ...extra };
}

describe("HD44780 A00 font", () => {
  it("has 256 glyphs of eight rows, five dots wide", () => {
    expect(HD44780_A00).toHaveLength(256);
    for (const g of HD44780_A00) expect(g).toMatch(/^([01][0-9a-f]){8}$/);
  });

  it("has the A00 glyphs MON3 prints: A5h the middle dot, F4h omega, 7Eh the right arrow", () => {
    expect(hd44780Glyph(HD44780_A00, 0xa5)).toEqual(rows(".....", ".....", ".....", ".##..", ".##..", ".....", ".....", "....."));
    expect(hd44780Glyph(HD44780_A00, 0xf4)).toEqual(rows(".....", ".....", ".###.", "#...#", "#...#", ".#.#.", "##.##", "....."));
    expect(hd44780Glyph(HD44780_A00, 0x7e)).toEqual(rows(".....", "..#..", "...#.", "#####", "...#.", "..#..", ".....", "....."));
  });

  it("is A00, not A02: 5Ch is the yen sign", () => {
    expect(hd44780Glyph(HD44780_A00, 0x5c)).toEqual(rows("#...#", ".#.#.", "#####", "..#..", "#####", "..#..", "..#..", "....."));
  });

  it("draws codes 00h-0Fh from CGRAM, 08h-0Fh repeating 00h-07h", () => {
    const cgram = Uint8Array.from({ length: 64 }, (_, i) => i & 0x1f);
    expect(hd44780Glyph(HD44780_A00, 0x03, cgram)).toEqual([24, 25, 26, 27, 28, 29, 30, 31]);
    expect(hd44780Glyph(HD44780_A00, 0x0b, cgram)).toEqual([24, 25, 26, 27, 28, 29, 30, 31]);
  });

  // --- The provenance check runs where the cheat sheet's table has been extracted (the script's header says how)
  const table = process.env.HD44780_TABLE;
  it.skipIf(!table || !existsSync(table))("matches the character table it was read from", () => {
    const script = join(__dirname, "../../dev/scripts/hd44780-font-from-table.cjs");
    expect(execFileSync("node", [script, table!], { encoding: "utf8" })).toContain("matches the table");
  });
});

describe("character LCD element", () => {
  const lcd = TEC1G_FRONT_PANEL.elements.find((e): e is CharacterLcd => e.kind === "characterLcd")!;

  it("the TEC-1G panel has a 20 x 4 LCD inside the panel and its raster part, clear of the digits' filter", () => {
    expect([lcd.columns, lcd.rows]).toEqual([20, 4]);
    const g = characterLcdGeometry(lcd);
    const r = TEC1G_FRONT_PANEL.raster;
    expect(g.bezel.x).toBeGreaterThanOrEqual(r.x);
    expect(g.bezel.y).toBeGreaterThanOrEqual(r.y);
    expect(g.bezel.x + g.bezel.width).toBeLessThanOrEqual(r.x + r.width);
    const filter = TEC1G_FRONT_PANEL.elements.find((e) => e.kind === "displayWindow")!;
    expect(g.bezel.y + g.bezel.height).toBeLessThanOrEqual((filter as { y: number }).y);
  });

  it("puts every dot inside the glass, the cells apart from each other", () => {
    const g = characterLcdGeometry(lcd);
    for (let cell = 0; cell < lcd.columns * lcd.rows; cell++) {
      const [x0, y0] = g.dotAt(cell, 0, 0);
      const [x1, y1] = g.dotAt(cell, 7, 4);
      expect(x0).toBeGreaterThan(g.glass.x);
      expect(y0).toBeGreaterThan(g.glass.y);
      expect(x1 + g.dotSize).toBeLessThan(g.glass.x + g.glass.width);
      expect(y1 + g.dotSize).toBeLessThan(g.glass.y + g.glass.height);
    }
    // --- One dot's gap between neighbouring cells
    expect(g.dotAt(1, 0, 0)[0] - g.dotAt(0, 0, 4)[0]).toBeCloseTo(2 * lcd.dot);
  });

  it("shows the cursor as an underline, the blink as a full cell, and nothing while the display is off", () => {
    expect(characterLcdCellRows(state("A", { cursorOn: true, cursorCell: 0 }), 0)[7]).toBe(0x1f);
    expect(characterLcdCellRows(state("A", { blinkOn: true, cursorCell: 0 }), 0)).toEqual(Array(8).fill(0x1f));
    expect(characterLcdCellRows(state("A", { displayOn: false }), 0)).toEqual(Array(8).fill(0));
    expect(characterLcdCellRows(undefined, 0)).toEqual(Array(8).fill(0));
  });

  it("the rasterizer draws a character's dots and nothing else changes", () => {
    const raster = createFrontPanelRaster(TEC1G_FRONT_PANEL);
    const blank = raster.draw([], state("")).slice();
    const lit = raster.draw([], state("I"));
    const g = characterLcdGeometry(lcd);
    const changed: [number, number][] = [];
    for (let i = 0; i < lit.length; i++) {
      if (lit[i] !== blank[i]) changed.push([raster.width ? (i % raster.width) + TEC1G_FRONT_PANEL.raster.x : 0, Math.floor(i / raster.width) + TEC1G_FRONT_PANEL.raster.y]);
    }
    expect(changed.length).toBeGreaterThan(0);
    // --- All of it inside the first cell
    const [cx, cy] = g.dotAt(0, 0, 0);
    const [ex, ey] = g.dotAt(0, 7, 4);
    for (const [x, y] of changed) {
      expect(x).toBeGreaterThanOrEqual(Math.floor(cx));
      expect(x).toBeLessThanOrEqual(Math.ceil(ex + g.dotSize));
      expect(y).toBeGreaterThanOrEqual(Math.floor(cy));
      expect(y).toBeLessThanOrEqual(Math.ceil(ey + g.dotSize));
    }
  });

  it("panels without an LCD draw the same with or without a state", () => {
    for (const panel of allFrontPanels().filter((p: FrontPanel) => !p.elements.some((e) => e.kind === "characterLcd"))) {
      const raster = createFrontPanelRaster(panel);
      const a = raster.draw([]).slice();
      expect(raster.draw([], state("X"))).toEqual(a);
    }
  });
});
