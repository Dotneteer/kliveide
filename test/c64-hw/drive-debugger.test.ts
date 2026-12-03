import { describe, expect, it } from "vitest";

import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";
import { expectSameBytes } from "../expectBytes";

/*
 * Drive 8's debugger in the C64 core (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g, DRIVE_1541.md D-6g5), as the
 * two-CPU bare machine proved it (`test/m6502-hw/m6502-dual.test.ts`): the CPU exports by index (0 the C64's, 1 the
 * drive's), a breakpoint table per CPU, a debug target the in-core loop steps, and the other CPU's breakpoints stopping
 * the machine at that CPU's instruction boundary. A drive stop between the two drive cycles of one host cycle leaves
 * the second owed; it runs first when the machine goes on, so stopping never moves the drive against the host.
 */

const EXEC = 0x01;
const MEM_READ = 0x08;
const NO_EXTRA_STOP = 0x10000;
/** The KERNAL's key wait at READY (`C64WasmV2Machine`'s KERNAL_KEY_WAIT) */
const KERNAL_KEY_WAIT = 0xe5cd;

type Core = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory };

function coreOf(m: C64WasmV2Machine): Core {
  return m.runtime!.exports as unknown as Core;
}

function driveFlags(x: Core): Uint16Array {
  return new Uint16Array(x.memory.buffer, x.c64DriveBreakpointFlagsPtr(), 0x10000);
}

function c64Flags(x: Core): Uint16Array {
  return new Uint16Array(x.memory.buffer, x.c64BreakpointFlagsPtr(), 0x10000);
}

