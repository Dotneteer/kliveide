import type { SysVar } from "@abstractions/SysVar";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { ISpectrumPsgDevice } from "@emu/machines/zxSpectrum/ISpectrumPsgDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";

import { TapeMode } from "@emu/abstractions/TapeMode";
import { SpectrumBeeperDevice } from "../BeeperDevice";
import { CommonScreenDevice } from "../CommonScreenDevice";
import { KeyboardDevice } from "../zxSpectrum/SpectrumKeyboardDevice";
import { AUDIO_SAMPLE_RATE, REWIND_REQUESTED, TAPE_MODE, TAPE_SAVER } from "../machine-props";
import { TapeDevice, TapeSaver } from "../tape/TapeDevice";
import {
  SP128_MAIN_WAITING_LOOP,
  SP128_RETURN_TO_EDITOR,
  SP48_MAIN_ENTRY,
  SP_KEY_WAIT,
  ZxSpectrumBase
} from "../ZxSpectrumBase";
import { SpectrumKeyCode } from "@emu/machines/zxSpectrum/SpectrumKeyCode";
import { toHexa4 } from "@renderer/appIde/services/ide-commands";
import { zxSpectrum48SysVars } from "../zxSpectrum48/ZxSpectrum48SysVars";
import { zxSpectrum128SysVars } from "./ZxSpectrum128SysVars";
import { WasmFloatingBusDevice, WasmSpectrumPsgDevice } from "../zxSpectrum/WasmSpectrumSupport";

import { menuTapeLoadFlow } from "../tapeLoadFlows";
import { getSp128Timing, type Sp128Timing } from "./sp128Timings";
import { MC_DISK_SUPPORT, MC_DIVMMC, MC_INTERFACE1, MC_SP128_TIMING } from "@common/machines/constants";
import { divMmcPartitionLabels } from "../zxSpectrum/divmmc/divMmcCoreBridge";
import { injectBasicProgram } from "@emu/machines/zxSpectrum/basicProgramFlow";

/**
 * The model's configuration under the project's: the project's own settings win, except the timing,
 * which is what the model *is* - a 128K project's config must not turn the Pentagon model into a
 * 128K, or the other way round. Without a model (a project from before the 128K had models) the
 * config decides, and no timing key means the 128K.
 */
export function mergeZxSpectrum128Config(model?: MachineModel, config?: MachineConfigSet): MachineConfigSet {
  const merged = { ...(model?.config ?? {}), ...(config ?? {}) };
  const timing = model?.config?.[MC_SP128_TIMING];
  if (timing !== undefined) merged[MC_SP128_TIMING] = timing;
  return merged;
}

export abstract class ZxSpectrum128WasmHost extends ZxSpectrumBase {
  /** "sp128"; the Scorpion ZS-256 runs on this core under its own id */
  readonly machineId: string = "sp128";
  selectedRom = 0;
  selectedBank = 0;
  pagingEnabled = true;
  useShadowScreen = false;
  psgDevice: ISpectrumPsgDevice;

  /** The timing the machine runs: the 128K's or the Pentagon's (`MC_SP128_TIMING`) */
  readonly timing: Sp128Timing;

  /**
   * The model has the Beta 128 disk interface (the Pentagon: `MC_DISK_SUPPORT`). It works only with a
   * TR-DOS ROM, which the user supplies (`dev/plans/BETA128_TRDOS_PLAN.md` Q1).
   */
  get beta128Model(): boolean {
    const drives = this.config?.[MC_DISK_SUPPORT];
    return (this.timing.id === "pentagon" || this.timing.id === "scorpion") && typeof drives === "number" && drives > 0;
  }

  /**
   * The model has a DivMMC (`MC_DIVMMC`): the 128K's own timing only - not the Pentagon or the
   * Scorpion (DISK_IMAGES_AND_FILE_SYSTEMS_PLAN decision). It needs the user's esxDOS ROM.
   */
  get divMmcModel(): boolean {
    return this.timing.id === "sp128" && !!this.config?.[MC_DIVMMC];
  }

  /**
   * The model has a ZX Interface 1 (`MC_INTERFACE1`, MICRODRIVE_PLAN Q2): the 128K's own timing only,
   * never with the DivMMC (Q4)
   */
  get interface1Model(): boolean {
    return this.timing.id === "sp128" && !!this.config?.[MC_INTERFACE1] && !this.divMmcModel;
  }

  constructor(_modelInfo?: MachineModel, config?: MachineConfigSet) {
    super(mergeZxSpectrum128Config(_modelInfo, config));
    this.timing = getSp128Timing(this.config);
    this.baseClockFrequency = this.timing.clockHz;
    this.clockMultiplier = 1;
    this.keyboardDevice = new KeyboardDevice(this);
    this.screenDevice = new CommonScreenDevice(this, this.timing.screen);
    this.beeperDevice = new SpectrumBeeperDevice(this);
    this.psgDevice = new WasmSpectrumPsgDevice(
      this,
      (name, ...args) => this.readPsgExport(name, ...args),
      index => this.writePsgIndex(index),
      value => this.writePsgValue(value)
    );
    this.floatingBusDevice = new WasmFloatingBusDevice(this, () => this.doReadPort(0x00ff));
    this.tapeDevice = new TapeDevice(this);
    this.reset();
  }

