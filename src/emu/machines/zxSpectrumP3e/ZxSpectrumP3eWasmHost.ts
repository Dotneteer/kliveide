import type { SysVar } from "@abstractions/SysVar";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { ISpectrumPsgDevice } from "@emu/machines/zxSpectrum/ISpectrumPsgDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { IFloppyControllerDevice } from "@emu/abstractions/IFloppyControllerDevice";
import type { FloppyLogEntry } from "@abstractions/FloppyLogEntry";

import { TapeMode } from "@emu/abstractions/TapeMode";
import { SpectrumBeeperDevice } from "../BeeperDevice";
import { CommonScreenDevice } from "../CommonScreenDevice";
import { KeyboardDevice } from "../zxSpectrum/SpectrumKeyboardDevice";
import { SP_KEY_WAIT, ZxSpectrumBase } from "../ZxSpectrumBase";
import { getP3RomSet, type P3RomSet } from "./p3RomSets";
import { AUDIO_SAMPLE_RATE, REWIND_REQUESTED, TAPE_MODE, TAPE_SAVER } from "../machine-props";
import { TapeDevice, TapeSaver } from "../tape/TapeDevice";
import { SpectrumKeyCode } from "@emu/machines/zxSpectrum/SpectrumKeyCode";
import { MC_DISK_SUPPORT, MC_DIVMMC } from "@common/machines/constants";
import { divMmcPartitionLabels } from "../zxSpectrum/divmmc/divMmcCoreBridge";
import { toHexa4 } from "@renderer/appIde/services/ide-commands";
import { zxSpectrum128SysVars } from "../zxSpectrum128/ZxSpectrum128SysVars";
import { zxSpectrum48SysVars } from "../zxSpectrum48/ZxSpectrum48SysVars";
import {
  buildSpectrumPartitionDescriptions,
  injectSpectrumCode,
  parseSpectrumPartitionLabel
} from "../zxSpectrum128/ZxSpectrum128WasmHost";
import { WasmFloatingBusDevice, WasmSpectrumPsgDevice } from "../zxSpectrum/WasmSpectrumSupport";
import type { CodeToInject } from "@abstractions/CodeToInject";

export function mergeZxSpectrumP3eConfig(
  model?: MachineModel,
  config?: MachineConfigSet
): MachineConfigSet {
  return {
    ...(model?.config ?? {}),
    ...(config ?? {})
  };
}

class WasmP3eFloppyLogFacade implements IFloppyControllerDevice {
  constructor(public readonly machine: ZxSpectrumBase) {}
  reset(): void {}
  dispose(): void {}
  flushDiskChanges(): void {}
  getLogEntries(): FloppyLogEntry[] { return []; }
}

import { menuTapeLoadFlow } from "../tapeLoadFlows";
import { injectBasicProgram } from "@emu/machines/zxSpectrum/basicProgramFlow";
export abstract class ZxSpectrumP3eWasmHost extends ZxSpectrumBase {
  readonly machineId = "spp3e";
  selectedRom = 0;
  selectedBank = 0;
  lastContendedValue = 0xff;
  lastUlaReadValue = 0xff;
  pagingEnabled = true;
  useShadowScreen = false;
  inSpecialPagingMode = false;
  specialConfigMode = 0;
  diskMotorOn = false;
  psgDevice: ISpectrumPsgDevice;
  floppyDevice: IFloppyControllerDevice;
  protected readonly uploadedRomPages = new Map<number, Uint8Array>();

  /**
   * The ROM set this machine boots (`MC_SP3_ROM_SET`; the +3E ROMs when the config does not say).
   * It owns the ROM file names and the ROM addresses the flows wait for.
   */
  get romSet(): P3RomSet {
    return getP3RomSet(this.config);
  }

  /** The ROM file stem: `roms/<romId>-0..3.rom` */
  override get romId(): string {
    return this.romSet.romId;
  }

  constructor(model?: MachineModel, config?: MachineConfigSet) {
    super(mergeZxSpectrumP3eConfig(model, config));
    this.baseClockFrequency = 3_546_900;
    this.clockMultiplier = 1;
    this.keyboardDevice = new KeyboardDevice(this);
    this.screenDevice = new CommonScreenDevice(this, CommonScreenDevice.ZxSpectrumP3EScreenConfiguration);
    this.beeperDevice = new SpectrumBeeperDevice(this);
    this.psgDevice = new WasmSpectrumPsgDevice(
      this,
      (name, ...args) => this.readPsgExport(name, ...args),
      index => this.writePsgIndex(index),
      value => this.writePsgValue(value)
    );
    this.floppyDevice = new WasmP3eFloppyLogFacade(this);
    this.floatingBusDevice = new WasmFloatingBusDevice(this, () => this.doReadPort(0x1235));
    this.tapeDevice = new TapeDevice(this);
    this.reset();
  }

