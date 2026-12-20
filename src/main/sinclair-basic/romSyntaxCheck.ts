import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { SinclairBasicModel } from "@common/basic/sinclairListing";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { SpectrumKeyCode } from "@emu/machines/zxSpectrum/SpectrumKeyCode";
import { playInjectionFlow, runFrames } from "@common/headless/frameRunner";
import { BASIC_SYSVARS } from "@common/basic/basicProgramImage";
import { P3_ROM_SETS, type P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";

/*
 * The ROM's own syntax check of a BASIC line (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D4.2, §4.1.3,
 * §4.1.5): the line goes into E_LINE of a headless machine, the ROM's line check runs, and the ROM
 * says whether it is correct and, if so, what bytes typing it would store (its own hidden numbers).
 *
 * - **48 BASIC** (the 48K core): MAIN calls CHECK_LINE ($1B17) at $12B4 and goes on at $12B7, on
 *   success and on a syntax error alike (ERR_SP points at that CALL's return slot).
 * - **128 BASIC** (the 128K core, ROM 0): LINE_ENTER ($026B) sets up its own error return and calls
 *   ROM 0's CHECK_LINE, which knows SPECTRUM and PLAY; both outcomes end at ENTER_HANDLER ($02BA).
 *   The state LINE_ENTER needs (banks, stack) is the editor's own: the machine types a line and
 *   ENTER once, and every check starts from the SP it had there.
 * - **+3 BASIC** (the +2A/+3 core, with the emulated machine's own ROM set): the same pair in the +3's
 *   ROM 1, the syntax ROM, at the set's own addresses (`P3RomSet.lineEnter`, `enterHandler`). Its
 *   check knows the +3's disk commands (`CAT "a:"`, `ERASE`, `MOVE`, `COPY ... TO`, `FORMAT`),
 *   which the 128K's ROM refuses.
 *
 * After the check, ERR_NR is $FF for a correct line, and E_LINE holds the ROM's bytes; otherwise
 * X_PTR points at the error in those bytes (hidden numbers before it already inserted).
 */

/** The 48K ROM: MAIN's `CALL CHECK_LINE` and the instruction after it */
export const SP48_CHECK_LINE_CALL = 0x12b4;
export const SP48_CHECK_LINE_DONE = 0x12b7;
/** The 128K's ROM 0: LINE_ENTER and ENTER_HANDLER, where both outcomes end */
export const SP128_LINE_ENTER = 0x026b;
export const SP128_ENTER_HANDLER = 0x02ba;

const ERR_NR = 0x5c3a;
const X_PTR = 0x5c5f;

/** How long one check may run before it counts as stuck */
const CHECK_MAX_FRAMES = 25;

/** The part of a headless Spectrum the check drives */
export type RomCheckMachine = {
  pc: number;
  sp: number;
  readonly frameJustCompleted: boolean;
  executionContext: {
    frameTerminationMode: FrameTerminationMode;
    debugStepMode: DebugStepMode;
    terminationPoint?: number;
    terminationPartition?: number;
  };
  executeMachineFrame(): FrameTerminationMode;
  doReadMemory(address: number): number;
  doWriteMemory(address: number, value: number): void;
  setKeyStatus(key: number, isDown: boolean): void;
  getCurrentPartitions(): number[];
  getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow>;
  queueKeystroke?(frameOffset: number, frames: number, primary: number, secondary?: number, ternary?: number): void;
  getKeyQueueLength?(): number;
};

/** What the ROM made of a line */
export type RomCheckResult =
  /** Correct: the body as typing it stores it (hidden numbers and DEF FN slots, ENTER last) */
  | { kind: "ok"; bytes: number[] }
  /** Refused: the report code (ERR_NR + 1, 11 for Nonsense in BASIC), and the error's offset in the typed body */
  | { kind: "error"; report: number; offset: number }
  /** The check did not come back: the machine is reset and the line is not judged */
  | { kind: "unchecked" };

/**
 * The machines the checker uses: `sp48` for 48 BASIC, `sp128` for 128 BASIC, `spp3e` with a ROM set
 * for +3 BASIC
 */
export type RomCheckMachineFactory = (machineId: "sp48" | "sp128" | "spp3e", p3RomSet?: P3RomSetId) => Promise<RomCheckMachine>;

type Station = { machine: RomCheckMachine; sp: number; entry: number; done: number; rom?: number };

/**
 * Checks BASIC lines with the ROM. Each dialect's machine is booted once, the first time it is
 * needed; the results are kept per line text.
 */
export class RomSyntaxChecker {
  /** By dialect: `48`, `128`, or `p3:<ROM set>` */
  private readonly stations = new Map<string, Promise<Station>>();
  private readonly cache = new Map<string, RomCheckResult>();

  constructor (private readonly createMachine: RomCheckMachineFactory, private readonly cacheLimit = 5000) {}

  /**
   * Checks one line
   * @param model The dialect: 48 or 128 BASIC
   * @param number The line number (the ROM reads it as typed)
   * @param typed The body as typed: tokens without hidden numbers, ENTER last
   * @param p3RomSet For 128 BASIC on the +2A/+3: the machine's ROM set, whose own ROM checks the line
   */
  async checkLine (model: SinclairBasicModel, number: number, typed: number[], p3RomSet?: P3RomSetId): Promise<RomCheckResult> {
    const dialect = model === 128 && p3RomSet ? `p3:${p3RomSet}` : String(model);
    const key = `${dialect}:${typed.join(",")}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const station = await this.station(dialect);
    let result: RomCheckResult;
    try {
      result = check(station, number, typed);
    } catch {
      // --- A machine that lost its way is booted again for the next line
      this.stations.delete(dialect);
      result = { kind: "unchecked" };
    }
    if (result.kind !== "unchecked") {
      if (this.cache.size >= this.cacheLimit) this.cache.clear();
      this.cache.set(key, result);
    }
    return result;
  }

  private station (dialect: string): Promise<Station> {
    let station = this.stations.get(dialect);
    if (!station) {
      station = dialect === "48"
        ? this.boot48()
        : dialect === "128"
          ? this.boot128()
          : this.bootP3(dialect.slice(3) as P3RomSetId);
      // --- A failed boot is tried again next time
      station.catch(() => this.stations.delete(dialect));
      this.stations.set(dialect, station);
    }
    return station;
  }

  private async boot48 (): Promise<Station> {
    const machine = await this.createMachine("sp48");
    playInjectionFlow(machine, await machine.getCodeInjectionFlow("sp48"), { stopAtInject: true });
    return { machine, sp: machine.sp, entry: SP48_CHECK_LINE_CALL, done: SP48_CHECK_LINE_DONE };
  }

  private async boot128 (): Promise<Station> {
    const machine = await this.createMachine("sp128");
    playInjectionFlow(machine, await machine.getCodeInjectionFlow("sp128"), { stopAtInject: true });
    enterOneLine(machine, SP128_LINE_ENTER, 0);
    return { machine, sp: machine.sp, entry: SP128_LINE_ENTER, done: SP128_ENTER_HANDLER, rom: 0 };
  }

  private async bootP3 (romSet: P3RomSetId): Promise<Station> {
    const { lineEnter, enterHandler } = P3_ROM_SETS[romSet];
    const machine = await this.createMachine("spp3e", romSet);
    playInjectionFlow(machine, await machine.getCodeInjectionFlow("spp3e"), { stopAtInject: true });
    enterOneLine(machine, lineEnter, 1);
    return { machine, sp: machine.sp, entry: lineEnter, done: enterHandler, rom: 1 };
  }
}

/**
 * The editor's own way to its LINE_ENTER: a line typed, ENTER held until it gets there, so the banks
 * and the stack are the editor's
 */
function enterOneLine (machine: RomCheckMachine, lineEnter: number, rom: number): void {
  runFrames(machine, 30);
  machine.setKeyStatus(SpectrumKeyCode.N1, true);
  runFrames(machine, 3);
  machine.setKeyStatus(SpectrumKeyCode.N1, false);
  runFrames(machine, 3);
  machine.setKeyStatus(SpectrumKeyCode.Enter, true);
  runTo(machine, lineEnter, rom, 100);
  machine.setKeyStatus(SpectrumKeyCode.Enter, false);
}

/** One line through the ROM's check */
function check (station: Station, number: number, typed: number[]): RomCheckResult {
  const { machine } = station;
  const peekWord = (address: number) => machine.doReadMemory(address) | (machine.doReadMemory(address + 1) << 8);
  const pokeWord = (address: number, value: number) => {
    machine.doWriteMemory(address, value & 0xff);
    machine.doWriteMemory(address + 1, (value >> 8) & 0xff);
  };

  // --- The edit line: the number as typed, the body, the end mark
  const digits = Array.from(String(number), (c) => c.charCodeAt(0));
  const line = [...digits, ...typed, 0x80];
  const eLine = peekWord(BASIC_SYSVARS.E_LINE);
  line.forEach((b, i) => machine.doWriteMemory(eLine + i, b));
  const worksp = eLine + line.length;
  pokeWord(BASIC_SYSVARS.K_CUR, worksp - 2);
  pokeWord(BASIC_SYSVARS.WORKSP, worksp);
  pokeWord(BASIC_SYSVARS.STKBOT, worksp);
  pokeWord(BASIC_SYSVARS.STKEND, worksp);
  pokeWord(X_PTR, 0);
  machine.doWriteMemory(ERR_NR, 0xff);

  machine.sp = station.sp;
  machine.pc = station.entry;
  runTo(machine, station.done, station.rom, CHECK_MAX_FRAMES);

  // --- What the ROM left in the edit line: the number's digits, the body to its ENTER
  const end = peekWord(BASIC_SYSVARS.WORKSP);
  const stored: number[] = [];
  for (let a = eLine + digits.length; a < end; a++) stored.push(machine.doReadMemory(a));
  const enter = stored.lastIndexOf(0x0d);
  const bytes = stored.slice(0, enter + 1);

  const report = machine.doReadMemory(ERR_NR);
  if (report === 0xff) return { kind: "ok", bytes };
  const at = peekWord(X_PTR) - eLine - digits.length;
  return { kind: "error", report: (report + 1) & 0xff, offset: typedOffsetOf(bytes, typed, at) };
}

/**
 * Where a place in the ROM's bytes is in the typed body: the ROM's bytes are the typed ones with
 * hidden numbers (`0E` and five bytes) inserted
 */
export function typedOffsetOf (romBytes: number[], typed: number[], romOffset: number): number {
  let i = 0;
  let j = 0;
  while (j < romOffset && j < romBytes.length && i < typed.length) {
    if (romBytes[j] === 0x0e && typed[i] !== 0x0e) {
      j += 6;
      continue;
    }
    i++;
    j++;
  }
  return Math.min(i, Math.max(typed.length - 1, 0));
}

/**
 * Runs until PC reaches the address, stopping before it executes; with `rom`, only while that ROM is
 * paged in at $0000 (ROM addresses repeat across the 128K's ROMs)
 */
function runTo (machine: RomCheckMachine, address: number, rom: number | undefined, maxFrames: number): void {
  const ctx = machine.executionContext;
  ctx.frameTerminationMode = FrameTerminationMode.UntilExecutionPoint;
  ctx.terminationPoint = address & 0xffff;
  ctx.terminationPartition = undefined;
  try {
    for (let frames = 0; frames < maxFrames; ) {
      if (machine.executeMachineFrame() === FrameTerminationMode.UntilExecutionPoint) {
        // --- ROM n is partition -(n + 1)
        if (rom === undefined || machine.getCurrentPartitions()[0] === -(rom + 1)) return;
        // --- The address in another ROM: step past it and go on
        ctx.frameTerminationMode = FrameTerminationMode.Normal;
        ctx.debugStepMode = DebugStepMode.StepInto;
        try {
          machine.executeMachineFrame();
        } finally {
          ctx.debugStepMode = DebugStepMode.NoDebug;
          ctx.frameTerminationMode = FrameTerminationMode.UntilExecutionPoint;
        }
      }
      if (machine.frameJustCompleted) frames++;
    }
    throw new Error(`$${address.toString(16)} was not reached in ${maxFrames} frames`);
  } finally {
    ctx.frameTerminationMode = FrameTerminationMode.Normal;
    ctx.terminationPoint = undefined;
  }
}
