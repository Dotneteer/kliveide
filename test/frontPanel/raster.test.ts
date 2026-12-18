import { describe, expect, it } from "vitest";
import { createFrontPanelRaster } from "@common/frontPanel/frontPanelRaster";
import { digitShapes, insideConvex, panelDigits } from "@common/frontPanel/frontPanelGeometry";
import { FRONT_PANEL_COLOURS } from "@common/frontPanel/frontPanelColours";
import { SC_FRONT_PANEL, SC_LIGHT_HALT } from "@emu/machines/southernCross/scFrontPanel";

const LIGHTS = SC_FRONT_PANEL.lightCount;
const red = (px: number) => px & 0xff;

/** A pixel's index at a panel position */
function at(raster: { width: number }, x: number, y: number): number {
  const r = SC_FRONT_PANEL.raster;
  return Math.floor(y - r.y) * raster.width + Math.floor(x - r.x);
}

/** The centre of a digit's segment */
function segmentCentre(digitIndex: number, segment: number): [number, number] {
  const pts = digitShapes(panelDigits(SC_FRONT_PANEL)[digitIndex]).segments[segment];
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
}

describe("front panel rasterizer", () => {
  it("has the size of the panel's raster part", () => {
    const raster = createFrontPanelRaster(SC_FRONT_PANEL);
    expect([raster.width, raster.height]).toEqual([SC_FRONT_PANEL.raster.width, SC_FRONT_PANEL.raster.height]);
    expect(raster.pixels.length).toBe(raster.width * raster.height);
  });

  it("is deterministic", () => {
    const b = Uint8Array.from({ length: LIGHTS }, (_, i) => (i * 37) & 0xff);
    const one = Array.from(createFrontPanelRaster(SC_FRONT_PANEL).draw(b));
    const two = Array.from(createFrontPanelRaster(SC_FRONT_PANEL).draw(b));
    expect(one).toEqual(two);
  });

  it("lights exactly the pixels of lit segments", () => {
    const raster = createFrontPanelRaster(SC_FRONT_PANEL);
    const dark = Uint32Array.from(raster.draw(new Uint8Array(LIGHTS)));
    // --- Segment a of the leftmost digit (digit 5: light 40)
    const lights = new Uint8Array(LIGHTS);
    lights[40] = 255;
    const lit = raster.draw(lights);
    const polygon = digitShapes(panelDigits(SC_FRONT_PANEL)[0]).segments[0];
    const r = SC_FRONT_PANEL.raster;
    let changed = 0;
    for (let i = 0; i < lit.length; i++) {
      if (lit[i] === dark[i]) continue;
      changed++;
      // --- A changed pixel touches the segment (the edge pixels are partly covered)
      const x = r.x + (i % raster.width);
      const y = r.y + Math.floor(i / raster.width);
      const touches = [0, 1].some((dx) => [0, 1].some((dy) => insideConvex(polygon, x + dx, y + dy)));
      expect(touches).toBe(true);
    }
    expect(changed).toBeGreaterThan(100);
    const [cx, cy] = segmentCentre(0, 0);
    expect(red(lit[at(raster, cx, cy)])).toBeGreaterThan(red(dark[at(raster, cx, cy)]) + 150);
  });

  it("brightness scales the lit colour", () => {
    const raster = createFrontPanelRaster(SC_FRONT_PANEL);
    const [cx, cy] = segmentCentre(5, 6);
    const reading = (b: number) => {
      const lights = new Uint8Array(LIGHTS);
      lights[6] = b;
      return red(raster.draw(lights)[at(raster, cx, cy)]);
    };
    expect(reading(0)).toBeLessThan(reading(128));
    expect(reading(128)).toBeLessThan(reading(255));
    expect(reading(255)).toBe(parseInt(FRONT_PANEL_COLOURS.led.red.on.slice(1, 3), 16));
  });

  it("draws the HALT LED", () => {
    const raster = createFrontPanelRaster(SC_FRONT_PANEL);
    const led = SC_FRONT_PANEL.elements.find((e) => e.kind === "led");
    const lights = new Uint8Array(LIGHTS);
    const off = red(raster.draw(lights)[at(raster, led!.kind === "led" ? led.x : 0, led!.kind === "led" ? led.y : 0)]);
    lights[SC_LIGHT_HALT] = 255;
    const on = red(raster.draw(lights)[at(raster, led!.kind === "led" ? led.x : 0, led!.kind === "led" ? led.y : 0)]);
    expect(on).toBeGreaterThan(off + 150);
  });
});
