import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * What debugging costs on the 6502 core, against a plain run - the D14 budgets of
 * `dev/ai/wasm-core-debug.md`, on the bare machine (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7
 * step 9). `npm run test:perf`; not in the regular tiers, because a timing ratio on a shared runner is
 * noise. Each bound is the budget plus the ~3% of noise the Z80 cores' guard allows
 * (`test/wasm/debug-loop-budgets.perf.test.ts`); history's is the Z80 guard's own comparison (a debug
 * run with history off and on, `test/wasm/history/history-cores.perf.test.ts`).
 *
 * Measured on 2026-11-28: breakpoints none hit 1.11x, a memory breakpoint 1.21x, a never-true condition
 * at a hot address 1.16x, history in a debug run 1.13x.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildM6502BareWasm } = require("../../dev/scripts/build-m6502-bare-wasm.cjs");

const MAIN = [0xa2, 0x00, 0xbd, 0x00, 0x10, 0x69, 0x03, 0x9d, 0x00, 0x11, 0x20, 0x00, 0x03, 0xe8, 0xd0, 0xf2, 0xe6, 0x40, 0x4c, 0x00, 0x02];
const SUB = [0xb1, 0x20, 0x45, 0x41, 0x85, 0x41, 0xc8, 0x60];
const NEVER = 0x7000;
const FRAMES = 300;

type Mode = "run" | "debug" | "access" | "cond" | "debugHistory";

function machine(module: WebAssembly.Module, mode: Mode) {
  const x = new WebAssembly.Instance(module, {}).exports as any;
  x.m6502BareInit(0);
  const ram = new Uint8Array(x.memory.buffer, x.m6502BareMemory(), 0x10000);
  ram.set(MAIN, 0x0200);
  ram.set(SUB, 0x0300);
  ram[0x21] = 0x10;
  x.m6502BareSetState(0x0200, 0, 0, 0, 0xff, 0x24);
  const flags = new Uint16Array(x.memory.buffer, x.m6502BareBreakpointFlagsPtr(), 0x10000);
  if (mode === "debug" || mode === "debugHistory") flags[NEVER] = 0x01;
  if (mode === "access") {
    x.m6502BareSetCapture(1);
    flags[NEVER] = 0x18;
  }
  if (mode === "cond") {
    // --- "X == $1FF" (never true) at the loop's hot address $0205
    const program = [0x434e0001, 2, 65, 1, 0x1ff, 0, 23, 0];
    new Uint32Array(x.memory.buffer, x.condArenaPtr(), program.length).set(program);
    new Uint32Array(x.memory.buffer, x.condSlotTablePtr(), 2).set([0, program.length]);
    const plan = new Uint32Array(x.memory.buffer, x.m6502BareCondPlanPtr(), 1 + 3 * 128 + 256);
    plan[0] = 1;
    plan.set([0x0205, 0, 1], 1);
    plan[1 + 3 * 128] = 0;
    flags[0x0205] = 0x4000;
  }
  if (mode === "debugHistory") x.m6502HistorySetEnabled(1);
  return x;
}

function timeOf(module: WebAssembly.Module, mode: Mode): number {
  const x = machine(module, mode);
  const mask = mode === "cond" ? 0x4001 : 0x01;
  const accessMask = mode === "access" ? 0x18 : 0;
  const frame =
    mode === "run"
      ? () => x.m6502BareRun(20_000)
      : () => {
          do {
            x.m6502BareExecuteUntilStop(0x10000, mask, accessMask);
          } while (!x.m6502BareGetFrameCompleted());
        };
  for (let i = 0; i < 30; i++) frame();
  const start = performance.now();
  for (let i = 0; i < FRAMES; i++) frame();
  return performance.now() - start;
}

/** The median of five timings, so one slow run does not decide */
function median(module: WebAssembly.Module, mode: Mode): number {
  const times = Array.from({ length: 5 }, () => timeOf(module, mode)).sort((a, b) => a - b);
  return times[2];
}

describe("Debugging budgets on the 6502 (D14)", () => {
  const module = new WebAssembly.Module(readFileSync(buildM6502BareWasm().output));
  const run = median(module, "run");
  const debug = median(module, "debug");

  it("a debug session with breakpoints none hit: within 1.15x (+3%)", () => {
    expect(debug / run).toBeLessThan(1.18);
  });

  it("a memory breakpoint none hit: within 1.3x (+3%)", () => {
    expect(median(module, "access") / run).toBeLessThan(1.33);
  });

  it("a never-true condition at a hot address: within 1.3x (+3%)", () => {
    expect(median(module, "cond") / run).toBeLessThan(1.33);
  });

  it("history recording in a debug session: within 1.25x", () => {
    expect(median(module, "debugHistory") / debug).toBeLessThan(1.25);
  });
});
