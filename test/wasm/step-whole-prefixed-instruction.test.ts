import { afterEach, describe, expect, it } from "vitest";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { wasmDebugLoopOptions } from "@emu/machines/wasmDebugLoop";
import { createSp48Session } from "../harness/sp48";
import { createSp128Session } from "../harness/sp128";
import { createTimexSession } from "../harness/timex";
import { createSession } from "../harness/zxnext";

/*
 * One debugger step runs one whole instruction, prefixes included. The Spectrum cores run one CPU cycle
 * per `<prefix>ExecuteInstruction`, a prefix byte being a cycle of its own, so there the debug loop goes
 * on while a prefix is pending (`instructionOpen`). The Next, whose core finishes the instruction itself,
 * is the reference.
 */
const CODE = 0x8000;
const cores: [string, () => Promise<any>][] = [
  ["the 48K", async () => (await createSp48Session()).bootToBasic().machine],
  ["the Timex", async () => (await createTimexSession()).runFrames(100).machine],
  ["the 128K", async () => (await createSp128Session("sp128")).runFrames(100).machine],
  ["the +3E", async () => (await createSp128Session("nofdd")).runFrames(100).machine],
  ["the Next", async () => (await createSession()).machine]
];

/* `[bytes]` per instruction */
const PROGRAM = [
  [0xcb, 0xcd], // set 1,l: its second byte looks like a CALL
  [0xed, 0x44], // neg
  [0xdd, 0x21, 0x00, 0x90], // ld ix,$9000
  [0xdd, 0x77, 0x05], // ld (ix+5),a
  [0xdd, 0xcb, 0x05, 0xc6], // set 0,(ix+5)
  [0xfd, 0xe5], // push iy
  [0xdd, 0xed, 0x44], // neg, behind an ignored prefix
  [0x00]
];
const starts = PROGRAM.map((_, i) => CODE + PROGRAM.slice(0, i).flat().length);

function prepare(m: any): DebugSupport {
  PROGRAM.flat().forEach((b, i) => m.doWriteMemory(CODE + i, b));
  // --- The host's `iff1` is a mirror, so interrupts go off in the core
  const wasm = m.wasmV2Runtime.exports;
  Object.keys(wasm).find((k) => k.endsWith("SetCpuIff1") && (wasm[k](0), true));
  m.pc = CODE;
  m.sp = 0xa000;
  const ctx = m.executionContext;
  ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
  return (ctx.debugSupport = new DebugSupport());
}

/* One press: runs on over frame ends, as the machine controller does */
function press(m: any, mode: DebugStepMode): number {
  m.executionContext.debugStepMode = mode;
  for (let frame = 0; frame < 5; frame++) {
    if (m.executeMachineFrame() === FrameTerminationMode.DebugEvent) return m.pc;
  }
  return -1;
}

describe.each(cores)("A debugger step on %s", (name, create) => {
  afterEach(() => {
    wasmDebugLoopOptions.inCore = true;
  });

  it.each([
    ["Step Into", DebugStepMode.StepInto],
    ["Step Over", DebugStepMode.StepOver]
  ])("%s runs one whole instruction per press", async (_, mode) => {
    const m = await create();
    prepare(m);
    expect(starts.slice(1).map(() => press(m, mode))).toEqual(starts.slice(1));
  });

  it.each([true, false])("a breakpoint inside an instruction does not stop (in core: %s)", async (inCore) => {
    wasmDebugLoopOptions.inCore = inCore;
    const m = await create();
    const debug = prepare(m);
    // --- One byte into every prefixed instruction, and one at the start of the last instruction
    for (const s of starts.slice(0, -1)) debug.addBreakpoint({ address: s + 1, exec: true } as any);
    debug.addBreakpoint({ address: starts.at(-1)!, exec: true } as any);
    expect(press(m, DebugStepMode.StopAtBreakpoint)).toBe(starts.at(-1));
  });

  // --- The Next reports the instruction by its own field (`opStartAddress`)
  it.skipIf(name === "the Next").each([true, false])(
    "a memory breakpoint is reported at the instruction's first byte (in core: %s)",
    async (inCore) => {
      wasmDebugLoopOptions.inCore = inCore;
      const m = await create();
      const debug = prepare(m);
      debug.addBreakpoint({ address: 0x9005, memoryWrite: true } as any);
      expect(press(m, DebugStepMode.StopAtBreakpoint)).toBe(starts[4]);
      expect(debug.lastDecisionPc).toBe(starts[3]);
    }
  );

  it("a step from a frame that ended inside an instruction stops after it", async () => {
    const m = await create();
    const debug = prepare(m);
    // --- 12 x `set 1,l` (CB CD, the second byte looks like a CALL), then `jr` back: 108 T-states, so
    // --- the frame ends elsewhere in the loop each time
    [...Array(12).fill([0xcb, 0xcd]).flat(), 0x18, 0xe6].forEach((b, i) => m.doWriteMemory(CODE + i, b));
    const ctx = m.executionContext;
    let cutInTwo = 0;
    for (let frame = 0; frame < 24; frame++) {
      ctx.debugSupport = undefined;
      ctx.debugStepMode = DebugStepMode.NoDebug;
      ctx.frameTerminationMode = FrameTerminationMode.Normal;
      m.executeMachineFrame();
      if ((m.pc - CODE) % 2) cutInTwo++;
      const from = m.pc;
      ctx.debugSupport = debug;
      ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
      const next = from === CODE + 24 ? CODE : from + (from % 2 ? 1 : 2);
      expect(press(m, DebugStepMode.StepOver)).toBe(next);
    }
    // --- The Next's core never leaves an instruction open
    if (name !== "the Next") expect(cutInTwo).toBeGreaterThan(0);
  });
});
