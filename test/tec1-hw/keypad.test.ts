import { describe, expect, it } from "vitest";

import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { tec1KeyMappings } from "@emu/machines/tec1/Tec1KeyMappings";
import { createTec1Session, TEC1_DP } from "../harness/tec1";

/*
 * The keypad (`dev/plans/TEC1_PLAN.md` §3.3, §5.5, D8; research pack §6): the 74C923 behind port 0, Shift and the
 * JMON resistor, RESET, the PC keys, and MON-1 reacting to keys as TE10 describes.
 *
 * Port 0: bits 0-4 the code the encoder latched; bit 5 low while Shift is held (1B on), else the 47k pull-up or
 * the open bus; bit 6 low while a key is down where the JMON resistor is fitted (1B Rev.1 on), else open bus;
 * bit 7 open bus.
 */

const CODE = 0x0900;

/** A machine sitting in a loop that does nothing with the keypad, so only the encoder moves port 0 */
async function idleMachine(options: Parameters<typeof createTec1Session>[0] = { model: "tec1", monitor: "mon1" }) {
  const s = await createTec1Session(options);
  // --- JR $ and no NMI handling: 0066h would run the monitor's handler, so the program masks nothing; the
  // --- handler returns to the loop, which is all these tests need
  s.poke(CODE, [0x18, 0xfe]);
  s.machine.sp = 0x0f00;
  s.machine.pc = CODE;
  return s;
}

describe("TEC-1 keypad: the 74C923 and port 0", () => {
  it("puts every key's code on bits 0-4, keeping the last code after release", async () => {
    const s = await idleMachine();
    for (let code = 0x00; code <= 0x13; code++) {
      s.keyDown(code).runFrames(1);
      expect(s.keys, `key ${code}`).toBe(0xe0 | code);
      s.keyUp(code).runFrames(1);
      expect(s.keys, `key ${code} released`).toBe(0xe0 | code);
    }
  });

  it("follows the first key held until it is released, then takes a key still held", async () => {
    const s = await idleMachine();
    s.keyDown(Tec1KeyCode.N3).runFrames(1);
    s.keyDown(Tec1KeyCode.A).runFrames(1);
    expect(s.keys & 0x1f).toBe(0x03);
    // --- One debounce to drop DA, one to take the key still held: a whole 20,000 T frame at 1 MHz
    s.keyUp(Tec1KeyCode.N3).runFrames(2);
    expect(s.keys & 0x1f).toBe(0x0a);
    expect(s.core.GetNmiCount()).toBe(2);
    s.keyUp(Tec1KeyCode.A).runFrames(1);
  });

  it("pulls bit 6 low while a key is down where the JMON resistor is fitted (TEC-1D), not on the TEC-1", async () => {
    const d = await idleMachine({ model: "tec1d" });
    d.keyDown(Tec1KeyCode.N5).runFrames(1);
    expect(d.keys).toBe(0xa0 | 0x05);
    d.keyUp(Tec1KeyCode.N5).runFrames(1);
    expect(d.keys).toBe(0xe0 | 0x05);
    const t = await idleMachine();
    t.keyDown(Tec1KeyCode.N5).runFrames(1);
    expect(t.keys).toBe(0xe0 | 0x05);
  });

  it("pulls bit 5 low while Shift is held on the TEC-1B and later, raising no NMI", async () => {
    for (const model of ["tec1b", "tec1d"] as const) {
      const s = await idleMachine({ model, monitor: model === "tec1b" ? "mon1b" : undefined });
      s.keyDown(Tec1KeyCode.Shift).runFrames(1);
      expect(s.keys & 0x20, model).toBe(0);
      s.keyDown(Tec1KeyCode.Plus).runFrames(1);
      expect(s.keys & 0x3f, model).toBe(Tec1KeyCode.Plus);
      s.keyUp(Tec1KeyCode.Shift).runFrames(1);
      expect(s.keys & 0x20, model).toBe(0x20);
      expect(s.core.GetNmiCount(), model).toBe(1);
    }
  });

  it("has no Shift on the TEC-1: the key does nothing", async () => {
    const s = await idleMachine();
    s.keyDown(Tec1KeyCode.Shift).runFrames(1);
    expect(s.keys).toBe(0xe0);
  });

  it("RESET restarts the CPU, keeping both latches, the RAM and the encoder", async () => {
    const s = await idleMachine();
    // --- OUT (2),5Bh; OUT (1),01h; JR $
    s.poke(CODE, [0x3e, 0x5b, 0xd3, 0x02, 0x3e, 0x01, 0xd3, 0x01, 0x18, 0xfe]);
    s.poke(0x0e00, 0xa5);
    s.machine.pc = CODE;
    s.keyDown(Tec1KeyCode.N9).runFrames(1);
    s.keyDown(Tec1KeyCode.Reset);
    expect(s.machine.pc).toBe(0);
    expect(s.digitLatch).toBe(0x01);
    expect(s.segmentLatch).toBe(0x5b);
    expect(s.peek(0x0e00)).toBe(0xa5);
    expect(s.keys).toBe(0xe0 | 0x09);
    s.keyUp(Tec1KeyCode.Reset);
  });

  it("maps the PC keys of D8", () => {
    expect(tec1KeyMappings.Digit0).toBe("N0");
    expect(tec1KeyMappings.KeyF).toBe("F");
    expect(tec1KeyMappings.Enter).toBe("Go");
    expect(tec1KeyMappings.KeyG).toBe("Go");
    expect(tec1KeyMappings.Tab).toBe("Ad");
    expect(tec1KeyMappings.Equal).toBe("Plus");
    expect(tec1KeyMappings.Minus).toBe("Minus");
    expect(tec1KeyMappings.ShiftLeft).toBe("Shift");
    expect(tec1KeyMappings.F12).toBe("Reset");
    // --- Every mapped name is a key of the machine
    for (const name of Object.values(tec1KeyMappings)) expect(Tec1KeyCode[name as string], String(name)).toBeDefined();
  });
});

