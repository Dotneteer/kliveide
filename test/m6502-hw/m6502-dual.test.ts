import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compileCondition } from "@common/utils/breakpoint-condition/condition-checker";
import { emitCondition } from "@common/utils/breakpoint-condition/condition-bytecode";

/*
 * Several CPUs in one machine (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §4, step 8), on the two-CPU
 * test machine (`test/harness/m6502/m6502-dual.c`): per-CPU address spaces, registers and breakpoint
 * tables, a selectable debug target, and a breakpoint on the other CPU stopping the whole machine at that
 * CPU's instruction boundary.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildM6502DualWasm } = require("../../dev/scripts/build-m6502-bare-wasm.cjs");

const EXEC = 0x01;
const MEM_WRITE = 0x10;
const CONDITION = 0x4000;
const NO_EXTRA_STOP = 0x10000;
const P_IRQ_OFF = 0x24;

let compiled: WebAssembly.Module | undefined;

function machine() {
  compiled ??= new WebAssembly.Module(readFileSync(buildM6502DualWasm().output));
  const x = new WebAssembly.Instance(compiled, {}).exports as any;
  x.m6502DualInit(1, 0); // --- CPU 0 a 6510 (the computer), CPU 1 an NMOS 6502 (the drive)
  const ram = (cpu: number) => new Uint8Array(x.memory.buffer, x.m6502DualMemory(cpu), 0x10000);
  const flags = (cpu: number) => new Uint16Array(x.memory.buffer, x.m6502DualFlagsPtr(cpu), 0x10000);
  return { x, ram, flags };
}

/*
 * CPU 0 at $0200: LDX #0; loop: INX; STX $10; JMP loop
 * CPU 1 at $0400: LDY #0; loop: INY; STY $20; JMP loop    (in its own space)
 */
function loaded() {
  const m = machine();
  m.ram(0).set([0xa2, 0x00, 0xe8, 0x86, 0x10, 0x4c, 0x02, 0x02], 0x0200);
  m.ram(1).set([0xa0, 0x00, 0xc8, 0x84, 0x20, 0x4c, 0x02, 0x04], 0x0400);
  m.x.m6502DualSetState(0, 0x0200, 0, 0, 0, 0xff, P_IRQ_OFF);
  m.x.m6502DualSetState(1, 0x0400, 0, 0, 0, 0xff, P_IRQ_OFF);
  return m;
}

describe("A machine with two 6502s", () => {
  it("runs both CPUs in their own address spaces, readable by index", () => {
    const m = loaded();
    m.x.m6502DualRun(200);
    expect(m.ram(0)[0x10]).toBeGreaterThan(0);
    expect(m.ram(1)[0x20]).toBeGreaterThan(0);
    expect(m.ram(0)[0x20]).toBe(0);
    expect(m.ram(1)[0x10]).toBe(0);
    expect(m.x.m6502DualGetCpuKind(0)).toBe(1);
    expect(m.x.m6502DualGetCpuKind(1)).toBe(0);
    expect(m.x.m6502DualGetCpuX(0)).toBe(m.ram(0)[0x10]);
    expect(m.x.m6502DualGetCpuY(1)).toBe(m.ram(1)[0x20]);
    expect(m.x.m6502DualGetCpuCycles(0)).toBe(m.x.m6502DualGetCpuCycles(1));
    m.x.m6502DualSetCpuA(1, 0x77);
    expect([m.x.m6502DualGetCpuA(0), m.x.m6502DualGetCpuA(1)]).toEqual([0, 0x77]);
  });

  it("stops at the target CPU's breakpoint, reporting the target", () => {
    const m = loaded();
    m.flags(0)[0x0203] = EXEC;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(m.x.m6502DualGetStopCpu()).toBe(0);
    expect(m.x.m6502DualGetCpuPc(0)).toBe(0x0203);
  });

  it("stops the whole machine at the other CPU's breakpoint, at that CPU's instruction boundary", () => {
    const m = loaded();
    // --- A breakpoint at the drive's STY; the debug target is the computer
    m.flags(1)[0x0403] = EXEC;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(m.x.m6502DualGetStopCpu()).toBe(1);
    expect(m.x.m6502DualGetCpuPc(1)).toBe(0x0403);
    expect(m.x.m6502DualGetCpuAtFetch(1)).toBe(1);
    // --- The same address in the computer's space is not a breakpoint
    expect(m.flags(0)[0x0403]).toBe(0);
  });

  it("follows the debug target: its PC, its breakpoints, its steps", () => {
    const m = loaded();
    m.x.m6502DualSetTarget(1);
    m.flags(1)[0x0405] = EXEC;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(m.x.m6502DualGetStopCpu()).toBe(1);
    expect(m.x.m6502DualGetCpuPc(1)).toBe(0x0405);
    expect(m.x.m6502DualGetDebugOpStart()).toBe(0x0403);
    // --- A single step of the target moves the drive by one instruction; both CPUs ran the same cycles
    m.x.m6502DualExecuteInstruction();
    expect(m.x.m6502DualGetCpuPc(1)).toBe(0x0402);
    expect(m.x.m6502DualGetCpuCycles(0)).toBe(m.x.m6502DualGetCpuCycles(1));
  });

  it("resumes cleanly after the other CPU stopped mid-instruction of the target", () => {
    const m = loaded();
    m.flags(1)[0x0403] = EXEC;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    m.flags(1)[0x0403] = 0;
    m.flags(0)[0x0203] = EXEC;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, 0);
    expect(m.x.m6502DualGetStopCpu()).toBe(0);
    expect(m.x.m6502DualGetCpuPc(0)).toBe(0x0203);
  });

  it("stops after the other CPU writes a flagged address of its own space", () => {
    const m = loaded();
    m.x.m6502DualSetCapture(1);
    m.flags(1)[0x0020] = MEM_WRITE;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC, MEM_WRITE);
    expect(m.x.m6502DualGetStopCpu()).toBe(1);
    expect(m.x.m6502DualGetCpuPc(1)).toBe(0x0405); // --- after the STY
  });

  it("decides the target's conditions on the target's registers", () => {
    const m = loaded();
    m.x.m6502DualSetTarget(1);
    // --- "y == 5" (the drive's Y), compiled for a 6502
    const { compiled: condition } = compileCondition("y == 5", { accessKind: "exec", cpu: "m6502" });
    const program = Array.from(emitCondition(condition!));
    new Uint32Array(m.x.memory.buffer, m.x.condArenaPtr(), program.length).set(program);
    new Uint32Array(m.x.memory.buffer, m.x.condSlotTablePtr(), 2).set([0, program.length]);
    const plan = new Uint32Array(m.x.memory.buffer, m.x.m6502DualCondPlanPtr(), 1 + 3 * 128 + 256);
    plan[0] = 1;
    plan.set([0x0403, 0, 1], 1);
    plan[1 + 3 * 128] = 0;
    m.flags(1)[0x0403] = CONDITION;
    m.x.m6502DualExecuteUntilStop(NO_EXTRA_STOP, EXEC | CONDITION, 0);
    expect(m.x.m6502DualGetStopCpu()).toBe(1);
    expect(m.x.m6502DualGetCpuPc(1)).toBe(0x0403);
    expect(m.x.m6502DualGetCpuY(1)).toBe(5);
  });
});