/** The idle DOS's most frequent instruction address, sampled by drive steps */
function idleDrivePc(x: Core): number {
  x.c64SetDebugTarget(1);
  const counts = new Map<number, number>();
  for (let i = 0; i < 3000; i++) {
    x.c64ExecuteInstruction();
    const pc = x.c64GetCpuPc(1);
    counts.set(pc, (counts.get(pc) ?? 0) + 1);
  }
  x.c64SetDebugTarget(0);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** A run of the in-core loop until a stop or the frame's end; the stopping CPU */
function runUntilStop(x: Core, mask = EXEC, accessMask = 0): number {
  x.c64ExecuteUntilStop(NO_EXTRA_STOP, mask, accessMask);
  return x.c64GetStopCpu();
}

describe("drive 8's debugger in the C64 core", () => {
  it("exports both CPUs by index", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    expect(x.c64GetCpuKind(0)).not.toBe(x.c64GetCpuKind(1));
    expect(x.c64GetCpuPc(1)).toBe(x.c64GetDrivePc());
    expect(x.c64GetCpuPc(0)).toBe(m.pc);
    x.c64SetCpuA(1, 0x5a);
    expect(x.c64GetCpuA(1)).toBe(0x5a);
    expect(x.c64GetCpuA(0)).toBe(m.a);
  });

  it("stops a C64 run at a drive breakpoint, on the drive's instruction boundary, and goes on from there", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    const target = idleDrivePc(x);
    driveFlags(x)[target] = EXEC;
    expect(runUntilStop(x)).toBe(1);
    expect(x.c64GetCpuPc(1)).toBe(target);
    expect(x.c64GetCpuAtFetch(1)).toBe(1);
    const cycles = x.c64GetDriveCycles();
    // --- On again: the drive leaves the breakpoint and reaches it in its next round
    expect(runUntilStop(x)).toBe(1);
    expect(x.c64GetCpuPc(1)).toBe(target);
    expect(x.c64GetDriveCycles()).toBeGreaterThan(cycles);
    // --- Without the drive's breakpoint the run goes to the frame's end
    driveFlags(x)[target] = 0;
    x.c64ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(x.c64GetFrameCompleted()).toBe(1);
  });

  it("stopping at drive breakpoints does not change what the machine does", async () => {
    const a = bootMachineToBasic(await createC64Machine());
    const b = bootMachineToBasic(await createC64Machine());
    const xa = coreOf(a);
    const xb = coreOf(b);
    const target = idleDrivePc(xa);
    idleDrivePc(xb);
    driveFlags(xa)[target] = EXEC;
    let stops = 0;
    for (let frame = 0; frame < 5; frame++) {
      do {
        if (runUntilStop(xa) === 1) stops++;
      } while (!xa.c64GetFrameCompleted());
      xb.c64ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
      expect(xb.c64GetFrameCompleted()).toBe(1);
    }
    expect(stops).toBeGreaterThan(20);
    driveFlags(xa)[target] = 0;
    expect([xa.c64GetDriveCycles(), xa.c64GetCpuPc(1)]).toEqual([xb.c64GetDriveCycles(), xb.c64GetCpuPc(1)]);
    expectSameBytes(a.saveMachineState().image, b.saveMachineState().image, "the images");
  });

  it("steps drive 8 as the debug target, one of its instructions at a time", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    x.c64SetDebugTarget(1);
    // --- The first step finishes the instruction the drive is in
    x.c64ExecuteInstruction();
    let changed = 0;
    for (let i = 0; i < 200; i++) {
      const before = x.c64GetDriveCycles();
      const pc = x.c64GetCpuPc(1);
      x.c64ExecuteInstruction();
      expect(x.c64GetCpuAtFetch(1), `step ${i}`).toBe(1);
      // --- An instruction takes 2-7 drive cycles
      const took = x.c64GetDriveCycles() - before;
      expect(took, `step ${i} at $${pc.toString(16)}`).toBeGreaterThanOrEqual(2);
      expect(took).toBeLessThanOrEqual(8);
      if (x.c64GetCpuPc(1) !== pc) changed++;
    }
    expect(changed).toBeGreaterThan(100);
  });

  it("the in-core loop on the drive stops where stepping it one instruction at a time does", async () => {
    const a = bootMachineToBasic(await createC64Machine());
    const b = bootMachineToBasic(await createC64Machine());
    const xa = coreOf(a);
    const xb = coreOf(b);
    const target = idleDrivePc(xa);
    idleDrivePc(xb);
    xa.c64SetDebugTarget(1);
    xb.c64SetDebugTarget(1);
    driveFlags(xa)[target] = EXEC;
    for (let round = 0; round < 10; round++) {
      do xa.c64ExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
      while (xa.c64GetCpuPc(1) !== target);
      do xb.c64ExecuteInstruction();
      while (xb.c64GetCpuPc(1) !== target);
      expect(xa.c64GetDriveCycles(), `round ${round}`).toBe(xb.c64GetDriveCycles());
    }
    expectSameBytes(a.saveMachineState().image, b.saveMachineState().image, "the images");
  });

  it("stops a drive run at the C64's breakpoint, on the C64's instruction boundary", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    x.c64SetDebugTarget(1);
    for (let pc = KERNAL_KEY_WAIT; pc <= KERNAL_KEY_WAIT + 7; pc++) c64Flags(x)[pc] = EXEC;
    let stop = -1;
    for (let i = 0; i < 20 && stop !== 0; i++) stop = runUntilStop(x);
    expect(stop).toBe(0);
    expect(x.c64GetCpuAtFetch(0)).toBe(1);
    expect(x.c64GetCpuPc(0)).toBeGreaterThanOrEqual(KERNAL_KEY_WAIT);
    expect(x.c64GetCpuPc(0)).toBeLessThanOrEqual(KERNAL_KEY_WAIT + 7);
  });

  it("stops at a read of a flagged drive address", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    // --- A zero-page byte the idle DOS polls; a debug run captures the accesses
    x.c64SetCapture(1);
    driveFlags(x)[0x0072] = MEM_READ;
    let stop = -1;
    for (let i = 0; i < 20 && stop !== 1; i++) stop = runUntilStop(x, 0, MEM_READ);
    expect(stop).toBe(1);
    const log = new Uint32Array(x.memory.buffer, x.c64GetAccessLogPtr(1), 64);
    const count = x.c64GetAccessLogCount(1);
    expect([...log.subarray(0, count)].some((e) => (e & 0xffff) === 0x0072)).toBe(true);
  });

  it("names the positions a history can stop at: the C64 at its boundary, the drive owing nothing", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const x = coreOf(m);
    x.c64ExecuteInstruction();
    expect(x.c64GetPositionExact()).toBe(1);
    x.c64SetDebugTarget(1);
    let inexact = 0;
    for (let i = 0; i < 50; i++) {
      x.c64ExecuteInstruction();
      if (!x.c64GetPositionExact()) inexact++;
    }
    expect(inexact).toBeGreaterThan(25);
  });
});
