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
import { SC_CLOCK_FAST, SC_RAM_END, SC_RAM_START, SC_ROM_END, SC_ROM_START, SC_TACTS_IN_FRAME } from "./scMachineInfo";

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
  // Code injection: milestone (e) (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.5, D11)

  async getCodeInjectionFlow(_model: string): Promise<CodeInjectionFlow> {
    throw new Error("Running code on the Southern Cross is not supported yet.");
  }

  injectCodeToRun(_codeToInject: CodeToInject): number {
    throw new Error("Running code on the Southern Cross is not supported yet.");
  }
}
