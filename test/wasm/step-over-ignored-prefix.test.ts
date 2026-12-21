import { describe, expect, it } from "vitest";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { createEpSession } from "../harness/enterprise";
import { createSamSession } from "../harness/samcoupe";
import { createSp48Session } from "../harness/sp48";
import { createTvcSession } from "../harness/tvc";
import { createSession } from "../harness/zxnext";

/*
 * Step Over on a call-like instruction behind ignored DD/FD prefixes runs all of it. Without the
 * prefixes in the length the step went into the call or stopped after one round of a block instruction
 * (the Next), or stopped after the prefix byte (the cores that step one CPU cycle, such as the 48K).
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

  it.each([
    ["CALL", [0xcd, 0x00, 0x90]],
    ["DD CALL", [0xdd, 0xcd, 0x00, 0x90]],
    ["FD CALL NZ", [0xfd, 0xc4, 0x00, 0x90]],
    ["DD FD CALL", [0xdd, 0xfd, 0xcd, 0x00, 0x90]]
  ])("returns from %s", async (_name, code) => {
    const m = await create();
    [...code, 0x00].forEach((b, i) => m.doWriteMemory(CODE + i, b));
    [0x04, 0x04, 0xc9].forEach((b, i) => m.doWriteMemory(0x9000 + i, b)); // --- inc b; inc b; ret
    m.iff1 = false;
    m.pc = CODE;
    m.sp = 0xa000;
    m.af = 0x0000;
    m.bc = 0;
    const ctx = m.executionContext;
    ctx.debugSupport = new DebugSupport();
    ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
    ctx.debugStepMode = DebugStepMode.StepOver;
    m.executeMachineFrame();
    expect([m.pc, m.sp, m.bc]).toEqual([CODE + code.length, 0xa000, 0x0200]);
  });
});

/* The calls whose code byte follows them, which the handler returns past */
describe("the length of a machine's own RST call", () => {
  it.each([
    ["the Enterprise's EXOS call", 0xf7, async () => (await createEpSession()).machine],
    ["the SAM Coupé's hook call", 0xcf, async () => (await createSamSession()).machine],
    ["the TVC's system call", 0xf7, async () => (await createTvcSession()).machine]
  ] as const)("%s counts its code byte and its prefixes", async (_, rst, create) => {
    const m = await create();
    const at = (...bytes: number[]) => {
      m.doReadMemory = (address: number) => bytes[address - CODE] ?? 0;
      m.pc = CODE;
      return m.getCallInstructionLength();
    };
    expect(at(rst, 1)).toBe(2);
    expect(at(0xdd, rst, 1)).toBe(3);
    expect(at(0xdd, 0xfd, rst, 1)).toBe(4);
    expect(at(0xdd, 0xff)).toBe(2);
  });
});
