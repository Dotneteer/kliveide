import type { IZ80Machine } from "@renderer/abstractions/IZ80Machine";
import type { MachineConfigSet } from "@common/machines/info-types";

import { OpCodePrefix } from "../abstractions/OpCodePrefix";
import { countIndexPrefixes } from "./ignoredIndexPrefix";
import { CallStackInfo } from "@emu/abstractions/CallStack";
import { CpuState } from "@common/messaging/EmuApi";
import { WasmMachineBase } from "./WasmMachineBase";

/**
 * The base of every Z80 machine host: `WasmMachineBase` plus the Z80's register file, signals and port
 * state, which the host mirrors from its WASM core (`src/emu/z80/wasm/z80.c`), the Z80's view of the
 * call stack and its CPU state for the IDE (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.2).
 */
export abstract class Z80MachineBase extends WasmMachineBase implements IZ80Machine {
  // --- Register storage using separate DataView instances for each 16-bit register pair
  // This eliminates offset addition, allowing literal 0/1 indices for optimal performance
  private _afView: DataView;
  private _bcView: DataView;
  private _deView: DataView;
  private _hlView: DataView;
  private _ixView: DataView;
  private _iyView: DataView;
  private _irView: DataView;
  private _wzView: DataView;
  private _afAltView: DataView;
  private _bcAltView: DataView;
  private _deAltView: DataView;
  private _hlAltView: DataView;

  private _prefix: OpCodePrefix;
  // --- Backing store for the three interrupt-state accessors below. Declared without an
  // --- initializer, exactly as `_pc`/`_sp` are, so the pre-reset value stays `undefined`.
  private _interruptMode: number;
  private _iff1: boolean;
  private _iff2: boolean;

  // --- Special registers
  private _pc: number;
  private _sp: number;

  private _snoozed = false;

