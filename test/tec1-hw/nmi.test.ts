import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { createTec1Session, type Tec1TestSession } from "../harness/tec1";

/*
 * The keypad's NMI (`dev/plans/TEC1_PLAN.md` §3.3, D8; research pack §6, §8): the 74C923's DA, inverted, is /NMI.
 * A key that the encoder takes raises one NMI; the Z80 takes it at the next instruction boundary, in 11 T. MON-1's
 * handler (0066h) is `IN A,(0); AND 1Fh; LD I,A; RET`: it leaves the code in I, destroys A and does not restore
 * IFF1. MON-2's is `PUSH AF; IN A,(0); LD (08E0h),A; POP AF; RETN`.
 */

const CODE = 0x0900;

/** A session sitting in `JR $` at 0900h, with the given registers */
async function idle(options: Parameters<typeof createTec1Session>[0] = { model: "tec1", monitor: "mon1" }, pre: number[] = []) {
  const s = await createTec1Session(options);
  s.poke(CODE, [...pre, 0x18, 0xfe]);
  s.machine.sp = 0x0f00;
  s.machine.pc = CODE;
  for (let i = 0; i < pre.length; i++) s.step();
  return s;
}

const nmiCount = (s: Tec1TestSession) => s.core.GetNmiCount() >>> 0;

/** Steps until PC is 0066h (the NMI taken); returns the T-states of the step that took it */
function stepToNmi(s: Tec1TestSession, maxSteps = 100_000): number {
  for (let i = 0; i < maxSteps; i++) {
    const before = s.core.GetTacts() >>> 0;
    s.step();
    if (s.machine.pc === 0x0066) return (s.core.GetTacts() >>> 0) - before;
  }
  throw new Error("No NMI was taken");
}

describe("TEC-1 keypad NMI", () => {
  it("raises exactly one NMI per key, one debounce after it goes down; holding and releasing raise none", async () => {
    const s = await idle();
    const debounce = s.machine.keyDebounceTacts;
    // --- 10 ms (an assumption, plan Q6) at the TEC-1's 1 MHz
    expect(debounce).toBe(10_000);
    s.keyDown(Tec1KeyCode.N7);
    s.step(Math.floor((debounce - 100) / 12));
    expect(nmiCount(s)).toBe(0);
    s.runFrames(5);
    expect(nmiCount(s)).toBe(1);
    s.keyUp(Tec1KeyCode.N7).runFrames(5);
    expect(nmiCount(s)).toBe(1);
  });

  it("is taken at the next instruction boundary, in 11 T, with the interrupted address on the stack", async () => {
    const s = await idle();
    s.keyDown(Tec1KeyCode.Ad);
    expect(stepToNmi(s)).toBe(11);
    expect(s.machine.sp).toBe(0x0efe);
    expect(s.peek(0x0efe) | (s.peek(0x0eff) << 8)).toBe(CODE);
    expect(s.core.GetLastNmiPc()).toBe(CODE);
    expect(s.machine.iff1).toBe(false);
  });

  it("MON-1's handler leaves the code in I, destroys A, and comes back with IFF1 still clear (RET, not RETN)", async () => {
    // --- LD A,55h; EI; then JR $
    const s = await idle(undefined, [0x3e, 0x55, 0xfb]);
    s.step();
    expect(s.machine.iff1).toBe(true);
    s.keyDown(Tec1KeyCode.B).runFrames(3);
    expect(s.machine.pc).toBe(CODE + 3);
    expect(s.machine.i).toBe(0x0b);
    expect(s.machine.a).toBe(0x0b);
    expect(s.machine.iff1).toBe(false);
    expect(s.machine.iff2).toBe(true);
  });

  it("MON-2's handler stores port 0 at 08E0h, keeps A and restores IFF1 (RETN)", async () => {
    const s = await idle({ model: "tec1d", monitor: "mon1b2", monSelect: false }, [0x3e, 0x55, 0xfb]);
    s.step();
    s.keyDown(Tec1KeyCode.Go).runFrames(3);
    expect(s.machine.pc).toBe(CODE + 3);
    // --- The TEC-1D's JMON resistor pulls bit 6 low while the key is down; bit 5 high (no Shift); bit 7 open
    expect(s.peek(0x08e0)).toBe(0x80 | 0x20 | Tec1KeyCode.Go);
    expect(s.machine.a).toBe(0x55);
    expect(s.machine.iff1).toBe(true);
  });

  it("raises none for Shift, which is not on the encoder", async () => {
    const s = await idle({ model: "tec1b", monitor: "mon1b" });
    s.keyDown(Tec1KeyCode.Shift).runFrames(5);
    expect(nmiCount(s)).toBe(0);
    s.keyUp(Tec1KeyCode.Shift).runFrames(5);
    expect(nmiCount(s)).toBe(0);
  });

  it("logs the NMI as an event row in the I/O log: the interrupted address, 0066h and the key code", async () => {
    const s = await idle();
    s.machine.setIoLogRecording(true);
    s.keyDown(Tec1KeyCode.Plus).runFrames(3);
    const rows = decodeIoLog(s.ioLog()!);
    const nmi = rows.filter((r) => r.event === "nmi");
    expect(nmi).toHaveLength(1);
    expect(nmi[0]).toMatchObject({ pc: CODE, port: 0x0066, value: Tec1KeyCode.Plus, read: false });
    expect(nmi[0].frame).toBe(s.core.GetLastNmiFrame() >>> 0);
    expect(nmi[0].tact).toBe(s.core.GetLastNmiTact() >>> 0);
    // --- Then the handler's IN A,(0) (A, on the upper address byte, is whatever the program left)
    const after = rows[rows.indexOf(nmi[0]) + 1];
    expect(after).toMatchObject({ pc: 0x0066, read: true, value: 0xe0 | Tec1KeyCode.Plus });
    expect(after.port & 0xff).toBe(0x00);
    expect(after.event).toBeUndefined();
  });

  it("is kept and taken by a halted CPU: HALT waits for a key, as TEC-1 programs do (TE10 p67)", async () => {
    // --- HALT; then JR $ at 0901h
    const s = await idle();
    s.poke(CODE, [0x76, 0x18, 0xfe]);
    s.machine.pc = CODE;
    s.runFrames(3);
    expect(s.machine.pc).toBe(CODE);
    s.keyDown(Tec1KeyCode.N1).runFrames(3);
    expect(s.machine.pc).toBe(CODE + 1);
    expect(s.machine.i).toBe(0x01);
  });
});
