import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compileCondition } from "@common/utils/breakpoint-condition/condition-checker";
import { emitCondition } from "@common/utils/breakpoint-condition/condition-bytecode";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * The in-core debug loop decides exactly as an instruction-by-instruction loop does, on the 6502 cores
 * (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7 step 9; the Z80 cores' `debug-loop-equivalence.test.ts`,
 * trap T6). The same session - continues, step-overs and step-outs, with an execution breakpoint, a
 * conditional one (decided in the core while false), a memory-read and a memory-write breakpoint - runs
 * twice: in the core (`ExecuteUntilStop`), and one instruction at a time with the stop decided here, by the
 * same rules. Every stop must be the same: PC, registers and cycles. The two-CPU machine does the same with
 * breakpoints on both CPUs and the debug target switched mid-session.
 */

const EXEC = 0x01;
const MEM_READ = 0x08;
const MEM_WRITE = 0x10;
const CONDITION = 0x4000;
const NONE = 0x10000;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildM6502DualWasm } = require("../../dev/scripts/build-m6502-bare-wasm.cjs");

/*
 * $0200: LDX #10; loop: JSR sub; DEX; BNE loop; INC $40; LDA $41; JMP $0200
 * $0230 (sub): LDA $42; CLC; ADC #1; STA $42; RTS
 */
const MAIN = [0xa2, 0x0a, 0x20, 0x30, 0x02, 0xca, 0xd0, 0xfa, 0xe6, 0x40, 0xa5, 0x41, 0x4c, 0x00, 0x02];
const SUB = [0xa5, 0x42, 0x18, 0x69, 0x01, 0x85, 0x42, 0x60];

type Action = "continue" | "stepOver" | "stepOut" | "step";
const SESSION: Action[] = [
  "continue", "continue", "stepOver", "step", "step", "stepOut", "continue", "stepOver", "stepOver",
  "continue", "continue", "step", "stepOut", "continue", "continue", "stepOver", "continue", "continue"
];

/** One machine of the comparison: its exports with a prefix, its RAM and its breakpoint flags */
type Rig = {
  x: any;
  p: string;
  flags: () => Uint16Array;
  regs: () => number[];
  atFetch: () => boolean;
  pc: () => number;
};

function loadCondition(rig: Rig, text: string, address: number): void {
  const { compiled } = compileCondition(text, { accessKind: "exec", cpu: "m6502" });
  const program = Array.from(emitCondition(compiled!));
  const { x, p } = rig;
  new Uint32Array(x.memory.buffer, x.condArenaPtr(), program.length).set(program);
  new Uint32Array(x.memory.buffer, x.condSlotTablePtr(), 2).set([0, program.length]);
  const plan = new Uint32Array(x.memory.buffer, x[`${p}CondPlanPtr`](), 1 + 3 * 128 + 256);
  plan[0] = 1;
  plan.set([address, 0, 1], 1);
  plan[1 + 3 * 128] = 0;
}

/** Whether the reference loop stops at the current instruction boundary (the in-core loop's rules) */
function stopsHere(rig: Rig, accessMask: number, extraStop: number, accessLog?: () => number[]): boolean {
  const { x } = rig;
  const pc = rig.pc();
  const flags = rig.flags()[pc] & (EXEC | CONDITION);
  if ((flags & ~CONDITION) !== 0 || pc === extraStop) return true;
  if ((flags & CONDITION) !== 0 && x.condEvaluate(0, 0, 0) !== 0) return true;
  if (accessMask && accessLog) {
    for (const entry of accessLog()) {
      const bit = entry & 0x01000000 ? MEM_WRITE : MEM_READ;
      if (rig.flags()[entry & 0xffff] & bit & accessMask) return true;
    }
  }
  return false;
}

