import type { IAnyCpu } from "../abstractions/IAnyCpu";

/**
 * The CPU-neutral state a machine host keeps beside its WASM core: the clock and frame counters, the
 * debugger's step-out target and last memory accesses, and the reset of all of them
 * (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.2).
 *
 * The CPU itself runs in the core. A CPU-specific base adds the register file the host mirrors
 * (`Z80MachineBase` the Z80's); `WasmMachineBase`, between the two, adds everything else a machine
 * host shares.
 */
export abstract class MachineCpuState implements IAnyCpu {
  private _tactsInFrame: number;

  /** The program counter, from the CPU-specific register file */
  abstract get pc(): number;
  abstract set pc(value: number);

  /** The stack pointer, from the CPU-specific register file */
  abstract get sp(): number;
  abstract set sp(value: number);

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
   * The number of clock cycles elapsed since the last reset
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
   * The number of clock cycles within the current frame
   */
  frameTacts: number;

  /**
   * Get the current frame tact within the machine frame being executed.
   */
  currentFrameTact: number;

  /**
   * Get the number of clock cycles in the current machine frame, which have a higher clock multiplier than 1.
   */
  tactsInCurrentFrame: number;

  /**
   * Signs if the current frame has been completed
   */
  frameCompleted: boolean;

  /**
   * Get the number of clock cycles in a machine frame.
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
   * Get the number of clock cycles in a display line: -1 when the machine does not say (the ZX Spectrum's
   * hosts do)
   */
  get tactsInDisplayLine(): number {
    return -1;
  }

  /**
   * The last fetched opcode. If an instruction is prefixed, it contains the prefix or the opcode following the
   * prefix, depending on which was fetched last.
   */
  opCode: number;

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
   * Checks if the next instruction to be executed is a call (for step-over)
   * @return 0, if the next instruction is not a call; otherwise the length of the call instruction
   */
  abstract getCallInstructionLength(): number;

  /**
   * Pushes a return address the way the CPU's call instruction does, so an injected routine returns to
   * `address` (the code injection's `SetReturn` step)
   */
  abstract pushReturnAddress(address: number): void;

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
  // Debugging support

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

  // ----------------------------------------------------------------------------------------------------------------
  // Reset

  /**
   * Resets the clock, frame and debugger state: the part of a reset every CPU shares. A CPU-specific base
   * resets its registers, then calls this through `super.hardReset()` / `super.reset()`.
   */
  protected resetCpuState(): void {
    this.clockMultiplier = 1;
    this.opCode = 0;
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
  }

  /**
   * Executes a hard reset as if the machine and the CPU had just been turned on.
   */
  hardReset(): void | Promise<void> {
    this.resetCpuState();
  }

  /**
   * Handles the active RESET signal of the CPU.
   */
  reset(): void {
    this.resetCpuState();
  }

  // ----------------------------------------------------------------------------------------------------------------
  // Memory access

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
   * Write the given byte to the specified memory address.
   * @param _address 16-bit memory address
   * @param _value Byte to write into the memory
   * Note: the default implementation does not write the memory
   */
  doWriteMemory(_address: number, _value: number): void {
    // --- Override this method in derived classes
  }
}
