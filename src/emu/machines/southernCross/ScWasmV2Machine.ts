import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { ScIoState } from "@common/messaging/EmuApi";
import type { FrontPanel } from "@common/frontPanel/frontPanelTypes";
import type { IoPortMap } from "@common/ioLog/ioLog";
import type { TrainerWasmRuntime } from "../trainer/trainerWasmLoader";
import type { ScExtraFunction, ScWasmV2LoaderOptions, ScWasmV2Runtime } from "./wasm/ScWasmV2Loader";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { fillCoreBytes, writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import {
  type ScPlacement,
  describeScPlacementProblem,
  isScPlacementProblem,
  placeScCode
} from "@common/southernCross/codePlacement";
import { SC_PORT_MAP } from "@common/southernCross/portMap";
import { TrainerWasmMachine } from "../trainer/TrainerWasmMachine";
import { SC_AUDIO_CHANNELS } from "../audioChannelTables";
import { SC_LATCH_VIEW, SC_SLOW_CLOCK } from "../machine-props";
import { loadScWasmV2 } from "./wasm/ScWasmV2Loader";
import { SC_MONITOR_ROM, SC_ROM_SIZE } from "./ScRoms";
import { SC_FRONT_PANEL } from "./scFrontPanel";
import { ScKeyCode, SC_FIRST_SWITCH_KEY } from "./ScKeyCode";
import { scKeyMappings } from "./ScKeyMappings";
import {
  SC_CLOCK_FAST,
  SC_MON_ADRESS,
  SC_MON_KEY_POLL,
  SC_RAM_END,
  SC_RAM_START,
  SC_ROM_END,
  SC_ROM_START,
  SC_TACTS_IN_FRAME
} from "./scMachineInfo";

/**
 * A Southern Cross on the WASM core (`wasm/sc/`, `dev/plans/SOUTHERN_CROSS_PLAN.md`). Everything a trainer
 * board shares - registers, frame loop, debugger, keystroke queue, speaker, panel, I/O log, state - is
 * `TrainerWasmMachine` (`dev/plans/TEC1_PLAN.md` §4); this class is the Southern Cross's wiring: its ROM,
 * its ports, its SLOW switch, its panel and keys, and Run's Fn 0.
 */
export class ScWasmV2Machine extends TrainerWasmMachine {
  declare wasmV2Runtime?: ScWasmV2Runtime;

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: ScWasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, config, messenger, "sc");
    this.reset();
  }

  // ==========================================================================================
  // The board

  protected loadCore(): Promise<ScWasmV2Runtime> {
    return loadScWasmV2(this.wasmV2LoaderOptions);
  }

  /** The monitor ROM at $0000-$1FFF, and the SLOW switch (D5) */
  protected async configureCore(runtime: TrainerWasmRuntime<string>): Promise<void> {
    const rom = await this.loadRomFromResource(SC_MONITOR_ROM.name);
    fillCoreBytes(runtime, runtime.rom, 0xff);
    writeCoreBytes(runtime, runtime.rom, rom.subarray(0, SC_ROM_SIZE));
    this.sc.SetSlowClock(this.getMachineProperty(SC_SLOW_CLOCK) ? 1 : 0);
  }

  protected defaultClockFrequency(): number {
    return SC_CLOCK_FAST;
  }

  protected defaultTactsInFrame(): number {
    return SC_TACTS_IN_FRAME;
  }

  protected audioChannels() {
    return SC_AUDIO_CHANNELS;
  }

  protected latchViewProperty(): string {
    return SC_LATCH_VIEW;
  }

  protected resetKeyCode(): number {
    return ScKeyCode.Reset;
  }

  protected firstSwitchKey(): number {
    return SC_FIRST_SWITCH_KEY;
  }

  protected romPartitionRange() {
    return { start: SC_ROM_START, size: SC_ROM_SIZE };
  }

  get frontPanel(): FrontPanel {
    return SC_FRONT_PANEL;
  }

  protected override onMachineProperty(_runtime: TrainerWasmRuntime<string>, key: string, value?: any): void {
    if (key === SC_SLOW_CLOCK) this.sc.SetSlowClock(value ? 1 : 0);
  }

  /** The core's functions, with the Southern Cross's own */
  private get sc() {
    return this.requireWasmV2Runtime().core as ScWasmV2Runtime["core"] & Record<ScExtraFunction, unknown>;
  }

  /** The 64K address space as 8 8K pages: the ROM is the first ($0000-$1FFF) */
  getRomFlags(): boolean[] {
    return [0, 1, 2, 3, 4, 5, 6, 7].map((page) => page === 0);
  }

  /** The ROM and the RAM as one disassembly section each; nothing is decoded at $4000-$FFFF */
  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [
      { startAddress: SC_ROM_START, endAddress: SC_ROM_END, sectionType: MemorySectionType.Disassemble },
      { startAddress: SC_RAM_START, endAddress: SC_RAM_END, sectionType: MemorySectionType.Disassemble }
    ];
  }

  getKeyCodeSet(): KeyCodeSet {
    return ScKeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return scKeyMappings;
  }

  // ==========================================================================================
  // Ports

  /** The segment latch (84h): bit 0..7 = a, b, c, d, e, f, g, dp */
  get segmentLatch(): number {
    return this.sc.GetSegmentLatch();
  }

  /** The scan latch (85h): bits 0-5 the digits (bit 0 the rightmost), bit 6 TX, bit 7 the speaker */
  get scanLatch(): number {
    return this.sc.GetScanLatch();
  }

  /** The ports as the I/O panel shows them; reading 86h here strobes nothing */
  getScIoState(): ScIoState {
    const sc = this.sc;
    return {
      segments: sc.GetSegmentLatch(),
      scan: sc.GetScanLatch(),
      keys: sc.ReadPort(0x86),
      segmentsWriteFrame: sc.GetLastSegmentWriteFrame() >>> 0,
      segmentsWriteTact: sc.GetLastSegmentWriteTact() >>> 0,
      scanWriteFrame: sc.GetLastScanWriteFrame() >>> 0,
      scanWriteTact: sc.GetLastScanWriteTact() >>> 0,
      slowClock: sc.GetSlowClock() !== 0,
      clockHz: sc.GetBaseClockFrequency()
    };
  }

  /** The board's ports: mask C7h, 80h-87h */
  getIoPortMap(): IoPortMap {
    return SC_PORT_MAP;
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
      // --- The keys play while the machine runs to the program's entry: Debug then starts it paused there, with
      // --- the stack the monitor gave it, instead of switching to debug mode after the program has run
      { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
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