function targetOf(rig: Rig, action: Action): number {
  const { x, p } = rig;
  if (action === "stepOut") {
    const address = x[`${p}GetStepOutAddress`](...(p === "m6502Dual" ? [x.m6502DualGetTarget()] : [])) >>> 0;
    return address === 0xffffffff ? NONE : address;
  }
  if (action === "stepOver") {
    const pc = rig.pc();
    const opcode = rig.x[`${p}Memory`](...(p === "m6502Dual" ? [x.m6502DualGetTarget()] : []));
    const byte = new Uint8Array(x.memory.buffer, opcode, 0x10000)[pc];
    return byte === 0x20 ? (pc + 3) & 0xffff : NONE;
  }
  return NONE;
}

/** Runs the session in the core; returns the registers at each stop */
function inCore(rig: Rig, accessMask: number, accessLog?: () => number[]): number[][] {
  const stops: number[][] = [];
  for (const action of SESSION) {
    if (action === "step" || (action === "stepOver" && targetOf(rig, action) === NONE)) {
      rig.x[`${rig.p}ExecuteInstruction`]();
    } else {
      const extra = targetOf(rig, action);
      do {
        rig.x[`${rig.p}ExecuteUntilStop`](extra, EXEC | CONDITION, accessMask);
      } while (!stopsHere(rig, accessMask, extra, accessLog));
    }
    stops.push(rig.regs());
  }
  return stops;
}

/** Runs the session one instruction at a time, deciding each stop here */
function byInstruction(rig: Rig, accessMask: number, accessLog?: () => number[]): number[][] {
  const stops: number[][] = [];
  for (const action of SESSION) {
    if (action === "step" || (action === "stepOver" && targetOf(rig, action) === NONE)) {
      rig.x[`${rig.p}ExecuteInstruction`]();
    } else {
      const extra = targetOf(rig, action);
      do {
        rig.x[`${rig.p}ExecuteInstruction`]();
      } while (!stopsHere(rig, accessMask, extra, accessLog));
    }
    stops.push(rig.regs());
  }
  return stops;
}

function bareRig(): Rig {
  const m = new BareM6502("nmos");
  m.load(0x0200, MAIN);
  m.load(0x0230, SUB);
  m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.I });
  m.x.m6502BareSetCapture(1);
  const flags = new Uint16Array(m.x.memory.buffer, m.x.m6502BareBreakpointFlagsPtr(), 0x10000);
  flags[0x0208] = EXEC; // --- INC $40
  flags[0x0233] = CONDITION; // --- ADC #1, while "a == 5"
  flags[0x0041] = MEM_READ;
  flags[0x0042] = MEM_WRITE;
  const rig: Rig = {
    x: m.x,
    p: "m6502Bare",
    flags: () => flags,
    regs: () => [m.registers.pc, m.registers.a, m.registers.x, m.registers.y, m.registers.s, m.registers.p, m.cycles],
    atFetch: () => m.atFetch,
    pc: () => m.registers.pc
  };
  loadCondition(rig, "a == 5", 0x0233);
  return rig;
}

function bareLog(rig: Rig): () => number[] {
  return () => Array.from(new Uint32Array(rig.x.memory.buffer, rig.x.m6502BareGetAccessLogPtr(), rig.x.m6502BareGetAccessLogCount()));
}

