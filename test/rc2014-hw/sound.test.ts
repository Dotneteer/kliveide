import { describe, expect, it } from "vitest";

import { MC_RC2014_CLOCK, MC_RC2014_SOUND } from "@common/machines/constants";
import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import { bootRomWbw, createRc2014Session, hasRomWbw, romWbwCard, type Rc2014SessionOptions, type Rc2014TestSession } from "../harness/rc2014";

/** The YM2149 Sound Module (`rc2014-sound.c`, RP §14) */

const RATE = 48_000;
async function session(options: Rc2014SessionOptions = {}, sound = "rev5"): Promise<Rc2014TestSession> {
  const s = await createRc2014Session({ ...options, config: { [MC_RC2014_SOUND]: sound, ...options.config } });
  s.machine.setMachineProperty(AUDIO_SAMPLE_RATE, RATE);
  return s;
}
const set = (s: Rc2014TestSession, register: number, value: number) => s.out(0xd8, register).out(0xd0, value);

/** A second of sound: each side's loudness and its rising edges */
function listen(s: Rc2014TestSession) {
  s.idle(12).runFrames(75); // the DC filter settles
  const sides = [0, 0].map(() => ({ power: 0, cycles: 0, last: 0 }));
  let samples = 0;
  for (let f = 0; f < 50; f++) {
    s.runFrames(1);
    for (const { left, right } of s.machine.getAudioSamples!()) {
      samples++;
      [left, right].forEach((v, i) => {
        const side = sides[i];
        side.power += v * v;
        if (v > 0.001 && side.last <= 0.001) side.cycles++;
        side.last = v;
      });
    }
  }
  return { samples, left: { level: Math.sqrt(sides[0].power / samples), hz: sides[0].cycles }, right: { level: Math.sqrt(sides[1].power / samples), hz: sides[1].cycles } };
}
/** Channel 0-2 alone: a tone of 1.8432 MHz / (16 x 115) = 1002 Hz */
function tone(s: Rc2014TestSession, channel: number, volume = 15) {
  set(s, 7, 0x3f & ~(1 << channel));
  set(s, channel * 2, 115);
  set(s, channel * 2 + 1, 0);
  [0, 1, 2].forEach((c) => set(s, 8 + c, c === channel ? volume : 0));
  return listen(s);
}

describe("the YM2149 module", () => {
  it("is not there unless it is plugged in, and then the machine has no sound", async () => {
    const s = await createRc2014Session();
    expect([s.machine.getAudioSamples, s.machine.audioMixer, s.in(0xd8)]).toEqual([undefined, undefined, 0xff]);
  });

  it("keeps its registers whole, and gives nothing at the data port", async () => {
    const s = await session();
    set(s, 1, 0xff);
    s.out(0xd8, 1);
    expect([s.in(0xd8), s.in(0xd0)]).toEqual([0xff, 0xff]);
    set(s, 8, 0x5a);
    expect([s.in(0xd8), s.rc2014.GetPsgRegisterIndex()]).toEqual([0x5a, 8]);
    // --- A register above 15 is another chip's
    s.out(0xd8, 0x18);
    expect(s.in(0xd8)).toBe(0xff);
  });

  it.each([
    ["msx", 0xa0],
    ["coleco", 0x50]
  ])("has three ports as revision 6 (%s)", async (sound, base) => {
    const s = await session({ model: "pro" }, sound);
    s.out(base, 2).out(base + 1, 0x3c);
    expect([s.in(base + 2), s.in(base), s.rc2014.GetPsgRegisterValue(2)]).toEqual([0x3c, 0xff, 0x3c]);
  });

  it("plays A on the right, B on the left and C, softer, on both", async () => {
    const s = await session();
    const [a, b, c] = [0, 1, 2].map((ch) => tone(s, ch));
    expect(a.samples).toBeGreaterThan(RATE - 60);
    expect(a.samples).toBeLessThan(RATE + 60);
    expect(Math.abs(a.right.hz - 1002)).toBeLessThan(4);
    expect(Math.abs(b.left.hz - 1002)).toBeLessThan(4);
    expect([a.left.level, b.right.level].every((l) => l < 0.001)).toBe(true);
    expect(c.left.level).toBeCloseTo(c.right.level, 6);
    expect(c.left.level / a.right.level).toBeCloseTo(1 / 1.6, 2);
    expect(a.right.level).toBeGreaterThan(0.05);
  });

  it("falls an octave with the clock module at half speed", async () => {
    const s = await session({ model: "pro", config: { [MC_RC2014_CLOCK]: 3_686_400 } });
    const { right, samples } = tone(s, 0);
    expect(Math.abs(right.hz - 501)).toBeLessThan(4);
    expect(Math.abs(samples - RATE)).toBeLessThan(60);
  });

  it("is silent after a RESET, and has a channel of its own in the mixer for each of its three", async () => {
    const s = await session();
    s.machine.audioMixer!.setAudioChannelGain("ayA", 0);
    expect(tone(s, 0).right.level).toBeLessThan(0.001);
    s.machine.audioMixer!.setAudioChannelGain("ayA", 1);
    expect(tone(s, 0).right.level).toBeGreaterThan(0.05);
    s.pressReset();
    expect([s.rc2014.GetPsgRegisterValue(8), listen(s).right.level < 0.001]).toEqual([0, true]);
  });
});

describe.skipIf(!hasRomWbw)("RomWBW's tune player", () => {
  it("finds the module and plays on both sides", async () => {
    const s = (await bootRomWbw(romWbwCard(), { config: { [MC_RC2014_SOUND]: "rev5" } })).waitForText("Boot [H=Help]:", 3000);
    s.machine.setMachineProperty(AUDIO_SAMPLE_RATE, RATE);
    s.type("C\n").waitForText("B>", 2000);
    // --- The tunes are in user area 3
    s.type("C:\n").waitForText("C>").clearText().type("B:PIP C:ATTACK.PT3=C:ATTACK.PT3[G3]\n").waitForText("C>", 2000);
    s.clearText().type("TUNE ATTACK.PT3\n").waitForText("Playing...", 2000);
    expect(s.text()).toContain("Sound Module");
    s.runFrames(100);
    const { left, right } = listen(s);
    expect([left.level > 0.02, right.level > 0.02]).toEqual([true, true]);
  });
});
