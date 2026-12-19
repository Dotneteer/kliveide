import { describe, expect, it } from "vitest";

import { MC_TEC1G_CONFIG, MC_TEC1G_JOYSTICK } from "@common/machines/constants";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { tec1gKeyMappings } from "@emu/machines/tec1g/Tec1gKeyMappings";
import { createTec1gSession, tec1gMon3Path, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The TEC-1G's matrix keyboard and joystick (`dev/plans/TEC1G_PLAN.md` §3.6, milestone d; RP §6.2-§6.3), read through
 * IN A,(C) with C = FEh as MON3 reads them, and one PC keyboard routed to the hex pad or the matrix by CONFIG K.
 */

const SINK = 0x2000;
/** LD BC,(rows << 8) | FEh; IN A,(C); LD (SINK),A; JR $ */
const readRows = (rows: number) => [0x01, 0xfe, rows, 0xed, 0x78, 0x32, SINK & 0xff, SINK >> 8, 0x18, 0xfe];

function read(s: Tec1gTestSession, rows: number): number {
  s.probe(readRows(rows));
  return s.peek(SINK);
}

/** A PC key as the emulator panel sends it: through the key mapping to its `PC_` code */
function pcKey(s: Tec1gTestSession, code: string, down: boolean): void {
  const name = tec1gKeyMappings[code];
  s.machine.setKeyStatus(Tec1gKeyCode[name as string], down);
}

describe("TEC-1G matrix keyboard", () => {
  it("reads a key as 0 in its column, only in its row (A10: 0 is D3)", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    expect(read(s, 0xfb)).toBe(0xff);
    s.machine.setKeyStatus(Tec1gKeyCode.M_0, true);
    expect(read(s, 0xfb)).toBe(0xf7);
    expect(read(s, 0xfe)).toBe(0xff);
    s.machine.setKeyStatus(Tec1gKeyCode.M_0, false);
    expect(read(s, 0xfb)).toBe(0xff);
  });

  it("ANDs every row whose line is low: all rows low read every key", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.machine.setKeyStatus(Tec1gKeyCode.M_Shift, true); // A8 D0
    s.machine.setKeyStatus(Tec1gKeyCode.M_Backslash, true); // A15 D7
    expect(read(s, 0x00)).toBe(0x7e);
    expect(read(s, 0x7f)).toBe(0x7f);
    expect(read(s, 0xfe)).toBe(0xfe);
  });

  it("puts the joystick on row A11, fire on D4, only when one is plugged in", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.machine.setKeyStatus(Tec1gKeyCode.J_Fire, true);
    expect(read(s, 0xf7)).toBe(0xff);
    s.machine.executeCustomCommand("joystick:1");
    expect(read(s, 0xf7)).toBe(0xef);
    s.machine.setKeyStatus(Tec1gKeyCode.J_Up, true);
    expect(read(s, 0xf7)).toBe(0xee);
    // --- Shared with the keys there: 5 is A11 D0, the same bit as up
    expect(read(s, 0xef)).toBe(0xff);
  });

  it("power-on lets go of every matrix key and the joystick", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none", config: { [MC_TEC1G_JOYSTICK]: true } });
    s.machine.setKeyStatus(Tec1gKeyCode.M_A, true);
    s.machine.setKeyStatus(Tec1gKeyCode.J_Left, true);
    await s.machine.hardReset();
    expect(read(s, 0x00)).toBe(0xff);
  });
});

