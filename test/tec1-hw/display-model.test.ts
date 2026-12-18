import { describe, expect, it } from "vitest";

import { createTec1Session, TEC1_FONT, type Tec1TestSession } from "../harness/tec1";

/*
 * The light model (`dev/plans/TEC1_PLAN.md` §3.2, `common/wasm/indicators.c`, `common/wasm/trainer/latch-display.c`,
 * `tec1-display.c`): the brightness each light shows after the eye integrates the multiplexed scan. Light d * 8 + s
 * is segment s (a, b, c, d, e, f, g, dp) of digit d, d = 0 the rightmost (digit latch bit 0). The segment latch's
 * bits are a0 f1 g2 b3 dp4 c5 e6 d7 (RP §5).
 */

const CODE = 0x0900;

/** The segment latch's bit for each panel segment a, b, c, d, e, f, g, dp */
const LATCH_BIT = [0, 3, 5, 7, 6, 1, 2, 4];

/** A latch pattern as panel segments (bit 0 a ... bit 6 g, bit 7 dp) */
function panelPattern(latch: number): number {
  return LATCH_BIT.reduce((pattern, bit, seg) => pattern | (((latch >> bit) & 1) << seg), 0);
}

/** The eight brightness bytes of digit `d` (0 = rightmost) */
function digit(s: Tec1TestSession, d: number, kind: "persisted" | "latch" = "persisted"): number[] {
  return Array.from(s.machine.getIndicatorBuffer(kind).slice(d * 8, d * 8 + 8));
}

/** The brightness each segment of a latch pattern should show: `on` where it is lit, 0 elsewhere */
function lit(latch: number, on = 255): number[] {
  const pattern = panelPattern(latch);
  return [0, 1, 2, 3, 4, 5, 6, 7].map((s) => ((pattern >> s) & 1 ? on : 0));
}

describe("TEC-1 display model", () => {
  for (const [model, monitor] of [
    ["tec1", "mon1"],
    ["tec1b", "mon1b"],
    ["tec1d", "mon1b2"]
  ] as const) {
    it(`shows ${monitor}'s 0800 00 at full brightness on the ${model}, with nothing else lit`, async () => {
      const s = (await createTec1Session({ model, monitor })).bootToPrompt();
      s.runFrames(20);
      expect(s.displayText()).toBe("0800 00");
      // --- The lights are the display buffer, leftmost first, through the segment latch's wiring
      s.mon1DisplayBuffer().forEach((latch, i) => expect(digit(s, 5 - i), `digit ${5 - i}`).toEqual(lit(latch)));
      // --- The address digits are 0, 8, 0, 0 without a point
      expect(s.mon1DisplayBuffer().slice(0, 4)).toEqual([TEC1_FONT[0], TEC1_FONT[8], TEC1_FONT[0], TEC1_FONT[0]]);
    });
  }

  it("maps the segment latch's bits to the segments as the board wires them", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    for (let bit = 0; bit < 8; bit++) {
      // --- LD A,1<<bit; OUT (2),A; LD A,01h; OUT (1),A; JR $
      s.poke(CODE, [0x3e, 1 << bit, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0x18, 0xfe]);
      s.machine.pc = CODE;
      s.runFrames(10);
      const expected = [0, 0, 0, 0, 0, 0, 0, 0];
      expected[LATCH_BIT.indexOf(bit)] = 255;
      expect(digit(s, 0), `latch bit ${bit}`).toEqual(expected);
    }
  });

  it("holds a statically latched digit at full brightness, in the persisted and the latch view alike", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- OUT (2),28h (the segments of 1: b, c); OUT (1),20h (the leftmost digit); JR $
    s.poke(CODE, [0x3e, 0x28, 0xd3, 0x02, 0x3e, 0x20, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    expect(digit(s, 5)).toEqual(lit(TEC1_FONT[1]));
    expect(digit(s, 5, "latch")).toEqual(lit(TEC1_FONT[1]));
    for (let d = 0; d < 5; d++) expect(digit(s, d), `digit ${d}`).toEqual(lit(0));
  });

  it("lights every selected digit with the same pattern when several digit bits are set", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- OUT (2),EFh (8 and its point); OUT (1),3Fh (all six); JR $
    s.poke(CODE, [0x3e, 0xff, 0xd3, 0x02, 0x3e, 0x3f, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    for (let d = 0; d < 6; d++) expect(digit(s, d), `digit ${d}`).toEqual(lit(0xff));
  });

  it("keeps the speaker bit (digit latch bit 7) and bit 6 off the display", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- OUT (2),FFh; OUT (1),C0h; JR $
    s.poke(CODE, [0x3e, 0xff, 0xd3, 0x02, 0x3e, 0xc0, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    expect(Array.from(s.machine.getIndicatorBuffer()).every((b) => b === 0)).toBe(true);
  });

  it("fades a digit the program stops lighting, over a few frames", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    s.poke(CODE, [0x3e, 0x28, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(10);
    // --- OUT (1),00h: every digit off
    s.poke(CODE + 0x20, [0x3e, 0x00, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE + 0x20;
    const fading: number[] = [];
    for (let i = 0; i < 8; i++) {
      s.runFrames(1);
      fading.push(digit(s, 0)[1]);
    }
    // --- The latch view goes dark at once; the persisted image lags, as the eye does
    expect(digit(s, 0, "latch")).toEqual(lit(0));
    for (let i = 1; i < fading.length; i++) expect(fading[i]).toBeLessThan(fading[i - 1] || 1);
    expect(fading[0]).toBeGreaterThan(64);
    expect(fading[fading.length - 1]).toBe(0);
  });

  it("makes a digit scanned at 10 Hz pulse from frame to frame (a slow loop flickers)", async () => {
    const s = await createTec1Session({ model: "tec1d" });
    const frame = s.machine.tactsInFrame;
    // --- Wait: LD BC,n; DEC BC; LD A,B; OR C; JR NZ,-5 (6 + 4 + 4 + 12 = 26 T); RET - one frame
    const passes = Math.round(frame / 26);
    const wait = 0x0a00;
    /*
     * 0900h  LD A,FFh ; OUT (2),A      the segments of 8 and its point
     *        LD A,01h ; OUT (1),A      the rightmost digit on
     *        CALL Wait                 one frame
     *        XOR A ; OUT (1),A         off
     *        CALL Wait x 4             four frames
     *        JR 0900h
     */
    const loop = [
      0x3e, 0xff, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0xcd, wait & 0xff, wait >> 8,
      0xaf, 0xd3, 0x01,
      ...[0, 1, 2, 3].flatMap(() => [0xcd, wait & 0xff, wait >> 8]),
      0x18, 0x100 - 29
    ];
    s.poke(CODE, loop);
    s.poke(wait, [0x01, passes & 0xff, passes >> 8, 0x0b, 0x78, 0xb1, 0x20, 0xfb, 0xc9]);
    s.machine.sp = 0x0f00;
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

  it("leaves both latches as they were on RESET (the 8212s' CLR is tied high, TE10 p66)", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    s.poke(CODE, [0x3e, 0x28, 0xd3, 0x02, 0x3e, 0x20, 0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(2);
    s.keyDown(0x20);
    expect(s.machine.pc).toBe(0);
    expect(s.digitLatch).toBe(0x20);
    expect(s.segmentLatch).toBe(0x28);
    s.keyUp(0x20);
  });
});
