import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { DebugSupport } from "@emu/machines/DebugSupport";
import type { Z80BoardWasmMachine } from "@emu/machines/z80board/Z80BoardWasmMachine";
import { defaultIoMaskOf } from "@common/ioLog/ioLog";

/*
 * What the harnesses of the boards on `Z80BoardWasmMachine` share: running, debugging as the IDE drives it, memory,
 * keys and lights. The trainers' session (`../trainer/trainerSession.ts`) and the Z80-MBC2's (`../mbc2/`) extend it.
 */

export type RunLimit = { maxFrames?: number };

export class Z80BoardTestSession<M extends Z80BoardWasmMachine = Z80BoardWasmMachine> {
  frames = 0;

  constructor(readonly machine: M) {}

  /** The core's raw exports, with their prefix */
  get wasm(): Record<string, (...args: number[]) => number> {
    return this.machine.wasmV2Runtime!.exports as unknown as Record<string, (...args: number[]) => number>;
  }

  /** The core's functions without their prefix */
  get core() {
    return this.machine.wasmV2Runtime!.core;
  }

  // ==========================================================================================
  // Running

  runFrames(n: number): this {
    for (let i = 0; i < n; i++) {
      this.machine.executionContext.frameTerminationMode = FrameTerminationMode.Normal;
      this.machine.executionContext.debugStepMode = DebugStepMode.NoDebug;
      this.machine.executeMachineFrame();
      this.afterFrame();
      this.frames++;
    }
    return this;
  }

  /** After every frame the session runs: a board answers what its devices asked the host for (the 1G's SD card) */
  protected afterFrame(): void {}

  /** Runs until `predicate` holds after a frame; throws after `maxFrames` */
  runUntil(predicate: () => boolean, { maxFrames = 1000 }: RunLimit = {}, what = "the condition"): this {
    for (let i = 0; i < maxFrames; i++) {
      if (predicate()) return this;
      this.runFrames(1);
    }
    if (predicate()) return this;
    throw new Error(`${what} did not happen in ${maxFrames} frames (PC $${this.machine.pc.toString(16)})`);
  }

  /** Runs until PC reaches `address` (stops before executing it) */
  runTo(address: number, { maxFrames = 500 }: RunLimit = {}): this {
    const m = this.machine;
    for (let i = 0; i < maxFrames; i++) {
      m.executionContext.frameTerminationMode = FrameTerminationMode.UntilExecutionPoint;
      m.executionContext.terminationPoint = address;
      m.executionContext.debugStepMode = DebugStepMode.NoDebug;
      const result = m.executeMachineFrame();
      this.afterFrame();
      if (result === FrameTerminationMode.UntilExecutionPoint) return this;
      this.frames++;
    }
    throw new Error(`PC never reached $${address.toString(16)} in ${maxFrames} frames`);
  }

  /** Executes `n` instructions */
  step(n = 1): this {
    for (let i = 0; i < n; i++) this.core.ExecuteInstruction();
    return this;
  }

  // ==========================================================================================
  // Debugging, as the IDE drives it (`MachineController.run` in debug mode)

  /** Attaches the emulator's own breakpoint store, with the board's port masks, as the IDE's emulator does */
  attachDebugSupport(): DebugSupport {
    const debugSupport = new DebugSupport(undefined, [], undefined, defaultIoMaskOf(this.machine.getIoPortMap()));
    connectConditionSupport(debugSupport, this.machine);
    this.machine.executionContext.debugSupport = debugSupport;
    return debugSupport;
  }

  /** Continues, or steps into, over or out, until the debugger stops; returns the PC */
  debug(action: "continue" | "stepInto" | "stepOver" | "stepOut", { maxFrames = 100 }: RunLimit = {}): number {
    const modes = {
      continue: DebugStepMode.StopAtBreakpoint,
      stepInto: DebugStepMode.StepInto,
      stepOver: DebugStepMode.StepOver,
      stepOut: DebugStepMode.StepOut
    };
    const m = this.machine;
    if (!m.executionContext.debugSupport) this.attachDebugSupport();
    if (action === "stepOut") m.markStepOutAddress();
    const ctx = m.executionContext;
    ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
    ctx.debugStepMode = modes[action];
    const limit = this.frames + maxFrames;
    try {
      while (m.executeMachineFrame() !== FrameTerminationMode.DebugEvent) {
        this.afterFrame();
        this.frames++;
        if (this.frames >= limit) {
          throw new Error(`Timed out after ${maxFrames} frames in debug ${action} (PC $${m.pc.toString(16)})`);
        }
      }
      return m.pc;
    } finally {
      ctx.frameTerminationMode = FrameTerminationMode.Normal;
      ctx.debugStepMode = DebugStepMode.NoDebug;
    }
  }

  /** An execution breakpoint */
  breakpoint(address: number): this {
    (this.machine.executionContext.debugSupport ?? this.attachDebugSupport()).addBreakpoint({ address, exec: true });
    return this;
  }

  // ==========================================================================================
  // Memory

  peek(address: number): number {
    return this.machine.doReadMemory(address);
  }

  poke(address: number, values: number | number[] | Uint8Array): this {
    const bytes = typeof values === "number" ? [values] : Array.from(values);
    bytes.forEach((value, i) => this.machine.doWriteMemory((address + i) & 0xffff, value));
    return this;
  }

  // ==========================================================================================
  // Keys and lights

  keyDown(code: number): this {
    this.machine.setKeyStatus(code, true);
    return this;
  }

  keyUp(code: number): this {
    this.machine.setKeyStatus(code, false);
    return this;
  }

  /** Presses a key as a person would: held for `hold` frames, then `gap` frames released */
  press(code: number, { hold = 4, gap = 4 }: { hold?: number; gap?: number } = {}): this {
    this.keyDown(code).runFrames(hold);
    return this.keyUp(code).runFrames(gap);
  }

  /** The board's lights, one brightness byte per light (`persisted` by default) */
  indicators(kind: "persisted" | "latch" = "persisted"): Uint8Array {
    return this.machine.getIndicatorBuffer(kind);
  }

  /** Whether the CPU is halted, read from the core (the machine's own mirror is refreshed only on a full sync) */
  get halted(): boolean {
    return this.core.GetCpuHalted() !== 0;
  }

  /** The I/O log's records since `since` (recording must be on: `machine.setIoLogRecording(true)`) */
  ioLog(since?: number) {
    return this.machine.getIoLog(since);
  }
}
