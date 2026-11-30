import { describe, expect, it } from "vitest";

import { compileCondition } from "@common/utils/breakpoint-condition/condition-checker";
import { emitCondition } from "@common/utils/breakpoint-condition/condition-bytecode";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * The 6502's debugger state on the bare machine (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2,
 * `CPU_6502_CORE.md` §2.3 and §4 test 6): the shadow call stack and the interrupt depth, the exports,
 * the shared in-core debug loop (stopping where an instruction-by-instruction run stops) and the shared
 * condition evaluator reading the 6502's registers.
 */

const NOP = 0xea;
const EXEC = 0x01; // --- an execution-breakpoint bit, as the host's mask names it
const MEM_WRITE = 0x10; // --- z80-debug-loop.c's Z80_DEBUG_FLAG_MEM_WRITE
const CONDITION = 0x4000; // --- Z80_DEBUG_FLAG_CONDITION
const NO_EXTRA_STOP = 0x10000;

function bare(): BareM6502 {
  const m = new BareM6502("nmos");
  m.ram[0xfffe] = 0x00;
  m.ram[0xffff] = 0x03; // --- IRQ/BRK handler at $0300
  m.ram.fill(NOP, 0x0300, 0x0340);
  return m;
}

/** The frames of the shadow stack, oldest first */
function frames(m: BareM6502) {
  const depth = m.x.m6502BareGetCallDepth();
  return Array.from({ length: depth }, (_, i) => {
    const word = m.x.m6502BareGetCallFrame(i) >>> 0;
    return { returnAddress: word & 0xffff, kind: (word >>> 16) & 0xff };
  });
}

describe("The shadow call stack", () => {
  it("JSR pushes a frame returning past the JSR; RTS pops it", () => {
    const m = bare();
    // --- $0200: JSR $0210; NOP    $0210: JSR $0220; RTS    $0220: RTS
    m.load(0x0200, [0x20, 0x10, 0x02, NOP]);
    m.load(0x0210, [0x20, 0x20, 0x02, 0x60]);
    m.load(0x0220, [0x60]);
    m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.I });
    m.step();
    expect(frames(m)).toEqual([{ returnAddress: 0x0203, kind: 1 }]);
    m.step();
    expect(frames(m).map((f) => f.returnAddress)).toEqual([0x0203, 0x0213]);
    expect(m.x.m6502BareGetStepOutAddress()).toBe(0x0213);
    m.step(); // --- RTS from $0220
    expect(frames(m).map((f) => f.returnAddress)).toEqual([0x0203]);
    m.step(); // --- RTS from $0213, to $0203
    expect(frames(m)).toEqual([]);
    expect(m.x.m6502BareGetStepOutAddress() >>> 0).toBe(0xffffffff);
  });

  it("an IRQ is a frame with an interrupt depth; RTI ends it", () => {
    const m = bare();
    m.ram[0x0300] = 0x40; // --- RTI
    m.load(0x0200, [NOP, NOP, NOP]);
    m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U });
    m.irq = true;
    m.run(2 + 7);
    m.irq = false;
    m.run(1);
    expect(frames(m)).toEqual([{ returnAddress: 0x0201, kind: 3 }]);
    expect(m.x.m6502BareGetInterruptDepth()).toBe(1);
    m.step(); // --- the RTI
    m.step();
    expect(frames(m)).toEqual([]);
    expect(m.x.m6502BareGetInterruptDepth()).toBe(0);
  });

  it("a dropped return (PLA, PLA) and TXS end frames", () => {
    const m = bare();
    // --- $0200: JSR $0210    $0210: PLA; PLA; NOP; JSR $0220    $0220: LDX #$FF; TXS; NOP
    m.load(0x0200, [0x20, 0x10, 0x02]);
    m.load(0x0210, [0x68, 0x68, NOP, 0x20, 0x20, 0x02]);
    m.load(0x0220, [0xa2, 0xff, 0x9a, NOP]);
    m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.I });
    m.step();
    m.step();
    m.step(); // --- the second PLA
    m.step();
    expect(frames(m)).toEqual([]);
    m.step(); // --- JSR $0220
    expect(frames(m).length).toBe(1);
    m.step(); // --- LDX
    m.step(); // --- TXS
    m.step();
    expect(frames(m)).toEqual([]);
  });
});

describe("The exports", () => {
  it("read and write the registers", () => {
    const m = bare();
    m.setState({ pc: 0x1234, a: 1, x: 2, y: 3, s: 0xfd, p: FLAG.U });
    expect(m.x.m6502BareGetCpuPc()).toBe(0x1234);
    m.x.m6502BareSetCpuA(0x55);
    m.x.m6502BareSetCpuP(0xff);
    m.x.m6502BareSetCpuPc(0x0300);
    expect(m.registers).toMatchObject({ a: 0x55, p: 0xef, pc: 0x0300 });
    expect(m.x.m6502BareGetCpuKind()).toBe(0);
    expect(m.x.m6502BareGetCpuAtFetch()).toBe(1);
  });
});

