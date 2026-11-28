import type { IZ80Cpu } from "../abstractions/IZ80Cpu";

import { OpCodePrefix } from "../abstractions/OpCodePrefix";


/**
 * The Z80 register file and the clock, frame and debugger state every machine host builds on.
 *
 * It no longer executes instructions: every machine runs its CPU in a WASM core (`src/emu/z80/wasm/z80.c`),
 * and the hosts mirror the core's registers through these accessors. The TypeScript interpreter, its
 * instruction tests and the TypeScript frame loop were removed on 2026-11-28.
 */
export class Z80Cpu implements IZ80Cpu {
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
  // --- initializer, exactly as `_pc`/`_sp` are, so the pre-reset value stays `undefined` and this
  // --- change alters nothing but the shape of the properties.
  private _interruptMode: number;
  private _iff1: boolean;
  private _iff2: boolean;

  // --- Special registers
  private _pc: number;
  private _sp: number;
  private _tactsInFrame: number;
  private _tactsInDisplayLine: number;

  private _snoozed = false;

  constructor() {
    // Initialize separate DataView instances for each 16-bit register pair
    // Using literal offsets (0/1) instead of computed offsets for optimal JIT performance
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

  /**
   * The state of the NMI signal (true: active, false: passive)
   */
  sigNMI: boolean;

  /**
   * The state of the RST signal (true: active, false: passive)
   */
  sigRST: boolean;

  /*
   * ## Why these three are accessors and not fields
   *
   * They used to be bare declarations — `iff1: boolean;` — like `sigNMI` above. That is fine for a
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
   * Either way the own property disappears, `super.iff1` then resolves against `Z80Cpu.prototype`,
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
   * Get the base clock frequency of the CPU. We use this value to calculate the machine frame rate.
   */
  baseClockFrequency: number;

  /**
   * This property gets or sets the value of the current clock multiplier.
   *
   * By default, the CPU works with its regular (base) clock frequency; however, you can use an integer clock
   * frequency multiplier to emulate a faster CPU.
   */
  clockMultiplier: number;

  /**
   * The number of T-states (clock cycles) elapsed since the last reset
   */
  tacts: number;

  /**
   * Sets the value of tacts explicitly
   * @param value The value to set
   */
  setTacts(value: number): void {
    this.tacts = value;
  }

  /**
   * Show the number of machine frames completed since the CPU started.
   */
  frames: number;

  /**
   * The number of T-states within the current frame
   */
  frameTacts: number;

  /**
   * Get the current frame tact within the machine frame being executed.
   */
  currentFrameTact: number;

  /**
   * Get the number of T-states in the current machine frame, which have a higher
   * clock multiplier than 1.
   */
  tactsInCurrentFrame: number;

  /**
   * Signs if the current frame has been completed
   */
  frameCompleted: boolean;

  /**
   * Get the number of T-states in a machine frame.
   */
  get tactsInFrame(): number {
    return this._tactsInFrame;
  }

  /**
   * Sets the number of tacts within a single machine frame
   * @param tacts Tacts to set
   */
  setTactsInFrame(tacts: number): void {
    this._tactsInFrame = tacts;
    this.tactsInCurrentFrame = tacts * this.clockMultiplier;
  }

  /**
   * Get the number of T-states in a display line (use -1, if this info is not available)
   */
  get tactsInDisplayLine(): number {
    return this._tactsInDisplayLine;
  }
  set tactsInDisplayLine(value: number) {
    this._tactsInDisplayLine = value;
  }

  /**
   * The last fetched opcode. If an instruction is prefixed, it contains the prefix or the opcode following the
   * prefix, depending on which was fetched last.
   */
  opCode: number;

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
   * We need this flag to implement the step-over debugger function that continues the execution and stops when the
   * current subroutine returns to its caller. The debugger will observe the change of this flag and manage its
   * internal tracking of the call stack accordingly.
   */
  retExecuted: boolean;

  /**
   * We need this flag to detect RETN instruction execution for ZX Spectrum Next DivMMC handling.
   */
  retnExecuted: boolean;

  /** How many interrupt handlers are running; a WASM machine answers from its core's shadow stack. */
  getInterruptDepth(): number {
    return 0;
  }

  /**
   * The address a step-out stops at: the return address of the routine the CPU is in, -1 when none
   * is known. `markStepOutAddress` sets it; a WASM machine reads it from its core.
   */
  stepOutAddress: number;

  /** Marks the step-out target when a step-out starts; a WASM machine reads its core's shadow stack. */
  markStepOutAddress(): void {
    this.stepOutAddress = -1;
  }

  /**
   * This flag is reserved for future extension. The ZX Spectrum Next computer uses additional Z80 instructions.
   * This flag indicates if those are allowed.
   */
  allowExtendedInstructions = false;

  /**
   * Accumulates the total contention value since the last start
   */
  totalContentionDelaySinceStart: number;

  /**
   * Accumulates the contention since the last pause
   */
  contentionDelaySincePause: number;

  /**
   * Resets the contention accumulated since the last pause.
   */
  resetContentionDelaySincePause(): void {
    this.contentionDelaySincePause = 0;
  }

  /**
   * Number of clock cycles at the last machine frame cycle start
   */
  tactsAtLastStart: number;

  /**
   * The start address of the operation being executed;
   */
  opStartAddress: number;

  // ----------------------------------------------------------------------------------------------------------------
  // Z80 debugging support

  /**
   * The memory addresses of the last memory read operations
   */
  lastMemoryReads: Uint16Array = new Uint16Array(8);
  lastMemoryReadsCount = 0;

  /**
   * The byte each of `lastMemoryReads` read, at the same index
   */
  lastMemoryReadValues: Uint8Array = new Uint8Array(8);

  /**
   * The last value read from memory
   */
  lastMemoryReadValue: number;

  /**
   * The memory addresses of the last memory write operations
   */
  lastMemoryWrites: Uint16Array = new Uint16Array(8);
  lastMemoryWritesCount = 0;

  /**
   * The byte each of `lastMemoryWrites` wrote, at the same index
   */
  lastMemoryWriteValues: Uint8Array = new Uint8Array(8);

  /**
   * The last value written to memory
   */
  lastMemoryWriteValue: number;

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
  // Z80 core methods

  /**
   * Executes a hard reset as if the machine and the CPU had just been turned on.
   */
  hardReset(): void {
    this.af = 0xffff;
    this.af_ = 0xffff;
    this.bc = 0x0000;
    this.bc_ = 0xffff;
    this.de = 0x0000;
    this.de_ = 0xffff;
    this.hl = 0x0000;
    this.hl_ = 0xffff;
    this.ix = 0x0000;
    this.iy = 0x0000;
    this.ir = 0x0000;
    this.pc = 0x0000;
    this.sp = 0xffff;
    this.wz = 0x0000;

    this.sigINT = false;
    this.sigNMI = false;
    this.sigRST = false;
    this.halted = false;
    this.interruptMode = 0;
    this.iff1 = false;
    this.iff2 = false;
    this.clockMultiplier = 1;

    this.opCode = 0;
    this.prefix = OpCodePrefix.None;
    this.retExecuted = false;
    this.retnExecuted = false;
    this.stepOutAddress = -1;
    this.totalContentionDelaySinceStart = 0;
    this.contentionDelaySincePause = 0;

    this.tacts = 0;
    this.tactsAtLastStart = 0;
    this.opStartAddress = 0;
    this.frames = 0;
    this.frameTacts = 0;
    this.frameCompleted = false;
    this.setTactsInFrame(1_000_000);

    this.lastMemoryReadsCount = 0;
    this.lastMemoryWritesCount = 0;
    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
  }

  /**
   * Handles the active RESET signal of the CPU.
   */
  reset(): void {
    this.af = 0xffff;
    this.af_ = 0xffff;
    this.ir = 0x0000;
    this.pc = 0x0000;
    this.sp = 0xffff;
    this.wz = 0x0000;

    this.sigINT = false;
    this.sigNMI = false;
    this.sigRST = false;
    this.halted = false;
    this.interruptMode = 0;
    this.iff1 = false;
    this.iff2 = false;
    this.clockMultiplier = 1;

    this.opCode = 0;
    this.prefix = OpCodePrefix.None;
    this.retExecuted = false;
    this.retnExecuted = false;
    this.stepOutAddress = -1;
    this.totalContentionDelaySinceStart = 0;
    this.contentionDelaySincePause = 0;

    this.tacts = 0;
    this.tactsAtLastStart = 0;
    this.opStartAddress = 0;
    this.frames = 0;
    this.frameTacts = 0;
    this.frameCompleted = false;
    this.setTactsInFrame(1_000_000);

    this._snoozed = false;

    this.lastMemoryReadsCount = 0;
    this.lastMemoryWritesCount = 0;
    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
  }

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

  /**
   * Define what to do when CPU is snoozed. You should increment the tacts emulating the snoozing.
   */
  onSnooze(): void {
    // --- Emulate 4 NOPs
    this.tactPlusN(16);
  }

  /**
   * Checks if the next instruction to be executed is a call instruction or not
   * @return 0, if the next instruction is not a call; otherwise the length of the call instruction
   */
  getCallInstructionLength(): number {
    // --- We intentionally avoid using ReadMemory() directly
    // --- So that we can prevent false memory touching.
    var opCode = this.doReadMemory(this.pc);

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
    opCode = this.doReadMemory(this.pc + 1);
    return (opCode & 0xb4) == 0xb0 ? 2 : 0;
  }

  // --------------------------------------------------------------------------------------------------------------
  // Z80 memory and I/O management

  /**
   * Read the byte at the specified memory address.
   * @param _address 16-bit memory address
   * @return The byte read from the memory
   * Note: the default implementation always returns 0xff
   */
  doReadMemory(_address: number): number {
    return 0xff;
  }

  /**
   * This function implements the memory read delay of the CPU.
   * @param _address Memory address to read
   * Normally, it is exactly 3 T-states; however, it may be higher in particular hardware. If you do not set your
   * action, the Z80 CPU will use its default 3-T-state delay. If you use custom delay, take care that you increment
   * the CPU tacts at least with 3 T-states!
   */
  delayMemoryRead(_address: number): void {
    this.tactPlusN(3);
  }

  /**
   * Write the given byte to the specified memory address.
   * @param _address 16-bit memory address
   * @param _value Byte to write into the memory
   * Note: the default implementation does not write the memory
   */
  doWriteMemory(_address: number, _value: number): void {
    // --- Override this method in derived classes
  }

  /**
   * This function implements the memory write delay of the CPU.
   * @param _address Memory address to write
   * Normally, it is exactly 3 T-states; however, it may be higher in particular hardware. If you do not set your
   * action, the Z80 CPU will use its default 3-T-state delay. If you use custom delay, take care that you increment
   * the CPU tacts at least with 3 T-states!
   */
  delayMemoryWrite(_address: number): void {
    this.tactPlusN(3);
  }

  /**
   * This function handles address-based memory read contention.
   * @param _address Address to use for contention delay calculation
   */
  delayAddressBusAccess(_address: number): void {
    // --- Override this method in derived classes
  }

  /**
   * This function reads a byte (8-bit) from an I/O port using the provided 16-bit address.
   * @param _address 16-bit port address to read
   * When placing the CPU into an emulated environment, you must provide a concrete function that emulates the
   * I/O port read operation.
   */
  doReadPort(_address: number): number {
    // --- Override this method in derived classes
    return 0xff;
  }

  /**
   * This function implements the I/O port read delay of the CPU.
   * @param _address 16-bit port address
   * Normally, it is exactly 4 T-states; however, it may be higher in particular hardware. If you do not set your
   * action, the Z80 CPU will use its default 4-T-state delay. If you use custom delay, take care that you increment
   * the CPU tacts at least with 4 T-states!
   */
  delayPortRead(_address: number): void {
    this.tactPlusN(4);
  }

  /**
   * This function writes a byte (8-bit) to the 16-bit I/O port address provided in the first argument.
   * @param _address 16-bit port address to write
   * @param _value The value to write to the specified port
   * When placing the CPU into an emulated environment, you must provide a concrete function that emulates the
   * I/O port write operation.
   */
  doWritePort(_address: number, _value: number): void {
    // --- Override this method in derived classes
  }

  /**
   * This function implements the I/O port write delay of the CPU.
   * @param _address 16-bit port address
   * Normally, it is exactly 4 T-states; however, it may be higher in particular hardware. If you do not set your
   * action, the Z80 CPU will use its default 4-T-state delay. If you use custom delay, take care that you increment
   * the CPU tacts at least with 4 T-states!
   */
  delayPortWrite(_address: number): void {
    this.tactPlusN(4);
  }

  /**
   * Every time the CPU clock is incremented with a single T-state, this function is executed.
   * With this function, you can emulate hardware activities running simultaneously with the CPU. For example,
   * rendering the screen or sound,  handling peripheral devices, and so on.
   */
  onTactIncremented(): void {
    // --- Override this method in derived classes
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Z80 clock methods

  /**
   * This flag indicates whether the Z80 CPU works in hardware with ULA-controlled memory contention between the
   * CPU and other components.
   */
  delayedAddressBus: boolean;

  /**
   * This method increments the current CPU tacts by N.
   * @param n Number of tact increments
   */
  tactPlusN(n: number): void {
    this.tacts += n;
    this.frameTacts += n;
    if (this.frameTacts >= this.tactsInCurrentFrame) {
      this.frames++;
      this.frameTacts -= this.tactsInCurrentFrame;
      this.frameCompleted = true;
    }
    this.currentFrameTact = Math.floor(this.frameTacts / this.clockMultiplier);
    this.onTactIncremented();
  }

}