  dispose(): void {
    this.keyboardDevice?.dispose();
    this.screenDevice?.dispose();
    this.beeperDevice?.dispose();
    this.psgDevice?.dispose();
    this.floatingBusDevice?.dispose();
    this.tapeDevice?.dispose();
  }

  hardReset(): void {
    super.hardReset();
    this.reset();
  }

  reset(): void {
    super.reset();
    this.selectedRom = 0;
    this.selectedBank = 0;
    this.pagingEnabled = true;
    this.useShadowScreen = false;
    this.keyboardDevice.reset();
    this.screenDevice.reset();
    this.beeperDevice.reset();
    this.psgDevice.reset();
    const audioRate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof audioRate === "number") {
      this.beeperDevice.setAudioSampleRate(audioRate);
      this.psgDevice.setAudioSampleRate(audioRate);
    }
    this.floatingBusDevice.reset();
    this.tapeDevice.reset();
    this.setMachineProperty(TAPE_MODE, TapeMode.Passive);
    this.setMachineProperty(TAPE_SAVER, new TapeSaver(this.tapeDevice as TapeDevice));
    this.setMachineProperty(REWIND_REQUESTED);
    this.clockMultiplier = this.targetClockMultiplier;
    this.executionContext.lastTerminationReason = null;
    this.lastRenderedFrameTact = 0;
    this.emulatedKeyStrokes.length = 0;
  }

  get isSpectrum48RomSelected(): boolean {
    return this.selectedRom === 1;
  }

  /** ROM pages: the 128K's two, and the Pentagon's TR-DOS ROM ("R2") with the Beta 128 */
  private get romPageCount(): number {
    return this.beta128Model ? 3 : 2;
  }

  parsePartitionLabel(label: string): number | undefined {
    if (this.interface1Model && label.trim().toUpperCase() === "IF") return IF1_PARTITION;
    return parseSpectrumPartitionLabel(label, this.romPageCount);
  }

  getPartitionLabels(): Record<number, string> {
    return {
      ...(this.divMmcModel ? divMmcPartitionLabels() : {}),
      ...(this.beta128Model ? { [-3]: "R2" } : {}),
      ...(this.interface1Model ? { [IF1_PARTITION]: "IF" } : {}),
      [-2]: "R1",
      [-1]: "R0",
      0: "B0",
      1: "B1",
      2: "B2",
      3: "B3",
      4: "B4",
      5: "B5",
      6: "B6",
      7: "B7"
    };
  }

  getPartitionDescriptions(): Record<number, string> {
    const descriptions = buildSpectrumPartitionDescriptions(2);
    if (this.beta128Model) descriptions[-3] = "TR-DOS ROM";
    if (this.interface1Model) descriptions[IF1_PARTITION] = "Interface 1 ROM";
    return descriptions;
  }

  getCurrentPartitionLabels(): string[] {
    const labels = this.getPartitionLabels();
    return this.getCurrentPartitions().map(partition => labels[partition] ?? "");
  }

  getRomFlags(): boolean[] {
    return [true, true, false, false, false, false, false, false];
  }

  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    if (model === "sp48") {
      return [
        {
          type: "ReachExecPoint",
          rom: 0,
          execPoint: SP128_MAIN_WAITING_LOOP,
          message: `Main execution cycle point reached (ROM0/$${toHexa4(SP128_MAIN_WAITING_LOOP)})`
        },
        { type: "Start" },
        { type: "QueueKey", primary: SpectrumKeyCode.N6, secondary: SpectrumKeyCode.CShift, wait: SP_KEY_WAIT, message: "Arrow down" },
        { type: "QueueKey", primary: SpectrumKeyCode.N6, secondary: SpectrumKeyCode.CShift, wait: SP_KEY_WAIT, message: "Arrow down" },
        { type: "QueueKey", primary: SpectrumKeyCode.N6, secondary: SpectrumKeyCode.CShift, wait: SP_KEY_WAIT, message: "Arrow down" },
        { type: "QueueKey", primary: SpectrumKeyCode.Enter, wait: 0, message: "Enter" },
        {
          type: "ReachExecPoint",
          rom: 1,
          execPoint: SP48_MAIN_ENTRY,
          message: `Main execution cycle point reached (ROM1/$${toHexa4(SP48_MAIN_ENTRY)})`
        },
        { type: "Inject" },
        { type: "SetReturn", returnPoint: SP48_MAIN_ENTRY }
      ];
    }
    if (model === "sp128") {
      return [
        {
          type: "ReachExecPoint",
          rom: 0,
          execPoint: SP128_MAIN_WAITING_LOOP,
          message: `Main execution cycle point reached (ROM0/$${toHexa4(SP128_MAIN_WAITING_LOOP)})`
        },
        { type: "Start" },
        { type: "QueueKey", primary: SpectrumKeyCode.N6, secondary: SpectrumKeyCode.CShift, wait: SP_KEY_WAIT, message: "Arrow down" },
        { type: "QueueKey", primary: SpectrumKeyCode.Enter, wait: 0, message: "Enter" },
        // --- The 128 BASIC editor runs in ROM 0 (labelled ROM 1 before the Pentagon's tests, which
        // --- check the ROM, found it; the core matches the PC alone, so the label never mattered)
        {
          type: "ReachExecPoint",
          rom: 0,
          execPoint: SP128_RETURN_TO_EDITOR,
          message: `Main execution cycle point reached (ROM0/$${toHexa4(SP128_RETURN_TO_EDITOR)})`
        },
        { type: "Inject" },
        { type: "SetReturn", returnPoint: SP128_RETURN_TO_EDITOR }
      ];
    }
    throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
  }

  /** Resets to the start-up menu and chooses Tape Loader (`tapeLoadFlows.ts`) */
  getTapeLoadFlow(): CodeInjectionFlow {
    return menuTapeLoadFlow(SP128_MAIN_WAITING_LOOP, "Tape Loader");
  }

  injectCodeToRun(codeToInject: CodeToInject): number {
    // --- A BASIC program goes where LOAD puts one; the editor goes on where it was
    if (codeToInject.basicProgram) {
      injectBasicProgram(this, codeToInject.basicProgram);
      return this.pc;
    }
    injectSpectrumCode(this, codeToInject);
    return codeToInject.entryAddress ?? codeToInject.segments[0].startAddress;
  }

  get sysVars(): SysVar[] {
    return [...zxSpectrum128SysVars, ...zxSpectrum48SysVars];
  }

  protected abstract readPsgExport(name: string, ...args: number[]): number | undefined;
  protected abstract writePsgIndex(index: number): void;
  protected abstract writePsgValue(value: number): void;
}