  /**
   * Initialize the machine using the specified configuration
   * @param config Machine configuration
   */
  constructor(config: MachineConfigSet = {}) {
    super(config);
    this._afView = new DataView(new ArrayBuffer(2));
    this._bcView = new DataView(new ArrayBuffer(2));
    this._deView = new DataView(new ArrayBuffer(2));
    this._hlView = new DataView(new ArrayBuffer(2));
    this._ixView = new DataView(new ArrayBuffer(2));
    this._iyView = new DataView(new ArrayBuffer(2));
    this._irView = new DataView(new ArrayBuffer(2));
    this._wzView = new DataView(new ArrayBuffer(2));
    this._afAltView = new DataView(new ArrayBuffer(2));
    this._bcAltView = new DataView(new ArrayBuffer(2));
    this._deAltView = new DataView(new ArrayBuffer(2));
    this._hlAltView = new DataView(new ArrayBuffer(2));
    this._prefix = OpCodePrefix.None;
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Register access

  /**
   * The A register
   */
  get a(): number {
    return this._afView.getUint8(0);
  }
  set a(value: number) {
    this._afView.setUint8(0, value);
  }

  /**
   * The F register
   */
  get f(): number {
    return this._afView.getUint8(1);
  }
  set f(value: number) {
    this._afView.setUint8(1, value);
  }

  /**
   * The AF register pair
   */
  get af(): number {
    return this._afView.getUint16(0, false);
  }
  set af(value: number) {
    this._afView.setUint16(0, value, false);
  }

  /**
   * The B register
   */
  get b(): number {
    return this._bcView.getUint8(0);
  }
  set b(value: number) {
    this._bcView.setUint8(0, value);
  }

  /**
   * The C register
   */
  get c(): number {
    return this._bcView.getUint8(1);
  }
  set c(value: number) {
    this._bcView.setUint8(1, value);
  }

  /**
   * The BC register pair
   */
  get bc(): number {
    return this._bcView.getUint16(0, false);
  }
  set bc(value: number) {
    this._bcView.setUint16(0, value, false);
  }

  /**
   * The D register
   */
  get d(): number {
    return this._deView.getUint8(0);
  }
  set d(value: number) {
    this._deView.setUint8(0, value);
  }

  /**
   * The E register
   */
  get e(): number {
    return this._deView.getUint8(1);
  }
  set e(value: number) {
    this._deView.setUint8(1, value);
  }

  /**
   * The DE register pair
   */
  get de(): number {
    return this._deView.getUint16(0, false);
  }
  set de(value: number) {
    this._deView.setUint16(0, value, false);
  }

  /**
   * The H register
   */
  get h(): number {
    return this._hlView.getUint8(0);
  }
  set h(value: number) {
    this._hlView.setUint8(0, value);
  }

  /**
   * The L register
   */
  get l(): number {
    return this._hlView.getUint8(1);
  }
  set l(value: number) {
    this._hlView.setUint8(1, value);
  }

  /**
   * The HL register pair
   */
  get hl(): number {
    return this._hlView.getUint16(0, false);
  }
  set hl(value: number) {
    this._hlView.setUint16(0, value, false);
  }

  /**
   * The alternate AF' register pair
   */
  get af_(): number {
    return this._afAltView.getUint16(0, false);
  }
  set af_(value: number) {
    this._afAltView.setUint16(0, value, false);
  }

  /**
   * The alternate BC' register pair
   */
  get bc_(): number {
    return this._bcAltView.getUint16(0, false);
  }
  set bc_(value: number) {
    this._bcAltView.setUint16(0, value, false);
  }

  /**
   * The alternate DE' register pair
   */
  get de_(): number {
    return this._deAltView.getUint16(0, false);
  }
  set de_(value: number) {
    this._deAltView.setUint16(0, value, false);
  }

  /**
   * The alternate HL' register pair
   */
  get hl_(): number {
    return this._hlAltView.getUint16(0, false);
  }
  set hl_(value: number) {
    this._hlAltView.setUint16(0, value, false);
  }

  /**
   * The higher 8 bits of the IX register pair
   */
  get xh(): number {
    return this._ixView.getUint8(0);
  }
  set xh(value: number) {
    this._ixView.setUint8(0, value);
  }

  /**
   * The lower 8 bits of the IX register pair
   */
  get xl(): number {
    return this._ixView.getUint8(1);
  }
  set xl(value: number) {
    this._ixView.setUint8(1, value);
  }

  /**
   * The IX register pair
   */
  get ix(): number {
    return this._ixView.getUint16(0, false);
  }
  set ix(value: number) {
    this._ixView.setUint16(0, value, false);
  }

  /**
   * The higher 8 bits of the IY register pair
   */
  get yh(): number {
    return this._iyView.getUint8(0);
  }
  set yh(value: number) {
    this._iyView.setUint8(0, value);
  }

  /**
   * The lower 8 bits of the IY register pair
   */
  get yl(): number {
    return this._iyView.getUint8(1);
  }
  set yl(value: number) {
    this._iyView.setUint8(1, value);
  }

  /**
   * The IY register pair
   */
  get iy(): number {
    return this._iyView.getUint16(0, false);
  }
  set iy(value: number) {
    this._iyView.setUint16(0, value, false);
  }

  /**
   * The I (interrupt vector) register
   */
  get i(): number {
    return this._irView.getUint8(0);
  }
  set i(value: number) {
    this._irView.setUint8(0, value);
  }

  /**
   * The R (refresh) register
   */
  get r(): number {
    return this._irView.getUint8(1);
  }
  set r(value: number) {
    this._irView.setUint8(1, value);
  }

  /**
   * The IR register pair
   */
  get ir(): number {
    return this._irView.getUint16(0, false);
  }
  set ir(value: number) {
    this._irView.setUint16(0, value, false);
  }

  /**
   * The Program Counter register
   */
  get pc(): number {
    return this._pc;
  }
  set pc(value: number) {
    this._pc = value & 0xffff;
  }

  /**
   * Sets the program counter's field without a subclass's `pc` setter. A WASM machine mirrors its core's
   * PC this way after every instruction of its debug loop (`wasmDebugLoop.ts`): the core already holds
   * the value, so the setter that pushes it back is not wanted, and a `super.pc = ...` store, the other
   * way past it, is not optimized by V8 - it cost the loop a third of its time
   * (`dev/ai/wasm-core-debug.md`, "What the measurements showed").
   */
  protected setPcMirror(value: number): void {
    this._pc = value & 0xffff;
  }

  /**
   * The Stack Pointer register
   */
  get sp(): number {
    return this._sp;
  }
  set sp(value: number) {
    this._sp = value & 0xffff;
  }

  /**
   * The higher 8 bits of the WZ register pair
   */
  get wh(): number {
    return this._wzView.getUint8(0);
  }
  set wh(value: number) {
    this._wzView.setUint8(0, value);
  }

  /**
   * The lower 8 bits of the WZ register pair
   */
  get wl(): number {
    return this._wzView.getUint8(1);
  }
  set wl(value: number) {
    this._wzView.setUint8(1, value);
  }

  /**
   * The WZ (MEMPTR) register pair
   */
  get wz(): number {
    return this._wzView.getUint16(0, false);
  }
  set wz(value: number) {
    this._wzView.setUint16(0, value, false);
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Z80 signal and state variables

  /**
   * The state of the INT signal (true: active, false: passive)
   */
  sigINT: boolean;

  /*
   * ## Why these three are accessors and not fields
   *
   * They used to be bare declarations — `iff1: boolean;` — like `sigINT` above. That is fine for a
   * leaf property, but these three are *mirrored* by `ZxNextWasmV2Machine`, which overrides them
   * with `get`/`set` pairs that push each write into the WASM core, the same way it mirrors `sp`,
   * `pc`, `a` and twenty-odd other registers.
   *
   * The mirrors did not work. `target` resolves to `esnext`, so `useDefineForClassFields` is on and
   * a bare field is installed with `Object.defineProperty` on every instance during *this* class's
   * construction. An own data property shadows a prototype accessor permanently, so
   * `machine.iff1 = true` wrote straight to the instance and `zxnextSetCpuIff1` was never called —
   * while `machine.sp = 0x1234` worked, because `sp` was already a real accessor here. Twenty-five
   * registers reached the WASM core and three silently did not.
   *
   * Note what the obvious repair would have done. TypeScript's own TS2612 text suggests adding a
   * `declare` modifier to the child's declaration; the symmetric idea is to `declare` these here.
   * Either way the own property disappears, `super.iff1` then resolves against `Z80MachineBase.prototype`,
   * which — as a bare field — has nothing on it, and the getter returns `undefined`. The emulator
   * breaks immediately. The fix has to be a real accessor pair, so that `super.iff1` has something
   * to reach, which is what this is.
   *
   * Cost: `pc` and `sp` are accessors in this same class and are referenced 128 and 78 times here
   * against `iff1`'s 9, so the interpreter already pays this on far hotter paths. The one read in
   * the execution loop (`if (this.iff1 && ...)`) sits behind a `sigINT` test and does not run per
   * instruction.
   *
   * The lasting fix for the *class* of bug is `strictPropertyInitialization`, which flags every
   * bare field of this shape. It currently reports 842 of them, so it is not a near-term option.
   */

  /**
   * The current maskable interrupt mode (0, 1, or 2)
   */
  get interruptMode(): number {
    return this._interruptMode;
  }
  set interruptMode(value: number) {
    this._interruptMode = value;
  }

  /**
   * The state of the Interrupt Enable Flip-Flop
   */
  get iff1(): boolean {
    return this._iff1;
  }
  set iff1(value: boolean) {
    this._iff1 = value;
  }

  /**
   * Temporary storage for Iff1.
   */
  get iff2(): boolean {
    return this._iff2;
  }
  set iff2(value: boolean) {
    this._iff2 = value;
  }

  /**
   * This flag indicates if the CPU is in a halted state.
   */
  halted: boolean;

  /**
   * The current prefix to consider when processing the subsequent opcode.
   */
  get prefix(): OpCodePrefix {
    return this._prefix;
  }
  set prefix(value: OpCodePrefix) {
    this._prefix = value;
  }

  /**
   * Set when the last instruction was a taken RET: the debugger's step-over/out follow it.
   */
  retExecuted: boolean;

  /**
   * The port address of the last I/O read operation
   */
  lastIoReadPort: number;

  /**
   * The last value read from the I/O port
   */
  lastIoReadValue: number;

  /**
   * The port address of the last I/O write operation
   */
  lastIoWritePort: number;

  /**
   * The last value written to the I/O port
   */
  lastIoWriteValue: number;

  // ----------------------------------------------------------------------------------------------------------------
  // Reset

  /** The Z80's part of both resets; the registers the hard reset adds are its own */
  private resetZ80State(): void {
    this.af = 0xffff;
    this.af_ = 0xffff;
    this.ir = 0x0000;
    this.pc = 0x0000;
    this.sp = 0xffff;
    this.wz = 0x0000;

    this.sigINT = false;
    this.halted = false;
    this.interruptMode = 0;
    this.iff1 = false;
    this.iff2 = false;
    this.prefix = OpCodePrefix.None;
    this.retExecuted = false;
    this._snoozed = false;

    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
  }

  /**
   * Executes a hard reset as if the machine and the CPU had just been turned on.
   */
  hardReset(): void | Promise<void> {
    this.resetZ80State();
    this.bc = 0x0000;
    this.bc_ = 0xffff;
    this.de = 0x0000;
    this.de_ = 0xffff;
    this.hl = 0x0000;
    this.hl_ = 0xffff;
    this.ix = 0x0000;
    this.iy = 0x0000;
    return super.hardReset();
  }

  /**
   * This method emulates resetting a machine with a hardware reset button.
   */
  reset(): void {
    this.resetZ80State();
    super.reset();
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Snooze (the Z88's sleeping CPU)

  /**
   * Indicates if the CPU is currently snoozed
   */
  isCpuSnoozed(): boolean {
    return this._snoozed;
  }

  /**
   * Awakes the CPU from the snoozed state
   */
  awakeCpu(): void {
    this._snoozed = false;
  }

  /**
   * Puts the CPU into snoozed state
   */
  snoozeCpu(): void {
    this._snoozed = true;
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Debugger support

  /**
   * Checks if the next instruction to be executed is a call instruction or not
   * @return 0, if the next instruction is not a call; otherwise the length of the call instruction
   */
  getCallInstructionLength(): number {
    // --- The CPU ignores a DD/FD in front of a call-like instruction, so it counts into the length
    const prefixes = countIndexPrefixes((address) => this.doReadMemory(address), this.pc);
    const length = this.getUnprefixedCallLength((this.pc + prefixes) & 0xffff);
    return length ? prefixes + length : 0;
  }

  /**
   * The length of the call-like instruction at `address`, past any ignored DD/FD prefixes, or 0 when
   * it is not one. A machine whose RST takes inline bytes overrides this.
   */
  protected getUnprefixedCallLength(address: number): number {
    // --- We intentionally avoid using ReadMemory() directly
    // --- So that we can prevent false memory touching.
    let opCode = this.doReadMemory(address);

    // --- CALL instruction
    if (opCode == 0xcd) return 3;

    // --- Call instruction with condition
    if ((opCode & 0xc7) == 0xc4) return 3;

    // --- Check for RST instructions
    if ((opCode & 0xc7) == 0xc7) return 1;

    // --- Check for HALT instruction
    if (opCode == 0x76) return 1;

    // --- Check for extended instruction prefix
    if (opCode != 0xed) return 0;

    // --- Check for I/O and block transfer instructions
    opCode = this.doReadMemory((address + 1) & 0xffff);
    return (opCode & 0xb4) == 0xb0 ? 2 : 0;
  }

  /**
   * Gets the current CPU state
   */
  getCpuState(): CpuState {
    return {
      af: this.af,
      bc: this.bc,
      de: this.de,
      hl: this.hl,
      af_: this.af_,
      bc_: this.bc_,
      de_: this.de_,
      hl_: this.hl_,
      pc: this.pc,
      sp: this.sp,
      ix: this.ix,
      iy: this.iy,
      ir: this.ir,
      wz: this.wz,
      tacts: this.tacts,
      tactsAtLastStart: this.tactsAtLastStart,
      interruptMode: this.interruptMode,
      iff1: this.iff1,
      iff2: this.iff2,
      sigINT: this.sigINT,
      halted: this.halted,
      snoozed: this.isCpuSnoozed(),
      opStartAddress: this.opStartAddress,
      lastMemoryReads: this.lastMemoryReads,
      lastMemoryReadValue: this.lastMemoryReadValue,
      lastMemoryWrites: this.lastMemoryWrites,
      lastMemoryWriteValue: this.lastMemoryWriteValue,
      lastIoReadPort: this.lastIoReadPort,
      lastIoReadValue: this.lastIoReadValue,
      lastIoWritePort: this.lastIoWritePort,
      lastIoWriteValue: this.lastIoWriteValue
    };
  }

  /**
   * Gets the current call stack information
   */
  getCallStack(frames = 16): CallStackInfo {
    const stack: number[] = [];
    let addr = this.sp;
    for (let i = 0; i < frames; i++) {
      const low = this.doReadMemory(addr++);
      const high = this.doReadMemory(addr++);
      stack.push(((high << 8) | low) & 0xffff);
    }
    return {
      sp: this.sp,
      frames: stack
    };
  }

  /**
   * Pushes a return address the way CALL does: high byte at SP-1, low byte at SP-2
   */
  pushReturnAddress(address: number): void {
    const spValue = this.sp;
    this.doWriteMemory(spValue - 1, address >> 8);
    this.doWriteMemory(spValue - 2, address & 0xff);
    this.sp = spValue - 2;
  }

  // ----------------------------------------------------------------------------------------------------------------
  // I/O ports

  /**
   * Reads a byte from an I/O port (the host's view of the core's port).
   * @param _address 16-bit port address to read
   */
  doReadPort(_address: number): number {
    return 0xff;
  }

  /**
   * Writes a byte to an I/O port (the host's view of the core's port).
   * @param _address 16-bit port address to write
   * @param _value The value to write to the specified port
   */
  doWritePort(_address: number, _value: number): void {
    // --- Override this method in derived classes
  }
}
