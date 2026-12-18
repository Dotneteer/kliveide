import { describe, expect, it } from "vitest";

import { createScSession } from "../harness/southernCross";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";
import { scKeyMappings } from "@emu/machines/southernCross/ScKeyMappings";

/*
 * The keypad (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.3, D7, D8): the 74C923 model behind port 86h, the RESET
 * key, and the real monitor (SCM 1.8) reacting to keys as its source documents (research pack §10).
 */

const DA = 0x20;
const CODE = 0x2800;

/** A machine sitting in a loop that does nothing with the keypad, so only the encoder moves 86h */
async function idleMachine() {
  const s = await createScSession();
  s.poke(CODE, [0x18, 0xfe]); // JR $
  s.machine.pc = CODE;
  return s;
}

/** Runs about `tacts` T-states, one instruction (JR $, 12 T) at a time */
function runTacts(s: Awaited<ReturnType<typeof idleMachine>>, tacts: number) {
  s.step(Math.ceil(tacts / 12));
}

describe("Southern Cross keypad: the 74C923", () => {
  it("is idle at power-on: code 0, DA 0, bit 6 pulled up, RX idle", async () => {
    const s = await idleMachine();
    expect(s.keyBuffer).toBe(0xc0);
  });

  it("raises DA one debounce after the key goes down, and drops it one debounce after it goes up", async () => {
    const s = await idleMachine();
    const debounce = s.machine.keyDebounceTacts;
    expect(debounce).toBe(20000);
    s.keyDown(ScKeyCode.N7);
    runTacts(s, debounce - 100);
    expect(s.keyBuffer & DA).toBe(0);
    runTacts(s, 200);
    expect(s.keyBuffer).toBe(0xc0 | DA | 0x07);
    s.keyUp(ScKeyCode.N7);
    runTacts(s, debounce - 100);
    expect(s.keyBuffer & DA).toBe(DA);
    runTacts(s, 200);
    // --- The code keeps the last key
    expect(s.keyBuffer).toBe(0xc0 | 0x07);
  });

  it("puts every key's code on bits 0-4", async () => {
    const s = await idleMachine();
    for (let code = 0x00; code <= 0x13; code++) {
      s.keyDown(code).runFrames(1);
      expect(s.keyBuffer, `key ${code}`).toBe(0xc0 | DA | code);
      s.keyUp(code).runFrames(1);
      expect(s.keyBuffer & DA, `key ${code} released`).toBe(0);
    }
  });

  it("follows the first key held until it is released, then takes a key still held", async () => {
    const s = await idleMachine();
    s.keyDown(ScKeyCode.N3).runFrames(1);
    s.keyDown(ScKeyCode.A).runFrames(1);
    expect(s.keyBuffer).toBe(0xc0 | DA | 0x03);
    s.keyUp(ScKeyCode.N3).runFrames(1);
    expect(s.keyBuffer).toBe(0xc0 | DA | 0x0a);
    s.keyUp(ScKeyCode.A).runFrames(1);
    expect(s.keyBuffer).toBe(0xc0 | 0x0a);
  });

  it("never sees a key released inside the debounce", async () => {
    const s = await idleMachine();
    s.keyDown(ScKeyCode.N5);
    runTacts(s, 5000);
    s.keyUp(ScKeyCode.N5).runFrames(2);
    expect(s.keyBuffer).toBe(0xc0);
  });

  it("RESET restarts the CPU and clears the scan latch, keeping the segment latch, the RAM and the encoder", async () => {
    const s = await idleMachine();
    // --- OUT (84h),5Bh; OUT (85h),01h; JR $
    s.poke(CODE, [0x3e, 0x5b, 0xd3, 0x84, 0x3e, 0x01, 0xd3, 0x85, 0x18, 0xfe]);
    s.poke(0x3000, 0xa5);
    s.machine.pc = CODE;
    s.keyDown(ScKeyCode.N9).runFrames(1);
    expect(s.scanLatch).toBe(0x01);
    s.keyDown(ScKeyCode.Reset);
    expect(s.machine.pc).toBe(0);
    expect(s.scanLatch).toBe(0);
    expect(s.segmentLatch).toBe(0x5b);
    expect(s.peek(0x3000)).toBe(0xa5);
    expect(s.keyBuffer).toBe(0xc0 | DA | 0x09);
  });

  it("maps the PC keys of D7", () => {
    expect(scKeyMappings.Digit0).toBe("N0");
    expect(scKeyMappings.KeyF).toBe("F");
    expect(scKeyMappings.Enter).toBe("Fn");
    expect(scKeyMappings.KeyG).toBe("Fn");
    expect(scKeyMappings.Tab).toBe("Ad");
    expect(scKeyMappings.Equal).toBe("Plus");
    expect(scKeyMappings.Minus).toBe("Minus");
    expect(scKeyMappings.F12).toBe("Reset");
    // --- Every mapped name is a key of the machine
    for (const name of Object.values(scKeyMappings)) expect(ScKeyCode[name as string], String(name)).toBeDefined();
  });
});

describe("Southern Cross keypad: the monitor", () => {
  /** The monitor booted to its prompt: 2000 00, the data digits marked */
  async function monitor() {
    const s = await createScSession();
    s.runFrames(40);
    expect(s.displayText()).toBe("200000");
    return s;
  }

  it("hex digits edit the data at the address, shifting in from the right", async () => {
    const s = await monitor();
    s.keys("1");
    expect(s.displayText()).toBe("200001");
    s.keys("2");
    expect(s.displayText()).toBe("200012");
    expect(s.peek(0x2000)).toBe(0x12);
  });

  it("AD moves the decimal points to the address, whose digits then shift in", async () => {
    const s = await monitor();
    s.keys("AD");
    expect(s.displayBuffer().map((p) => p >> 7)).toEqual([1, 1, 1, 1, 0, 0]);
    s.keys("1 3");
    // --- 2000 -> 0001 -> 0013, showing the ROM's byte there
    expect(s.displayText()).toBe(`0013${s.peek(0x0013).toString(16).toUpperCase().padStart(2, "0")}`);
    s.keys("AD");
    expect(s.displayBuffer().map((p) => p >> 7)).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it("+ and - step the address, and a held + repeats", async () => {
    const s = await monitor();
    s.keys("+");
    expect(s.displayText().slice(0, 4)).toBe("2001");
    s.keys("- -");
    expect(s.displayText().slice(0, 4)).toBe("1FFF");
    s.keys("+");
    s.keyDown(ScKeyCode.Plus).runFrames(100).keyUp(ScKeyCode.Plus).runFrames(5);
    const address = parseInt(s.displayText().slice(0, 4), 16);
    // --- One step at once, then repeats: more than two in two seconds
    expect(address).toBeGreaterThan(0x2002);
  });

  it("Fn 0 runs the program at the address (GO)", async () => {
    const s = await monitor();
    // --- LD A,55h; LD (2100h),A; JR $
    s.poke(0x2000, [0x3e, 0x55, 0x32, 0x00, 0x21, 0x18, 0xfe]);
    s.keys("Fn 0");
    s.runFrames(10);
    expect(s.peek(0x2100)).toBe(0x55);
    expect(s.machine.pc).toBe(0x2005);
  });
});
