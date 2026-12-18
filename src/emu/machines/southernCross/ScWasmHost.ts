import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { EmulatedKeyStroke, tactsPast, toTactCounter } from "@emu/structs/EmulatedKeyStroke";
import { Z80MachineBase } from "../Z80MachineBase";
import { ScKeyCode } from "./ScKeyCode";
import { scKeyMappings } from "./ScKeyMappings";
import {
  type ScPlacement,
  describeScPlacementProblem,
  isScPlacementProblem,
  placeScCode
} from "@common/southernCross/codePlacement";
import { SC_CLOCK_FAST, SC_MON_ADRESS, SC_MON_KEY_POLL, SC_RAM_END, SC_RAM_START, SC_ROM_END, SC_ROM_START, SC_TACTS_IN_FRAME } from "./scMachineInfo";

/**
 * The host side of a Southern Cross whose hardware is emulated in the WASM core: the clock and frame
 * units, the keypad mapping and the emulated keystroke queue, the partition and ROM metadata. It follows
 * the HT-1080Z host (`Ht1080zWasmHost.ts`; `dev/plans/SOUTHERN_CROSS_PLAN.md` §5.3).
 *
 * The emulating subclass supplies memory, ports, keys, the front panel and the frame loop.
 */
export abstract class ScWasmHost extends Z80MachineBase {
  /** The key strokes to emulate (the IDE's typing, Run's Fn 0) */
  protected readonly emulatedKeyStrokes: EmulatedKeyStroke[] = [];

  constructor(
    public readonly machineId: string,
    public readonly modelInfo?: MachineModel,
    config?: MachineConfigSet,
    protected readonly messenger?: MessengerBase
  ) {
    super(config ?? modelInfo?.config ?? {});
    this.baseClockFrequency = SC_CLOCK_FAST;
    this.clockMultiplier = 1;
  }

  /**
   * The reset, and the end of every power-on (`hardReset` resets too). The frame length is set here:
   * `MachineCpuState.hardReset` leaves it at 1,000,000 tacts, and the controller paces the UI by it.
   */
  reset(): void {
    super.reset();
    this.clockMultiplier = this.targetClockMultiplier;
    this.executionContext.lastTerminationReason = null;
    this.emulatedKeyStrokes.length = 0;
    this.setTactsInFrame(SC_TACTS_IN_FRAME);
  }

  // ==========================================================================================
  // Machine identity and metadata

  get romId(): string {
    return this.machineId;
  }

  get isOsInitialized(): boolean {
    return true;
  }

  getSelectedRomPage(): number {
    return 0;
  }

  getSelectedRamBank(): number {
    return 0;
  }

  /** The 64K address space as 8 8K pages: the ROM is the first ($0000-$1FFF) */
  getRomFlags(): boolean[] {
    return [0, 1, 2, 3, 4, 5, 6, 7].map((page) => page === 0);
  }

  getMemoryPartition(_index: number): Uint8Array {
    return new Uint8Array(0x2000);
  }

  getCurrentPartitions(): number[] {
    return [];
  }

  getCurrentPartitionLabels(): string[] {
    return [];
  }

  parsePartitionLabel(_label: string): number | undefined {
    return undefined;
  }

  getPartitionLabels(): Record<number, string> {
    return {};
  }

  /** The ROM and the RAM as one disassembly section each; nothing is decoded at $4000-$FFFF */
  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [
      { startAddress: SC_ROM_START, endAddress: SC_ROM_END, sectionType: MemorySectionType.Disassemble },
      { startAddress: SC_RAM_START, endAddress: SC_RAM_END, sectionType: MemorySectionType.Disassemble }
    ];
  }

  // ==========================================================================================
  // Keypad

  getKeyCodeSet(): KeyCodeSet {
    return ScKeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return scKeyMappings;
  }

  /**
   * Plays the queued key strokes one entry at a time, each pressed from its start tact to its end
   * tact. Tact points are compared by their distance from the 32-bit counter (`tactsPast`).
   */
  emulateKeystroke(): void {
    if (this.emulatedKeyStrokes.length === 0) return;
    const keyStroke = this.emulatedKeyStrokes[0];
    if (tactsPast(this.tacts, keyStroke.startTact) < 0) return;
    const keys = [keyStroke.primaryCode, keyStroke.secondaryCode, keyStroke.ternaryCode].filter(
      (k): k is number => k !== undefined
    );
    if (tactsPast(this.tacts, keyStroke.endTact) > 0) {
      keys.forEach((k) => this.setKeyStatus(k, false));
      this.emulatedKeyStrokes.shift();
      return;
    }
    keys.forEach((k) => this.setKeyStatus(k, true));
  }

  queueKeystroke(frameOffset: number, frames: number, primary: number, secondary?: number, ternary?: number): void {
    const frameTacts = this.tactsInFrame * this.clockMultiplier;
    const startTact = this.tacts + frameOffset * frameTacts;
    const endTact = startTact + frames * frameTacts;
    this.emulatedKeyStrokes.push(
      new EmulatedKeyStroke(toTactCounter(startTact), toTactCounter(endTact), primary, secondary, ternary)
    );
  }

  getKeyQueueLength(): number {
    return this.emulatedKeyStrokes.length;
  }

  // ==========================================================================================
  // Code injection (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5, D11)

  /** Where the code goes, or an error naming the problem (`common/southernCross/codePlacement.ts`) */
  placeCode(codeToInject: CodeToInject): ScPlacement {
    const placement = placeScCode(codeToInject.segments, codeToInject.entryAddress);
    if (isScPlacementProblem(placement)) throw new Error(describeScPlacementProblem(placement));
    return placement;
  }

  /**
   * Run and Debug do what a learner does: wait for the monitor's key poll, write the code and the
   * entry address (ADRESS), then press Fn and 0, the monitor's GO. The program starts with the stack
   * and the RET the monitor gives it.
   */
  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    return [
      { type: "ReachExecPoint", rom: 0, execPoint: SC_MON_KEY_POLL, message: "The monitor waits for a key" },
      { type: "Inject" },
      { type: "QueueKey", primary: ScKeyCode.Fn, wait: 0 },
      { type: "QueueKey", primary: ScKeyCode.N0, delayFrames: 8, wait: 0 },
      { type: "Start" },
      { type: "WaitKeyQueue" },
      { type: "KeepPc", message: "Fn 0 (GO) pressed" }
    ];
  }

  /** Writes the code where it was assembled and the entry into the monitor's ADRESS; returns the entry */
  injectCodeToRun(codeToInject: CodeToInject): number {
    const placement = this.placeCode(codeToInject);
    for (const segment of placement.segments) {
      for (let i = 0; i < segment.emittedCode.length; i++) {
        this.doWriteMemory((segment.startAddress + i) & 0xffff, segment.emittedCode[i]);
      }
    }
    this.doWriteMemory(SC_MON_ADRESS, placement.entry & 0xff);
    this.doWriteMemory(SC_MON_ADRESS + 1, placement.entry >> 8);
    return placement.entry;
  }

}
