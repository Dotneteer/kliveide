import type { MachineConfigSet } from "@common/machines/info-types";
import type { M6502CpuState } from "@common/messaging/EmuApi";
import type { CallStackInfo } from "@emu/abstractions/CallStack";

import { WasmMachineBase } from "./WasmMachineBase";

/** A frame of the core's shadow call stack (`m6502.h`, `M6502_FRAME_*`) */
export type M6502CallFrame = {
  /** Where the frame's RTS/RTI lands */
  returnAddress: number;
  kind: "jsr" | "brk" | "irq" | "nmi";
};

/** `M6502_FRAME_*` in `m6502.h`, by number */
export const M6502_FRAME_KINDS: readonly (M6502CallFrame["kind"] | undefined)[] = [
  undefined,
  "jsr",
  "brk",
  "irq",
  "nmi"
];

/**
 * The base of every 6502-family machine host (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.2):
 * `WasmMachineBase` plus the 6502's register file, which the host mirrors from its WASM core
 * (`src/emu/m6502/wasm/`), the 6502's step-over and call stack, and its CPU state for the IDE.
 *
 * The registers are accessors over private fields, as `Z80MachineBase`'s are, so a host can override
 * them to write through to its core. The call stack comes from the core's shadow stack, never from
 * reading words at S: 6502 code often manipulates its stack (CPU §9).
 */
export abstract class M6502MachineBase extends WasmMachineBase {
  private _pc = 0;
  private _a = 0;
  private _x = 0;
  private _y = 0;
  private _s = 0;
  private _p = 0x24;

  /** The family member (`m6502.h`: 0 NMOS, 1 6510, 2 8500, 3 8502, 4 7501) */
  cpuVariant = 0;

  /** A JAM opcode stopped the CPU; only a reset releases it */
  jammed = false;

  /** The interrupt inputs, as the machine drives them */
  irqLine = false;
  nmiLine = false;

  /** The processor port's direction ($00) and data ($01) registers; 0 on a CPU without one */
  portDdr = 0;
  portData = 0;

  /**
   * Initialize the machine using the specified configuration
   * @param config Machine configuration
   */
  constructor(config: MachineConfigSet = {}) {
    super(config);
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Registers

  /** The program counter: the address of the next instruction at an instruction boundary */
  get pc(): number {
    return this._pc;
  }
  set pc(value: number) {
    this._pc = value & 0xffff;
  }

  /**
   * Sets the program counter's field without a subclass's `pc` setter: a host mirroring its core's PC
   * after an instruction (the Z80 hosts' `setPcMirror`)
   */
  protected setPcMirror(value: number): void {
    this._pc = value & 0xffff;
  }

  get a(): number {
    return this._a;
  }
  set a(value: number) {
    this._a = value & 0xff;
  }

  get x(): number {
    return this._x;
  }
  set x(value: number) {
    this._x = value & 0xff;
  }

  get y(): number {
    return this._y;
  }
  set y(value: number) {
    this._y = value & 0xff;
  }

  /** The stack pointer register; the stack is at $0100 + S */
  get s(): number {
    return this._s;
  }
  set s(value: number) {
    this._s = value & 0xff;
  }

  /** The status register NV-BDIZC (bit 5 always reads 1; B exists only in a pushed byte) */
  get p(): number {
    return this._p;
  }
  set p(value: number) {
    this._p = (value & ~0x10) | 0x20;
  }

  /** The neutral stack pointer: the address of the next free stack byte, $0100 + S */
  get sp(): number {
    return 0x0100 | this.s;
  }
  set sp(value: number) {
    this.s = value & 0xff;
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Reset

  /** The registers after a reset, before the core's reset sequence runs (`m6502.h`: S drops to $FD) */
  private resetM6502State(): void {
    this.a = 0;
    this.x = 0;
    this.y = 0;
    this.s = 0;
    this.p = 0x24;
    this.pc = 0;
    this.jammed = false;
    this.irqLine = false;
    this.nmiLine = false;
    this.portDdr = 0;
    this.portData = 0;
  }

  hardReset(): void | Promise<void> {
    this.resetM6502State();
    return super.hardReset();
  }

  reset(): void {
    this.resetM6502State();
    super.reset();
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Debugger support

  /**
   * The length of the call instruction at PC, for step-over: JSR (3 bytes) and BRK (2, with its padding
   * byte); 0 for anything else. Reads memory without side effects (`doReadMemory`).
   */
  getCallInstructionLength(): number {
    const opcode = this.doReadMemory(this.pc);
    if (opcode === 0x20) return 3;
    if (opcode === 0x00) return 2;
    return 0;
  }

  /**
   * Pushes a return address the way JSR does, so an injected routine's RTS returns to `address`:
   * `address - 1`, high byte first, at $0100 + S
   */
  pushReturnAddress(address: number): void {
    const pushed = (address - 1) & 0xffff;
    this.doWriteMemory(0x0100 | this.s, pushed >> 8);
    this.doWriteMemory(0x0100 | ((this.s - 1) & 0xff), pushed & 0xff);
    this.s = this.s - 2;
  }

  /** The core's shadow call stack, oldest frame first */
  protected abstract getShadowCallStack(): M6502CallFrame[];

  /**
   * The call stack, newest frame first: the return addresses of the core's shadow stack
   * (`CallStackInfo.frames`)
   */
  getCallStack(frames = 16): CallStackInfo {
    const stack = this.getShadowCallStack();
    return {
      sp: this.sp,
      frames: stack
        .slice(-frames)
        .reverse()
        .map((frame) => frame.returnAddress)
    };
  }

  /**
   * Gets the current CPU state (its registers and the debugger's view of the last instruction)
   */
  getCpuState(): M6502CpuState {
    return {
      cpuKind: "m6502",
      variant: this.cpuVariant,
      pc: this.pc,
      a: this.a,
      x: this.x,
      y: this.y,
      s: this.s,
      p: this.p,
      tacts: this.tacts,
      tactsAtLastStart: this.tactsAtLastStart,
      jammed: this.jammed,
      irqLine: this.irqLine,
      nmiLine: this.nmiLine,
      portDdr: this.portDdr,
      portData: this.portData,
      opStartAddress: this.opStartAddress,
      lastMemoryReads: this.lastMemoryReads,
      lastMemoryReadValue: this.lastMemoryReadValue,
      lastMemoryWrites: this.lastMemoryWrites,
      lastMemoryWriteValue: this.lastMemoryWriteValue
    };
  }
}
