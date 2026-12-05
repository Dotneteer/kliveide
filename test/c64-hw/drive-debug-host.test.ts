import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * Drive 8 in the IDE's debugger (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g, part 2): `drive8:` breakpoints
 * (`cpuIndex: 1`) live in their own store and stop the C64's debug run at the drive's instruction boundary; with
 * the drive as the debug target, the steps step the drive and the C64's breakpoints still stop it; a stop inside
 * a C64 instruction is one the reverse-debugging timeline cannot return to (D-7.8).
 */

/** The KERNAL's key wait at READY (`C64WasmV2Machine`'s KERNAL_KEY_WAIT) */
const KERNAL_KEY_WAIT = 0xe5cd;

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
      if (frames > 200) throw new Error(`no stop after 200 frames (${action})`);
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

function drivePc(m: C64WasmV2Machine): number {
  return m.getCpuStateOf(1)!.pc;
}

/** The idle DOS's most frequent instruction address, sampled by stepping the drive */
function idleDrivePc(m: C64WasmV2Machine): number {
  m.setDebugTarget(1);
  const counts = new Map<number, number>();
  for (let i = 0; i < 1500; i++) {
    debug(m, "stepInto");
    counts.set(drivePc(m), (counts.get(drivePc(m)) ?? 0) + 1);
  }
  m.setDebugTarget(0);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

describe("drive 8 in the C64's debugger", () => {
  it("a drive8: breakpoint stops the C64's run at the drive's instruction, and the run goes on past it", async () => {
    const { m, ds } = await debuggedMachine();
    const target = idleDrivePc(m);
    ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true });
    expect(ds.breakpointFlags[target]).toBe(0);
    debug(m, "continue");
    expect(drivePc(m)).toBe(target);
    const cycles = m.getCpuStateOf(1)!.tacts;
    debug(m, "continue");
    expect(drivePc(m)).toBe(target);
    expect(m.getCpuStateOf(1)!.tacts).toBeGreaterThan(cycles);
    // --- Removed, the run goes on to the frame's end
    ds.removeBreakpoint({ address: target, cpuIndex: 1, exec: true });
    m.executionContext.debugStepMode = DebugStepMode.StopAtBreakpoint;
    m.executionContext.frameTerminationMode = FrameTerminationMode.DebugEvent;
    expect(m.executeMachineFrame()).toBe(FrameTerminationMode.Normal);
  });

  it("counts a drive breakpoint's hits and honours its hit rule", async () => {
    const { m, ds } = await debuggedMachine();
    const target = idleDrivePc(m);
    ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true, hitCount: 3, hitMode: "eq" });
    debug(m, "continue");
    const listed = ds.listBreakpointsWithState().find((bp) => bp.cpuIndex === 1)!;
    expect(listed.currentHits).toBe(3);
  });

  it("stops at a read of a flagged drive address; the drive's CPU state shows it", async () => {
    const { m, ds } = await debuggedMachine();
    // --- A zero-page byte the idle DOS polls
    ds.addBreakpoint({ address: 0x0072, cpuIndex: 1, memoryRead: true });
    debug(m, "continue");
    const state = m.getCpuStateOf(1)!;
    expect(Array.from(state.lastMemoryReads)).toContain(0x0072);
  });

  it("steps drive 8 as the debug target; a drive breakpoint stops a run on it", async () => {
    const { m, ds } = await debuggedMachine();
    const target = idleDrivePc(m);
    m.setDebugTarget(1);
    expect(m.getDebugTarget()).toBe(1);
    let moved = 0;
    for (let i = 0; i < 50; i++) {
      const before = m.getCpuStateOf(1)!.tacts;
      debug(m, "stepInto");
      const took = m.getCpuStateOf(1)!.tacts - before;
      expect(took).toBeGreaterThanOrEqual(2);
      expect(took).toBeLessThanOrEqual(8);
      moved++;
    }
    expect(moved).toBe(50);
    ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true });
    debug(m, "continue");
    expect(drivePc(m)).toBe(target);
  });

  it("a step after a drive breakpoint's stop runs the drive's instruction at the breakpoint", async () => {
    const { m, ds } = await debuggedMachine();
    // --- The idle DOS's loop: a taken branch ($EC2D) and a DEY ($EC3B), both seen in the IDE
    for (const target of [idleDrivePc(m), 0xec2d, 0xec3b]) {
      m.setDebugTarget(1);
      ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true });
      debug(m, "continue");
      expect(drivePc(m)).toBe(target);
      ds.removeBreakpoint({ address: target, cpuIndex: 1, exec: true });
      const before = m.getCpuStateOf(1)!.tacts;
      debug(m, "stepInto");
      expect(m.getCpuStateOf(1)!.tacts - before).toBeGreaterThanOrEqual(2);
      expect(drivePc(m), `$${target.toString(16)}`).not.toBe(target);
    }
  });

  it("the C64's breakpoints stop a run on drive 8, at the C64's instruction", async () => {
    const { m, ds } = await debuggedMachine();
    m.setDebugTarget(1);
    for (let pc = KERNAL_KEY_WAIT; pc <= KERNAL_KEY_WAIT + 7; pc++) ds.addBreakpoint({ address: pc, exec: true });
    debug(m, "continue");
    expect(m.pc).toBeGreaterThanOrEqual(KERNAL_KEY_WAIT);
    expect(m.pc).toBeLessThanOrEqual(KERNAL_KEY_WAIT + 7);
  });

  it("a stop inside a C64 instruction is one the timeline cannot return to (D-7.8)", async () => {
    const { m, ds } = await debuggedMachine();
    const target = idleDrivePc(m);
    // --- A C64 breakpoint: an exact position
    ds.addBreakpoint({ address: KERNAL_KEY_WAIT, exec: true });
    for (let i = 0; i < 20 && m.pc !== KERNAL_KEY_WAIT; i++) debug(m, "continue");
    expect(m.pc).toBe(KERNAL_KEY_WAIT);
    expect(m.reverseUnreachableStop()).toBeUndefined();
    ds.removeBreakpoint({ address: KERNAL_KEY_WAIT, exec: true });
    // --- Drive stops: most fall inside a C64 instruction
    ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true });
    let unreachable = 0;
    for (let i = 0; i < 10; i++) {
      debug(m, "continue");
      if (m.reverseUnreachableStop()) unreachable++;
    }
    expect(unreachable).toBeGreaterThan(0);
  });

  it("sets drive 8's registers by CPU index", async () => {
    const { m } = await debuggedMachine();
    const a = m.a;
    expect(m.setCpuRegisterOf(1, "A", 0x5a)).toBe(true);
    expect(m.getCpuStateOf(1)!.a).toBe(0x5a);
    expect(m.a).toBe(a);
    expect(m.setCpuRegisterOf(1, "Q", 1)).toBe(false);
    expect(m.getCpuStateOf(2)).toBeUndefined();
  });
});
