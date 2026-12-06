import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The C64's debug host (COMMODORE_PLAN.md Phase 7a): the IDE's machine runs the shared debug loop on the core.
 * A breakpoint in the KERNAL's interrupt handler stops the machine there with the interrupt on the call stack;
 * step over, step out and step into move as the debugger expects; a step into always runs one instruction, even
 * while the VIC-II holds the CPU on an opcode fetch (a badline).
 */

/** The KERNAL's IRQ handler (901227-03): `JSR $FFEA` (UDTIM), then the cursor blink */
const KERNAL_IRQ = 0xea31;

type Action = "continue" | "stepInto" | "stepOver" | "stepOut";

function debug(m: C64WasmV2Machine, action: Action): void {
  const ctx = m.executionContext;
  if (action === "stepOut") m.markStepOutAddress();
  ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
  ctx.debugStepMode = {
    continue: DebugStepMode.StopAtBreakpoint,
    stepInto: DebugStepMode.StepInto,
    stepOver: DebugStepMode.StepOver,
    stepOut: DebugStepMode.StepOut
  }[action];
  try {
    for (let frames = 0; m.executeMachineFrame() !== FrameTerminationMode.DebugEvent; frames++) {
      if (frames > 200) throw new Error(`no stop after 200 frames (${action}, PC $${m.pc.toString(16)})`);
    }
  } finally {
    ctx.frameTerminationMode = FrameTerminationMode.Normal;
    ctx.debugStepMode = DebugStepMode.NoDebug;
  }
}

async function debuggedMachine(): Promise<{ m: C64WasmV2Machine; ds: DebugSupport }> {
  const m = bootMachineToBasic(await createC64Machine());
  const ds = new DebugSupport(undefined, []);
  connectConditionSupport(ds, m as never);
  m.executionContext.debugSupport = ds;
  return { m, ds };
}

describe("C64 debug host", () => {
  it("stops at a KERNAL breakpoint with the interrupt on the call stack; steps over, out and into", async () => {
    const { m, ds } = await debuggedMachine();
    ds.addBreakpoint({ address: KERNAL_IRQ, exec: true });
    debug(m, "continue");
    expect(m.pc).toBe(KERNAL_IRQ);
    // --- Entered through the IRQ vector's handler at $FF48, which JMPs ($0314): an interrupt frame, no JSR yet
    const stack = m.getCallStack();
    expect(stack.frames.length).toBeGreaterThan(0);
    const interrupted = stack.frames[0];

    ds.removeBreakpoint({ address: KERNAL_IRQ, exec: true });
    debug(m, "stepOver");
    expect(m.pc).toBe(KERNAL_IRQ + 3);
    debug(m, "stepInto");
    expect(m.pc).not.toBe(KERNAL_IRQ + 3);
    debug(m, "stepOut");
    expect(m.pc).toBe(interrupted);
  });

  it("stops on a memory write, and the CPU state shows the access", async () => {
    const { m, ds } = await debuggedMachine();
    // --- The jiffy clock's low byte, written by UDTIM every frame
    ds.addBreakpoint({ address: 0x00a2, memoryWrite: true });
    debug(m, "continue");
    const state = m.getCpuState();
    expect(Array.from(state.lastMemoryWrites).slice(0, m.lastMemoryWritesCount)).toContain(0x00a2);
  });

  it("runs one instruction per step into, also while a badline holds an opcode fetch", async () => {
    const { m } = await debuggedMachine();
    // --- A frame is 19,656 cycles, so 6,000 single steps (at least 12,000 cycles, about 3.4 on average)
    // --- run past a whole frame and cross every badline of the text screen. Each step is a debug-loop
    // --- round trip, so twice as many put this test near its 30 s limit on a busy CI runner.
    let held = 0;
    let stepped = 0;
    for (let i = 0; i < 6_000; i++) {
      const before = m.tacts;
      const pc = m.pc;
      debug(m, "stepInto");
      const cycles = m.tacts - before;
      // --- Every 6502 instruction takes at least two cycles; an interrupt's entry is the BRK sequence's seven
      expect(cycles, `step ${i} at $${pc.toString(16)}`).toBeGreaterThanOrEqual(2);
      if (cycles > 10) held++;
      stepped += cycles;
    }
    expect(stepped).toBeGreaterThan(19_656);
    expect(held).toBeGreaterThan(0);
  });

  it("a plain frame hands the host its whole frame of sound, the cycles past the frame's end included", async () => {
    const m = await createC64Machine();
    m.setMachineProperty(AUDIO_SAMPLE_RATE, 44100);
    // --- 19,656 cycles at 985,248 Hz: 879.8 samples a frame
    const counts: number[] = [];
    for (let i = 0; i < 30; i++) {
      m.executeMachineFrame();
      counts.push(m.getAudioSamples().length);
    }
    for (const count of counts.slice(2)) expect(count).toBeGreaterThanOrEqual(879);
    expect(counts.slice(2).every((c) => c <= 883)).toBe(true);
  });

  it("a plain frame leaves the CPU on an instruction boundary", async () => {
    const m = await createC64Machine();
    for (let i = 0; i < 20; i++) {
      m.executeMachineFrame();
      expect(m.runtime!.exports.c64GetCpuAtFetch()).toBe(1);
    }
  });
});
