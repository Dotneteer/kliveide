import { describe, expect, it } from "vitest";

import { createScSession, type ScTestSession } from "../harness/southernCross";

/**
 * The debugger on the Southern Cross (`dev/plans/SOUTHERN_CROSS_PLAN.md` milestone a), driven as the IDE
 * drives it: a breakpoint in the monitor, step into/over/out in RAM.
 */

/*
 *   2800h  LD SP,3800h
 *   2803h  CALL 2810h
 *   2806h  LD A,1          (after)
 *   2808h  JR 2808h        (done)
 *   2810h  LD IX,1234h     (routine: a prefixed instruction)
 *   2814h  CALL 2820h
 *   2817h  OUT (84h),A
 *   2819h  RET
 *   2820h  NOP             (leaf)
 *   2821h  RET
 */
const CODE: [number, number[]][] = [
  [0x2800, [0x31, 0x00, 0x38, 0xcd, 0x10, 0x28, 0x3e, 0x01, 0x18, 0xfe]],
  [0x2810, [0xdd, 0x21, 0x34, 0x12, 0xcd, 0x20, 0x28, 0xd3, 0x84, 0xc9]],
  [0x2820, [0x00, 0xc9]]
];

async function withProgram(): Promise<ScTestSession> {
  const s = await createScSession();
  for (const [address, bytes] of CODE) s.poke(address, bytes);
  s.attachDebugSupport();
  s.machine.pc = 0x2800;
  return s;
}

describe("Southern Cross debugger", () => {
  it("stops at a breakpoint in the monitor: SCAND, system call 5, every pass of the idle loop", async () => {
    const s = await createScSession();
    s.runFrames(30);
    const scand = s.systemCall(5);
    expect(scand).toBeGreaterThan(0x0100);
    expect(scand).toBeLessThan(0x2000);
    s.breakpoint(scand);
    expect(s.debug("continue")).toBe(scand);
    expect(s.debug("continue")).toBe(scand);
  });

  it("steps into, over and out", async () => {
    const s = await withProgram();
    expect(s.debug("stepInto")).toBe(0x2803);
    expect(s.debug("stepInto")).toBe(0x2810);
    // --- A prefixed instruction is one step
    expect(s.debug("stepInto")).toBe(0x2814);
    expect(s.machine.ix).toBe(0x1234);
    // --- Over the CALL to leaf
    expect(s.debug("stepOver")).toBe(0x2817);
    // --- Out of routine, to after the CALL
    expect(s.debug("stepOut")).toBe(0x2806);
  });

  it("stops at a breakpoint in RAM with the registers there, and records the port write", async () => {
    const s = await withProgram();
    s.breakpoint(0x2820);
    expect(s.debug("continue")).toBe(0x2820);
    expect(s.machine.ix).toBe(0x1234);
    expect(s.machine.sp).toBe(0x3800 - 4);
    s.breakpoint(0x2819);
    expect(s.debug("continue")).toBe(0x2819);
    s.machine.getCpuState();
    // --- OUT (n),A puts A on the upper address byte, so only the low byte names the port
    expect(s.machine.lastIoWritePort! & 0xff).toBe(0x84);
    expect(s.segmentLatch).toBe(s.machine.lastIoWriteValue);
  });

  it("a port breakpoint on 84h with no mask takes the board's C7h and stops at a mirror", async () => {
    const s = await createScSession();
    s.runFrames(30);
    const ds = s.attachDebugSupport();
    // --- LD A,12h; OUT (BCh),A; NOP; JR $: BCh is 84h's mirror, with 12h on the upper address byte
    s.poke(0x2000, [0x3e, 0x12, 0xd3, 0xbc, 0x00, 0x18, 0xfe]);
    s.machine.pc = 0x2000;
    ds.addBreakpoint({ address: 0x84, ioWrite: true });
    expect(ds.breakpoints.find((b) => b.ioWrite)).toMatchObject({ address: 0x84, ioMask: 0xc7 });
    const pc = s.debug("continue");
    expect(pc).toBeGreaterThanOrEqual(0x2002);
    expect(pc).toBeLessThanOrEqual(0x2005);
    s.machine.getCpuState();
    expect(s.machine.lastIoWritePort).toBe(0x12bc);
  });
});
