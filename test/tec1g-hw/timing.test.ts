import { describe, expect, it } from "vitest";

import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import { TEC1G_CLOCK_FAST, TEC1G_SLOW_CLOCKS } from "@emu/machines/tec1g/tec1gMachineInfo";
import { createTec1gSession, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The TEC-1G's clock and speaker (`dev/plans/TEC1G_PLAN.md` §3.1, D5, D6, milestone a): FAST is the 4 MHz crystal, SLOW
 * the RC settings; a frame is 20 ms; MON-1B's power-on beep has the T-state half-periods the TEC-1's tests pin, because
 * the instructions are the same and nothing on the 1G adds wait states (RP §3, §9).
 */

function speakerEdges(s: Tec1gTestSession, maxInstructions: number, maxEdges: number): number[] {
  const edges: number[] = [];
  let level = s.core.GetSpeakerLevel();
  for (let i = 0; i < maxInstructions && edges.length < maxEdges; i++) {
    s.step(1);
    const now = s.core.GetSpeakerLevel();
    if (now !== level) {
      edges.push(s.core.GetTacts() >>> 0);
      level = now;
    }
  }
  return edges;
}

describe("TEC-1G timing", () => {
  it("runs a 20 ms frame at each clock: 80,000 T at FAST, 10,000 T at the 500 kHz SLOW setting", async () => {
    for (const clock of [TEC1G_CLOCK_FAST, ...TEC1G_SLOW_CLOCKS]) {
      const s = await createTec1gSession({ mon3: false, clock });
      expect(s.machine.baseClockFrequency, `${clock}`).toBe(clock);
      expect(s.machine.tactsInFrame, `${clock}`).toBe(Math.round(clock / 50));
    }
  });

  it("beeps at power-on under MON-1B in its half-periods, 13 * C + 44 T", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    const edges = speakerEdges(s, 400_000, 160);
    const halves = edges.slice(1).map((t, i) => t - edges[i]);
    expect(halves.length).toBeGreaterThan(100);
    expect(halves.slice(0, 100).every((h) => h === 13 * 0x0a + 44)).toBe(true);
  });

  it("puts the speaker into the audio samples", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    s.machine.setMachineProperty(AUDIO_SAMPLE_RATE, 48_000);
    let loudest = 0;
    let samples = 0;
    for (let f = 0; f < 20; f++) {
      s.runFrames(1);
      const frame = s.machine.getAudioSamples();
      samples += frame.length;
      for (const { left } of frame) loudest = Math.max(loudest, Math.abs(left));
    }
    expect(samples).toBe(20 * 960);
    expect(loudest).toBeGreaterThan(0.2);
  });

  it("pins the tact of a port write inside OUT (n),A: the 11th T", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    s.poke(0x1000, [0xd3, 0x01, 0x18, 0xfe]);
    s.machine.pc = 0x1000;
    const before = s.core.GetFrameTacts() >>> 0;
    s.step(1);
    expect((s.tec1g.GetLastDigitWriteTact() >>> 0) - before).toBe(11);
  });

  it("switches the clock at the next frame boundary", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    expect(s.machine.tactsInFrame).toBe(80_000);
    await s.machine.executeCustomCommand("clock:500000");
    s.runFrames(2);
    expect(s.machine.baseClockFrequency).toBe(500_000);
    expect(s.machine.tactsInFrame).toBe(10_000);
  });
});
