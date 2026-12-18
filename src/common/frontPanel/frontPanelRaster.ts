import { FRONT_PANEL_COLOURS, type FrontPanelLedColour } from "./frontPanelColours";
import { digitShapes, insideConvex, ledCircle, panelDigits, type Point } from "./frontPanelGeometry";
import type { FrontPanel } from "./frontPanelTypes";

/*
 * The front panel's pixel image (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4.4): its display part - the filter,
 * the digits and the LEDs, no keypad and no text - drawn into an RGBA `Uint32Array` from the shapes in
 * `frontPanelGeometry.ts` and the indicator buffer. It has no DOM, so screenshots, `klive run
 * --screenshot`, state-file thumbnails, recordings and tests all use it.
 *
 * Pixels are the canvas's `ImageData` order read as little-endian words: 0xAABBGGRR, as every machine's
 * `getPixelBuffer()`. One pixel is one panel unit. Each light's coverage of each pixel is measured once
 * (4 x 4 samples) when the raster is made; drawing a frame only blends colours.
 */

const SAMPLES = 4;

type Rgb = readonly [number, number, number];
type Rgba = readonly [number, number, number, number];

function parseColour(hex: string): Rgba {
  const v = hex.replace("#", "");
  const n = (i: number) => parseInt(v.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), v.length >= 8 ? n(6) / 255 : 1];
}

/** `top` with its alpha over the opaque `base` */
function over(base: Rgb, top: Rgba): Rgb {
  const a = top[3];
  return [base[0] + (top[0] - base[0]) * a, base[1] + (top[1] - base[1]) * a, base[2] + (top[2] - base[2]) * a];
}

const pack = (c: Rgb): number =>
  ((0xff << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])) >>> 0;

/** The pixels one light covers, and how much of each */
type LightCoverage = { light: number; colour: FrontPanelLedColour; pixels: Uint32Array; coverage: Float32Array };

export type FrontPanelRaster = {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;
  /** Draws the lights at the brightness the indicator buffer gives (0-255 per light) */
  draw(brightness: ArrayLike<number>): Uint32Array;
};

/** Makes the raster of a panel's display part */
export function createFrontPanelRaster(panel: FrontPanel): FrontPanelRaster {
  const { x: ox, y: oy, width, height } = panel.raster;
  const pixels = new Uint32Array(width * height);

  // --- The ground: the panel, with the display filter over it
  const opaque = (hex: string): Rgb => parseColour(hex).slice(0, 3) as unknown as Rgb;
  const panelColour = opaque(FRONT_PANEL_COLOURS.panel);
  const windowColour = opaque(FRONT_PANEL_COLOURS.window);
  const ground = new Uint32Array(width * height).fill(pack(panelColour));
  const groundRgb: Rgb[] = new Array(width * height).fill(panelColour);
  for (const e of panel.elements) {
    if (e.kind !== "displayWindow") continue;
    for (let y = Math.max(0, e.y - oy); y < Math.min(height, e.y - oy + e.height); y++) {
      for (let x = Math.max(0, e.x - ox); x < Math.min(width, e.x - ox + e.width); x++) {
        ground[y * width + x] = pack(windowColour);
        groundRgb[y * width + x] = windowColour;
      }
    }
  }

  // --- Each light's coverage
  const lights: LightCoverage[] = [];
  const measure = (light: number, colour: FrontPanelLedColour, inside: (x: number, y: number) => boolean, box: number[]) => {
    const [x0, y0, x1, y1] = box;
    const idx: number[] = [];
    const cov: number[] = [];
    for (let py = Math.max(0, Math.floor(y0 - oy)); py < Math.min(height, Math.ceil(y1 - oy)); py++) {
      for (let px = Math.max(0, Math.floor(x0 - ox)); px < Math.min(width, Math.ceil(x1 - ox)); px++) {
        let hits = 0;
        for (let sy = 0; sy < SAMPLES; sy++) {
          for (let sx = 0; sx < SAMPLES; sx++) {
            if (inside(ox + px + (sx + 0.5) / SAMPLES, oy + py + (sy + 0.5) / SAMPLES)) hits++;
          }
        }
        if (hits > 0) {
          idx.push(py * width + px);
          cov.push(hits / (SAMPLES * SAMPLES));
        }
      }
    }
    lights.push({ light, colour, pixels: Uint32Array.from(idx), coverage: Float32Array.from(cov) });
  };
  const boxOf = (pts: readonly Point[]) => [
    Math.min(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1]))
  ];
  const circle = (cx: number, cy: number, r: number) => ({
    inside: (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r,
    box: [cx - r, cy - r, cx + r, cy + r]
  });
  for (const digit of panelDigits(panel)) {
    const shapes = digitShapes(digit);
    shapes.segments.forEach((polygon, s) =>
      measure(digit.firstLight + s, digit.colour, (x, y) => insideConvex(polygon, x, y), boxOf(polygon))
    );
    const dp = circle(shapes.point.cx, shapes.point.cy, shapes.point.r);
    measure(digit.firstLight + 7, digit.colour, dp.inside, dp.box);
  }
  for (const e of panel.elements) {
    if (e.kind !== "led") continue;
    const c = ledCircle(e);
    const led = circle(c.cx, c.cy, c.r);
    measure(e.light, e.colour, led.inside, led.box);
  }

  const ledColours = Object.fromEntries(
    Object.entries(FRONT_PANEL_COLOURS.led).map(([name, c]) => [name, { on: parseColour(c.on), off: parseColour(c.off) }])
  ) as Record<FrontPanelLedColour, { on: Rgba; off: Rgba }>;

  return {
    width,
    height,
    pixels,
    draw(brightness) {
      pixels.set(ground);
      for (const { light, colour, pixels: idx, coverage } of lights) {
        const b = (brightness[light] ?? 0) / 255;
        const { on, off } = ledColours[colour];
        for (let i = 0; i < idx.length; i++) {
          const p = idx[i];
          const base = groundRgb[p];
          // --- The unlit tint over the ground, the lit colour over that by brightness, then by coverage
          const unlit = over(base, off);
          const lit = over(unlit, [on[0], on[1], on[2], b]);
          pixels[p] = pack(over(base, [lit[0], lit[1], lit[2], coverage[i]]));
        }
      }
      return pixels;
    }
  };
}
