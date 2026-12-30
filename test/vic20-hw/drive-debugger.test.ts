import { describe, expect, it } from "vitest";

import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";

import { KERNAL_KEY_WAIT } from "../harness/vic20";
import { bootMachineToBasic, createVic20Machine, machineImage, runMachineFrames } from "../harness/vic20/machine";
import { expectSameBytes } from "../expectBytes";

/*
 * Drive 8's debugger in the VIC-20 core (`dev/plans/commodore/VIC20.md` step 9j): the C64's proof (`test/c64-hw/drive-debugger.test.ts`)
 * on this machine. The in-core loop on the drive's CPU stops exactly where stepping it does; the computer's CPU is in
 * `test/wasm/debug-loop-equivalence.test.ts`.
 */

const EXEC = 0x01;
const MEM_READ = 0x08;
const NO_EXTRA_STOP = 0x10000;
type Core = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory };

function coreOf(m: Vic20WasmV2Machine): Core {
  return m.runtime!.exports as unknown as Core;
}

function driveFlags(x: Core): Uint16Array {
  return new Uint16Array(x.memory.buffer, x.vic20DriveBreakpointFlagsPtr(), 0x10000);
}

function computerFlags(x: Core): Uint16Array {
  return new Uint16Array(x.memory.buffer, x.vic20BreakpointFlagsPtr(), 0x10000);
}

/** READY, with drive 8 past its own power-on test (the VIC-20 is there first) */
async function idleMachine(): Promise<Vic20WasmV2Machine> {
  const m = bootMachineToBasic(await createVic20Machine());
  runMachineFrames(m, 120);
  return m;
}