describe("The in-core debug loop", () => {
  // --- $0200: LDX #0; loop: INX; STX $10; CPX #$40; BNE loop; JMP $0200
  const LOOP = [0xa2, 0x00, 0xe8, 0x86, 0x10, 0xe0, 0x40, 0xd0, 0xf9, 0x4c, 0x00, 0x02];

  function loaded(): BareM6502 {
    const m = bare();
    m.load(0x0200, LOOP);
    m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.I });
    return m;
  }

  function flags(m: BareM6502): Uint16Array {
    return new Uint16Array(m.x.memory.buffer, m.x.m6502BareBreakpointFlagsPtr(), 0x10000);
  }

  it("stops at an execution breakpoint exactly where single steps reach it", () => {
    const fast = loaded();
    flags(fast)[0x0205] = EXEC;
    const slow = loaded();
    let steps = 0;
    for (let hits = 0; hits < 3; hits++) {
      const executed = fast.x.m6502BareExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
      do {
        slow.x.m6502BareExecuteInstruction();
        steps++;
      } while (slow.registers.pc !== 0x0205);
      expect(fast.registers).toEqual(slow.registers);
      expect(fast.cycles).toBe(slow.cycles);
      expect(executed).toBeGreaterThan(0);
      expect(fast.x.m6502BareGetDebugOpStart()).toBe(slow.opStart);
    }
    expect(steps).toBeGreaterThan(3);
  });

  it("stops after an instruction that writes a flagged address", () => {
    const m = loaded();
    m.x.m6502BareSetCapture(1);
    flags(m)[0x0010] = MEM_WRITE;
    m.x.m6502BareExecuteUntilStop(NO_EXTRA_STOP, EXEC, MEM_WRITE);
    expect(m.x.m6502BareGetDebugOpStart()).toBe(0x0203);
    const log = new Uint32Array(m.x.memory.buffer, m.x.m6502BareGetAccessLogPtr(), m.x.m6502BareGetAccessLogCount());
    expect(Array.from(log)).toEqual([0x0010 | (1 << 16) | 0x01000000]);
  });

  it("stops at an extra stop address (a step-over target)", () => {
    const m = loaded();
    m.x.m6502BareExecuteUntilStop(0x0207, EXEC, 0);
    expect(m.registers.pc).toBe(0x0207);
  });

  it("returns at the end of a frame", () => {
    const m = loaded();
    m.x.m6502BareExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(m.x.m6502BareGetFrameCompleted()).toBe(1);
  });

  it("runs past a breakpoint whose condition is false and stops when it is true", () => {
    const m = loaded();
    // --- The condition "X == $20" (a hand-assembled program: format, REG 65 (X), CONST $20, EQ, END)
    const program = [0x434e0001, 2, 65, 1, 0x20, 0, 23, 0];
    new Uint32Array(m.x.memory.buffer, m.x.condArenaPtr(), program.length).set(program);
    new Uint32Array(m.x.memory.buffer, m.x.condSlotTablePtr(), 2).set([0, program.length]);
    // --- The plan: one entry (address $0205, slot list from 0, one slot), slot list [0]
    const plan = new Uint32Array(m.x.memory.buffer, m.x.m6502BareCondPlanPtr(), 1 + 3 * 128 + 256);
    plan[0] = 1;
    plan.set([0x0205, 0, 1], 1);
    plan[1 + 3 * 128] = 0;
    flags(m)[0x0205] = CONDITION;
    m.x.m6502BareExecuteUntilStop(NO_EXTRA_STOP, EXEC | CONDITION, 0);
    expect(m.registers.pc).toBe(0x0205);
    expect(m.registers.x).toBe(0x20);
  });

  it("evaluates conditions the TypeScript checker compiled for a 6502", () => {
    const m = loaded();
    const evaluate = (text: string) => {
      const { compiled, errors } = compileCondition(text, { accessKind: "exec", cpu: "m6502" });
      expect(errors).toEqual([]);
      const program = Array.from(emitCondition(compiled!));
      new Uint32Array(m.x.memory.buffer, m.x.condArenaPtr(), program.length).set(program);
      new Uint32Array(m.x.memory.buffer, m.x.condSlotTablePtr(), 2).set([0, program.length]);
      return m.x.condEvaluate(0, 0, 0);
    };
    m.setState({ pc: 0x1234, a: 0x12, x: 0x34, y: 0x56, s: 0xf0, p: FLAG.U | FLAG.D | FLAG.C });
    expect(evaluate("a == $12 && x == $34 && y == $56 && s == $F0 && pc == $1234")).toBe(1);
    expect(evaluate("df && cf && !zf && !nf")).toBe(1);
    expect(evaluate("x == $35")).toBe(0);
  });
});
