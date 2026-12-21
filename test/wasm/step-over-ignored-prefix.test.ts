import { describe, expect, it } from "vitest";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { createSp48Session } from "../harness/sp48";
import { createSession } from "../harness/zxnext";

/*
 * Step Over on a block instruction behind ignored DD/FD prefixes runs the whole block. Its repeated
 * rounds restart at the ED, so without the prefixes in the length the step stopped after one round
 * (the Next) or after the prefix byte (the cores that step one CPU cycle, such as the 48K).
 */
const CODE = 0x8000;
const cores = [
  ["the ZX Spectrum 48K", async () => { const s = await createSp48Session(); s.bootToBasic(); return s.machine; }],
  ["the ZX Spectrum Next", async () => (await createSession()).machine]
] as const;

describe.each(cores)("Step Over on %s", (_, create) => {
  it.each([
    ["LDIR", [0xed, 0xb0]],
    ["DD LDIR", [0xdd, 0xed, 0xb0]],
    ["FD LDIR", [0xfd, 0xed, 0xb0]],
    ["DD FD LDIR", [0xdd, 0xfd, 0xed, 0xb0]]
  ])("runs the whole of %s", async (_name, code) => {
    const m = await create();
    [...code, 0x00].forEach((b, i) => m.doWriteMemory(CODE + i, b));
    m.iff1 = false;
    m.pc = CODE;
    m.hl = 0x9000;
    m.de = 0xa000;
    m.bc = 5;
    const ctx = m.executionContext;
    ctx.debugSupport = new DebugSupport();
    ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
    ctx.debugStepMode = DebugStepMode.StepOver;
    m.executeMachineFrame();
    expect([m.pc, m.bc, m.hl, m.de]).toEqual([CODE + code.length, 0, 0x9005, 0xa005]);
  });
});
