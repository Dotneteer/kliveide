import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

import { createC64Machine } from "../harness/c64/machine";

/*
 * Run and Debug on the C64 (COMMODORE_PLAN.md Phase 7b): the host's injection flow, played as the machine
 * controller plays it (`MachineController.executeInjectionFlow`): to READY, inject, type `RUN` or `SYS`, keep the
 * PC. A program with a BASIC stub starts through `RUN`, one without through `SYS`; Debug stops at a breakpoint
 * in the program; an `RTS` returns to READY.
 */

const KERNAL_KEY_WAIT = 0xe5cd;

async function build(source: string): Promise<CodeToInject> {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  expect(output.errors.map((e) => e.message)).toEqual([]);
  return {
    model: "c64",
    entryAddress: output.entryAddress,
    segments: output.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: {}
  };
}

function runFrame(m: C64WasmV2Machine, mode: FrameTerminationMode, step: DebugStepMode, point?: number): FrameTerminationMode {
  const ctx = m.executionContext;
  ctx.frameTerminationMode = mode;
  ctx.debugStepMode = step;
  ctx.terminationPoint = point;
  return m.executeMachineFrame();
}

/** Plays the host's flow; returns the machine ready to start (the controller's `start` or `startDebug` follows) */
async function playFlow(m: C64WasmV2Machine, code: CodeToInject): Promise<void> {
  const flow = await m.getCodeInjectionFlow("c64");
  for (const step of flow) {
    switch (step.type) {
      case "ReachExecPoint":
        for (let i = 0; runFrame(m, FrameTerminationMode.UntilExecutionPoint, DebugStepMode.NoDebug, step.execPoint) !== FrameTerminationMode.UntilExecutionPoint; i++) {
          if (i > 400) throw new Error("READY not reached");
        }
        break;
      case "Inject":
        m.injectCodeToRun(code);
        break;
      case "TypeText":
        m.typeText(typeof step.text === "function" ? step.text(code) : step.text);
        break;
      case "KeepPc":
        break;
      default:
        throw new Error(`unexpected step ${step.type}`);
    }
  }
}

/** Runs plain frames until the KERNAL waits for a key again with nothing left to type */
function runToReady(m: C64WasmV2Machine, maxFrames = 200): void {
  for (let i = 0; i < maxFrames; i++) {
    runFrame(m, FrameTerminationMode.Normal, DebugStepMode.NoDebug);
    if (m.getKeyQueueLength() === 0 && m.pc >= KERNAL_KEY_WAIT && m.pc <= KERNAL_KEY_WAIT + 7 && m.doReadMemory(0xc6) === 0) return;
  }
  throw new Error(`not back at READY (PC $${m.pc.toString(16)})`);
}

describe("C64 Run and Debug", () => {
  it("starts a program with a BASIC stub through RUN; it returns to READY", async () => {
    const m = await createC64Machine();
    const code = await build(`
      .org $0801
      .basicstart
      inc $c000
      lda #2
      sta $d020
      rts
    `);
    await playFlow(m, code);
    // --- The pointers a LOAD leaves: the start of variables after the code
    expect(m.doReadMemory(0x2d) | (m.doReadMemory(0x2e) << 8)).toBe(0x0801 + 12 + 9);
    runToReady(m);
    expect(m.doReadMemory(0xc000)).toBe(1);
    expect(m.doReadMemory(0xd020) & 0x0f).toBe(2);
  });

  it("starts code elsewhere through SYS at its entry", async () => {
    const m = await createC64Machine();
    const code = await build(`
      .org $c100
      .defb 0
start:
      lda #5
      sta $c000
      rts
      .ent start
    `);
    await playFlow(m, code);
    runToReady(m);
    expect(m.doReadMemory(0xc000)).toBe(5);
  });

  it("Debug stops at a breakpoint in the program", async () => {
    const m = await createC64Machine();
    const code = await build(`
      .org $c000
      ldx #0
loop: inx
      cpx #3
      bne loop
      rts
    `);
    await playFlow(m, code);
    const ds = new DebugSupport(undefined, []);
    connectConditionSupport(ds, m as never);
    m.executionContext.debugSupport = ds;
    ds.addBreakpoint({ address: 0xc002, exec: true });
    let frames = 0;
    while (runFrame(m, FrameTerminationMode.DebugEvent, DebugStepMode.StopAtBreakpoint) !== FrameTerminationMode.DebugEvent) {
      if (++frames > 100) throw new Error("no stop");
    }
    expect(m.pc).toBe(0xc002);
    expect(m.x).toBe(0);
    runFrame(m, FrameTerminationMode.DebugEvent, DebugStepMode.StopAtBreakpoint);
    expect(m.pc).toBe(0xc002);
    expect(m.x).toBe(1);
  });

  it("runs the New Project template: it prints its message and returns to READY", async () => {
    const m = await createC64Machine();
    const source = readFileSync(join(__dirname, "../../src/public/project-templates/c64/default/code/code.k6502.asm"), "utf8");
    const code = await build(source);
    await playFlow(m, code);
    runToReady(m);
    const screen = Array.from({ length: 25 }, (_, row) =>
      Array.from({ length: 40 }, (_, col) => screenCodeToAscii(m.doReadMemory(0x0400 + row * 40 + col))).join("")
    );
    expect(screen.some((line) => line.startsWith("WELCOME TO KLIVE IDE"))).toBe(true);
    expect(screen.some((line) => line.startsWith("ON THE COMMODORE 64"))).toBe(true);
  });

  it("refuses code on the processor port before typing anything", async () => {
    const m = await createC64Machine();
    const code = await build(".org $0000\n.defb 1, 2\n");
    expect(() => m.injectCodeToRun(code)).toThrow(/6510/);
  });
});

/** A screen code of the upper-case set as ASCII (letters 1-26, the rest as in ASCII $20-$3F) */
function screenCodeToAscii(code: number): string {
  if (code >= 1 && code <= 26) return String.fromCharCode(64 + code);
  if (code >= 0x20 && code <= 0x3f) return String.fromCharCode(code);
  return "?";
}
