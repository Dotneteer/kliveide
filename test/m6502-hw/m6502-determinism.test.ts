import { describe, expect, it } from "vitest";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * A run mode never changes machine state (`dev/ai/wasm-core-debug.md` T1;
 * `dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7 step 9). The same program runs five frames on the bare
 * 6502 machine: instruction by instruction, through the in-core debug loop with breakpoints that never
 * hit (execution, access, a never-true condition), with execution history recording, and with the
 * profile and its call tracker on. RAM, registers, the processor state and the cycle count must be
 * identical every time.
 */

/*
 * $0200: LDX #0; loop: LDA $1000,X; ADC #3; STA $1100,X; JSR $0300; INX; BNE loop; INC $40; JMP $0200
 * $0300: LDA ($20),Y; EOR $41; STA $41; INY; RTS
 */
const MAIN = [0xa2, 0x00, 0xbd, 0x00, 0x10, 0x69, 0x03, 0x9d, 0x00, 0x11, 0x20, 0x00, 0x03, 0xe8, 0xd0, 0xf2, 0xe6, 0x40, 0x4c, 0x00, 0x02];
const SUB = [0xb1, 0x20, 0x45, 0x41, 0x85, 0x41, 0xc8, 0x60];
const FRAMES = 5;
const NEVER = 0x7000;

type Mode = "plain" | "debug" | "history" | "profile";

function snapshot(mode: Mode) {
  const m = new BareM6502("nmos");
  m.load(0x0200, MAIN);
  m.load(0x0300, SUB);
  for (let i = 0; i < 0x100; i++) m.ram[0x1000 + i] = (i * 7) & 0xff;
  m.ram[0x20] = 0x00;
  m.ram[0x21] = 0x10;
  m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.I });
  if (mode === "history") m.x.m6502HistorySetEnabled(1);
  if (mode === "profile") {
    m.x.z80ProfileSetEnabled(1, 1);
    m.x.z80ProfileSetCalls(1);
  }
  let frames = 0;
  if (mode === "debug") {
    m.x.m6502BareSetCapture(1);
    const flags = new Uint16Array(m.x.memory.buffer, m.x.m6502BareBreakpointFlagsPtr(), 0x10000);
    flags[NEVER] = 0x01 | 0x08 | 0x10;
    while (frames < FRAMES) {
      m.x.m6502BareExecuteUntilStop(0x10000, 0x01, 0x08 | 0x10);
      if (m.x.m6502BareGetFrameCompleted()) frames++;
    }
  } else {
    while (frames < FRAMES) {
      m.x.m6502BareExecuteInstruction();
      if (m.x.m6502BareGetFrameCompleted()) frames++;
    }
  }
  return { ram: Array.from(m.ram), registers: m.registers, cycles: m.cycles, callDepth: m.x.m6502BareGetCallDepth() };
}

describe("A run mode never changes the 6502's machine state", () => {
  const plain = snapshot("plain");

  it.each<Mode>(["debug", "history", "profile"])("%s ends where a plain run does", (mode) => {
    const other = snapshot(mode);
    expect(other.cycles).toBe(plain.cycles);
    expect(other.registers).toEqual(plain.registers);
    expect(other.callDepth).toBe(plain.callDepth);
    expect(other.ram).toEqual(plain.ram);
  });

  it("ran the program through all its paths", () => {
    expect(plain.cycles).toBeGreaterThanOrEqual(FRAMES * 20_000);
    expect(plain.ram[0x40]).toBeGreaterThan(0);
  });
});