  dispose(): void {
    this.keyboardDevice?.dispose();
    this.screenDevice?.dispose();
    this.beeperDevice?.dispose();
    this.psgDevice?.dispose();
    this.floppyDevice?.dispose();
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
    this.inSpecialPagingMode = false;
    this.specialConfigMode = 0;
    this.diskMotorOn = false;
    this.keyboardDevice.reset();
    this.screenDevice.reset();
    this.beeperDevice.reset();
    this.psgDevice.reset();
    const audioRate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof audioRate === "number") {
      this.beeperDevice.setAudioSampleRate(audioRate);
      this.psgDevice.setAudioSampleRate(audioRate);
    }
    this.floppyDevice.reset();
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
    return this.selectedRom === 3;
  }

  /** The model has a DivMMC (`MC_DIVMMC`, DISK_IMAGES_AND_FILE_SYSTEMS_PLAN C5); it needs the user's esxDOS ROM */
  get divMmcModel(): boolean {
    return !!this.config?.[MC_DIVMMC];
  }

  parsePartitionLabel(label: string): number | undefined {
    return parseSpectrumPartitionLabel(label, 4);
  }

  getPartitionLabels(): Record<number, string> {
    return {
      ...(this.divMmcModel ? divMmcPartitionLabels() : {}),
      [-1]: "R0",
      [-2]: "R1",
      [-3]: "R2",
      [-4]: "R3",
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
    return buildSpectrumPartitionDescriptions(4);
  }

  getCurrentPartitionLabels(): string[] {
    const labels = this.getPartitionLabels();
    return this.getCurrentPartitions().map(partition => labels[partition] ?? "");
  }

  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    const rom = this.romSet;
    const menu = rom.mainWaitingLoop;
    const reachMenu = {
      type: "ReachExecPoint",
      rom: 0,
      execPoint: menu,
      message: `Main execution cycle point reached (ROM0/$${toHexa4(menu)})`
    } as const;
    const arrowDown = {
      type: "QueueKey",
      primary: SpectrumKeyCode.N6,
      secondary: SpectrumKeyCode.CShift,
      wait: SP_KEY_WAIT,
      message: "Arrow down"
    } as const;
    if (model === "sp48") {
      // --- The menu's fourth item is 48 BASIC, on the Amstrad and the +3E ROMs alike
      const entry = rom.sp48MainEntry;
      return [
        reachMenu,
        { type: "Start" },
        arrowDown,
        arrowDown,
        arrowDown,
        { type: "QueueKey", primary: SpectrumKeyCode.Enter, wait: 0, message: "Enter" },
        { type: "ReachExecPoint", rom: 3, execPoint: entry, message: `Main execution cycle point reached (ROM3/$${toHexa4(entry)})` },
        { type: "Inject" },
        { type: "SetReturn", returnPoint: entry }
      ];
    }
    if (model === "spp3e") {
      // --- The second item is +3 BASIC
      const editor = rom.returnToEditor;
      return [
        reachMenu,
        { type: "Start" },
        arrowDown,
        { type: "QueueKey", primary: SpectrumKeyCode.Enter, wait: 0, message: "Enter" },
        { type: "ReachExecPoint", rom: 0, execPoint: editor, message: `Main execution cycle point reached (ROM0/$${toHexa4(editor)})` },
        { type: "Inject" },
        { type: "SetReturn", returnPoint: editor }
      ];
    }
    throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
  }

  /**
   * Resets to the start-up menu and chooses Loader (`tapeLoadFlows.ts`). On a model with a drive,
   * Loader boots a disk in drive A instead of the tape.
   */
  getTapeLoadFlow(): CodeInjectionFlow {
    return menuTapeLoadFlow(this.romSet.mainWaitingLoop, "Loader");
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

  uploadRomBytes(partition: number, data: Uint8Array): void {
    this.uploadedRomPages.set(partition, new Uint8Array(data));
  }

  protected replayUploadedRomPages(upload: (partition: number, data: Uint8Array) => void): void {
    for (const [partition, data] of this.uploadedRomPages) {
      upload(partition, data);
    }
  }

  protected getConfiguredDriveCount(): number {
    const diskSupport = this.config?.[MC_DISK_SUPPORT];
    return typeof diskSupport === "number" ? Math.max(0, Math.min(2, diskSupport)) : 0;
  }

  protected abstract readPsgExport(name: string, ...args: number[]): number | undefined;
  protected abstract writePsgIndex(index: number): void;
  protected abstract writePsgValue(value: number): void;
}