/** The Interface 1's ROM as a partition while it is paged in (`sp128GetCurrentPartition`, MICRODRIVE_PLAN) */
export const IF1_PARTITION = -4;

/**
 * Descriptions for a Spectrum-family machine: `R0` -> "ROM 0", `B0` -> "Bank 0".
 *
 * Presentation only — the labels stay the identity. Shared by the 128K and the +2/+3E, which differ
 * only in how many ROM pages they have.
 * @param romCount Number of ROM pages the machine exposes
 */
export function buildSpectrumPartitionDescriptions(romCount: number): Record<number, string> {
  const descriptions: Record<number, string> = {};
  for (let rom = 0; rom < romCount; rom++) {
    descriptions[-rom - 1] = `ROM ${rom}`;
  }
  for (let bank = 0; bank < 8; bank++) {
    descriptions[bank] = `Bank ${bank}`;
  }
  return descriptions;
}

export function parseSpectrumPartitionLabel(label: string, romCount: number): number | undefined {
  if (!label) return undefined;
  let isRom = false;
  const normalized = label.trim().toUpperCase();
  if (normalized.startsWith("R")) {
    isRom = true;
  } else if (!normalized.startsWith("B")) {
    return undefined;
  }
  const index = normalized.substring(1);
  if (!index.match(/^\d+$/)) {
    return undefined;
  }
  const partition = isRom ? -parseInt(index, 10) - 1 : parseInt(index, 10);
  return partition >= -romCount && partition < 8 ? partition : undefined;
}

/**
 * Writes injected code into a 128K-family machine. Straight to memory (`doWriteMemory`): injecting
 * takes no contention and no machine time, which the contended `writeMemory` added to the TypeScript
 * side's T-state counter only (`ZxSpectrumBase.injectCodeToRun`).
 */
export function injectSpectrumCode(machine: ZxSpectrumBase, codeToInject: CodeToInject): void {
  if (!codeToInject.options.noCls) {
    for (let addr = 0x4000; addr < 0x5800; addr++) {
      machine.doWriteMemory(addr, 0);
    }
    for (let addr = 0x5800; addr < 0x5b00; addr++) {
      machine.doWriteMemory(addr, 0x38);
    }
  }
  for (const segment of codeToInject.segments) {
    if (segment.bank !== undefined) {
      // --- Through the core, so a bank that is paged in shows the code in the flat 64K too
      const baseAddr = segment.bankOffset ?? 0;
      for (let i = 0; i < segment.emittedCode.length; i++) {
        machine.writeMemoryPartition(segment.bank, baseAddr + i, segment.emittedCode[i]);
      }
    } else {
      const addr = segment.startAddress;
      for (let i = 0; i < segment.emittedCode.length; i++) {
        machine.doWriteMemory(addr + i, segment.emittedCode[i]);
      }
    }
  }
  if (codeToInject.options.cursorl || codeToInject.options.cursork) {
    machine.doWriteMemory(0x5c3b, machine.doReadMemory(0x5c3b) | 0x08);
  }
}
