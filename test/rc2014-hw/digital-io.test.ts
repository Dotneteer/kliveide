import { describe, expect, it } from "vitest";

import { MC_RC2014_DIGITAL_IO } from "@common/machines/constants";
import { createRc2014Session } from "../harness/rc2014";

/** The Digital I/O module (RP §10): eight LEDs behind a latch and eight buttons, at port 0 */
describe("RC2014: the Digital I/O module", () => {
  it("lights the LEDs a program writes, bit 0 first after HALT", async () => {
    const s = await createRc2014Session();
    s.out(0x00, 0xa5);
    expect(s.leds).toBe(0xa5);
    s.idle(147_456 * 40);
    const lights = Array.from(s.indicators("persisted"), (v) => (v > 200 ? 1 : v < 50 ? 0 : -1));
    expect(lights).toEqual([0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1]);
  });

  it("glows by how long an LED is lit", async () => {
    // --- Bit 0 is lit all the time, bit 1 a small part of it
    const s = await createRc2014Session({
      rom: [0x3e, 0x03, 0xd3, 0x00, 0x3e, 0x01, 0xd3, 0x00, 0x06, 0x20, 0x10, 0xfe, 0x18, 0xf2]
    });
    s.runFrames(40);
    const [, , , bit0, bit1, bit2] = s.indicators("persisted");
    expect(bit0).toBeGreaterThan(bit1);
    expect(bit1).toBeGreaterThan(bit2);
    expect(bit2).toBe(0);
  });

  it("reads 1 for a button that is held", async () => {
    const s = await createRc2014Session();
    expect(s.in(0)).toBe(0);
    s.buttons(0x81);
    expect([s.in(0), s.machine.doReadPort(0)]).toEqual([0x81, 0x81]);
    s.machine.setDigitalButton(7, false);
    expect(s.in(0)).toBe(0x01);
  });

  it("keeps its LEDs at a RESET, which does not reach the latch, and starts dark", async () => {
    const s = await createRc2014Session({ rom: [0x18, 0xfe] });
    s.out(0, 0x3c).pressReset();
    expect(s.leds).toBe(0x3c);
    s.machine.hardReset();
    expect(s.leds).toBe(0);
  });

  it("is gone when it is taken out", async () => {
    const s = await createRc2014Session({ config: { [MC_RC2014_DIGITAL_IO]: false } });
    s.out(0, 0xff);
    expect([s.leds, s.in(0), s.machine.getDigitalButtons()]).toEqual([0, 0xff, undefined]);
    s.buttons(1);
    expect(s.in(0)).toBe(0xff);
  });

  it("saves the LEDs and the buttons with the machine", async () => {
    const s = await createRc2014Session();
    s.out(0, 0x42).buttons(0x10);
    const state = s.machine.saveMachineState();
    s.out(0, 0).buttons(0);
    s.machine.loadMachineState(state);
    expect([s.leds, s.in(0)]).toEqual([0x42, 0x10]);
  });
});