describe("TEC-1 keypad: MON-1", () => {
  async function atPrompt() {
    const s = (await createTec1Session({ model: "tec1", monitor: "mon1" })).bootToPrompt();
    s.runFrames(5);
    return s;
  }

  /** Whether the decimal points are on the data digits (data mode) or the address digits (address mode) */
  function pointsOn(s: Awaited<ReturnType<typeof atPrompt>>): "data" | "address" {
    const buf = s.mon1DisplayBuffer();
    return buf[0] & TEC1_DP ? "address" : "data";
  }

  it("starts in data mode: hex digits shift into the byte at the address from the right", async () => {
    const s = await atPrompt();
    expect(pointsOn(s)).toBe("data");
    s.keysIn("3");
    expect(s.displayText()).toBe("0800 03");
    s.keysIn("7").runFrames(2);
    expect(s.displayText()).toBe("0800 37");
    expect(s.peek(0x0800)).toBe(0x37);
  });

  it("+ and - step the address", async () => {
    const s = await atPrompt();
    s.keysIn("3 7 +").runFrames(2);
    expect(s.displayText()).toBe("0801 00");
    s.keysIn("+ +").runFrames(2);
    expect(s.displayText()).toBe("0803 00");
    s.keysIn("- - -").runFrames(2);
    expect(s.displayText()).toBe("0800 37");
  });

  it("AD moves the points to the address, whose digits then shift in; AD goes back to data mode", async () => {
    const s = await atPrompt();
    s.keysIn("AD").runFrames(2);
    expect(pointsOn(s)).toBe("address");
    s.keysIn("0 9 0 0").runFrames(2);
    expect(s.displayText()).toBe("0900 00");
    s.keysIn("AD 5").runFrames(2);
    expect(pointsOn(s)).toBe("data");
    expect(s.displayText()).toBe("0900 05");
    expect(s.peek(0x0900)).toBe(0x05);
  });

  it("AD, the address, GO GO runs a program, as TE10 p58 tells", async () => {
    const s = await atPrompt();
    // --- LD A,0AAh; LD (0A00h),A; JR $
    s.poke(CODE, [0x3e, 0xaa, 0x32, 0x00, 0x0a, 0x18, 0xfe]);
    s.keysIn("AD 0 9 0 0 GO GO").runFrames(5);
    expect(s.peek(0x0a00)).toBe(0xaa);
    expect(s.machine.pc).toBe(CODE + 5);
  });
});
