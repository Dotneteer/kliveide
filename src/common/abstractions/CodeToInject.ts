import type { UnitTestLabels } from "@common/unit-tests/discovery";

/**
 * Represents a code to inject into the virtual machine.
 */
export interface CodeToInject {
  model: string;
  entryAddress?: number;
  subroutine?: boolean;
  segments: InjectedSegment[];
  options: { [key: string]: boolean };
  /**
   * Debug one unit test (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D12): after the injection the controller
   * runs the init code, patches the wrapper's CALL with the test's address and starts the debugger
   * at the wrapper.
   */
  unitTest?: UnitTestDebugInfo;
  /**
   * A tokenised Sinclair BASIC program instead of machine code (`dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md`
   * D2, D6): the `Inject` step puts it where LOAD puts one, then the flow starts the editor and, for
   * Run, types RUN. `segments` is empty.
   */
  basicProgram?: BasicProgramToInject;
}

/** A BASIC program to put at PROG */
export type BasicProgramToInject = {
  /** The program's lines as the ROM stores them */
  bytes: number[];
  /** Type RUN (Run) or leave the program at the editor (Inject) */
  run: boolean;
  /** RUN's line: `RUN n` instead of `RUN` */
  autostart?: number;
};

/** What the controller needs to debug one unit test */
export type UnitTestDebugInfo = {
  /** The test's id, for the stop messages */
  id: string;
  /** The test's first instruction */
  testAddress: number;
  testPartition?: number;
  /** The runner's labels */
  labels: UnitTestLabels;
  /** Stop at the test's first instruction (`unitTests.stopAtStart`, default on) */
  stopAtStart: boolean;
};

/**
 * A single segment of the code compilation
 */
interface InjectedSegment {
  /**
   * The bank of the segment
   */
  bank?: number;

  /**
   * Start offset used for banks
   */
  bankOffset: number;

  /**
   * Start address of the compiled block
   */
  startAddress: number;

  /**
   * Emitted Z80 binary code
   */
  emittedCode: number[];
}