describe("In-core stops equal instruction-by-instruction stops on the 6502", () => {
  it("the bare machine: execution, conditional, read and write breakpoints, steps over and out", () => {
    const fast = bareRig();
    const slow = bareRig();
    const access = MEM_READ | MEM_WRITE;
    const expected = byInstruction(slow, access, bareLog(slow));
    expect(inCore(fast, access, bareLog(fast))).toEqual(expected);
    // --- The session went somewhere: several distinct stops
    expect(new Set(expected.map((r) => r[0])).size).toBeGreaterThan(3);
  });

  it("the two-CPU machine: breakpoints on both CPUs, the target switched mid-session", () => {
    let compiled: WebAssembly.Module | undefined;
    const dualRig = (): Rig & { ram: (cpu: number) => Uint8Array; flagsOf: (cpu: number) => Uint16Array } => {
      compiled ??= new WebAssembly.Module(readFileSync(buildM6502DualWasm().output));
      const x = new WebAssembly.Instance(compiled, {}).exports as any;
      x.m6502DualInit(1, 0);
      const ram = (cpu: number) => new Uint8Array(x.memory.buffer, x.m6502DualMemory(cpu), 0x10000);
      const flagsOf = (cpu: number) => new Uint16Array(x.memory.buffer, x.m6502DualFlagsPtr(cpu), 0x10000);
      for (const cpu of [0, 1]) {
        ram(cpu).set(MAIN, 0x0200);
        ram(cpu).set(SUB, 0x0230);
      }
      // --- The second CPU starts at the DEX with X = 3, so the two run the loop out of step
      x.m6502DualSetState(0, 0x0200, 0, 0, 0, 0xff, FLAG.U | FLAG.I);
      x.m6502DualSetState(1, 0x0205, 0, 3, 0, 0xff, FLAG.U | FLAG.I);
      flagsOf(0)[0x0208] = EXEC;
      flagsOf(1)[0x0235] = EXEC; // --- STA $42 on the second CPU
      const target = () => x.m6502DualGetTarget();
      return {
        x,
        p: "m6502Dual",
        ram,
        flagsOf,
        flags: () => flagsOf(target()),
        regs: () => [0, 1].flatMap((cpu) => [x.m6502DualGetCpuPc(cpu), x.m6502DualGetCpuA(cpu), x.m6502DualGetCpuS(cpu), x.m6502DualGetCpuCycles(cpu)]),
        atFetch: () => x.m6502DualGetCpuAtFetch(target()) !== 0,
        pc: () => x.m6502DualGetCpuPc(target())
      };
    };

    /** Whether the CPU that is not the target is at an instruction boundary on one of its breakpoints */
    const otherAtBreakpoint = (rig: ReturnType<typeof dualRig>): boolean => {
      const other = rig.x.m6502DualGetTarget() ^ 1;
      return rig.x.m6502DualGetCpuAtFetch(other) !== 0 && (rig.flagsOf(other)[rig.x.m6502DualGetCpuPc(other)] & EXEC) !== 0;
    };

    /** In the core run: which CPU stopped each continue, and which was the target */
    const stoppedBy: [stopCpu: number, target: number][] = [];

    const run = (rig: ReturnType<typeof dualRig>, inCoreMode: boolean): number[][] => {
      const { x } = rig;
      const stops: number[][] = [];
      SESSION.forEach((action, i) => {
        // --- Halfway through, the second CPU becomes the debug target
        if (i === 9) x.m6502DualSetTarget(1);
        const target = x.m6502DualGetTarget();
        if (action === "step" || (action === "stepOver" && targetOf(rig, action) === NONE)) {
          x.m6502DualExecuteInstruction();
        } else {
          const extra = targetOf(rig, action);
          if (inCoreMode) {
            // --- The core returns at a stop, or at a frame end that is none: then it runs on
            do {
              x.m6502DualExecuteUntilStop(extra, EXEC, 0);
            } while (x.m6502DualGetStopCpu() === target && !stopsHere(rig, 0, extra));
            stoppedBy.push([x.m6502DualGetStopCpu(), target]);
          } else {
            // --- A cycle at a time: the other CPU's breakpoint wins at its boundary, the target's are
            // --- decided at the target's
            for (;;) {
              x.m6502DualRun(1);
              if (otherAtBreakpoint(rig)) break;
              if (x.m6502DualGetCpuAtFetch(target) && stopsHere(rig, 0, extra)) break;
            }
          }
        }
        stops.push(rig.regs());
      });
      return stops;
    };

    const expected = run(dualRig(), false);
    expect(run(dualRig(), true)).toEqual(expected);
    expect(new Set(expected.map((r) => `${r[0]}:${r[4]}`)).size).toBeGreaterThan(3);
    // --- The session had both kinds of stop - the target's own breakpoint and the other CPU's - and
    // --- the other CPU's under both targets
    const kinds = new Set(stoppedBy.map(([stopCpu, target]) => `${stopCpu === target ? "own" : "other"}/${target}`));
    expect([...kinds].some((kind) => kind.startsWith("own/"))).toBe(true);
    expect(kinds.has("other/0") && kinds.has("other/1")).toBe(true);
  });
});
