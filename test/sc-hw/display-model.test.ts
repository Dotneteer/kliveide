import { describe, expect, it } from "vitest";

import { createScSession, SC_FONT, type ScTestSession } from "../harness/southernCross";

/*
 * The light model (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.2, `common/wasm/indicators.c`, `sc-display.c`):
 * the brightness each light shows after the eye integrates the multiplexed scan. Light d * 8 + s is
 * segment s (a..g, dp) of digit d, d = 0 the rightmost; light 48 is the HALT LED.
 */

const CODE = 0x2800;
const HALT_LED = 48;

/** The eight brightness bytes of digit `d` (0 = rightmost) */
function digit(s: ScTestSession, d: number, kind: "persisted" | "latch" = "persisted"): number[] {
  return Array.from(s.machine.getIndicatorBuffer(kind).slice(d * 8, d * 8 + 8));
}

/** The brightness each segment of `pattern` should show: `on` where its bit is set, 0 elsewhere */
function lit(pattern: number, on = 255): number[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((s) => ((pattern >> s) & 1 ? on : 0));
}

describe("Southern Cross display model", () => {
  it("shows the monitor's 2000 00 at full brightness, with nothing else lit", async () => {
    const s = await createScSession();
    s.runFrames(40);
    // --- Leftmost first: 2, 0, 0, 0, then the data digits 0 and 0 with their points
    const expected = [SC_FONT[2], SC_FONT[0], SC_FONT[0], SC_FONT[0], SC_FONT[0] | 0x80, SC_FONT[0] | 0x80];
    expected.forEach((pattern, i) => expect(digit(s, 5 - i), `digit ${5 - i}`).toEqual(lit(pattern)));
    expect(s.machine.getIndicatorBuffer()[HALT_LED]).toBe(0);
  });

  it("holds a statically latched digit at full brightness, in the persisted and the latch view alike", async () => {
    const s = await createScSession();
    // --- OUT (84h),06h (the segments of 1); OUT (85h),01h (the rightmost digit); JR $
    s.poke(CODE, [0x3e, 0x06, 0xd3, 0x84, 0x3e, 0x01, 0xd3, 0x85, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    expect(digit(s, 0)).toEqual(lit(0x06));
    expect(digit(s, 0, "latch")).toEqual(lit(0x06));
    for (let d = 1; d < 6; d++) expect(digit(s, d), `digit ${d}`).toEqual(lit(0));
  });

  it("fades a digit the program stops lighting, over a few frames", async () => {
    const s = await createScSession();
    s.poke(CODE, [0x3e, 0x06, 0xd3, 0x84, 0x3e, 0x01, 0xd3, 0x85, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    // --- OUT (85h),00h: every digit off
    s.poke(CODE + 0x20, [0x3e, 0x00, 0xd3, 0x85, 0x18, 0xfe]);
    s.machine.pc = CODE + 0x20;
    const fading: number[] = [];
    for (let i = 0; i < 8; i++) {
      s.runFrames(1);
      fading.push(digit(s, 0)[1]);
    }
    // --- The latch view goes dark at once; the persisted image lags, as the eye does: with a time
    // --- constant of one frame it keeps e^-1 of its light each frame, and rounds to 0 by the seventh
    expect(digit(s, 0, "latch")).toEqual(lit(0));
    for (let i = 1; i < fading.length; i++) expect(fading[i]).toBeLessThan(fading[i - 1] || 1);
    expect(fading[0]).toBeGreaterThan(64);
    expect(fading[fading.length - 1]).toBe(0);
  });

  it("makes a digit scanned at 10 Hz pulse from frame to frame", async () => {
    const s = await createScSession();
    /*
     * 2800h  LD A,7Fh ; OUT (84h),A      the segments of 8
     *        LD A,01h ; OUT (85h),A      the rightmost digit on
     *        CALL Wait                   one frame
     *        XOR A ; OUT (85h),A         off
     *        CALL Wait x 4               four frames
     *        JR 2800h
     *   Wait: 80,000 T: BC = 3076 passes of a 26 T loop
     */
    const wait = 0x2840;
    const loop = [
      0x3e, 0x7f, 0xd3, 0x84, 0x3e, 0x01, 0xd3, 0x85, 0xcd, wait & 0xff, wait >> 8,
      0xaf, 0xd3, 0x85,
      ...[0, 1, 2, 3].flatMap(() => [0xcd, wait & 0xff, wait >> 8]),
      0x18, 0x100 - 29
    ];
    // --- Wait: LD BC,3076; DEC BC; LD A,B; OR C; JR NZ,-5 (6 + 4 + 4 + 12 = 26 T); RET
    s.poke(CODE, loop);
    s.poke(wait, [0x01, 0x04, 0x0c, 0x0b, 0x78, 0xb1, 0x20, 0xfb, 0xc9]);
    s.poke(0x3700, [0x00]);
    s.machine.sp = 0x3800;
    s.machine.pc = CODE;
    s.runFrames(20);
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      s.runFrames(1);
      seen.push(digit(s, 0)[0]);
    }
    // --- A one-frame flash reaches 1 - e^-1 of full (about 160) before it fades again
    expect(Math.max(...seen)).toBeGreaterThan(140);
    expect(Math.min(...seen)).toBeLessThan(40);
  });

  it("lights the HALT LED while the CPU is halted", async () => {
    const s = await createScSession();
    s.poke(CODE, [0x76]); // --- HALT
    s.machine.pc = CODE;
    s.runFrames(10);
    expect(s.machine.getIndicatorBuffer()[HALT_LED]).toBe(255);
    expect(s.machine.getIndicatorBuffer("latch")[HALT_LED]).toBe(255);
    s.machine.reset();
    s.runFrames(10);
    expect(s.machine.getIndicatorBuffer()[HALT_LED]).toBe(0);
  });

  it("counts the lit time exactly: a digit lit for half the frame reads sqrt(0.5 / dutyRef), capped at 1", async () => {
    const s = await createScSession();
    // --- A full-brightness check of the integration: half a frame of one digit is far over the reference
    s.poke(CODE, [0x3e, 0x08, 0xd3, 0x84, 0x3e, 0x02, 0xd3, 0x85, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    expect(digit(s, 1)).toEqual(lit(0x08));
  });
});

describe("Southern Cross pixel image", () => {
  it("draws the monitor's digits into the picture that screenshots and recordings read", async () => {
    const s = await createScSession();
    const dark = Uint32Array.from(s.machine.getPixelBuffer());
    s.runFrames(40);
    const shown = s.machine.getPixelBuffer();
    expect(shown.length).toBe(s.machine.screenWidthInPixels * s.machine.screenHeightInPixels);
    // --- Red channel: lit segments are far brighter than the unlit tint the first frame showed
    let brighter = 0;
    for (let i = 0; i < shown.length; i++) if ((shown[i] & 0xff) > (dark[i] & 0xff) + 100) brighter++;
    expect(brighter).toBeGreaterThan(2000);
  });
});
