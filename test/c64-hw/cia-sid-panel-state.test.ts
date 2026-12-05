import { describe, expect, it } from "vitest";

import { c64TodText } from "@emu/machines/commodore/c64/C64DebugState";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The CIA and SID panels' state (`dev/plans/commodore/IDE_INTEGRATION.md` step 7j, `C64DebugState.ts`): the
 * KERNAL's CIA set-up at READY, an interrupt latch the panel reads without acknowledging it, and a SID voice,
 * the filter and the volume a program sets up.
 */

/** Places `program` at $C000, followed by JMP *, and runs frames until the CPU loops there */
function run(m: C64WasmV2Machine, program: number[], frames = 2): void {
  const end = 0xc000 + program.length;
  [...program, 0x4c, end & 0xff, end >> 8].forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
  m.pc = 0xc000;
  for (let i = 0; i < frames; i++) m.executeMachineFrame();
  expect(m.pc).toBe(end);
}

/** LDA #value; STA address */
const store = (address: number, value: number) => [0xa9, value, 0x8d, address & 0xff, address >> 8];

describe("C64 CIA panel state", () => {
  it("shows the KERNAL's set-up at READY", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const cia1 = m.getC64CiaState(0);
    expect(cia1.number).toBe(1);
    expect(["6526", "6526A"]).toContain(cia1.model);
    // --- The keyboard: port A drives the columns, port B reads the rows
    expect([cia1.ddra, cia1.ddrb]).toEqual([0xff, 0x00]);
    // --- Timer A is the 60 Hz interrupt: running, continuous, enabled in the mask
    expect(cia1.timerA.running).toBe(true);
    expect(cia1.timerA.oneShot).toBe(false);
    expect(cia1.timerA.source).toBe("phi2");
    expect(cia1.timerA.latch).toBeGreaterThan(0x3000);
    expect(cia1.mask & 0x01).toBe(0x01);
    const cia2 = m.getC64CiaState(1);
    expect(cia2.number).toBe(2);
    // --- The VIC-II's bank bits are outputs, and bank 0 reads as %11 (inverted)
    expect(cia2.ddra & 0x03).toBe(0x03);
    expect(cia2.pra & 0x03).toBe(0x03);
  });

  it("leaves the interrupt latch set however often the panel reads it", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    // --- SEI: timer A underflows and latches TA, and nobody reads the ICR
    run(m, [0x78]);
    const first = m.getC64CiaState(0);
    expect(first.icr & 0x01).toBe(0x01);
    expect(first.irq).toBe(true);
    expect(m.getC64CiaState(0).icr).toBe(first.icr);
  });

  it("writes the TOD in its own form", () => {
    expect(c64TodText([0x05, 0x09, 0x30, 0x81])).toBe("1:30:09.5 PM");
    expect(c64TodText([0x00, 0x00, 0x00, 0x12])).toBe("12:00:00.0 AM");
  });
});

describe("C64 SID panel state", () => {
  it("shows a voice, the filter and the volume a program sets up", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    run(m, [
      0x78, // SEI
      ...store(0xd400, 0x45), // voice 1: frequency $1D45 (440 Hz on the PAL clock)
      ...store(0xd401, 0x1d),
      ...store(0xd402, 0x00), // pulse width $800: 50%
      ...store(0xd403, 0x08),
      ...store(0xd405, 0x09), // attack 0, decay 9
      ...store(0xd406, 0xa0), // sustain 10, release 0
      ...store(0xd404, 0x41), // pulse, gate on
      ...store(0xd415, 0x07), // cutoff $7FF
      ...store(0xd416, 0xff),
      ...store(0xd417, 0xf1), // resonance 15, voice 1 through the filter
      ...store(0xd418, 0x1f) // low-pass, volume 15
    ]);
    const s = m.getC64SidState();
    expect(["6581", "8580"]).toContain(s.model);
    const [v1, v2] = s.voices;
    expect(v1.freq).toBe(0x1d45);
    expect(v1.frequencyHz).toBeCloseTo(440, 0);
    expect(v1.pw).toBe(0x800);
    expect(v1.pulsePercent).toBeCloseTo(50, 0);
    expect([v1.gate, v1.pulse, v1.triangle, v1.sawtooth, v1.noise]).toEqual([true, true, false, false, false]);
    expect([v1.attack, v1.decay, v1.sustain, v1.release]).toEqual([0, 9, 10, 0]);
    // --- Two frames after the gate: the attack (2 ms) is over
    expect(v1.envelopeState).toBe("decaySustain");
    expect(v1.envelope).toBeGreaterThan(0);
    expect(v2.gate).toBe(false);
    expect([s.cutoff, s.resonance, s.filterRouting]).toEqual([0x7ff, 15, 1]);
    expect([s.lowPass, s.bandPass, s.highPass, s.voice3Off, s.volume]).toEqual([true, false, false, false, 15]);
    // --- OSC3 and ENV3 are voice 3's (silent here)
    expect(s.env3).toBe(s.voices[2].envelope);
  });
});
