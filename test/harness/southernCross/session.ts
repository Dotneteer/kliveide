import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { MI_SOUTHERN_CROSS } from "@common/machines/constants";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { ScWasmV2Machine } from "@emu/machines/southernCross/ScWasmV2Machine";
import { SC_MODELS, SC_MON_DISBUF } from "@emu/machines/southernCross/scMachineInfo";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";

import { buildCoreOnce } from "../coreBuild";
import { buildScWasm, productionOutput } from "../../../dev/scripts/build-sc-wasm.cjs";

export const REPO_ROOT = join(__dirname, "../../..");
const ROMS = join(REPO_ROOT, "src/public/roms");

/** The monitor's seven-segment font for 0-F (SCM 1.8 at 040Bh; RP §10) */
export const SC_FONT = [
  0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71
] as const;

export type RunLimit = { maxFrames?: number };

class HarnessScMachine extends ScWasmV2Machine {
  constructor() {
    super(MI_SOUTHERN_CROSS, SC_MODELS[0], undefined, undefined, {
      artifactName: "harness-sc.wasm",
      readArtifact: async () => readFileSync(productionOutput)
    });
  }

  /** Reads the shipped file and records it under the path the app's loader uses, for `getRomSources` */
  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }
}

/** Creates a Southern Cross on the real WASM core with the real monitor ROM, powered on. Builds the core once per test process. */
export async function createScSession(): Promise<ScTestSession> {
  buildCoreOnce(productionOutput, buildScWasm);
  const machine = new HarnessScMachine();
  await machine.setup();
  return new ScTestSession(machine);
}

/**
 * Scripts one real Southern Cross (the WASM core) from a vitest test: run frames, to an address or by
 * instruction, read memory, ports and the latches, and read the monitor's display buffer. See README.md.
 */
export class ScTestSession {
  frames = 0;

  constructor(readonly machine: ScWasmV2Machine) {}

  /** The core's raw exports, with their `sc` prefix */
  get wasm(): Record<string, (...args: number[]) => number> {
    return this.machine.wasmV2Runtime!.exports as unknown as Record<string, (...args: number[]) => number>;
  }

  // ==========================================================================================
  // Running

  runFrames(n: number): this {
    for (let i = 0; i < n; i++) {
      this.machine.executionContext.frameTerminationMode = FrameTerminationMode.Normal;
      this.machine.executionContext.debugStepMode = DebugStepMode.NoDebug;
      this.machine.executeMachineFrame();
      this.frames++;
    }
    return this;
  }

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
      if (result === FrameTerminationMode.UntilExecutionPoint) return this;
      this.frames++;
    }
    throw new Error(`PC never reached $${address.toString(16)} in ${maxFrames} frames`);
  }

  /** Executes `n` instructions */
  step(n = 1): this {
    for (let i = 0; i < n; i++) this.wasm.scExecuteInstruction();
    return this;
  }

  // ==========================================================================================
  // Debugging, as the IDE drives it (`MachineController.run` in debug mode)

  /** Attaches the emulator's own breakpoint store, as the IDE's emulator does */
  attachDebugSupport(): DebugSupport {
    // --- With the board's port mask, as the IDE's emulator attaches it (`MachineService`)
    const debugSupport = new DebugSupport(undefined, [], undefined, this.machine.getIoPortMap().mask);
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

  /** The address of monitor system call `n`, from its table at 0100h (RP §10) */
  systemCall(n: number): number {
    return this.peek(0x0100 + 2 * n) | (this.peek(0x0101 + 2 * n) << 8);
  }

  // ==========================================================================================
  // Memory, ports and the latches

  peek(address: number): number {
    return this.machine.doReadMemory(address);
  }

  poke(address: number, values: number | number[] | Uint8Array): this {
    const bytes = typeof values === "number" ? [values] : Array.from(values);
    bytes.forEach((value, i) => this.machine.doWriteMemory((address + i) & 0xffff, value));
    return this;
  }

  get segmentLatch(): number {
    return this.machine.segmentLatch;
  }

  get scanLatch(): number {
    return this.machine.scanLatch;
  }

  /** Port 86h as the CPU reads it (no side effects): code, DA (bit 5), pull-up, RX */
  get keyBuffer(): number {
    return this.wasm.scReadPort(0x86);
  }

  // ==========================================================================================
  // The keypad (plan §3.3)

  /** A key goes down: a code of `ScKeyCode` (RESET included) */
  keyDown(code: number): this {
    this.machine.setKeyStatus(code, true);
    return this;
  }

  keyUp(code: number): this {
    this.machine.setKeyStatus(code, false);
    return this;
  }

  /**
   * Presses a key as a person would: held for `hold` frames, then `gap` frames released. The defaults are
   * long enough for the monitor to see the key and its release (the debounce is 5 ms, a quarter frame).
   */
  press(code: number, { hold = 4, gap = 4 }: { hold?: number; gap?: number } = {}): this {
    this.keyDown(code).runFrames(hold);
    return this.keyUp(code).runFrames(gap);
  }

  /** Presses keys by their legends: hex digits, and `Fn`, `AD`, `+`, `-` as words separated by spaces */
  keys(sequence: string): this {
    const names: Record<string, number> = { FN: ScKeyCode.Fn, AD: ScKeyCode.Ad, "+": ScKeyCode.Plus, "-": ScKeyCode.Minus };
    for (const word of sequence.trim().split(/\s+/)) {
      const named = names[word.toUpperCase()];
      if (named !== undefined) this.press(named);
      else for (const ch of word) this.press(parseInt(ch, 16));
    }
    return this;
  }

  /** The monitor's display buffer, leftmost digit first (DISBUF+5 down to DISBUF+0) */
  displayBuffer(): number[] {
    return [5, 4, 3, 2, 1, 0].map((i) => this.peek(SC_MON_DISBUF + i));
  }

  /** The display buffer as hex digits, leftmost first; `?` for a pattern that is no digit (dp ignored) */
  displayText(): string {
    return this.displayBuffer()
      .map((pattern) => {
        const digit = SC_FONT.indexOf((pattern & 0x7f) as (typeof SC_FONT)[number]);
        return digit < 0 ? "?" : digit.toString(16).toUpperCase();
      })
      .join("");
  }
}
