import type { M6502CpuState } from "@common/messaging/EmuApi";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { SectorChanges } from "@emu/abstractions/SectorChanges";
import type { IExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import type { IAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import type { HistoryPositionExports } from "@emu/machines/reverse/timelinePosition";

import { t } from "@common/i18n/i18n";
import { encodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { cbmBasicPointerBytes, cbmRunCommand, type CbmPlacement } from "@common/commodore/basicProgram";
import { CBM_LOAD_FROM_DISK, isCbmCartridgeRun, isCbmDiskRun } from "@common/commodore/programFiles";
import { cbmRomPath } from "@common/commodore/cbmRoms";
import { CBM_DRIVE8_ADDRESS_SPACE, DRIVE1541_DOS_PARTITION } from "@common/commodore/drive8Space";
import { MEDIA_DISK_A, MEDIA_TAPE } from "@common/structs/project-const";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { conditionStoreOf, type ConditionStore } from "@emu/machines/conditionStore";
import { importAccessLog } from "@emu/machines/wasmAccessLog";
import {
  hasWasmAccessBreakpoint,
  runWasmDebugLoop,
  shouldStopAtWasmBreakpoint,
  type WasmBusRecord,
  type WasmDebugLoopHost
} from "@emu/machines/wasmDebugLoop";
import { EmulatedKeyStroke, tactsPast, toTactCounter } from "@emu/structs/EmulatedKeyStroke";
import { M6502MachineBase, M6502_FRAME_KINDS, type M6502CallFrame } from "@emu/machines/M6502MachineBase";
import {
  AUDIO_SAMPLE_RATE,
  DISK_A_CHANGES,
  DISK_A_WP,
  FAST_LOAD,
  REWIND_REQUESTED,
  SAVED_TO_TAPE
} from "@emu/machines/machine-props";
import { DSK_WHOLE_IMAGE_KEY } from "@emu/machines/disk/disk-changes";
import { captureWasmImage, restoreWasmImage, type MachineStateParts } from "@emu/machines/state/wasmStateImage";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { WasmHistorySource } from "@emu/machines/history/WasmHistorySource";
import { m6502HistoryExports, type WasmHistoryExports } from "@emu/machines/history/WasmHistoryReader";
import { WasmProfileSource } from "@emu/machines/profile/WasmProfileSource";

import { cbmCoreOf, type CbmCore } from "./cbmCore";
import { CBM_DRIVE_F, readCbmDriveDebugState, readCbmViaDebugState, type CbmDrivePanelState } from "./cbmDriveState";
import { CbmDisks } from "./CbmDisks";
import { TAP_PLATFORM_C64 } from "./TapFile";
import { CbmTape } from "./CbmTape";

/*
 * What the Commodore machines' hosts share (COMMODORE_PLAN.md Phase 9, step 9b; taken out of the C64's machine class
 * for the VIC-20): the 6502's registers in the core, the execution history and the access profile, the debugger of the
 * machine's two CPUs (its own and drive 8's), the frame with fast tape loading, drive 8's disk, the Datasette, state
 * files and reverse debugging, the host's audio rate and samples, queued keys and typing through the KERNAL's keyboard
 * buffer, and Run's flow. A machine class adds its chips, picture, keyboard, ports, partitions and where code can go.
 *
 * The core is read through its neutral names (`cbmCore.ts`). The debugger runs the shared in-core loop (Phase 7a,
 * `executeMachineFrame`). The core carries the 6502 execution-history recorder and the shared access profile (Phase
 * 7f), read through the shared readers. The registers read and write the core directly, as `BareM6502Host`'s do.
 */

/** The size of the KERNAL's keyboard buffer */
const KEYBOARD_BUFFER_SIZE = 10;

/** The machine's CPU in the core's CPU exports, which take a CPU's index first (1 is drive 8's, step 7g) */
const MACHINE_CPU = 0;

/** Machine frames run for each one shown while the tape moves, with fast load on (as the TVC's `FAST_LOAD_FRAMES`) */
const FAST_LOAD_FRAMES = 25;

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
const DC_FILTER_CUTOFF_HZ = 1.4;

type M6502HistoryCore = Parameters<typeof m6502HistoryExports>[0];
type ProfileCore = NonNullable<ReturnType<ConstructorParameters<typeof WasmProfileSource>[0]>>;

/** What a Commodore core's loader gives the shared host: the exports and views over the core's memory */
export type CbmRuntime = {
  readonly exports: { memory: WebAssembly.Memory };
  /** The compiled module: its `klive.layout` stamp is what a Klive state file must match */
  readonly module: WebAssembly.Module;
  /** The 64K the CPU's writes land in, by CPU address */
  readonly ram: Uint8Array;
  /** The current frame's samples the host plays, [left, right] pairs */
  readonly audioSamples: Float64Array;
  /** The in-core debug loop's stop table, the core's condition plan and the last instruction's data accesses */
  readonly breakpointFlags: Uint16Array;
  readonly condPlan: Uint32Array;
  readonly accessLog: Uint32Array;
  /** Drive 8's stop table and its last instruction's data accesses */
  readonly driveBreakpointFlags: Uint16Array;
  readonly driveAccessLog: Uint32Array;
};

/** The KERNAL's places the host watches, inclusive address ranges */
export type CbmKernalPlaces = {
  /** The loop waiting for a key (the screen editor's input) */
  keyWait: { from: number; to: number };
  /** The wait after a tape's FOUND <name>: C= (or Space) goes on, else it times out after ~12 s; absent on
   * a machine whose KERNAL loads at once (the VIC-20's) */
  tapeFoundWait?: { from: number; to: number };
};

export abstract class CbmMachineBase<TRuntime extends CbmRuntime>
  extends M6502MachineBase
  implements IExecutionHistorySource, IAccessProfileSource
{
  runtime?: TRuntime;

  // ==========================================================================================
  // What a machine says about itself

  /** The machine's name in messages */
  protected abstract readonly coreName: string;
  protected abstract readonly kernal: CbmKernalPlaces;
  /** The C= key's code */
  protected abstract readonly commodoreKey: number;
  /** The machine setting that turns drive 8's sounds on */
  protected abstract readonly driveSoundSetting: string;
  /** What Load and Run Disk in Drive 8 types before RUN */
  protected readonly diskLoadCommand: string = 'LOAD"*",8,1';
  /** The CPU's clock, and the video's cycles per line and per frame before the core is loaded */
  protected abstract get clockHz(): number;
  protected abstract get cyclesPerLine(): number;
  protected abstract get nominalFrameTacts(): number;
  /** The number of a raster line's first cycle in the core's count: the VIC-II's is 1, the VIC's 0 */
  protected readonly firstRasterCycle: number = 1;
  /** Whether the model has a serial port, so drive 8, and a cassette port */
  protected abstract get hasDrive8(): boolean;
  protected abstract get hasDatasette(): boolean;

  /** What a `.tap` recorded here says in its header, and whose tapes the deck takes */
  protected get tapeHeader(): { platform: number; video: number } {
    return { platform: TAP_PLATFORM_C64, video: 0 };
  }

  /** Powers the loaded core on as this model */
  protected abstract powerOnCore(): void;
  /** Puts the ports' devices and the host's inputs into the core, after a power-on */
  protected abstract applyPortDevices(): void;
  /** Sends the inputs' values again, after a replay; the devices stay as the core has them */
  protected abstract sendHostInputs(): void;
  /** The picture up to the beam, out of the core's frame buffer */
  protected abstract renderScreen(): void;

  // ==========================================================================================
  // Execution history: the 6502 recorder in the core (`m6502-history.c`), read through the shared reader under
  // the Z80 recorder's names; the machine id names the context decoder (`common/history/contexts/`)

  get historyMachineId(): string {
    return this.machineId;
  }

  /** The recorder's exports under the reader's names, one adapter per loaded core */
  private historyAdapter?: { runtime: TRuntime; exports: WasmHistoryExports };

  private historyExports(): WasmHistoryExports | undefined {
    const runtime = this.runtime;
    if (!runtime) return undefined;
    if (this.historyAdapter?.runtime !== runtime) {
      this.historyAdapter = { runtime, exports: m6502HistoryExports(runtime.exports as unknown as M6502HistoryCore) };
    }
    return this.historyAdapter.exports;
  }

  private readonly wasmV2History = new WasmHistorySource(
    () => this.historyExports(),
    () => this.historyMachineId
  );

  getHistoryInfo(): ExecutionHistoryInfo | undefined {
    return this.wasmV2History.info();
  }

  readHistory(fromSequence: number, count: number): ExecutionHistoryPage | undefined {
    return this.wasmV2History.read(fromSequence, count);
  }

  getHistoryServiceSpans(): HistoryServiceSpan[] | undefined {
    return this.wasmV2History.serviceSpans();
  }

  clearHistory(): void {
    this.wasmV2History.clear();
  }

  setHistoryEnabled(enabled: boolean): void {
    this.wasmV2History.setEnabled(enabled);
  }

  // ==========================================================================================
  // The access profile: the shared module in the core (`common/profile/layouts/`); time in CPU cycles

  get profileMachineId(): string {
    return this.machineId;
  }

  private readonly wasmV2Profile = new WasmProfileSource(
    () => this.runtime?.exports as unknown as ProfileCore | undefined,
    () => this.profileMachineId,
    "cycles"
  );

  getProfileInfo(): ProfileInfo | undefined {
    return this.wasmV2Profile.info();
  }

  setProfiling(enabled: boolean, counters: boolean): void {
    this.wasmV2Profile.setEnabled(enabled, counters);
  }

  resetProfile(): void {
    this.wasmV2Profile.reset();
  }

  readProfileFlags(start: number, length: number): Uint8Array | undefined {
    return this.wasmV2Profile.flags(start, length);
  }

  readProfileCounts(start: number, length: number): ProfileCounts | undefined {
    return this.wasmV2Profile.counts(start, length);
  }

  readProfileTouched(mask?: number): ProfileTouchedByte[] | undefined {
    return this.wasmV2Profile.touched(mask);
  }

  mergeProfile(bytes: readonly ProfileTouchedByte[], totals: { instructions: number; timeTotal: number }): void {
    this.wasmV2Profile.merge(bytes, totals);
  }

  setProfileCalls(on: boolean): void {
    this.wasmV2Profile.setCalls(on);
  }

  armProfileWindow(start: number | undefined, stop: number | undefined): void {
    this.wasmV2Profile.arm(start, stop);
  }

  readProfileEdges(): ProfileEdge[] | undefined {
    return this.wasmV2Profile.edges();
  }

  /** The key strokes to emulate (queued by the IDE) */
  private readonly emulatedKeyStrokes: EmulatedKeyStroke[] = [];

  /** The current frame's samples; the array and its objects are reused */
  private readonly audioSamples: AudioSample[] = [];

  /** The core's exports under their neutral names (`cbmCore.ts`); undefined until `setup` loads the core */
  protected get cbm(): CbmCore | undefined {
    const exports = this.runtime?.exports;
    if (!exports) return undefined;
    // --- A timeline replaces the exports with its journaling wrapper: the view follows them
    if (this.cbmView?.exports !== exports) this.cbmView = { exports, core: cbmCoreOf(exports) };
    return this.cbmView.core;
  }
  private cbmView?: { exports: object; core: CbmCore };

  protected requireRuntime(): TRuntime {
    if (!this.runtime) throw this.notLoaded();
    return this.runtime;
  }

  private notLoaded(): Error {
    return new Error(`The ${this.coreName} WASM core is not loaded; call setup() first.`);
  }

  // ==========================================================================================
  // Setting up

  /** The bytes of a bundled Commodore ROM (`cbmRomSets.json`) */
  protected loadCbmRom(id: Parameters<typeof cbmRomPath>[0]): Promise<Uint8Array> {
    return this.loadRomFromResource(cbmRomPath(id).replace(/^roms\//, "").replace(/\.rom$/, ""));
  }

  /** Drive 8's DOS (DRIVE_1541.md, step 6c), before the power-on */
  protected async loadDriveRom(): Promise<void> {
    const runtime = this.requireRuntime();
    const rom = await this.loadCbmRom("1541-dos-325302-01-901229-05");
    new Uint8Array(runtime.exports.memory.buffer, cbmCoreOf(runtime.exports).driveRomPtr(), 0x4000).set(rom.subarray(0, 0x4000));
  }

  /** After the power-on: the media the store has go into the drive and the deck */
  protected attachMedia(): void {
    const exports = () => this.requireRuntime().exports;
    this.disks ??= new CbmDisks(exports, this.requireRuntime());
    if (this.hasDrive8) this.insertDisk(this.getMachineProperty(MEDIA_DISK_A), false);
    if (this.hasDatasette) {
      this.tape ??= new CbmTape(exports, () => this.clockHz, `${this.reverseCoreId}-tape`, this.tapeHeader);
      this.tape.insert(this.getMachineProperty(MEDIA_TAPE));
    }
  }

  /** Power on: the RAM pattern, every chip reset, the ROMs kept */
  override hardReset(): void {
    super.hardReset();
    this.reset();
    this.publishDiskChanges(true);
    this.publishMediaChanges(true);
    if (this.runtime) this.powerOnCore();
    this.disks?.settle();
    this.applyPortDevices();
    this.syncFromCore();
  }

  /** The RESET line: the CPU and the chips restart, RAM keeps its contents */
  override reset(): void {
    super.reset();
    this.clockMultiplier = 1;
    this.emulatedKeyStrokes.length = 0;
    this.typing = [];
    this.driveStarting = true;
    this.executionContext.lastTerminationReason = null;
    this.setTactsInFrame(this.nominalFrameTacts);
    this.cbm?.reset();
    this.syncFromCore();
  }

  // ==========================================================================================
  // Registers: the core's

  override get pc(): number {
    return this.cbm ? this.cbm.getCpuPc() : 0;
  }
  override set pc(value: number) {
    this.cbm?.setCpuPc(MACHINE_CPU, value & 0xffff);
  }
  override get a(): number {
    return this.cbm ? this.cbm.getCpuA() : 0;
  }
  override set a(value: number) {
    this.cbm?.setCpuA(MACHINE_CPU, value & 0xff);
  }
  override get x(): number {
    return this.cbm ? this.cbm.getCpuX() : 0;
  }
  override set x(value: number) {
    this.cbm?.setCpuX(MACHINE_CPU, value & 0xff);
  }
  override get y(): number {
    return this.cbm ? this.cbm.getCpuY() : 0;
  }
  override set y(value: number) {
    this.cbm?.setCpuY(MACHINE_CPU, value & 0xff);
  }
  override get s(): number {
    return this.cbm ? this.cbm.getCpuS() : 0;
  }
  override set s(value: number) {
    this.cbm?.setCpuS(MACHINE_CPU, value & 0xff);
  }
  override get p(): number {
    return this.cbm ? this.cbm.getCpuP() : 0x24;
  }
  override set p(value: number) {
    this.cbm?.setCpuP(MACHINE_CPU, value & 0xff);
  }

  /** The CPU's view of a byte, without side effects */
  override doReadMemory(address: number): number {
    return this.cbm ? this.cbm.peek(address & 0xffff) : 0;
  }

  /** Writes the RAM underneath, whatever ROM or I/O the CPU sees there */
  override doWriteMemory(address: number, value: number): void {
    if (this.runtime) writeCoreBytes(this.runtime, this.runtime.ram, [value & 0xff], address & 0xffff);
  }

  /** The core's time and CPU flags, into the fields the base keeps */
  protected syncFromCore(): void {
    const core = this.cbm;
    if (!core) return;
    this.tacts = core.getCpuCycles();
    this.frames = core.getFrames();
    // --- The history's frame position (`M6502_HISTORY_FRAME_TACT`): the timeline's fraction of a frame
    this.currentFrameTact = core.getRasterLine() * this.cyclesPerLine + Math.max(0, core.getRasterCycle() - this.firstRasterCycle);
    this.opStartAddress = core.getCpuOpStart();
    this.jammed = core.getCpuJammed() !== 0;
    this.irqLine = core.getCpuIrqLine() !== 0;
    this.nmiLine = core.getCpuNmiLine() !== 0;
    this.portDdr = core.getCpuPortDdr();
    this.portData = core.getCpuPortData();
  }

  override getCpuState(): M6502CpuState {
    this.syncFromCore();
    return super.getCpuState();
  }

  protected getShadowCallStack(): M6502CallFrame[] {
    const core = this.cbm;
    if (!core) return [];
    return Array.from({ length: core.getCallDepth() }, (_, i) => {
      const word = core.getCallFrame(MACHINE_CPU, i) >>> 0;
      return { returnAddress: word & 0xffff, kind: M6502_FRAME_KINDS[(word >>> 16) & 0xff] ?? "jsr" };
    });
  }

  override getInterruptDepth(): number {
    return this.cbm ? this.cbm.getInterruptDepth() : 0;
  }

  override markStepOutAddress(): void {
    // --- The debug target's: a step-out on drive 8 waits for the drive's return address
    const address = this.cbm ? this.cbm.getStepOutAddress(this.debugTarget) >>> 0 : 0xffffffff;
    this.stepOutAddress = address === 0xffffffff ? -1 : address;
  }

  // ==========================================================================================
  // Drive 8's debugger (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g, DRIVE_1541.md D-6g5)

  /**
   * The CPU the debugger steps (`cpus` index): 0 the machine's, 1 drive 8's 6502. Step Into, Over and Out
   * and the step policy follow it; breakpoints on either CPU stop the machine whichever it is. The host's,
   * not the core's: a state or a timeline position restored into the core does not change it.
   */
  private debugTarget = 0;

  /** The CPU whose breakpoint ended the last core run (`<prefix>GetStopCpu`), read right after the run */
  private lastStopCpu = 0;

  /** Drive 8's 6502 (CPU 1): its registers, cycles and last instruction's accesses; CPU 0 is `getCpuState` */
  getCpuStateOf(cpuIndex: number): M6502CpuState | undefined {
    if (cpuIndex === 0) return this.getCpuState();
    const core = this.cbm;
    const runtime = this.runtime;
    if (cpuIndex !== 1 || !core || !runtime) return undefined;
    const drive = this.driveAccess;
    importAccessLog(drive, runtime.driveAccessLog, core.getAccessLogCount(1));
    return {
      cpuKind: "m6502",
      variant: core.getCpuKind(1),
      // --- A pause ends on the machine CPU's boundary, usually inside one of the drive's instructions with its PC past the
      // --- operands: the panel shows that instruction's address, a real one to set a breakpoint at (step 7h, found
      // --- in the app); the next run finishes the instruction first (`enter`)
      pc: core.getCpuAtFetch(1) || core.getCpuJammed(1) ? core.getCpuPc(1) : core.getCpuOpStart(1),
      a: core.getCpuA(1),
      x: core.getCpuX(1),
      y: core.getCpuY(1),
      s: core.getCpuS(1),
      p: core.getCpuP(1),
      tacts: core.getDriveCycles(),
      tactsAtLastStart: 0,
      jammed: core.getCpuJammed(1) !== 0,
      irqLine: core.getCpuIrqLine(1) !== 0,
      nmiLine: core.getCpuNmiLine(1) !== 0,
      portDdr: 0,
      portData: 0,
      opStartAddress: core.getCpuOpStart(1),
      lastMemoryReads: drive.lastMemoryReads.slice(0, drive.lastMemoryReadsCount),
      lastMemoryReadValue: drive.lastMemoryReadValue,
      lastMemoryWrites: drive.lastMemoryWrites.slice(0, drive.lastMemoryWritesCount),
      lastMemoryWriteValue: drive.lastMemoryWriteValue
    };
  }

  /** Drive 8's 64K as its 6502 reads it (`<prefix>DrivePeek`: no side effects on the VIAs); CPU 0's is `get64KFlatMemory` */
  getCpuMemoryOf(cpuIndex: number): Uint8Array | undefined {
    if (cpuIndex === 0) return this.get64KFlatMemory();
    const core = this.cbm;
    if (cpuIndex !== 1 || !core) return undefined;
    const memory = new Uint8Array(0x10000);
    for (let address = 0; address < 0x10000; address++) memory[address] = core.drivePeek(address);
    return memory;
  }

  /** Sets a register of drive 8's 6502 (CPU 1); CPU 0's go through the machine's own setters */
  setCpuRegisterOf(cpuIndex: number, register: string, value: number): boolean {
    const core = this.cbm;
    if (!core || (cpuIndex !== 0 && cpuIndex !== 1)) return false;
    switch (register.toUpperCase()) {
      case "PC":
        core.setCpuPc(cpuIndex, value & 0xffff);
        break;
      case "A":
        core.setCpuA(cpuIndex, value & 0xff);
        break;
      case "X":
        core.setCpuX(cpuIndex, value & 0xff);
        break;
      case "Y":
        core.setCpuY(cpuIndex, value & 0xff);
        break;
      case "S":
      case "SP":
        core.setCpuS(cpuIndex, value & 0xff);
        break;
      case "P":
        core.setCpuP(cpuIndex, value & 0xff);
        break;
      default:
        return false;
    }
    if (cpuIndex === 0) this.syncFromCore();
    return true;
  }

  /** D-7.8: the history records the machine's CPU only, so a stop inside one of its instructions ends the timeline */
  reverseUnreachableStop(): string | undefined {
    return this.cbm && this.cbm.getPositionExact() === 0 ? t("emu.cbm.reverse.inexactStop", { machine: this.coreName }) : undefined;
  }

  getDebugTarget(): number {
    return this.debugTarget;
  }

  setDebugTarget(cpuIndex: number): void {
    this.debugTarget = cpuIndex === 1 ? 1 : 0;
    this.cbm?.setDebugTarget(this.debugTarget);
  }

  /** The CPU drive 8's breakpoints and its steps read (its RAM, VIAs and ROM as the drive sees them) */
  private readonly driveStopMachine = (() => {
    const self = this;
    return {
      get executionContext() {
        return self.executionContext;
      },
      get pc() {
        return self.cbm!.getCpuPc(1);
      },
      get stepOutAddress() {
        return self.stepOutAddress;
      },
      getPartition: (): number | undefined => undefined,
      getCallInstructionLength: (): number => {
        const opcode = self.cbm!.drivePeek(self.cbm!.getCpuPc(1));
        return opcode === 0x20 ? 3 : opcode === 0x00 ? 2 : 0;
      },
      getInterruptDepth: (): number => self.cbm!.getInterruptDepth(1)
    };
  })();

  /**
   * A stop of the CPU that is not the debug target (`<prefix>GetStopCpu`): its breakpoints decide, at its
   * instruction boundary, while the target may be inside an instruction. Only its breakpoints: the step
   * policy belongs to the target.
   */
  private otherCpuStops(cpu: number): boolean {
    const main = this.executionContext.debugSupport;
    const store = cpu === 0 ? main : main?.cpuStore?.(cpu);
    if (!store) return false;
    const pc = this.cbm!.getCpuPc(cpu);
    if (!store.shouldStopAt(pc, cpu === 0 ? (address) => this.getPartition(address) : () => undefined)) return false;
    store.lastBreakpoint = pc;
    store.consumeFiredOneShots();
    return true;
  }

  /** The fields drive 8's last instruction's accesses are imported into, for its access breakpoints */
  private readonly driveAccess = {
    lastMemoryReads: new Uint16Array(8),
    lastMemoryReadValues: new Uint8Array(8),
    lastMemoryReadsCount: 0,
    lastMemoryReadValue: 0,
    lastMemoryWrites: new Uint16Array(8),
    lastMemoryWriteValues: new Uint8Array(8),
    lastMemoryWritesCount: 0,
    lastMemoryWriteValue: 0,
    lastIoReadPort: undefined as unknown as number,
    lastIoReadValue: 0,
    lastIoWritePort: undefined as unknown as number,
    lastIoWriteValue: 0
  };

  /** The access-breakpoint test for the CPU that stopped: the machine's on its imported log, drive 8's on its own */
  private hasAccessStop(runtime: TRuntime): boolean {
    const main = this.executionContext.debugSupport;
    if (this.lastStopCpu === 0) {
      return hasWasmAccessBreakpoint(
        main,
        this.busRecord,
        (address) => this.getPartition(address),
        this.lastMemoryReadValues,
        this.lastMemoryWriteValues
      );
    }
    const drive = this.driveAccess;
    importAccessLog(drive, runtime.driveAccessLog, cbmCoreOf(runtime.exports).getAccessLogCount(1));
    return hasWasmAccessBreakpoint(
      main?.cpuStore?.(1),
      drive,
      () => undefined,
      drive.lastMemoryReadValues,
      drive.lastMemoryWriteValues
    );
  }

  // ==========================================================================================
  // Running

  /**
   * Runs one frame. A plain run (no debugger, no execution point) runs the core's host frame: the frame, then
   * the instruction it ended in finished, so a pause, the debugger and a reverse-debugging position always see
   * whole instructions (`<prefix>ExecuteHostFrame`, Phase 7f); anything else
   * goes through the shared debug loop (`wasmDebugLoop.ts`, COMMODORE_PLAN.md Phase 7a).
   */
  executeMachineFrame(): FrameTerminationMode {
    const core = this.cbm;
    if (!core) throw this.notLoaded();
    const context = this.executionContext;
    if (this.hostSyncPending) {
      // --- The core came back from a timeline's past or replay: the host's live inputs go in again
      this.hostSyncPending = false;
      this.sendHostInputs();
    }
    if (context.debugStepMode !== DebugStepMode.NoDebug || context.frameTerminationMode !== FrameTerminationMode.Normal) {
      return this.executeDebugLoop(this.runtime!);
    }
    this.setCapture(false);
    this.emulateKeystroke();
    this.typeIntoKeyboardBuffer();
    this.pressAfterFound();
    core.executeHostFrame();
    // --- Fast load (Machine › Tape › Fast Load, on by default): more machine frames while the KERNAL works the tape;
    // --- it reads the real pulses, only sooner (the TVC's pattern)
    if (this.getMachineProperty(FAST_LOAD) !== false && this.isTapeBusy()) {
      for (let i = 1; i < FAST_LOAD_FRAMES && this.isTapeBusy(); i++) {
        this.typeIntoKeyboardBuffer();
        this.pressAfterFound();
        core.executeHostFrame();
      }
    }
    this.publishRecording();
    this.frameCompleted = core.getFrameCompleted() !== 0;
    this.endOfRun();
    this.framesSinceFlush++;
    context.lastTerminationReason = FrameTerminationMode.Normal;
    return FrameTerminationMode.Normal;
  }

  /** What every run ends with: the host's mirror and the screen up to the beam */
  private endOfRun(): void {
    this.syncFromCore();
    this.renderScreen();
  }

  /** The core's data-access log (`<prefix>SetCapture`): on while the debugger runs, off in a plain run */
  private capturing = false;

  private setCapture(on: boolean): void {
    if (on === this.capturing) return;
    this.capturing = on;
    this.cbm?.setCapture(on ? 1 : 0);
  }

  private debugLoopHost?: { runtime: TRuntime; host: WasmDebugLoopHost };

  private executeDebugLoop(runtime: TRuntime): FrameTerminationMode {
    if (this.debugLoopHost?.runtime !== runtime) {
      this.debugLoopHost = { runtime, host: this.createDebugLoopHost(runtime) };
    }
    return runWasmDebugLoop(this.debugLoopHost.host);
  }

  private createDebugLoopHost(runtime: TRuntime): WasmDebugLoopHost {
    const wasm = cbmCoreOf(runtime.exports);
    const history = runtime.exports as unknown as { m6502HistoryCheckStop(): number };
    const self = this;
    return {
      get executionContext() {
        return self.executionContext;
      },
      get frameCompleted() {
        return self.frameCompleted;
      },
      set frameCompleted(value: boolean) {
        self.frameCompleted = value;
      },
      get pc() {
        return self.debugTarget === 0 ? self.pc : wasm.getCpuPc(1);
      },
      get stepOutAddress() {
        return self.stepOutAddress;
      },
      getFrameCommand: () => this.getFrameCommand(),
      // --- Drive 8 as the debug target: its breakpoints, made empty when it has none, carry the step policy
      stopStore: () =>
        this.debugTarget === 0
          ? this.executionContext.debugSupport
          : this.executionContext.debugSupport?.cpuStore?.(1, true),
      enter: () => {
        this.frameCompleted = false;
        wasm.setDebugTarget(this.debugTarget);
        this.lastStopCpu = this.debugTarget;
        // --- The access log feeds memory breakpoints and the CPU panel's last accesses
        this.setCapture(this.executionContext.debugSupport !== undefined);
        // --- A plain frame before this one may have left the CPU inside an instruction (a reset does too)
        wasm.finishInstruction();
        // --- ...and drive 8, the target, too: a pause ends on the machine CPU's boundary, where the drive is usually
        // --- inside one of its own instructions, its PC already past the operands. Without this a drive
        // --- breakpoint at that PC "stopped" before the drive reached it, and a step only finished the
        // --- instruction in flight (the PC did not move)
        if (this.debugTarget === 1 && !wasm.getCpuAtFetch(1) && !wasm.getCpuJammed(1)) {
          wasm.executeInstruction();
        }
        this.emulateKeystroke();
        this.typeIntoKeyboardBuffer();
        return undefined;
      },
      executeInstruction: () => {
        wasm.executeInstruction();
        this.lastStopCpu = this.debugTarget;
        return wasm.getFrameCompleted() !== 0;
      },
      executeUntilStop: (extraStop, mask, accessMask) => {
        const executed = wasm.executeUntilStop(extraStop, mask, accessMask);
        this.lastStopCpu = wasm.getStopCpu();
        return executed;
      },
      lastOpStart: () => wasm.getDebugOpStart(),
      // --- The target's stop table, and the other CPU's breakpoints as they are (no candidates, no conditions
      // --- the core decides: that CPU's stops go to `otherCpuStops`)
      pushBreakpointFlags: (flags) => {
        const main = this.executionContext.debugSupport;
        const pushOther = (table: Uint16Array, store: { breakpointFlags?: Uint16Array } | undefined) => {
          if (store?.breakpointFlags) table.set(store.breakpointFlags);
          else table.fill(0);
        };
        if (this.debugTarget === 0) {
          runtime.breakpointFlags.set(flags);
          pushOther(runtime.driveBreakpointFlags, main?.cpuStore?.(1));
        } else {
          runtime.driveBreakpointFlags.set(flags);
          pushOther(runtime.breakpointFlags, main);
        }
      },
      conditionPlan: () => runtime.condPlan,
      coreFrameCompleted: () => wasm.getFrameCompleted() !== 0,
      // --- The registers are the core's: the PC needs no mirror
      mirrorPc: () => wasm.getCpuPc(this.debugTarget),
      historyStopReached: () => history.m6502HistoryCheckStop() !== 0,
      importBusAccess: () => this.importBusAccess(runtime),
      hasAccessBreakpoint: () => this.hasAccessStop(runtime),
      shouldStopAtBreakpoint: (instructionsExecuted) => {
        if (this.lastStopCpu !== this.debugTarget) return this.otherCpuStops(this.lastStopCpu);
        // --- Source-level return values are a Z80 back end's (no 6502 language yet)
        const noRegisters = () => ({ af: 0, bc: 0, de: 0, hl: 0 });
        if (this.debugTarget === 0) {
          return shouldStopAtWasmBreakpoint(this, instructionsExecuted, () => this.sp, noRegisters);
        }
        return shouldStopAtWasmBreakpoint(
          this.driveStopMachine,
          instructionsExecuted,
          () => 0x0100 | wasm.getCpuS(1),
          noRegisters,
          this.executionContext.debugSupport?.cpuStore?.(1, true)
        );
      },
      finish: (termination) => {
        this.importBusAccess(runtime);
        this.endOfRun();
        this.framesSinceFlush++;
        this.executionContext.lastTerminationReason = termination;
        return termination;
      }
    };
  }

  /** The access breakpoints' view of the last instruction: its memory accesses; a 6502 has no ports */
  private readonly busRecord: WasmBusRecord = (() => {
    const self = this;
    return {
      get lastMemoryReads() {
        return self.lastMemoryReads;
      },
      get lastMemoryReadsCount() {
        return self.lastMemoryReadsCount;
      },
      get lastMemoryWrites() {
        return self.lastMemoryWrites;
      },
      get lastMemoryWritesCount() {
        return self.lastMemoryWritesCount;
      },
      lastIoReadPort: undefined as unknown as number,
      lastIoReadValue: 0,
      lastIoWritePort: undefined as unknown as number,
      lastIoWriteValue: 0
    };
  })();

  /** The last instruction's data accesses, into the fields the base keeps (`MachineCpuState`) */
  private importBusAccess(runtime: TRuntime): void {
    importAccessLog(this, runtime.accessLog, cbmCoreOf(runtime.exports).getAccessLogCount());
  }

  /** The core's program store for breakpoint conditions (`conditionStore.ts`) */
  getConditionStore(): ConditionStore | undefined {
    const runtime = this.runtime;
    return runtime ? conditionStoreOf(runtime as unknown as Parameters<typeof conditionStoreOf>[0]) : undefined;
  }

  // ==========================================================================================
  // The media and the host's settings, live

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    if (key === AUDIO_SAMPLE_RATE) this.syncAudioSampleRate();
    else if (key === MEDIA_DISK_A) {
      if (this.hasDrive8) this.insertDisk(value, true);
    } else if (key === DISK_A_WP) this.disks?.setWriteProtected(!!value);
    else if (key === MEDIA_TAPE) {
      if (this.hasDatasette) this.tape?.insert(value);
    } else if (key === REWIND_REQUESTED && value !== false) this.tape?.rewind();
  }

  // ==========================================================================================
  // The Datasette (`CbmTape.ts`; IDE_INTEGRATION.md step 7m, D-7.16)

  protected tape?: CbmTape;

  /** The deck's state for the media strip (`encodeCbmTapeStatus`); 0 before the core runs */
  get tapeStatus(): number {
    return this.runtime ? (this.tape?.status ?? 0) : 0;
  }

  /**
   * The KERNAL works the tape: it moves, and the KERNAL's motor interlock ($C0) is set, as it is through a LOAD or a
   * SAVE. A key held at READY also runs the motor (the KERNAL's interrupt), with $C0 clear: the machine then runs at
   * its own speed while the user types
   */
  private isTapeBusy(): boolean {
    return !!this.tape?.isMoving && !!this.runtime && this.runtime.ram[0xc0] !== 0;
  }

  /** Hands a recording the core finished over as a `.tap` (`SAVED_TO_TAPE`), as the other machines hand over a SAVE */
  private publishRecording(): void {
    const saved = this.tape?.takeRecording();
    if (saved) super.setMachineProperty(SAVED_TO_TAPE, saved);
  }

  /**
   * Load and Run (`tape-load -r`, Machine › Tape): the machine starts and types `LOAD`, presses C= after FOUND, then
   * types `RUN` once the load is back at READY (a program SAVEd from BASIC starts; machine code loads to its address and RUN finds no BASIC)
   * @throws when there is no tape in the deck
   */
  getTapeLoadFlow(): CodeInjectionFlow {
    if (!this.tape || this.tape.mode !== 1) throw new Error("There is no tape in the Datasette.");
    // --- The flow's Start resets the machine, which drops queued typing: the lines are typed after it, each when
    // --- the KERNAL waits for a key; the C= after FOUND stays armed through the reset
    this.foundKey = "armed";
    return [
      { type: "Start", message: `The ${this.coreName} starts and LOADs from the tape` },
      { type: "TypeText", text: "LOAD\rRUN\r" },
      { type: "KeepPc" }
    ];
  }

  // ==========================================================================================
  // Drive 8's disk (`CbmDisks.ts`, DRIVE_1541.md step 6f)

  protected disks?: CbmDisks;
  /** Why the last disk inserted could not go in the drive, per drive (the media strip shows it) */
  diskProblems: (string | undefined)[] = [undefined, undefined];
  /** Frames run since the controller last asked for the disk's writes: none means a pause or a stop asks */
  private framesSinceFlush = 0;

  /** A disk in or out; with the sensor's sequence once the machine has run (a user's change), else at once */
  private insertDisk(contents: unknown, userChange: boolean): void {
    if (!this.disks) return;
    // --- The main process has taken the leaving disk's writes (`takeDiskImage`) before it changed the media: what is
    // --- left goes with the disk, never into the next disk's file
    this.diskProblems[0] = this.disks.insert(contents, !!this.getMachineProperty(DISK_A_WP), userChange && this.frames > 0);
  }

  /** The guest's writes as the disk's whole new image (`CbmDisks.publish`), for the main process to write back */
  private publishDiskChanges(force: boolean): void {
    const image = this.disks?.publish(force);
    if (image) super.setMachineProperty(DISK_A_CHANGES, new Map([[DSK_WHOLE_IMAGE_KEY, image]]) as SectorChanges);
  }

  /** The controller asks after every frame and again when it pauses or stops (no frame between: publish anyway) */
  flushDiskChanges(): void {
    this.publishDiskChanges(this.framesSinceFlush === 0);
    this.publishMediaChanges(this.framesSinceFlush === 0);
    this.framesSinceFlush = 0;
  }

  /** The guest's unpublished writes to drive 8 as the disk's whole new image, taken (the main process saves them) */
  takeDiskImage(): Uint8Array | undefined {
    return this.disks?.publish(true);
  }

  /** The machine's other writable media (a cartridge's flash), published as the disk is */
  protected publishMediaChanges(_force: boolean): void {}

  // ==========================================================================================
  // State files (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md`; IDE_INTEGRATION.md step 7e)

  /** The core's id in state files */
  abstract get reverseCoreId(): string;

  /** The runtime under the name the state flow reads its module by (`machineStateFile.ts`) */
  get wasmV2Runtime(): TRuntime | undefined {
    return this.runtime;
  }

  /**
   * The whole machine as the core's memory image: CPU, RAM, ROMs, the chips, drive 8 with its disk. The sound
   * output and the debugger's state are volatile (the core's build script lists them), so the host's settings stay out of it.
   */
  saveMachineState(): MachineStateParts {
    const runtime = this.requireRuntime();
    return { ...captureWasmImage(this.reverseCoreId, runtime.module, runtime.exports.memory.buffer), host: {} };
  }

  /**
   * Puts the machine back into a saved state. The disk in drive 8 comes from the state, detached from its file
   * (D11); queued keys and typing of the replaced run are dropped; the live host's settings (the audio rate, the
   * mixer's gains, the ports' devices) stay, as they live in volatile statics or in the host.
   * @throws MachineStateMismatchError when the state was saved by another core or layout
   */
  loadMachineState(parts: MachineStateParts): void {
    const runtime = this.requireRuntime();
    restoreWasmImage(parts, this.reverseCoreId, runtime.module, runtime.exports.memory.buffer);
    this.emulatedKeyStrokes.length = 0;
    this.typing = [];
    this.disks?.afterStateLoad();
    this.afterStateLoad();
    this.tape?.afterStateLoad();
    this.framesSinceFlush = 0;
    // --- The ports' devices and lines are the state's: the host's next input changes them
    const core = cbmCoreOf(runtime.exports);
    this.frameCompleted = core.getFrameCompleted() !== 0;
    this.setTactsInFrame(core.getFrameCycles());
    this.syncFromCore();
    this.renderScreen();
  }

  /** After a state came in, before the tape: what else the machine's host keeps about its media */
  protected afterStateLoad(): void {}

  // ==========================================================================================
  // Reverse debugging (`reverse/Timeline.ts`; IDE_INTEGRATION.md step 7f): the timeline runs the host frame, and
  // positions are the 6502 recorder's

  get reverseRuntime(): TRuntime | undefined {
    return this.runtime;
  }

  /** A frame, then the instruction it ended in: frames end on instruction boundaries, as the Z80 cores' do */
  abstract readonly reverseFrameExport: string;

  /** The recorder's position exports under the names the timeline calls (`m6502HistoryExports`) */
  reversePositionExports(exports: object): HistoryPositionExports {
    return m6502HistoryExports(exports as M6502HistoryCore);
  }

  isAtFrameBoundary(): boolean {
    return this.cbm?.getFrameCompleted() !== 0;
  }

  /** The host keeps no machine state of its own: the ports' mirrors are the live input */
  captureHostState(): Record<string, unknown> {
    return {};
  }

  /** After a replay or a return to the present: queued keys and typing are dropped, the mirrors re-read */
  restoreHostState(_state: unknown): void {
    const core = cbmCoreOf(this.requireRuntime().exports);
    this.emulatedKeyStrokes.length = 0;
    this.typing = [];
    this.frameCompleted = core.getFrameCompleted() !== 0;
    this.setTactsInFrame(core.getFrameCycles());
    this.syncFromCore();
    this.renderScreen();
  }

  /** The host's live inputs go into the core again before the next frame */
  private hostSyncPending = false;

  invalidateHostSync(): void {
    this.hostSyncPending = true;
  }

  /** Drive 8's activity for the media strip (step 7k), packed by `encodeCbmDriveStatus`; 0 before the core runs */
  get driveStatus(): number {
    const core = this.cbm;
    if (!core) return 0;
    return encodeCbmDriveStatus({
      attached: core.getDriveField(CBM_DRIVE_F.attached) !== 0,
      motor: core.getDriveField(CBM_DRIVE_F.motor) !== 0,
      led: core.getDriveField(CBM_DRIVE_F.led) !== 0,
      halfTrack: core.getDriveField(CBM_DRIVE_F.halfTrack)
    });
  }

  /** Drive 8's state and VIA `viaIndex`'s (0 = VIA1, 1 = VIA2) for the IDE's drive panel (step 7k), without side effects */
  getCbmDriveState(viaIndex: number): CbmDrivePanelState {
    const exports = this.requireRuntime().exports;
    return { drive: readCbmDriveDebugState(exports), via: readCbmViaDebugState(exports, viaIndex) };
  }

  /** Drive 8's motor and head sounds (`driveSoundSetting`, step 7k): a host setting, off by default, applied live */
  private driveSound?: boolean;

  protected applyDriveSound(): void {
    const on = this.driveSound ?? this.config?.[this.driveSoundSetting] === true;
    this.cbm?.setDriveSound(on ? 1000 : 0);
  }

  /** The host's audio rate (`AUDIO_SAMPLE_RATE`) and the DC filter's coefficient for it */
  protected syncAudioSampleRate(): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate === "number" && rate > 0) {
      this.cbm?.setAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
    }
  }

  /** The current frame's samples, read from the core's buffer */
  getAudioSamples(): AudioSample[] {
    const runtime = this.runtime;
    const samples = this.audioSamples;
    if (!runtime) {
      samples.length = 0;
      return samples;
    }
    const values = runtime.audioSamples;
    const count = cbmCoreOf(runtime.exports).getAudioSampleCount();
    for (let i = 0; i < count; i++) {
      const sample = samples[i];
      if (sample) {
        sample.left = values[i * 2];
        sample.right = values[i * 2 + 1];
      } else {
        samples.push({ left: values[i * 2], right: values[i * 2 + 1] });
      }
    }
    samples.length = count;
    return samples;
  }

  // ==========================================================================================
  // The commands every Commodore machine takes

  override async executeCustomCommand(command: string): Promise<any> {
    if (command === "loadAndRunDisk") {
      this.typeWhenWaiting([`${this.diskLoadCommand}\r`, "RUN\r"]);
      return;
    }
    // --- Machine › Tape › Record (step 7m): RECORD & PLAY on a blank tape
    if (command === "tapeRecord") {
      this.tape?.record();
      return;
    }
    // --- Machine › Tape › Eject, the strip's eject: the keys released, a recording handed over
    if (command === "tapeEject") {
      this.tape?.eject();
      this.publishRecording();
      return;
    }
    const sound = /^driveSound:(on|off)$/.exec(command);
    if (sound) {
      this.driveSound = sound[1] === "on";
      this.applyDriveSound();
      return;
    }
    return super.executeCustomCommand(command);
  }

  // ==========================================================================================
  // Typing through the KERNAL's keyboard buffer (Load and Run Disk in Drive 8, DRIVE_1541.md step 6f)

  /** The lines to type, each when the KERNAL waits for a key again (after the one before has run) */
  private typing: number[][] = [];
  /** Since a reset, drive 8 has not been seen idle: its motor runs through the DOS's own power-on test */
  private driveStarting = true;

  /** Queues lines (ASCII capitals, digits and signs: their PETSCII codes are the same; \r ends a line) */
  typeWhenWaiting(lines: string[]): void {
    this.typing = lines.map((line) => [...line].map((c) => c.charCodeAt(0)));
  }

  /**
   * Before a frame: when the KERNAL waits for a key (its key-wait loop, `kernal.keyWait`, with an empty buffer, as the
   * test harness checks), the next up-to-10 characters go into the buffer ($0277, the count at $C6). A line for drive 8
   * waits until the drive has started: the VIC-20 is at READY half a second before it, and a KERNAL that calls it in
   * between waits for ever, on xvic as here (`dev/plans/commodore/VIC20.md`, 9h)
   */
  private typeIntoKeyboardBuffer(): void {
    const line = this.typing[0];
    const runtime = this.runtime;
    if (!line || !runtime) return;
    const pc = this.cbm!.getCpuPc();
    const { keyWait } = this.kernal;
    if (pc < keyWait.from || pc > keyWait.to || runtime.ram[0xc6] !== 0) return;
    if (this.driveStarting && String.fromCharCode(...line).includes(",8")) {
      if (this.cbm!.getDriveField(CBM_DRIVE_F.motor)) return;
      this.driveStarting = false;
    }
    const chunk = line.splice(0, KEYBOARD_BUFFER_SIZE);
    writeCoreBytes(runtime, runtime.ram, chunk, 0x0277);
    writeCoreBytes(runtime, runtime.ram, [chunk.length], 0xc6);
    if (!line.length) this.typing.shift();
  }

  /** Load and Run's C= after FOUND: armed by the flow, held while the KERNAL's FOUND wait runs, then released */
  private foundKey: "off" | "armed" | "held" = "off";

  /**
   * Before a frame: Load and Run presses C= in the KERNAL's FOUND wait, as a user does, so the load goes on at once
   * instead of after the KERNAL's ~12 s timeout (D-7.16); a LOAD typed by hand waits as on the real machine
   */
  private pressAfterFound(): void {
    if (this.foundKey === "off") return;
    const pc = this.cbm!.getCpuPc();
    const { tapeFoundWait } = this.kernal;
    if (!tapeFoundWait) return;
    const inWait = pc >= tapeFoundWait.from && pc <= tapeFoundWait.to;
    if (this.foundKey === "armed" && inWait) {
      this.setKeyStatus(this.commodoreKey, true);
      this.foundKey = "held";
    } else if (this.foundKey === "held" && !inWait) {
      this.setKeyStatus(this.commodoreKey, false);
      this.foundKey = "off";
    }
  }

  /** Plays the queued key strokes one at a time, each pressed from its start tact to its end tact */
  emulateKeystroke(): void {
    if (this.emulatedKeyStrokes.length === 0) return;
    const stroke = this.emulatedKeyStrokes[0];
    if (tactsPast(this.tacts, stroke.startTact) < 0) return;
    const keys = [stroke.primaryCode, stroke.secondaryCode, stroke.ternaryCode].filter((k): k is number => k !== undefined);
    if (tactsPast(this.tacts, stroke.endTact) > 0) {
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
    this.emulatedKeyStrokes.push(new EmulatedKeyStroke(toTactCounter(startTact), toTactCounter(endTact), primary, secondary, ternary));
  }

  /** Keys still to play: the queued strokes and the lines still to type (Run's `RUN`/`SYS`) */
  getKeyQueueLength(): number {
    return this.emulatedKeyStrokes.length + this.typing.length;
  }

  /** Types text through the KERNAL's keyboard buffer, a line at a time (`TypeText` steps; \r or \n ends a line) */
  typeText(text: string): void {
    const lines = text
      .replace(/\n/g, "\r")
      .split(/(?<=\r)/)
      .filter((line) => line.length > 0);
    this.typeWhenWaiting(lines);
  }

  // ==========================================================================================
  // Code injection (COMMODORE_PLAN.md Phase 7b; the machine's rules are in `@common/commodore/`)

  /**
   * Where the code goes
   * @throws when the machine's rules refuse it, with the reason as the message
   */
  abstract placeCode(codeToInject: CodeToInject): CbmPlacement;

  /** Why the machine cannot start code from BASIC, or undefined */
  protected get basicRefusal(): string | undefined {
    return undefined;
  }

  /** Why the machine cannot load from drive 8, or undefined */
  protected get driveRefusal(): string | undefined {
    return undefined;
  }

  /**
   * Run and Debug: power on and run to READY (the KERNAL's key wait), write the code and BASIC's pointers,
   * then type `RUN` (a BASIC stub where BASIC starts) or `SYS <entry>`. The machine keeps its PC: the KERNAL starts the
   * code, so an `RTS` from it returns to READY.
   *
   * Run as cartridge: the build is in the expansion port, so starting the stopped machine is the whole flow. Every
   * model can do that, the C64GS too, and a debug run has its breakpoints from the first instruction.
   */
  async getCodeInjectionFlow(model: string, additionalInfo?: unknown): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    if (isCbmCartridgeRun(additionalInfo)) return [{ type: "KeepPc" }];
    const refusal = this.basicRefusal;
    if (refusal) throw new Error(refusal);
    return [
      { type: "ReachExecPoint", rom: 0, execPoint: this.kernal.keyWait.from, message: `The ${this.coreName} is at READY` },
      { type: "Inject" },
      // --- The placement throws before anything is typed when the rules refuse the code; Run from disk (step 7l)
      // --- loads the build from drive 8 first
      {
        type: "TypeText",
        text: (code) => (code ? (isCbmDiskRun(code) ? CBM_LOAD_FROM_DISK : "") + cbmRunCommand(this.placeCode(code)) : "")
      },
      { type: "KeepPc" }
    ];
  }

  /**
   * Writes the code into RAM where it was assembled and BASIC's pointers after it; returns its entry. Run from disk
   * writes nothing: the IDE has put the build's disk into drive 8, and LOAD brings the code in.
   */
  injectCodeToRun(codeToInject: CodeToInject): number {
    const fromDisk = isCbmDiskRun(codeToInject);
    if (fromDisk && this.driveRefusal) throw new Error(this.driveRefusal);
    const placement = this.placeCode(codeToInject);
    if (fromDisk) return placement.entry;
    for (const segment of placement.segments) {
      for (let i = 0; i < segment.emittedCode.length; i++) {
        this.doWriteMemory((segment.startAddress + i) & 0xffff, segment.emittedCode[i]);
      }
    }
    for (const [address, value] of cbmBasicPointerBytes(placement)) this.doWriteMemory(address, value);
    return placement.entry;
  }

  // ==========================================================================================
  // Memory

  /** The 64K as the CPU sees it now (ROM and I/O where they are banked in) */
  get64KFlatMemory(): Uint8Array {
    const flat = new Uint8Array(0x10000);
    for (let address = 0; address < 0x10000; address++) flat[address] = this.doReadMemory(address);
    return flat;
  }

  /** Drive 8's DOS ROM (16K at $C000 in its own address space), when the machine has the drive */
  protected override getAddressSpaceRomImages(addressSpace: string): Map<number, Uint8Array> {
    const runtime = this.runtime;
    if (addressSpace !== CBM_DRIVE8_ADDRESS_SPACE || !runtime || !this.hasDrive8) return new Map();
    const dos = new Uint8Array(runtime.exports.memory.buffer, cbmCoreOf(runtime.exports).driveRomPtr(), 0x4000).slice();
    return new Map([[DRIVE1541_DOS_PARTITION, dos]]);
  }
}
