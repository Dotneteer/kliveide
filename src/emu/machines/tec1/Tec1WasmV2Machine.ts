import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { Tec1IoState } from "@common/messaging/EmuApi";
import type { FrontPanel } from "@common/frontPanel/frontPanelTypes";
import type { IoPortMap } from "@common/ioLog/ioLog";
import type { TrainerWasmRuntime } from "../trainer/trainerWasmLoader";
import type { Tec1ExtraFunction, Tec1WasmV2LoaderOptions, Tec1WasmV2Runtime } from "./wasm/Tec1WasmV2Loader";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { fillCoreBytes, writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import {
  MC_TEC1_CLOCK,
  MC_TEC1_EXP_RAM,
  MC_TEC1_JMON_FILE,
  MC_TEC1_MON_SELECT,
  MC_TEC1_MONITOR,
  MC_TEC1_UTIL_FILE
} from "@common/machines/constants";
import { tec1MonitorFor, type Tec1Monitor } from "@common/tec1/monitors";
import { tec1PortMapOf } from "@common/tec1/portMap";
import {
  describeTec1PlacementProblem,
  isTec1PlacementProblem,
  placeTec1Code,
  type Tec1Placement,
  type Tec1PlacementOptions
} from "@common/tec1/codePlacement";
import { TrainerWasmMachine } from "../trainer/TrainerWasmMachine";
import { TEC1_AUDIO_CHANNELS } from "../audioChannelTables";
import { TEC1_LATCH_VIEW, TEC1_MON_SELECT } from "../machine-props";
import { loadTec1WasmV2 } from "./wasm/Tec1WasmV2Loader";
import { TEC1_ROM_2716_SIZE, TEC1_ROM_2732_SIZE, TEC1_ROM_8K_SIZE } from "./Tec1Roms";
import { tec1FrontPanelOf } from "./tec1FrontPanel";
import { Tec1KeyCode, TEC1_FIRST_SWITCH_KEY } from "./Tec1KeyCode";
import { tec1KeyMappings } from "./Tec1KeyMappings";
import {
  TEC1_BOARD,
  TEC1_CLOCK_CRYSTAL,
  TEC1_EXP_END,
  TEC1_RAM_END,
  TEC1_RAM_START,
  TEC1F_RAM_END,
  TEC1F_RAM_START,
  TEC1F_ROM_END,
  TEC1_UTIL_START,
  tec1TactsInFrame,
  type Tec1ModelId
} from "./tec1MachineInfo";

/** The ROM socket numbers of `tec1-board.c` */
const SOCKET = { "2716": 0, "2732": 1, "8k": 2 } as const;
/** Where the utilities ROM sits in the core's ROM area (`TEC1_STORE_UTIL`) */
const STORE_UTIL = 0x1800;

/**
 * A TEC-1 on the WASM core (`wasm/tec1/`, `dev/plans/TEC1_PLAN.md`). Everything a trainer board shares is
 * `TrainerWasmMachine`; this class is the TEC-1's wiring: the model's board profile, its monitor ROM and
 * socket, the clock setting, the panel and keys, Shift and MON SELECT, and Run's recipe per monitor.
 */
export class Tec1WasmV2Machine extends TrainerWasmMachine {
  declare wasmV2Runtime?: Tec1WasmV2Runtime;

  /** The model (`tec1`, `tec1b`, `tec1d`, `tec1f`) */
  readonly modelId: Tec1ModelId;
  /** The monitor the configuration selects, valid for the model */
  readonly monitor: Tec1Monitor;

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: Tec1WasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, { ...(modelInfo?.config ?? {}), ...(config ?? {}) }, messenger, "tec1");
    const modelId = (modelInfo?.modelId ?? "tec1d") as Tec1ModelId;
    this.modelId = modelId in TEC1_BOARD ? modelId : "tec1d";
    this.monitor = tec1MonitorFor(this.modelId, this.config[MC_TEC1_MONITOR]);
    this.reset();
  }

  // ==========================================================================================
  // The board

  protected loadCore(): Promise<Tec1WasmV2Runtime> {
    return loadTec1WasmV2(this.wasmV2LoaderOptions);
  }

  /** The clock the configuration asks for (D5) */
  get configuredClock(): number {
    const hz = Number(this.config[MC_TEC1_CLOCK]);
    return Number.isFinite(hz) && hz > 0 ? hz : TEC1_CLOCK_CRYSTAL;
  }

  /** Whether the expansion socket holds the 2K RAM (D6) */
  get expansionRam(): boolean {
    return !!this.config[MC_TEC1_EXP_RAM];
  }

  /** The monitor ROM (and the utilities ROM, if any) into the ROM area, the board profile and the clock */
  protected async configureCore(runtime: TrainerWasmRuntime<string>): Promise<void> {
    const core = this.tec1;
    fillCoreBytes(runtime, runtime.rom, 0xff);
    const rom = await this.loadMonitorImage();
    writeCoreBytes(runtime, runtime.rom, rom);
    const utilFile = this.config[MC_TEC1_UTIL_FILE] as string | undefined;
    let utilities = false;
    if (utilFile && this.monitor.socket !== "8k") {
      const util = await this.loadRomFromFile(utilFile);
      writeCoreBytes(runtime, runtime.rom, util.subarray(0, TEC1_ROM_2716_SIZE), STORE_UTIL);
      utilities = true;
    }
    core.SetBoard(TEC1_BOARD[this.modelId], SOCKET[this.monitor.socket], this.expansionRam ? 1 : 0, utilities ? 1 : 0);
    core.SetMonSelect(this.monSelectHigh ? 1 : 0);
    core.SetClockFrequency(this.configuredClock);
  }

  /** The 2732's MON SELECT switch as set (the configuration, or the property a test sets): high is MON-1B */
  private get monSelectHigh(): boolean {
    return this.config[MC_TEC1_MON_SELECT] !== false && this.getMachineProperty(TEC1_MON_SELECT) !== false;
  }

  /** The monitor's image, trimmed to its socket; JMON is the user's file (D2) */
  private async loadMonitorImage(): Promise<Uint8Array> {
    const size =
      this.monitor.socket === "8k" ? TEC1_ROM_8K_SIZE : this.monitor.socket === "2732" ? TEC1_ROM_2732_SIZE : TEC1_ROM_2716_SIZE;
    if (this.monitor.rom) return (await this.loadRomFromResource(this.monitor.rom)).subarray(0, size);
    const file = this.config[MC_TEC1_JMON_FILE] as string | undefined;
    if (!file) throw new Error("No JMON ROM file is set. Choose one in the Machine menu.");
    return (await this.loadRomFromFile(file)).subarray(0, size);
  }

  /**
   * The machine menu's commands (`tec1-menus.ts`), which also save the setting in the configuration:
   * - `clock:<Hz>` sets the clock (D5), applied at the next frame boundary, so the frame stays 20 ms;
   * - `monSelect:0|1` flips the 2732's MON SELECT switch, which takes effect at the next RESET (TE14 p9).
   */
  override async executeCustomCommand(command: string): Promise<any> {
    const clock = /^clock:(\d+)$/.exec(command);
    if (clock) {
      const hz = Number(clock[1]);
      this.config[MC_TEC1_CLOCK] = hz;
      this.tec1.SetClockFrequency(hz);
    }
    const select = /^monSelect:([01])$/.exec(command);
    if (select) {
      this.config[MC_TEC1_MON_SELECT] = select[1] === "1";
      this.tec1.SetMonSelect(select[1] === "1" ? 1 : 0);
    }
  }

  protected defaultClockFrequency(): number {
    return this.configuredClock;
  }

  protected defaultTactsInFrame(): number {
    return tec1TactsInFrame(this.configuredClock);
  }

  protected audioChannels() {
    return TEC1_AUDIO_CHANNELS;
  }

  protected latchViewProperty(): string {
    return TEC1_LATCH_VIEW;
  }

  protected resetKeyCode(): number {
    return Tec1KeyCode.Reset;
  }

  protected firstSwitchKey(): number {
    return TEC1_FIRST_SWITCH_KEY;
  }

  protected romPartitionRange() {
    return { start: 0x0000, size: this.monitor.socket === "8k" ? TEC1_ROM_8K_SIZE : TEC1_ROM_2716_SIZE };
  }

  get frontPanel(): FrontPanel {
    return tec1FrontPanelOf(this.modelId);
  }

  /** Shift (1B on): not on the encoder; it pulls D5 low while held */
  protected override setSwitchStatus(_runtime: TrainerWasmRuntime<string>, key: number, isDown: boolean): void {
    if (key === Tec1KeyCode.Shift) this.tec1.SetShift(isDown ? 1 : 0);
  }

  protected override onMachineProperty(_runtime: TrainerWasmRuntime<string>, key: string, value?: any): void {
    if (key === TEC1_MON_SELECT) this.tec1.SetMonSelect(value === false ? 0 : 1);
  }

  /** The core's functions, with the TEC-1's own */
  private get tec1() {
    return this.requireWasmV2Runtime().core as Tec1WasmV2Runtime["core"] & Record<Tec1ExtraFunction, unknown>;
  }

  /** The address space as 8 8K pages: the ROM is in the first */
  getRomFlags(): boolean[] {
    return [0, 1, 2, 3, 4, 5, 6, 7].map((page) => page === 0);
  }

  /** The ROM and the RAM as disassembly sections */
  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    if (this.modelId === "tec1f") {
      return [
        { startAddress: 0x0000, endAddress: TEC1F_ROM_END, sectionType: MemorySectionType.Disassemble },
        { startAddress: TEC1F_RAM_START, endAddress: TEC1F_RAM_END, sectionType: MemorySectionType.Disassemble }
      ];
    }
    return [
      { startAddress: 0x0000, endAddress: TEC1_RAM_START - 1, sectionType: MemorySectionType.Disassemble },
      {
        startAddress: TEC1_RAM_START,
        endAddress: this.expansionRam ? TEC1_EXP_END : TEC1_RAM_END,
        sectionType: MemorySectionType.Disassemble
      },
      ...(this.config[MC_TEC1_UTIL_FILE]
        ? [{ startAddress: TEC1_UTIL_START, endAddress: TEC1_UTIL_START + 0x7ff, sectionType: MemorySectionType.Disassemble }]
        : [])
    ];
  }

  getKeyCodeSet(): KeyCodeSet {
    return Tec1KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return tec1KeyMappings;
  }

  // ==========================================================================================
  // Ports

  /** The digit latch (port 1): bits 0-5 the digits (bit 0 the rightmost), bit 7 the speaker */
  get digitLatch(): number {
    return this.tec1.GetDigitLatch();
  }

  /** The segment latch (port 2): bit 0 a, 1 f, 2 g, 3 b, 4 dp, 5 c, 6 e, 7 d */
  get segmentLatch(): number {
    return this.tec1.GetSegmentLatch();
  }

  /** The ports as the I/O panel shows them; reading port 0 here strobes nothing */
  getTec1IoState(): Tec1IoState {
    const c = this.tec1;
    return {
      digits: c.GetDigitLatch(),
      segments: c.GetSegmentLatch(),
      keys: c.ReadPort(0x00),
      da: c.GetKeyDa() !== 0,
      digitsWriteFrame: c.GetLastDigitWriteFrame() >>> 0,
      digitsWriteTact: c.GetLastDigitWriteTact() >>> 0,
      segmentsWriteFrame: c.GetLastSegmentWriteFrame() >>> 0,
      segmentsWriteTact: c.GetLastSegmentWriteTact() >>> 0,
      nmiCount: c.GetNmiCount() >>> 0,
      lastNmiFrame: c.GetLastNmiFrame() >>> 0,
      lastNmiTact: c.GetLastNmiTact() >>> 0,
      lastNmiPc: c.GetLastNmiPc(),
      monSelect: c.GetMonSelect() !== 0,
      portMask: c.GetPortMask(),
      clockHz: c.GetBaseClockFrequency()
    };
  }

  /** The model's ports: mask 07h on the TEC-1 to 1B, 0Fh from the 1B Rev.1 on */
  getIoPortMap(): IoPortMap {
    return tec1PortMapOf(this.modelId);
  }

  // ==========================================================================================
  // Code injection (`dev/plans/TEC1_PLAN.md` §3.6, D9)

  /**
   * The monitor Run talks to: on the 2732, the half MON SELECT picked at the last reset (the switch takes effect at
   * RESET, TE14 p9), as the core reports it
   */
  get activeMonitorId(): Tec1PlacementOptions["monitor"] {
    if (this.monitor.id !== "mon1b2") return this.monitor.id;
    const select = this.wasmV2Runtime ? this.tec1.GetMonSelect() !== 0 : this.monSelectHigh;
    return select ? "mon1b" : "mon2";
  }

  private get placementOptions(): Tec1PlacementOptions {
    return { monitor: this.activeMonitorId, expansionRam: this.expansionRam };
  }

  /** Where the code goes, or an error naming the problem (`common/tec1/codePlacement.ts`) */
  placeCode(codeToInject: CodeToInject): Tec1Placement {
    const placement = placeTec1Code(this.placementOptions, codeToInject.segments, codeToInject.entryAddress);
    if (isTec1PlacementProblem(placement)) throw new Error(describeTec1PlacementProblem(this.placementOptions, placement));
    return placement;
  }

  /**
   * Run and Debug do what a learner does (§3.6): wait for the monitor's key loop, write the code and the entry
   * into the monitor's address variable, then press the monitor's start key.
   */
  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    const recipe = tec1MonitorFor(this.modelId, this.activeMonitorId).run;
    if (!recipe) {
      throw new Error(`Run is not available under this monitor yet. Enter the code's address with AD and press GO.`);
    }
    return [
      { type: "ReachExecPoint", rom: 0, execPoint: recipe.keyLoop, message: "The monitor waits for a key" },
      { type: "Inject" },
      ...recipe.keys.map((primary, i) =>
        i === 0 ? { type: "QueueKey" as const, primary, wait: 0 } : { type: "QueueKey" as const, primary, delayFrames: 8, wait: 0 }
      ),
      // --- The keys play while the machine runs to the program's entry: Debug then starts it paused there, with
      // --- the stack the monitor gave it, instead of switching to debug mode after the program has run
      { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
      { type: "KeepPc", message: "GO pressed" }
    ];
  }

  /** Writes the code where it was assembled and the entry into the monitor's address variable; returns the entry */
  injectCodeToRun(codeToInject: CodeToInject): number {
    const placement = this.placeCode(codeToInject);
    for (const segment of placement.segments) {
      for (let i = 0; i < segment.emittedCode.length; i++) {
        this.doWriteMemory((segment.startAddress + i) & 0xffff, segment.emittedCode[i]);
      }
    }
    const recipe = tec1MonitorFor(this.modelId, this.activeMonitorId).run;
    if (recipe?.addressFormat === "nibbles") {
      [12, 8, 4, 0].forEach((shift, i) => this.doWriteMemory(recipe.addressVariable + i, (placement.entry >> shift) & 0x0f));
    } else if (recipe) {
      this.doWriteMemory(recipe.addressVariable, placement.entry & 0xff);
      this.doWriteMemory(recipe.addressVariable + 1, placement.entry >> 8);
    }
    return placement.entry;
  }
}