describe("TEC-1G PC keyboard routing (CONFIG K)", () => {
  it("with K off a PC digit presses the hex key", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    pcKey(s, "Digit5", true);
    s.runFrames(2);
    expect(s.readPort(0x03) & 0x40).toBe(0);
    expect(s.readPort(0x00) & 0x1f).toBe(0x05);
    expect(read(s, 0xf7)).toBe(0xff);
    expect(s.machine.shownKeyOf(Tec1gKeyCode.PC_Digit5)).toBe(Tec1gKeyCode.N5);
    pcKey(s, "Digit5", false);
  });

  it("with K on a PC key presses the matrix key in its place, and the hex pad stays up", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none", config: { [MC_TEC1G_CONFIG]: 1 } });
    pcKey(s, "Digit5", true);
    s.runFrames(2);
    expect(s.readPort(0x03) & 0x40).toBe(0x40);
    expect(read(s, 0xf7)).toBe(0xfe);
    pcKey(s, "Backspace", true);
    expect(read(s, 0xfd)).toBe(0xfe);
    pcKey(s, "AltLeft", true);
    expect(read(s, 0xfe)).toBe(0xfb);
    expect(s.machine.shownKeyOf(Tec1gKeyCode.PC_Digit5)).toBe(Tec1gKeyCode.M_5);
  });

  it("a key goes up where it went down, even if K changed while it was held", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none", config: { [MC_TEC1G_CONFIG]: 1 } });
    pcKey(s, "KeyQ", true);
    expect(read(s, 0xbf)).toBe(0xef);
    s.machine.executeCustomCommand("config:0");
    pcKey(s, "KeyQ", false);
    expect(read(s, 0xbf)).toBe(0xff);
  });

  it("the numeric keypad drives a plugged-in joystick, the arrows stay matrix keys", async () => {
    const s = await createTec1gSession({
      rom: "mon1b",
      nmi: "none",
      config: { [MC_TEC1G_CONFIG]: 1, [MC_TEC1G_JOYSTICK]: true }
    });
    pcKey(s, "Numpad4", true);
    expect(read(s, 0xf7)).toBe(0xfb);
    pcKey(s, "Numpad4", false);
    pcKey(s, "ArrowLeft", true);
    expect(read(s, 0xf7)).toBe(0xff);
    expect(read(s, 0xfe)).toBe(0xdf);
  });

  it("F12 is RESET with K on and off", () => {
    expect(tec1gKeyMappings.F12).toBe("Reset");
  });
});

describe.skipIf(!tec1gMon3Path())("TEC-1G MON3 from the matrix keyboard", () => {
  it("with K on, Esc is AD and Enter is GO, and digits type into the address (M3 1130-1181)", async () => {
    const s = await createTec1gSession({ config: { [MC_TEC1G_CONFIG]: 1 } });
    s.bootToPrompt();
    s.poke(0x4100, [0x18, 0xfe]);
    const tap = (code: string) => {
      pcKey(s, code, true);
      s.runFrames(4);
      pcKey(s, code, false);
      s.runFrames(4);
    };
    tap("Escape");
    expect(s.lcdText()[1].startsWith("4000:")).toBe(true);
    // --- Data entry opens in data mode; AD again switches to the address (M3 506-513)
    tap("Escape");
    for (const key of ["Digit4", "Digit1", "Digit0", "Digit0"]) tap(key);
    expect(s.peek(0x0886) | (s.peek(0x0887) << 8)).toBe(0x4100);
    tap("Enter");
    s.runFrames(5);
    expect(s.machine.pc).toBe(0x4100);
  });
});

describe("TEC-1G key tables", () => {
  it("has the 57 keys of RP §6.2's table, each once, and a PC key for every one", async () => {
    const { TEC1G_MATRIX_LAYOUT, TEC1G_PC_KEYS } = await import("@emu/machines/tec1g/Tec1gKeyCode");
    const names = TEC1G_MATRIX_LAYOUT.flat().filter((n): n is string => !!n);
    expect(names).toHaveLength(57);
    expect(new Set(names).size).toBe(57);
    const reached = new Set(TEC1G_PC_KEYS.map((k) => k.matrix).filter(Boolean));
    expect(names.filter((n) => !reached.has(`M_${n}`))).toEqual([]);
    // --- Every name a PC key names is a key
    for (const k of TEC1G_PC_KEYS) {
      for (const name of [k.hex, k.matrix, k.joystick && `J_${k.joystick}`]) {
        if (name) expect(Tec1gKeyCode[name], `${k.code} -> ${name}`).toBeTypeOf("number");
      }
    }
  });
});