/** The idle DOS's most frequent instruction address, sampled by drive steps */
function idleDrivePc(x: Core): number {
  x.vic20SetDebugTarget(1);
  const counts = new Map<number, number>();
  for (let i = 0; i < 3000; i++) {
    x.vic20ExecuteInstruction();
    const pc = x.vic20GetCpuPc(1);
    counts.set(pc, (counts.get(pc) ?? 0) + 1);
  }
  x.vic20SetDebugTarget(0);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** A run of the in-core loop until a stop or the frame's end; the stopping CPU */
function runUntilStop(x: Core, mask = EXEC, accessMask = 0): number {
  x.vic20ExecuteUntilStop(NO_EXTRA_STOP, mask, accessMask);
  return x.vic20GetStopCpu();
}

describe("drive 8's debugger in the VIC-20 core", () => {
  it("exports both CPUs by index", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    // --- Both are NMOS 6502s here (the C64 has a 6510)
    expect(x.vic20GetCpuKind(0)).toBe(x.vic20GetCpuKind(1));
    expect(x.vic20GetCpuPc(1)).toBe(x.vic20GetDrivePc());
    expect(x.vic20GetCpuPc(0)).toBe(m.pc);
    x.vic20SetCpuA(1, 0x5a);
    expect(x.vic20GetCpuA(1)).toBe(0x5a);
    expect(x.vic20GetCpuA(0)).toBe(m.a);
  });

  it("stops a run at a drive breakpoint, on the drive's instruction boundary, and goes on from there", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    const target = idleDrivePc(x);
    driveFlags(x)[target] = EXEC;
    expect(runUntilStop(x)).toBe(1);
    expect(x.vic20GetCpuPc(1)).toBe(target);
    expect(x.vic20GetCpuAtFetch(1)).toBe(1);
    const cycles = x.vic20GetDriveCycles();
    // --- On again: the drive leaves the breakpoint and reaches it in its next round
    expect(runUntilStop(x)).toBe(1);
    expect(x.vic20GetCpuPc(1)).toBe(target);
    expect(x.vic20GetDriveCycles()).toBeGreaterThan(cycles);
    // --- Without the drive's breakpoint the run goes to the frame's end
    driveFlags(x)[target] = 0;
    x.vic20ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(x.vic20GetFrameCompleted()).toBe(1);
  });

  it("stopping at drive breakpoints does not change what the machine does", async () => {
    const a = await idleMachine();
    const b = await idleMachine();
    const xa = coreOf(a);
    const xb = coreOf(b);
    const target = idleDrivePc(xa);
    idleDrivePc(xb);
    driveFlags(xa)[target] = EXEC;
    let stops = 0;
    for (let frame = 0; frame < 5; frame++) {
      do {
        if (runUntilStop(xa) === 1) stops++;
      } while (!xa.vic20GetFrameCompleted());
      xb.vic20ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
      expect(xb.vic20GetFrameCompleted()).toBe(1);
    }
    expect(stops).toBeGreaterThan(20);
    driveFlags(xa)[target] = 0;
    expect([xa.vic20GetDriveCycles(), xa.vic20GetCpuPc(1)]).toEqual([xb.vic20GetDriveCycles(), xb.vic20GetCpuPc(1)]);
    expectSameBytes(machineImage(a), machineImage(b), "the images");
  });

  it("steps drive 8 as the debug target, one of its instructions at a time", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    x.vic20SetDebugTarget(1);
    // --- The first step finishes the instruction the drive is in
    x.vic20ExecuteInstruction();
    let changed = 0;
    for (let i = 0; i < 200; i++) {
      const before = x.vic20GetDriveCycles();
      const pc = x.vic20GetCpuPc(1);
      x.vic20ExecuteInstruction();
      expect(x.vic20GetCpuAtFetch(1), `step ${i}`).toBe(1);
      // --- An instruction takes 2-7 drive cycles
      const took = x.vic20GetDriveCycles() - before;
      expect(took, `step ${i} at $${pc.toString(16)}`).toBeGreaterThanOrEqual(2);
      expect(took).toBeLessThanOrEqual(8);
      if (x.vic20GetCpuPc(1) !== pc) changed++;
    }
    expect(changed).toBeGreaterThan(100);
  });

  it("the in-core loop on the drive stops where stepping it one instruction at a time does", async () => {
    const a = await idleMachine();
    const b = await idleMachine();
    const xa = coreOf(a);
    const xb = coreOf(b);
    const target = idleDrivePc(xa);
    idleDrivePc(xb);
    xa.vic20SetDebugTarget(1);
    xb.vic20SetDebugTarget(1);
    driveFlags(xa)[target] = EXEC;
    for (let round = 0; round < 10; round++) {
      do xa.vic20ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
      while (xa.vic20GetCpuPc(1) !== target);
      do xb.vic20ExecuteInstruction();
      while (xb.vic20GetCpuPc(1) !== target);
      expect(xa.vic20GetDriveCycles(), `round ${round}`).toBe(xb.vic20GetDriveCycles());
    }
    expectSameBytes(machineImage(a), machineImage(b), "the images");
  });

  it("stops a drive run at the computer's breakpoint, on the computer's instruction boundary", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    x.vic20SetDebugTarget(1);
    for (let pc = KERNAL_KEY_WAIT.from; pc <= KERNAL_KEY_WAIT.to; pc++) computerFlags(x)[pc] = EXEC;
    let stop = -1;
    for (let i = 0; i < 20 && stop !== 0; i++) stop = runUntilStop(x);
    expect(stop).toBe(0);
    expect(x.vic20GetCpuAtFetch(0)).toBe(1);
    expect(x.vic20GetCpuPc(0)).toBeGreaterThanOrEqual(KERNAL_KEY_WAIT.from);
    expect(x.vic20GetCpuPc(0)).toBeLessThanOrEqual(KERNAL_KEY_WAIT.to);
  });

  it("stops at a read of a flagged drive address", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    // --- A zero-page byte the idle DOS polls; a debug run captures the accesses
    x.vic20SetCapture(1);
    driveFlags(x)[0x0072] = MEM_READ;
    let stop = -1;
    for (let i = 0; i < 20 && stop !== 1; i++) stop = runUntilStop(x, 0, MEM_READ);
    expect(stop).toBe(1);
    const log = new Uint32Array(x.memory.buffer, x.vic20GetAccessLogPtr(1), 64);
    const count = x.vic20GetAccessLogCount(1);
    expect([...log.subarray(0, count)].some((e) => (e & 0xffff) === 0x0072)).toBe(true);
  });

  it("names the positions a history can stop at: the computer at its boundary, the drive owing nothing", async () => {
    const m = await idleMachine();
    const x = coreOf(m);
    x.vic20ExecuteInstruction();
    expect(x.vic20GetPositionExact()).toBe(1);
    x.vic20SetDebugTarget(1);
    let inexact = 0;
    for (let i = 0; i < 50; i++) {
      x.vic20ExecuteInstruction();
      if (!x.vic20GetPositionExact()) inexact++;
    }
    expect(inexact).toBeGreaterThan(25);
  });
});
