import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";

import { bootMachineToBasic, createVic20Machine } from "../harness/vic20/machine";

/*
 * The VIC-20's debug host (`dev/plans/commodore/VIC20.md` step 9j), as the C64's test: breakpoints in the KERNAL's interrupt
 * handler, the steps and the call stack, access breakpoints, and frames that end on instruction boundaries. Nothing
 * holds this machine's CPU, so a step never takes more than an instruction's or an interrupt entry's 7 cycles.
 */

/** The KERNAL's IRQ handler, through ($0314): `JSR $FFEA` (UDTIM), then the cursor blink */
const KERNAL_IRQ = 0xeabf;

type Action = "continue" | "stepInto" | "stepOver" | "stepOut";

function debug(m: Vic20WasmV2Machine, action: Action): void {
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

async function debuggedMachine(modelId?: string): Promise<{ m: Vic20WasmV2Machine; ds: DebugSupport }> {
  const m = bootMachineToBasic(await createVic20Machine({}, modelId));
  const ds = new DebugSupport(undefined, []);
  connectConditionSupport(ds, m as never);
  m.executionContext.debugSupport = ds;
  return { m, ds };
}

describe("VIC-20 debug host", () => {
  it.each(["vic20-pal", "vic20-ntsc"])(
    "%s: stops at a KERNAL breakpoint with the interrupt on the call stack; steps over, out and into",
    async (modelId) => {
      const { m, ds } = await debuggedMachine(modelId);
      expect(m.doReadMemory(0x0314) | (m.doReadMemory(0x0315) << 8)).toBe(KERNAL_IRQ);
      ds.addBreakpoint({ address: KERNAL_IRQ, exec: true });
      debug(m, "continue");
      expect(m.pc).toBe(KERNAL_IRQ);
      const interrupted = m.getCallStack().frames[0];

      ds.removeBreakpoint({ address: KERNAL_IRQ, exec: true });
      debug(m, "stepOver");
      expect(m.pc).toBe(KERNAL_IRQ + 3);
      debug(m, "stepInto");
      expect(m.pc).not.toBe(KERNAL_IRQ + 3);
      debug(m, "stepOut");
      expect(m.pc).toBe(interrupted);
    }
  );

  it("stops on a memory write, and the CPU state shows the access", async () => {
    const { m, ds } = await debuggedMachine();
    // --- The jiffy clock's low byte, written by UDTIM
    ds.addBreakpoint({ address: 0x00a2, memoryWrite: true });
    debug(m, "continue");
    expect(Array.from(m.getCpuState().lastMemoryWrites).slice(0, m.lastMemoryWritesCount)).toContain(0x00a2);
  });

  it("stops where the KERNAL reads a VIA's register", async () => {
    const { m, ds } = await debuggedMachine();
    // --- VIA2's timer 1 low byte: the interrupt handler acknowledges the timer there
    ds.addBreakpoint({ address: 0x9124, memoryRead: true });
    debug(m, "continue");
    expect(Array.from(m.getCpuState().lastMemoryReads)).toContain(0x9124);
  });

  it("runs one instruction per step into, over more than a frame", async () => {
    const { m } = await debuggedMachine();
    let stepped = 0;
    while (stepped < 23_000) {
      const before = m.tacts;
      const pc = m.pc;
      debug(m, "stepInto");
      const cycles = m.tacts - before;
      expect(cycles, `at $${pc.toString(16)}`).toBeGreaterThanOrEqual(2);
      expect(cycles, `at $${pc.toString(16)}`).toBeLessThanOrEqual(8);
      stepped += cycles;
    }
  });

  it("a plain frame hands the host its whole frame of sound, and leaves the CPU on an instruction boundary", async () => {
    const m = await createVic20Machine();
    m.setMachineProperty(AUDIO_SAMPLE_RATE, 44100);
    // --- 22,152 cycles at 1,108,405 Hz: 881.4 samples a frame
    for (let i = 0; i < 30; i++) {
      m.executeMachineFrame();
      expect(m.runtime!.exports.vic20GetCpuAtFetch()).toBe(1);
      if (i < 2) continue;
      expect(m.getAudioSamples().length).toBeGreaterThanOrEqual(880);
      expect(m.getAudioSamples().length).toBeLessThanOrEqual(884);
    }
  });
});
