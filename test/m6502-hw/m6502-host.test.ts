import { describe, expect, it } from "vitest";

import { isZ80CpuState } from "@common/messaging/EmuApi";

import { BareM6502Host } from "../harness/m6502/BareM6502Host";

/*
 * The 6502 machine base (`M6502MachineBase`, `dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7 step 5) on
 * the bare machine: the register mirror, the CPU state, step-over's call length, a pushed return address,
 * the call stack and step-out from the core's shadow stack, and the frame loop.
 */

const NOP = 0xea;

function host(): BareM6502Host {
  const m = new BareM6502Host();
  m.bare.ram.fill(NOP, 0x0200, 0x0300);
  m.bare.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: 0x24 });
  return m;
}

describe("M6502MachineBase on the bare machine", () => {
  it("mirrors the core's registers both ways", () => {
    const m = host();
    m.a = 0x12;
    m.x = 0x34;
    m.y = 0x56;
    m.s = 0xf0;
    m.p = 0xff;
    m.pc = 0x0280;
    expect(m.bare.registers).toEqual({ pc: 0x0280, a: 0x12, x: 0x34, y: 0x56, s: 0xf0, p: 0xef });
    expect(m.sp).toBe(0x01f0);
    m.bare.step();
    expect(m.pc).toBe(0x0281);
  });

  it("reports a 6502 CPU state", () => {
    const m = host();
    m.bare.load(0x0200, [0xa9, 0x42]); // --- LDA #$42
    m.bare.step();
    const state = m.getCpuState();
    expect(isZ80CpuState(state)).toBe(false);
    expect(state).toMatchObject({ cpuKind: "m6502", variant: 0, pc: 0x0202, a: 0x42, s: 0xff, jammed: false });
    expect(state.tacts).toBe(2);
    expect(state.opStartAddress).toBe(0x0200);
  });

  it("gives step-over the length of JSR and BRK only", () => {
    const m = host();
    m.bare.load(0x0200, [0x20, 0x00, 0x03]);
    expect(m.getCallInstructionLength()).toBe(3);
    m.bare.ram[0x0200] = 0x00;
    expect(m.getCallInstructionLength()).toBe(2);
    m.bare.ram[0x0200] = 0x4c; // --- JMP: not a call
    expect(m.getCallInstructionLength()).toBe(0);
  });

  it("pushes a return address an RTS lands on", () => {
    const m = host();
    m.bare.ram[0x0200] = 0x60; // --- RTS
    m.pushReturnAddress(0x1234);
    expect(m.s).toBe(0xfd);
    expect([m.bare.ram[0x01ff], m.bare.ram[0x01fe]]).toEqual([0x12, 0x33]);
    m.bare.step();
    expect(m.pc).toBe(0x1234);
  });

  it("reads the call stack and the step-out target from the core's shadow stack", () => {
    const m = host();
    // --- $0200: JSR $0210    $0210: JSR $0220
    m.bare.load(0x0200, [0x20, 0x10, 0x02]);
    m.bare.load(0x0210, [0x20, 0x20, 0x02]);
    m.bare.step();
    m.bare.step();
    expect(m.getCallStack()).toEqual({ sp: 0x01fb, frames: [0x0213, 0x0203] });
    m.markStepOutAddress();
    expect(m.stepOutAddress).toBe(0x0213);
    expect(m.getInterruptDepth()).toBe(0);
  });

  it("runs frames through the in-core loop", () => {
    const m = host();
    // --- $0200: JMP $0200
    m.bare.load(0x0200, [0x4c, 0x00, 0x02]);
    expect(m.executeMachineFrame()).toBe(0);
    expect(m.frames).toBe(1);
    expect(m.tacts).toBeGreaterThanOrEqual(20_000);
    m.executeMachineFrame();
    expect(m.tacts).toBeGreaterThanOrEqual(40_000);
  });

  it("resets the register file", () => {
    const m = host();
    m.a = 0x99;
    m.reset();
    expect(m.a).toBe(0);
    expect(m.stepOutAddress).toBe(-1);
  });
});
