import { IAnyCpu } from "./IAnyCpu";
import type { OpCodePrefix } from "./OpCodePrefix";

/**
 * This interface represents the behavior and state of the Z80 CPU that is available from outside by other components.
 */
export interface IZ80Cpu extends IAnyCpu {
  /**
   * The A register
   */
  a: number;

  /**
   * The F register
   */
  f: number;

  /**
   * The AF register pair
   */
  af: number;

  /**
   * The B register
   */
  b: number;

  /**
   * The C register
   */
  c: number;

  /**
   * The BC register pair
   */
  bc: number;

  /**
   * The D register
   */
  d: number;

  /**
   * The E Register;
   */
  e: number;

  /**
   * The DE register pair
   */
  de: number;

  /**
   * The H register
   */
  h: number;

  /**
   * The L register
   */
  l: number;

  /**
   * The HL register pair
   */
  hl: number;

  /**
   * The alternate AF' register pair
   */
  af_: number;

  /**
   * The alternate BC' register pair
   */
  bc_: number;

  /**
   * The alternate DE' register pair
   */
  de_: number;

  /**
   * The alternate HL' register pair
   */
  hl_: number;

  /**
   * The higher 8 bits of the IX register pair
   */
  xh: number;

  /**
   * The lower 8 bits of the IX register pair
   */
  xl: number;

  /**
   * The IX register pair
   */
  ix: number;

  /**
   * The higher 8 bits of the IY register pair
   */
  yh: number;

  /**
   * The lower 8 bits of the IY register pair
   */
  yl: number;

  /**
   * The IY register pair
   */
  iy: number;

  /**
   * The I (interrupt vector) register
   */
  i: number;

  /**
   * The R (refresh) register
   */
  r: number;

  /**
   * The IR register pair
   */
  ir: number;

  /**
   * The higher 8 bits of the WZ (MEMPTR) register
   */
  wh: number;

  /**
   * The lower 8 bits of the WZ (MEMPTR) register
   */
  wl: number;

  /**
   * The WZ (MEMPTR) register
   */
  wz: number;

  /**
   * The state of the INT signal (true: active, false: passive)
   */
  sigINT: boolean;

  /**
   * The current maskable interrupt mode (0, 1, or 2)
   */
  interruptMode: number;

  /**
   * The state of the Interrupt Enable Flip-Flop
   */
  iff1: boolean;

  /**
   * Temporary storage for Iff1.
   */
  iff2: boolean;

  /**
   * This flag indicates if the CPU is in a halted state.
   */
  halted: boolean;

  /**
   * The current prefix to consider when processing the subsequent opcode.
   */
  prefix: OpCodePrefix;

  /**
   * We need this flag to implement the step-over debugger function that continues the execution and stops when the
   * current subroutine returns to its caller. The debugger will observe the change of this flag and manage its
   * internal tracking of the call stack accordingly.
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

  /**
   * This function reads a byte (8-bit) from an I/O port using the provided 16-bit address.
   * @param address 16-bit port address to read
   * When placing the CPU into an emulated environment, you must provide a concrete function that emulates the
   * I/O port read operation.
   */
  doReadPort(address: number): number;

  /**
   * This function writes a byte (8-bit) to the 16-bit I/O port address provided in the first argument.
   * @param address 16-bit port address to write
   * @param value The value to write to the specified port
   * When placing the CPU into an emulated environment, you must provide a concrete function that emulates the
   * I/O port write operation.
   */
  doWritePort(address: number, value: number): void;

  /**
   * Indicates if the CPU is currently snoozed
   */
  isCpuSnoozed(): boolean;

  /**
   * Puts the CPU into snoozed state
   */
  snoozeCpu(): void;
}
