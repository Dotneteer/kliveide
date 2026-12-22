import { encodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { t } from "@common/i18n/i18n";
import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { M6502CpuState } from "@common/messaging/EmuApi";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { cbmRomPath } from "@common/commodore/cbmRoms";
import {
  C64_MAP_BASIC,
  C64_MAP_IO,
  C64_MAP_KERNAL,
  C64_MAP_OPEN,
  C64_MAP_RAM,
  C64_PARTITIONS,
  C64_PARTITION_BASIC,
  C64_PARTITION_CHAR,
  C64_PARTITION_COLOR,
  C64_PARTITION_KERNAL,
  C64_PARTITION_LABELS,
  C64_PARTITION_RAM,
  C64_DRIVE8_ADDRESS_SPACE,
  DRIVE1541_DOS_PARTITION
} from "@common/commodore/c64Partitions";
import type { PartitionInfoSet, PartitionKind } from "@common/annotations/partitionInfo";
import {
  MC_C64_PAL_BLEND,
  MC_C64_PORT1_DEVICE,
  MC_C64_PORT2_DEVICE,
  MC_C64_SID_FILTER,
  MC_C64_DRIVE_SOUND,
  MC_C64_SID_FILTER_BIAS,
  MC_C64_SWAP_PORTS
} from "@common/machines/constants";
import { c64SidFilterBias, c64SidFilterLinear } from "./c64SidSettings";
import { c64SysVars } from "./C64SysVars";
import type { SysVar } from "@abstractions/SysVar";
import {
  JOY_B,
  JOY_DOWN,
  JOY_LEFT,
  JOY_RIGHT,
  JOY_UP,
  MOUSE_LEFT,
  MOUSE_RIGHT,
  type IHostJoystickMachine,
  type IHostMouseMachine,
  type JoystickConnector
} from "@emu/machines/IHostInputMachine";
import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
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

import { C64KeyCode, C64_RESTORE_CODE } from "./C64KeyCode";
import { c64KeyMappings } from "./C64KeyMappings";
import { c64BlendedPalette, c64Palette } from "./c64Palette";
import {
  readC64CiaDebugState,
  readC64SidDebugState,
  readC64DriveDebugState,
  C64_DRIVE_F,
  readC64ViaDebugState,
  readC64VicDebugState,
  type C64CiaDebugState,
  type C64SidDebugState,
  type C64DrivePanelState,
  type C64VicDebugState
} from "./C64DebugState";
import {
  C64_SCREEN_FIRST_COLUMN,
  C64_SCREEN_WIDTH,
  C64_TIMINGS,
  type C64Timing
} from "./c64MachineInfo";
import { c64ModelRefusal, c64ProfileOf, type C64Profile } from "./c64Profiles";
import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import {
  AUDIO_SAMPLE_RATE,
  C64_CART_CHANGES,
  DISK_A_CHANGES,
  DISK_A_WP,
  FAST_LOAD,
  REWIND_REQUESTED,
  SAVED_TO_TAPE
} from "@emu/machines/machine-props";
import { C64_AUDIO_CHANNELS, createFixedAudioMixer } from "@emu/machines/audioChannelTables";
import { c1351Count, c64PortDevice, type C64PortDevice } from "./c64PortDevices";
import { loadC64Wasm, type C64WasmLoaderOptions, type C64WasmRuntime } from "./wasm/C64WasmLoader";
import { CbmDisks } from "../CbmDisks";
import { CbmTape, type CbmTapeCore } from "../CbmTape";
import {
  c64BasicPointerBytes,
  c64RunCommand,
  describeC64PlacementProblem,
  isC64PlacementProblem,
  placeC64Code,
  type C64Placement
} from "@common/commodore/codePlacement";
import { C64_LOAD_FROM_DISK, C64_RUN_FROM_DISK_OPTION, isC64CartridgeRun } from "@common/commodore/programFiles";
import { MEDIA_C64_CARTRIDGE, MEDIA_DISK_A, MEDIA_TAPE } from "@common/structs/project-const";
import type { CartBankChanges } from "../CrtFile";
import { C64CartPort, type C64CartExports } from "./C64CartPort";
import { DSK_WHOLE_IMAGE_KEY } from "@emu/machines/disk/disk-changes";
import type { SectorChanges } from "@emu/abstractions/SectorChanges";
import { captureWasmImage, restoreWasmImage, type MachineStateParts } from "@emu/machines/state/wasmStateImage";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import type { HistoryPositionExports } from "@emu/machines/reverse/timelinePosition";
import type { IExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import type { IAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import { WasmHistorySource } from "@emu/machines/history/WasmHistorySource";
import { m6502HistoryExports, type WasmHistoryExports } from "@emu/machines/history/WasmHistoryReader";
import { WasmProfileSource } from "@emu/machines/profile/WasmProfileSource";

/*
 * The Commodore 64 in the IDE (`dev/plans/commodore/C64.md`, COMMODORE_PLAN.md Phase 3b): the host of the
 * WASM core (`wasm/c64/c64.c`). It loads the core and the bundled ROMs, runs whole frames, crops the TV
 * window out of the core's frame buffer and maps its colour indices to RGBA, and puts host keys on the
 * keyboard matrix.
 *
 * The debugger runs the shared in-core loop (Phase 7a, `executeMachineFrame`). The core carries the 6502
 * execution-history recorder and the shared access profile (Phase 7f), read through the shared readers. The
 * registers read and write the core directly, as `BareM6502Host`'s do.
 */
/** The KERNAL's loop waiting for a key (the screen editor's input), and its keyboard buffer's size */
const KERNAL_KEY_WAIT = { from: 0xe5cd, to: 0xe5d4 };
const KEYBOARD_BUFFER_SIZE = 10;
/** KERNAL 901227-03's wait after a tape's FOUND <name>: C= (or Space) goes on, else it times out after ~12 s */
const KERNAL_TAPE_FOUND_WAIT = { from: 0xe4e0, to: 0xe4eb };

/** The C64's CPU in the core's CPU exports, which take a CPU's index first (1 is drive 8's, step 7g) */
const C64_CPU = 0;

/** Machine frames run for each one shown while the tape moves, with fast load on (as the TVC's `FAST_LOAD_FRAMES`) */
const C64_FAST_LOAD_FRAMES = 25;

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
const DC_FILTER_CUTOFF_HZ = 1.4;

export class C64WasmV2Machine
  extends M6502MachineBase
  implements IHostJoystickMachine, IHostMouseMachine, IExecutionHistorySource, IAccessProfileSource
{
  runtime?: C64WasmRuntime;

  // ==========================================================================================
  // Execution history: the 6502 recorder in the core (`m6502-history.c`), read through the shared reader under
  // the Z80 recorder's names; the machine id names the context decoder (`contexts/c64Context.ts`)

  get historyMachineId(): string {
    return this.machineId;
  }

  /** The recorder's exports under the reader's names, one adapter per loaded core */
  private historyAdapter?: { runtime: C64WasmRuntime; exports: WasmHistoryExports };

  private historyExports(): WasmHistoryExports | undefined {
    const runtime = this.runtime;
    if (!runtime) return undefined;
    if (this.historyAdapter?.runtime !== runtime) {
      this.historyAdapter = { runtime, exports: m6502HistoryExports(runtime.exports) };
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
  // The access profile: the shared module in the core (`layouts/c64.ts`); time in CPU cycles

  get profileMachineId(): string {
    return this.machineId;
  }

  private readonly wasmV2Profile = new WasmProfileSource(
    () => this.runtime?.exports,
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

  /** The model's profile (`c64Profiles.ts`): its chips, KERNAL and video standard */
  readonly profile: C64Profile;
  /** The model's timing and TV window */
  private readonly timing: C64Timing;

  /** The TV window as RGBA, rebuilt from the core's colour indices after every frame */
  private readonly screen: Uint32Array;
  private readonly screenBytes: Uint8ClampedArray;

  /** The audio mixer's gains and taps: the SID's three voices (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer = createFixedAudioMixer("c64", C64_AUDIO_CHANNELS, () => this.runtime as any);
  /** The current frame's samples; the array and its objects are reused */
  private readonly audioSamples: AudioSample[] = [];

  /** The palette stage (D15): the chip's 16 colours, or with the PAL delay line 256 (above << 4 | index) */
  private palette = c64Palette("later");
  private blendedPalette?: Uint32Array;

  constructor(
    readonly machineId: string,
    readonly modelInfo?: MachineModel,
    config?: MachineConfigSet,
    protected readonly messenger?: MessengerBase,
    private readonly loaderOptions?: C64WasmLoaderOptions
  ) {
    super(config ?? modelInfo?.config ?? {});
    this.profile = c64ProfileOf(modelInfo?.modelId);
    this.timing = C64_TIMINGS[this.profile.timing];
    this.screen = new Uint32Array(C64_SCREEN_WIDTH * this.timing.height);
    this.screenBytes = new Uint8ClampedArray(this.screen.buffer);
    this.cpuVariant = 1; // --- the 6510 (`m6502.h`)
    this.baseClockFrequency = this.timing.clockHz;
    this.clockMultiplier = 1;
    this.reset();
  }

  /** The core's exports; undefined until `setup` loads it */
  private get core() {
    return this.runtime?.exports;
  }

  private requireRuntime(): C64WasmRuntime {
    if (!this.runtime) throw new Error("The C64 WASM core is not loaded; call setup() first.");
    return this.runtime;
  }

  /** Loads the core (once), uploads the bundled ROMs and powers the machine on */
  async setup(): Promise<void> {
    this.runtime ??= await loadC64Wasm(this.loaderOptions);
    const runtime = this.runtime;
    const rom = async (id: Parameters<typeof cbmRomPath>[0]) =>
      this.loadRomFromResource(cbmRomPath(id).replace(/^roms\//, "").replace(/\.rom$/, ""));
    runtime.basic.set((await rom("c64-basic-901226-01")).subarray(0, 0x2000));
    runtime.kernal.set((await rom(this.profile.kernal)).subarray(0, 0x2000));
    runtime.chargen.set((await rom("c64-chargen-901225-01")).subarray(0, 0x1000));
    // --- Drive 8's DOS (DRIVE_1541.md, step 6c)
    new Uint8Array(runtime.exports.memory.buffer, runtime.exports.c64DriveRomPtr(), 0x4000).set(
      (await rom("1541-dos-325302-01-901229-05")).subarray(0, 0x4000)
    );
    this.cartPort ??= new C64CartPort(() => this.requireRuntime().exports as unknown as C64CartExports, runtime);
    // --- The cartridge before the power-on: it boots with the machine (D-7.17)
    this.applyCartridge(this.getMachineProperty(MEDIA_C64_CARTRIDGE));
    // --- The CIAs' generation survives a power-on (`cia6526Reset`); the VIC-II sets the rest (`c64Init`)
    runtime.exports.c64SetCiaModel(this.profile.newCia ? 1 : 0);
    runtime.exports.c64Init(this.profile.chip);
    // --- The model's ports (8c): the C64GS has no serial port, so no drive 8; it and the SX-64 have no cassette port
    runtime.exports.c64SetDrive8(this.profile.iec ? 1 : 0);
    this.disks ??= new CbmDisks(() => this.requireRuntime().exports, runtime);
    if (this.profile.iec) this.insertDisk(this.getMachineProperty(MEDIA_DISK_A), false);
    this.tape ??= new CbmTape(() => this.requireRuntime().exports as unknown as CbmTapeCore, () => this.timing.clockHz);
    if (this.profile.datasette) this.tape.insert(this.getMachineProperty(MEDIA_TAPE));
    this.applyPortDevices();
    this.applySidFilter();
    this.applyDriveSound();
    this.syncAudioSampleRate();
    this.preparePalette();
    this.baseClockFrequency = this.timing.clockHz;
    this.setTactsInFrame(runtime.exports.c64GetFrameCycles());
    this.syncFromCore();
  }

  /** Power on: the RAM pattern, every chip reset, the ROMs kept */
  override hardReset(): void {
    super.hardReset();
    this.reset();
    this.publishDiskChanges(true);
    this.publishCartridgeChanges(this.cartPort?.publish(true));
    this.core?.c64Init(this.profile.chip);
    this.core?.c64SetDrive8(this.profile.iec ? 1 : 0);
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
    this.executionContext.lastTerminationReason = null;
    // --- Before `setup` the constructor runs this too, with the fields not yet set
    const timing = this.timing ?? C64_TIMINGS.pal;
    this.setTactsInFrame(timing.cyclesPerLine * timing.lines);
    this.core?.c64Reset();
    this.syncFromCore();
  }

  // ==========================================================================================
  // Registers: the core's

  override get pc(): number {
    return this.core ? this.core.c64GetCpuPc() : 0;
  }
  override set pc(value: number) {
    this.core?.c64SetCpuPc(C64_CPU, value & 0xffff);
  }
  override get a(): number {
    return this.core ? this.core.c64GetCpuA() : 0;
  }
  override set a(value: number) {
    this.core?.c64SetCpuA(C64_CPU, value & 0xff);
  }
  override get x(): number {
    return this.core ? this.core.c64GetCpuX() : 0;
  }
  override set x(value: number) {
    this.core?.c64SetCpuX(C64_CPU, value & 0xff);
  }
  override get y(): number {
    return this.core ? this.core.c64GetCpuY() : 0;
  }
  override set y(value: number) {
    this.core?.c64SetCpuY(C64_CPU, value & 0xff);
  }
  override get s(): number {
    return this.core ? this.core.c64GetCpuS() : 0;
  }
  override set s(value: number) {
    this.core?.c64SetCpuS(C64_CPU, value & 0xff);
  }
  override get p(): number {
    return this.core ? this.core.c64GetCpuP() : 0x24;
  }
  override set p(value: number) {
    this.core?.c64SetCpuP(C64_CPU, value & 0xff);
  }

  /** The CPU's view of a byte, without side effects */
  override doReadMemory(address: number): number {
    return this.core ? this.core.c64Peek(address & 0xffff) : 0;
  }

  /** Writes the RAM underneath */
  override doWriteMemory(address: number, value: number): void {
    if (this.runtime) writeCoreBytes(this.runtime, this.runtime.ram, [value & 0xff], address & 0xffff);
  }

  /** The core's time and CPU flags, into the fields the base keeps */
  private syncFromCore(): void {
    const core = this.core;
    if (!core) return;
    this.tacts = core.c64GetCpuCycles();
    this.frames = core.c64GetFrames();
    // --- The history's frame position (`M6502_HISTORY_FRAME_TACT`): the timeline's fraction of a frame
    this.currentFrameTact = core.c64GetRasterLine() * this.timing.cyclesPerLine + Math.max(0, core.c64GetRasterCycle() - 1);
    this.opStartAddress = core.c64GetCpuOpStart();
    this.jammed = core.c64GetCpuJammed() !== 0;
    this.irqLine = core.c64GetCpuIrqLine() !== 0;
    this.nmiLine = core.c64GetCpuNmiLine() !== 0;
    this.portDdr = core.c64GetCpuPortDdr();
    this.portData = core.c64GetCpuPortData();
  }

  override getCpuState(): M6502CpuState {
    this.syncFromCore();
    return super.getCpuState();
  }

  protected getShadowCallStack(): M6502CallFrame[] {
    const core = this.core;
    if (!core) return [];
    return Array.from({ length: core.c64GetCallDepth() }, (_, i) => {
      const word = core.c64GetCallFrame(C64_CPU, i) >>> 0;
      return { returnAddress: word & 0xffff, kind: M6502_FRAME_KINDS[(word >>> 16) & 0xff] ?? "jsr" };
    });
  }

  override getInterruptDepth(): number {
    return this.core ? this.core.c64GetInterruptDepth() : 0;
  }

  override markStepOutAddress(): void {
    // --- The debug target's: a step-out on drive 8 waits for the drive's return address
    const address = this.core ? this.core.c64GetStepOutAddress(this.debugTarget) >>> 0 : 0xffffffff;
    this.stepOutAddress = address === 0xffffffff ? -1 : address;
  }

  // ==========================================================================================
  // Drive 8's debugger (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g, DRIVE_1541.md D-6g5)

  /**
   * The CPU the debugger steps (`cpus` index): 0 the C64's 6510, 1 drive 8's 6502. Step Into, Over and Out
   * and the step policy follow it; breakpoints on either CPU stop the machine whichever it is. The host's,
   * not the core's: a state or a timeline position restored into the core does not change it.
   */
  private debugTarget = 0;

  /** The CPU whose breakpoint ended the last core run (`c64GetStopCpu`), read right after the run */
  private lastStopCpu = 0;

  /** Drive 8's 6502 (CPU 1): its registers, cycles and last instruction's accesses; CPU 0 is `getCpuState` */
  getCpuStateOf(cpuIndex: number): M6502CpuState | undefined {
    if (cpuIndex === 0) return this.getCpuState();
    const core = this.core;
    const runtime = this.runtime;
    if (cpuIndex !== 1 || !core || !runtime) return undefined;
    const drive = this.driveAccess;
    importAccessLog(drive, runtime.driveAccessLog, core.c64GetAccessLogCount(1));
    return {
      cpuKind: "m6502",
      variant: core.c64GetCpuKind(1),
      // --- A pause ends on the C64's boundary, usually inside one of the drive's instructions with its PC past the
      // --- operands: the panel shows that instruction's address, a real one to set a breakpoint at (step 7h, found
      // --- in the app); the next run finishes the instruction first (`enter`)
      pc: core.c64GetCpuAtFetch(1) || core.c64GetCpuJammed(1) ? core.c64GetCpuPc(1) : core.c64GetCpuOpStart(1),
      a: core.c64GetCpuA(1),
      x: core.c64GetCpuX(1),
      y: core.c64GetCpuY(1),
      s: core.c64GetCpuS(1),
      p: core.c64GetCpuP(1),
      tacts: core.c64GetDriveCycles(),
      tactsAtLastStart: 0,
      jammed: core.c64GetCpuJammed(1) !== 0,
      irqLine: core.c64GetCpuIrqLine(1) !== 0,
      nmiLine: core.c64GetCpuNmiLine(1) !== 0,
      portDdr: 0,
      portData: 0,
      opStartAddress: core.c64GetCpuOpStart(1),
      lastMemoryReads: drive.lastMemoryReads.slice(0, drive.lastMemoryReadsCount),
      lastMemoryReadValue: drive.lastMemoryReadValue,
      lastMemoryWrites: drive.lastMemoryWrites.slice(0, drive.lastMemoryWritesCount),
      lastMemoryWriteValue: drive.lastMemoryWriteValue
    };
  }

  /** Drive 8's 64K as its 6502 reads it (`c64DrivePeek`: no side effects on the VIAs); CPU 0's is `get64KFlatMemory` */
  getCpuMemoryOf(cpuIndex: number): Uint8Array | undefined {
    if (cpuIndex === 0) return this.get64KFlatMemory();
    const core = this.core;
    if (cpuIndex !== 1 || !core) return undefined;
    const memory = new Uint8Array(0x10000);
    for (let address = 0; address < 0x10000; address++) memory[address] = core.c64DrivePeek(address);
    return memory;
  }

  /** Sets a register of drive 8's 6502 (CPU 1); CPU 0's go through the machine's own setters */
  setCpuRegisterOf(cpuIndex: number, register: string, value: number): boolean {
    const core = this.core;
    if (!core || (cpuIndex !== 0 && cpuIndex !== 1)) return false;
    switch (register.toUpperCase()) {
      case "PC":
        core.c64SetCpuPc(cpuIndex, value & 0xffff);
        break;
      case "A":
        core.c64SetCpuA(cpuIndex, value & 0xff);
        break;
      case "X":
        core.c64SetCpuX(cpuIndex, value & 0xff);
        break;
      case "Y":
        core.c64SetCpuY(cpuIndex, value & 0xff);
        break;
      case "S":
      case "SP":
        core.c64SetCpuS(cpuIndex, value & 0xff);
        break;
      case "P":
        core.c64SetCpuP(cpuIndex, value & 0xff);
        break;
      default:
        return false;
    }
    if (cpuIndex === 0) this.syncFromCore();
    return true;
  }

  /** D-7.8: the history records the C64's CPU only, so a stop inside one of its instructions ends the timeline */
  reverseUnreachableStop(): string | undefined {
    return this.core && this.core.c64GetPositionExact() === 0 ? t("emu.c64.reverse.inexactStop") : undefined;
  }

  getDebugTarget(): number {
    return this.debugTarget;
  }

  setDebugTarget(cpuIndex: number): void {
    this.debugTarget = cpuIndex === 1 ? 1 : 0;
    this.core?.c64SetDebugTarget(this.debugTarget);
  }

  /** The CPU drive 8's breakpoints and its steps read (its RAM, VIAs and ROM as the drive sees them) */
  private readonly driveStopMachine = (() => {
    const self = this;
    return {
      get executionContext() {
        return self.executionContext;
      },
      get pc() {
        return self.core!.c64GetCpuPc(1);
      },
      get stepOutAddress() {
        return self.stepOutAddress;
      },
      getPartition: (): number | undefined => undefined,
      getCallInstructionLength: (): number => {
        const opcode = self.core!.c64DrivePeek(self.core!.c64GetCpuPc(1));
        return opcode === 0x20 ? 3 : opcode === 0x00 ? 2 : 0;
      },
      getInterruptDepth: (): number => self.core!.c64GetInterruptDepth(1)
    };
  })();

  /**
   * A stop of the CPU that is not the debug target (`c64GetStopCpu`): its breakpoints decide, at its
   * instruction boundary, while the target may be inside an instruction. Only its breakpoints: the step
   * policy belongs to the target.
   */
  private otherCpuStops(cpu: number): boolean {
    const main = this.executionContext.debugSupport;
    const store = cpu === 0 ? main : main?.cpuStore?.(cpu);
    if (!store) return false;
    const pc = this.core!.c64GetCpuPc(cpu);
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

  /** The access-breakpoint test for the CPU that stopped: the C64's on its imported log, drive 8's on its own */
  private hasAccessStop(runtime: C64WasmRuntime): boolean {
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
    importAccessLog(drive, runtime.driveAccessLog, runtime.exports.c64GetAccessLogCount(1));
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
   * whole instructions (`c64ExecuteHostFrame`, Phase 7f); anything else
   * goes through the shared debug loop (`wasmDebugLoop.ts`, COMMODORE_PLAN.md Phase 7a).
   */
  executeMachineFrame(): FrameTerminationMode {
    const core = this.core;
    if (!core) throw new Error("The C64 WASM core is not loaded; call setup() first.");
    const context = this.executionContext;
    if (this.hostSyncPending) {
      // --- The core came back from a timeline's past or replay: the host's live control-port inputs go in again
      // --- (the values only: a device plugged in again would restart its POT sync, `c64SetPotDevice`)
      this.hostSyncPending = false;
      for (const port of [1, 2] as const) {
        this.sendPots(port);
        this.sendSwitches(port);
      }
    }
    if (context.debugStepMode !== DebugStepMode.NoDebug || context.frameTerminationMode !== FrameTerminationMode.Normal) {
      return this.executeDebugLoop(this.runtime!);
    }
    this.setCapture(false);
    this.emulateKeystroke();
    this.typeIntoKeyboardBuffer();
    this.pressAfterFound();
    core.c64ExecuteHostFrame();
    // --- Fast load (Machine › Tape › Fast Load, on by default): more machine frames while the KERNAL works the tape;
    // --- it reads the real pulses, only sooner (the TVC's pattern)
    if (this.getMachineProperty(FAST_LOAD) !== false && this.isTapeBusy()) {
      for (let i = 1; i < C64_FAST_LOAD_FRAMES && this.isTapeBusy(); i++) {
        this.typeIntoKeyboardBuffer();
        this.pressAfterFound();
        core.c64ExecuteHostFrame();
      }
    }
    this.publishRecording();
    this.frameCompleted = core.c64GetFrameCompleted() !== 0;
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

  /** The core's data-access log (`c64SetCapture`): on while the debugger runs, off in a plain run */
  private capturing = false;

  private setCapture(on: boolean): void {
    if (on === this.capturing) return;
    this.capturing = on;
    this.core?.c64SetCapture(on ? 1 : 0);
  }

  private debugLoopHost?: { runtime: C64WasmRuntime; host: WasmDebugLoopHost };

  private executeDebugLoop(runtime: C64WasmRuntime): FrameTerminationMode {
    if (this.debugLoopHost?.runtime !== runtime) {
      this.debugLoopHost = { runtime, host: this.createDebugLoopHost(runtime) };
    }
    return runWasmDebugLoop(this.debugLoopHost.host);
  }

  private createDebugLoopHost(runtime: C64WasmRuntime): WasmDebugLoopHost {
    const wasm = runtime.exports;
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
        return self.debugTarget === 0 ? self.pc : wasm.c64GetCpuPc(1);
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
        wasm.c64SetDebugTarget(this.debugTarget);
        this.lastStopCpu = this.debugTarget;
        // --- The access log feeds memory breakpoints and the CPU panel's last accesses
        this.setCapture(this.executionContext.debugSupport !== undefined);
        // --- A plain frame before this one may have left the CPU inside an instruction (a reset does too)
        wasm.c64FinishInstruction();
        // --- ...and drive 8, the target, too: a pause ends on the C64's boundary, where the drive is usually
        // --- inside one of its own instructions, its PC already past the operands. Without this a drive
        // --- breakpoint at that PC "stopped" before the drive reached it, and a step only finished the
        // --- instruction in flight (the PC did not move)
        if (this.debugTarget === 1 && !wasm.c64GetCpuAtFetch(1) && !wasm.c64GetCpuJammed(1)) {
          wasm.c64ExecuteInstruction();
        }
        this.emulateKeystroke();
        this.typeIntoKeyboardBuffer();
        return undefined;
      },
      executeInstruction: () => {
        wasm.c64ExecuteInstruction();
        this.lastStopCpu = this.debugTarget;
        return wasm.c64GetFrameCompleted() !== 0;
      },
      executeUntilStop: (extraStop, mask, accessMask) => {
        const executed = wasm.c64ExecuteUntilStop(extraStop, mask, accessMask);
        this.lastStopCpu = wasm.c64GetStopCpu();
        return executed;
      },
      lastOpStart: () => wasm.c64GetDebugOpStart(),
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
      coreFrameCompleted: () => wasm.c64GetFrameCompleted() !== 0,
      // --- The registers are the core's: the PC needs no mirror
      mirrorPc: () => wasm.c64GetCpuPc(this.debugTarget),
      historyStopReached: () => wasm.m6502HistoryCheckStop() !== 0,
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
          () => 0x0100 | wasm.c64GetCpuS(1),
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
  private importBusAccess(runtime: C64WasmRuntime): void {
    importAccessLog(this, runtime.accessLog, runtime.exports.c64GetAccessLogCount());
  }

  /** The core's program store for breakpoint conditions (`conditionStore.ts`) */
  getConditionStore(): ConditionStore | undefined {
    const runtime = this.runtime;
    return runtime ? conditionStoreOf(runtime as unknown as Parameters<typeof conditionStoreOf>[0]) : undefined;
  }

  // ==========================================================================================
  // Screen

  get screenWidthInPixels(): number {
    return C64_SCREEN_WIDTH;
  }

  get screenHeightInPixels(): number {
    return this.timing.height;
  }

  getAspectRatio = (): [number, number] => [this.timing.pixelAspect, 1];

  /** The palette of the core's chip (its luma set) and, when `MC_C64_PAL_BLEND` is on, the delay line's */
  private preparePalette(): void {
    const lumaSet = this.core?.c64GetVicOldLuma() ? "first" : "later";
    this.palette = c64Palette(lumaSet);
    this.blendedPalette = this.config?.[MC_C64_PAL_BLEND] === true ? c64BlendedPalette(lumaSet) : undefined;
  }

  /**
   * Crops the TV window out of the core's frame buffer and maps its colour indices to RGBA; with the PAL
   * delay line, each pixel's chroma is averaged with the pixel above it (the line before the window's first
   * is in the frame buffer too)
   */
  private renderScreen(): void {
    const runtime = this.runtime;
    if (!runtime) return;
    const stride = runtime.exports.c64GetScreenWidth();
    const pixels = runtime.pixels;
    const blended = this.blendedPalette;
    const palette = this.palette;
    let out = 0;
    const { firstLine, height } = this.timing;
    for (let y = 0; y < height; y++) {
      let at = (firstLine + y) * stride + C64_SCREEN_FIRST_COLUMN;
      if (blended) {
        for (let x = 0; x < C64_SCREEN_WIDTH; x++, at++) {
          this.screen[out++] = blended[((pixels[at - stride] & 0x0f) << 4) | (pixels[at] & 0x0f)];
        }
      } else {
        for (let x = 0; x < C64_SCREEN_WIDTH; x++) {
          this.screen[out++] = palette[pixels[at++] & 0x0f];
        }
      }
    }
  }

  getPixelBuffer(): Uint32Array {
    return this.screen;
  }

  getPixelBufferBytes(): Uint8ClampedArray {
    return this.screenBytes;
  }

  /** The core draws as the beam goes: the current frame buffer is the instant screen */
  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    this.renderScreen();
    return this.screen;
  }

  // ==========================================================================================
  // Sound (`wasm/c64/c64-audio.c`): the SID's simple audio path until the analog stages

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    if (key === AUDIO_SAMPLE_RATE) this.syncAudioSampleRate();
    else if (key === MEDIA_DISK_A) {
      if (this.profile.iec) this.insertDisk(value, true);
    }
    else if (key === DISK_A_WP) this.disks?.setWriteProtected(!!value);
    else if (key === MEDIA_TAPE) {
      if (this.profile.datasette) this.tape?.insert(value);
    }
    else if (key === REWIND_REQUESTED && value !== false) this.tape?.rewind();
    else if (key === MEDIA_C64_CARTRIDGE) this.applyCartridge(value);
  }

  // ==========================================================================================
  // The cartridge port (`../CrtFile.ts`, `wasm/c64/c64-cart.c`; IDE_INTEGRATION.md step 7n, D-7.17)

  private cartPort?: C64CartPort;

  /** A cartridge (a `CrtImage` from the media store) into the core's port, or out of it (`C64CartPort`) */
  private applyCartridge(value: unknown): void {
    this.cartPort?.insert(value);
  }

  /** An EasyFlash's written banks, for the emulator window to save */
  private publishCartridgeChanges(changes: CartBankChanges | undefined): boolean {
    if (!changes) return false;
    const pending = this.getMachineProperty(C64_CART_CHANGES) as CartBankChanges | undefined;
    super.setMachineProperty(C64_CART_CHANGES, new Map([...(pending ?? []), ...changes]));
    return true;
  }

  /** The guest's unpublished writes to the EasyFlash, taken (the main process saves them before it leaves) */
  takeCartridgeChanges(): CartBankChanges | undefined {
    const pending = this.getMachineProperty(C64_CART_CHANGES) as CartBankChanges | undefined;
    const changes = this.cartPort?.publish(true);
    super.setMachineProperty(C64_CART_CHANGES, undefined);
    return pending || changes ? new Map([...(pending ?? []), ...(changes ?? [])]) : undefined;
  }

  /** After a reverse-debugging fork: the EasyFlash's file follows the restored flash */
  republishDisks(): boolean {
    return this.publishCartridgeChanges(this.cartPort?.republish());
  }

  /** The type of the cartridge in the port (`c64-cart.c`'s `C64_CART_*`; 0 for none) */
  get cartridgeType(): number {
    return this.runtime ? (this.runtime.exports as unknown as C64CartExports).c64CartGetType() : 0;
  }

  // ==========================================================================================
  // The Datasette (`../CbmTape.ts`, `wasm/c64/c64-tape.c`; IDE_INTEGRATION.md step 7m, D-7.16)

  private tape?: CbmTape;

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
      { type: "Start", message: "The C64 starts and LOADs from the tape" },
      { type: "TypeText", text: "LOAD\rRUN\r" },
      { type: "KeepPc" }
    ];
  }

  // ==========================================================================================
  // Drive 8's disk (`../CbmDisks.ts`, DRIVE_1541.md step 6f)

  private disks?: CbmDisks;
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
    this.publishCartridgeChanges(this.cartPort?.publish(this.framesSinceFlush === 0));
    this.framesSinceFlush = 0;
  }

  /** The guest's unpublished writes to drive 8 as the disk's whole new image, taken (the main process saves them) */
  takeDiskImage(): Uint8Array | undefined {
    return this.disks?.publish(true);
  }

  // ==========================================================================================
  // State files (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md`; IDE_INTEGRATION.md step 7e)

  /** The core's id in state files: one core runs the C64 */
  get reverseCoreId(): string {
    return "c64";
  }

  /** The runtime under the name the state flow reads its module by (`machineStateFile.ts`) */
  get wasmV2Runtime(): C64WasmRuntime | undefined {
    return this.runtime;
  }

  /**
   * The whole machine as the core's memory image: CPU, RAM, ROMs, the chips, drive 8 with its disk. The sound
   * output and the debugger's state are volatile (`build-c64-wasm.cjs`), so the host's settings stay out of it.
   */
  saveMachineState(): MachineStateParts {
    const runtime = this.requireRuntime();
    return { ...captureWasmImage("c64", runtime.module, runtime.exports.memory.buffer), host: {} };
  }

  /**
   * Puts the machine back into a saved state. The disk in drive 8 comes from the state, detached from its file
   * (D11); queued keys and typing of the replaced run are dropped; the live host's settings (audio rate, SID filter,
   * mixer gains, control ports) stay, as they live in volatile statics or in the host.
   * @throws MachineStateMismatchError when the state was saved by another core or layout
   */
  loadMachineState(parts: MachineStateParts): void {
    const runtime = this.requireRuntime();
    restoreWasmImage(parts, "c64", runtime.module, runtime.exports.memory.buffer);
    this.emulatedKeyStrokes.length = 0;
    this.typing = [];
    this.disks?.afterStateLoad();
    this.cartPort?.afterStateLoad();
    this.tape?.afterStateLoad();
    this.framesSinceFlush = 0;
    // --- The control ports' devices and lines are the state's (`c64-pot.c`): the host's next input changes them
    this.frameCompleted = runtime.exports.c64GetFrameCompleted() !== 0;
    this.setTactsInFrame(runtime.exports.c64GetFrameCycles());
    this.syncFromCore();
    this.renderScreen();
  }

  // ==========================================================================================
  // Reverse debugging (`reverse/Timeline.ts`; IDE_INTEGRATION.md step 7f): the timeline runs the host frame, and
  // positions are the 6502 recorder's

  get reverseRuntime(): C64WasmRuntime | undefined {
    return this.runtime;
  }

  /** A frame, then the instruction it ended in: frames end on instruction boundaries, as the Z80 cores' do */
  readonly reverseFrameExport = "c64ExecuteHostFrame";

  /** The recorder's position exports under the names the timeline calls (`m6502HistoryExports`) */
  reversePositionExports(exports: object): HistoryPositionExports {
    return m6502HistoryExports(exports as C64WasmRuntime["exports"]);
  }

  isAtFrameBoundary(): boolean {
    return this.core?.c64GetFrameCompleted() !== 0;
  }

  /** The host keeps no machine state of its own: the control ports' mirrors are the live input */
  captureHostState(): Record<string, unknown> {
    return {};
  }

  /** After a replay or a return to the present: queued keys and typing are dropped, the mirrors re-read */
  restoreHostState(_state: unknown): void {
    const core = this.requireRuntime().exports;
    this.emulatedKeyStrokes.length = 0;
    this.typing = [];
    this.frameCompleted = core.c64GetFrameCompleted() !== 0;
    this.setTactsInFrame(core.c64GetFrameCycles());
    this.syncFromCore();
    this.renderScreen();
  }

  /** The control ports' live inputs go into the core again before the next frame */
  private hostSyncPending = false;

  invalidateHostSync(): void {
    this.hostSyncPending = true;
  }

  /** The 6581's filter (`MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`; SID_STAGE_B.md B4), host settings, applied live */
  private sidFilterLinear?: boolean;
  private sidFilterBias?: number;

  private applySidFilter(): void {
    const linear = this.sidFilterLinear ?? c64SidFilterLinear(this.config?.[MC_C64_SID_FILTER]);
    const bias = this.sidFilterBias ?? c64SidFilterBias(this.config?.[MC_C64_SID_FILTER_BIAS]);
    this.core?.c64SetSidFilterQuality(linear ? 0 : 1);
    this.core?.c64SetSidFilterBias(bias);
  }

  /** Drive 8's motor and head sounds (`MC_C64_DRIVE_SOUND`, step 7k): a host setting, off by default, applied live */
  private driveSound?: boolean;

  private applyDriveSound(): void {
    const on = this.driveSound ?? this.config?.[MC_C64_DRIVE_SOUND] === true;
    this.core?.c64SetDriveSound(on ? 1000 : 0);
  }

  /** The host's audio rate (`AUDIO_SAMPLE_RATE`) and the DC filter's coefficient for it */
  private syncAudioSampleRate(): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate === "number" && rate > 0) {
      this.core?.c64SetAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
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
    const count = runtime.exports.c64GetAudioSampleCount();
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
  // Keyboard

  getKeyCodeSet(): KeyCodeSet {
    return C64KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return c64KeyMappings;
  }

  setKeyStatus(key: number, isDown: boolean): void {
    const core = this.core;
    // --- The C64GS has no keyboard (8c): neither the matrix nor RESTORE
    if (!core || !this.profile.keyboard) return;
    if (key === C64_RESTORE_CODE) core.c64SetRestore(isDown ? 1 : 0);
    else core.c64SetKey(key >> 3, key & 7, isDown ? 1 : 0);
  }

  // ==========================================================================================
  // Control ports (C64.md §5)

  /** Whether the left joystick side drives port 1 (`MC_C64_SWAP_PORTS`; by default it drives port 2) */
  private get portsSwapped(): boolean {
    return this.swappedPorts ?? this.config?.[MC_C64_SWAP_PORTS] === true;
  }
  private swappedPorts?: boolean;

  /** The control port a host joystick side drives: left on port 2 unless swapped */
  portOf(side: JoystickConnector): 1 | 2 {
    return (side === "left") !== this.portsSwapped ? 2 : 1;
  }

  /** What is plugged into each control port (`MC_C64_PORT1_DEVICE` / `MC_C64_PORT2_DEVICE`, or a live change) */
  private readonly portDevices: [C64PortDevice, C64PortDevice] = [
    c64PortDevice(this.config?.[MC_C64_PORT1_DEVICE]),
    c64PortDevice(this.config?.[MC_C64_PORT2_DEVICE])
  ];
  /** Per port: the joystick switches the host's sides hold, and the switches the mouse's buttons close */
  private readonly portJoystick = [0, 0];
  private readonly portButtons = [0, 0];
  /** Per port: the paddles' counts, or the 1351's position (unbounded; the mouse reports it modulo 64) */
  private readonly portX = [128, 128];
  private readonly portY = [128, 128];

  /** The device in control port `port` */
  portDevice(port: 1 | 2): C64PortDevice {
    return this.portDevices[port - 1];
  }

  /** Holds a host joystick side's pins (`IHostJoystickMachine`) on its control port, in CIA1's bit order */
  setJoystickState(side: JoystickConnector, bits: number): void {
    const port = this.portOf(side);
    const switches =
      (bits & JOY_UP ? 0x01 : 0) | (bits & JOY_DOWN ? 0x02 : 0) | (bits & JOY_LEFT ? 0x04 : 0) | (bits & JOY_RIGHT ? 0x08 : 0) | (bits & JOY_B ? 0x10 : 0);
    this.portJoystick[port - 1] = this.portDevice(port) === "joystick" ? switches : 0;
    this.sendSwitches(port);
  }

  /**
   * The captured host mouse (`IHostMouseMachine`) moves the paddles and the 1351s plugged in. Paddles: X
   * turns the first paddle (POTX), Y the second (POTY), up and right raising the count; the left button is
   * the first paddle's fire (the joystick's left line), the right button the second's (right). The 1351
   * (proportional mode): its position, modulo 64, in bits 6-1 of POTX/POTY, moving the mouse up raises POTY;
   * the left button is fire, the right button up (C64_SYSTEM.md §4.4).
   */
  mousePacket(buttons: number, dx: number, dy: number, _dz: number): void {
    for (const port of [1, 2] as const) {
      const i = port - 1;
      const device = this.portDevice(port);
      if (device === "paddles") {
        this.portX[i] = Math.max(0, Math.min(255, this.portX[i] + dx));
        this.portY[i] = Math.max(0, Math.min(255, this.portY[i] + dy));
        this.portButtons[i] = (buttons & MOUSE_LEFT ? 0x04 : 0) | (buttons & MOUSE_RIGHT ? 0x08 : 0);
      } else if (device === "mouse") {
        this.portX[i] += dx;
        this.portY[i] += dy;
        this.portButtons[i] = (buttons & MOUSE_LEFT ? 0x10 : 0) | (buttons & MOUSE_RIGHT ? 0x01 : 0);
      } else {
        continue;
      }
      this.sendPots(port);
      this.sendSwitches(port);
    }
  }

  /** How often software has read POTX/POTY: rising, it draws its own pointer (`IHostMouseMachine`) */
  mousePortReadCount(): number {
    return this.core?.c64GetPotReads() ?? 0;
  }

  /** Plugs `device` into control port `port` in the running machine (the menu also saves it) */
  setPortDevice(port: 1 | 2, device: C64PortDevice): void {
    this.portDevices[port - 1] = device;
    this.portJoystick[port - 1] = 0;
    this.portButtons[port - 1] = 0;
    this.applyPortDevice(port);
  }

  /** Puts every port's device into the core (after a power-on, which unplugs them there) */
  private applyPortDevices(): void {
    this.applyPortDevice(1);
    this.applyPortDevice(2);
  }

  private applyPortDevice(port: 1 | 2): void {
    const device = this.portDevice(port);
    this.core?.c64SetPotDevice(port, device === "paddles" ? 1 : device === "mouse" ? 2 : 0);
    this.sendPots(port);
    this.sendSwitches(port);
  }

  private sendPots(port: 1 | 2): void {
    const i = port - 1;
    const device = this.portDevice(port);
    if (device === "paddles") this.core?.c64SetPot(port, this.portX[i], this.portY[i]);
    else if (device === "mouse") this.core?.c64SetPot(port, c1351Count(this.portX[i]), c1351Count(this.portY[i]));
  }

  private sendSwitches(port: 1 | 2): void {
    this.core?.c64SetJoystick(port, this.portJoystick[port - 1] | this.portButtons[port - 1]);
  }

  /**
   * `swapPorts:<0|1>` swaps the host's joystick sides between the control ports, `portDevice:<1|2>:<device>`
   * plugs a device in; both live (the menu also saves the configuration)
   */
  override async executeCustomCommand(command: string): Promise<any> {
    if (command === "loadAndRunDisk") {
      this.typeWhenWaiting(['LOAD"*",8,1\r', "RUN\r"]);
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
    const filter = /^sidFilter:(accurate|linear)$/.exec(command);
    if (filter) {
      this.sidFilterLinear = filter[1] === "linear";
      this.applySidFilter();
      return;
    }
    const bias = /^sidFilterBias:(-?\d+)$/.exec(command);
    if (bias) {
      this.sidFilterBias = c64SidFilterBias(Number(bias[1]));
      this.applySidFilter();
      return;
    }
    const swap = /^swapPorts:([01])$/.exec(command);
    if (swap) {
      // --- A held direction stays on the port it was pressed on otherwise; release both
      this.portJoystick[0] = this.portJoystick[1] = 0;
      this.sendSwitches(1);
      this.sendSwitches(2);
      this.swappedPorts = swap[1] === "1";
      return;
    }
    const plug = /^portDevice:([12]):(\w+)$/.exec(command);
    if (plug) {
      this.setPortDevice(Number(plug[1]) as 1 | 2, c64PortDevice(plug[2]));
      return;
    }
    return super.executeCustomCommand(command);
  }

  // ==========================================================================================
  // Typing through the KERNAL's keyboard buffer (Load and Run Disk in Drive 8, DRIVE_1541.md step 6f)

  /** The lines to type, each when the KERNAL waits for a key again (after the one before has run) */
  private typing: number[][] = [];

  /** Queues lines (ASCII capitals, digits and signs: their PETSCII codes are the same; \r ends a line) */
  typeWhenWaiting(lines: string[]): void {
    this.typing = lines.map((line) => [...line].map((c) => c.charCodeAt(0)));
  }

  /**
   * Before a frame: when the KERNAL waits for a key (its key-wait loop, `KERNAL_KEY_WAIT`, with an empty buffer, as the
   * test harness checks), the next up-to-10 characters go into the buffer ($0277, the count at $C6)
   */
  private typeIntoKeyboardBuffer(): void {
    const line = this.typing[0];
    const runtime = this.runtime;
    if (!line || !runtime) return;
    const pc = this.core!.c64GetCpuPc();
    if (pc < KERNAL_KEY_WAIT.from || pc > KERNAL_KEY_WAIT.to || runtime.ram[0xc6] !== 0) return;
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
    const pc = this.core!.c64GetCpuPc();
    const inWait = pc >= KERNAL_TAPE_FOUND_WAIT.from && pc <= KERNAL_TAPE_FOUND_WAIT.to;
    if (this.foundKey === "armed" && inWait) {
      this.setKeyStatus(C64KeyCode.Cbm, true);
      this.foundKey = "held";
    } else if (this.foundKey === "held" && !inWait) {
      this.setKeyStatus(C64KeyCode.Cbm, false);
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

  // ==========================================================================================
  // Memory

  /** The 64K as the CPU sees it now (ROM and I/O where they are banked in) */
  get64KFlatMemory(): Uint8Array {
    const flat = new Uint8Array(0x10000);
    for (let address = 0; address < 0x10000; address++) flat[address] = this.doReadMemory(address);
    return flat;
  }

  // ------------------------------------------------------------------------------------------------
  // Partitions (step 7h, `@common/commodore/c64Partitions.ts`): the 64K of RAM, the BASIC, KERNAL and
  // character ROMs and the colour RAM, each viewable whole. The PLA maps 4K pages, not the IDE's 8K slots,
  // so no slot names a partition (`getCurrentPartitions` is empty, D-7.9): the 64K view shows what the CPU
  // reads, and a partition's own view shows the chip. `getPartition` names an address by BASIC or the
  // KERNAL while the PLA maps them (the ROM annotations, `ROM_ANNOTATIONS.md` §3.4).

  /** One partition's bytes, straight from the core (a write through this view reaches the chip) */
  getMemoryPartition(index: number): Uint8Array {
    const runtime = this.runtime;
    if (!runtime) return new Uint8Array(C64_PARTITIONS[index]?.size ?? 0x10000);
    switch (index) {
      case C64_PARTITION_BASIC:
        return runtime.basic;
      case C64_PARTITION_KERNAL:
        return runtime.kernal;
      case C64_PARTITION_CHAR:
        return runtime.chargen;
      case C64_PARTITION_COLOR:
        return runtime.colorRam;
      default:
        return runtime.ram;
    }
  }

  /** The Memory view writes the RAM and the colour RAM (only its low nybble exists); the ROMs are read-only */
  writeMemoryPartition(index: number, offset: number, value: number): void {
    const runtime = this.runtime;
    if (!runtime) return;
    if (index === C64_PARTITION_RAM) writeCoreBytes(runtime, runtime.ram, [value & 0xff], offset & 0xffff);
    else if (index === C64_PARTITION_COLOR) writeCoreBytes(runtime, runtime.colorRam, [value & 0x0f], offset & 0x3ff);
  }

  getCurrentPartitions(): number[] {
    return [];
  }

  /** The documented zero-page and page 2-3 variables (`C64SysVars.ts`), for the System Variables panel */
  get sysVars(): SysVar[] {
    return c64SysVars;
  }

  /**
   * The ROM an address reads now, when it is BASIC or the KERNAL: what the ROM annotations name an
   * address by (`c64BankSpace`, `dev/plans/commodore/ROM_ANNOTATIONS.md` §3.4, an amendment to D-7.9).
   * Every other address (RAM, I/O, the character ROM, a cartridge) has no partition here, so no 8K slot is
   * ever named after RAM: the Memory view keeps writing RAM through its own array, never through I/O.
   */
  override getPartition(address: number): number | undefined {
    const core = this.core;
    if (!core) return undefined;
    switch (core.c64GetReadMap((address & 0xffff) >> 12)) {
      case C64_MAP_BASIC:
        return C64_PARTITION_BASIC;
      case C64_MAP_KERNAL:
        return C64_PARTITION_KERNAL;
      default:
        return undefined;
    }
  }

  /** The ROMs the ROM annotations know, as the chips hold them: BASIC and the KERNAL (8K each) */
  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    return new Map([
      [C64_PARTITION_BASIC, this.getMemoryPartition(C64_PARTITION_BASIC).slice()],
      [C64_PARTITION_KERNAL, this.getMemoryPartition(C64_PARTITION_KERNAL).slice()]
    ]);
  }

  /** Drive 8's DOS ROM (16K at $C000 in its own address space), when the model has the drive */
  protected override getAddressSpaceRomImages(addressSpace: string): Map<number, Uint8Array> {
    const runtime = this.runtime;
    if (addressSpace !== C64_DRIVE8_ADDRESS_SPACE || !runtime || !this.profile.iec) return new Map();
    const dos = new Uint8Array(runtime.exports.memory.buffer, runtime.exports.c64DriveRomPtr(), 0x4000).slice();
    return new Map([[DRIVE1541_DOS_PARTITION, dos]]);
  }

  getSelectedRomPage(): number {
    return 0;
  }

  getSelectedRamBank(): number {
    return 0;
  }

  getCurrentPartitionLabels(): string[] {
    return [];
  }

  /** The 64K as eight 8K slots: a slot is ROM when the PLA maps a ROM into either of its 4K pages */
  getRomFlags(): boolean[] {
    const core = this.core;
    return [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => {
      if (!core) return slot === 5 || slot === 7;
      return [slot * 2, slot * 2 + 1].some((page) => {
        const kind = core.c64GetReadMap(page);
        return kind !== C64_MAP_RAM && kind !== C64_MAP_IO && kind !== C64_MAP_OPEN;
      });
    });
  }

  get isOsInitialized(): boolean {
    return true;
  }

  parsePartitionLabel(label: string): number | undefined {
    const wanted = label.trim().toUpperCase();
    for (const [key, value] of Object.entries(this.getPartitionLabels())) {
      if (value === wanted) return Number(key);
    }
    return undefined;
  }

  getPartitionLabels(): Record<number, string> {
    return { ...C64_PARTITION_LABELS };
  }

  getPartitionDescriptions(): Record<number, string> {
    return {
      [C64_PARTITION_RAM]: t("emu.c64.partition.ram"),
      [C64_PARTITION_BASIC]: t("emu.c64.partition.basic"),
      [C64_PARTITION_KERNAL]: t("emu.c64.partition.kernal"),
      [C64_PARTITION_CHAR]: t("emu.c64.partition.char"),
      [C64_PARTITION_COLOR]: t("emu.c64.partition.color")
    };
  }

  /** The partitions as the shared frame shows them: their real sizes and kinds, in one run of chips */
  getPartitionInfo(): PartitionInfoSet {
    const labels = this.getPartitionLabels();
    const descriptions = this.getPartitionDescriptions();
    const partitions = Object.keys(C64_PARTITIONS)
      .map(Number)
      .map((id) => ({
        id,
        name: labels[id],
        description: descriptions[id],
        kind: (C64_PARTITIONS[id].rom ? "rom" : "ram") as PartitionKind,
        size: C64_PARTITIONS[id].size
      }));
    return { partitions, layout: [{ key: "c64", shape: "chips", ids: partitions.map((p) => p.id) }] };
  }

  /** The VIC-II's state for the IDE's VIC-II panel (step 7i), read without side effects */
  getC64VicState(): C64VicDebugState {
    return readC64VicDebugState(this.requireRuntime().exports as unknown as Parameters<typeof readC64VicDebugState>[0], this.palette);
  }

  /** CIA `index`'s state (0 = CIA 1, 1 = CIA 2) for the IDE's CIA panel (step 7j), read without side effects */
  getC64CiaState(index: number): C64CiaDebugState {
    return readC64CiaDebugState(this.requireRuntime().exports as unknown as Parameters<typeof readC64CiaDebugState>[0], index);
  }

  /** The SID's state for the IDE's SID panel (step 7j), read without side effects */
  getC64SidState(): C64SidDebugState {
    return readC64SidDebugState(this.requireRuntime().exports as unknown as Parameters<typeof readC64SidDebugState>[0]);
  }

  /** Drive 8's activity for the media strip (step 7k), packed by `encodeCbmDriveStatus`; 0 before the core runs */
  get driveStatus(): number {
    const w = this.runtime?.exports as unknown as Record<string, (...args: number[]) => number> | undefined;
    if (!w) return 0;
    return encodeCbmDriveStatus({
      attached: w.c64GetDriveField(C64_DRIVE_F.attached) !== 0,
      motor: w.c64GetDriveField(C64_DRIVE_F.motor) !== 0,
      led: w.c64GetDriveField(C64_DRIVE_F.led) !== 0,
      halfTrack: w.c64GetDriveField(C64_DRIVE_F.halfTrack)
    });
  }

  /** Drive 8's state and VIA `viaIndex`'s (0 = VIA1, 1 = VIA2) for the IDE's drive panel (step 7k), without side effects */
  getC64DriveState(viaIndex: number): C64DrivePanelState {
    const exports = this.requireRuntime().exports as unknown as Parameters<typeof readC64DriveDebugState>[0];
    return { drive: readC64DriveDebugState(exports), via: readC64ViaDebugState(exports, viaIndex) };
  }

  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [{ startAddress: 0x0000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
  }

  // ==========================================================================================
  // Code injection (COMMODORE_PLAN.md Phase 7b; `@common/commodore/codePlacement.ts`)

  /**
   * Where the code goes
   * @throws when the rules refuse it, with the reason as the message
   */
  placeCode(codeToInject: CodeToInject): C64Placement {
    const placement = placeC64Code(codeToInject.segments, codeToInject.entryAddress);
    if (isC64PlacementProblem(placement)) throw new Error(describeC64PlacementProblem(placement));
    return placement;
  }

  /**
   * Run and Debug: power on and run to READY (the KERNAL's key wait), write the code and BASIC's pointers,
   * then type `RUN` (a BASIC stub at $0801) or `SYS <entry>`. The machine keeps its PC: the KERNAL starts the
   * code, so an `RTS` from it returns to READY.
   *
   * Run as cartridge: the build is in the expansion port, so starting the stopped machine is the whole flow. Every
   * model can do that, the C64GS too, and a debug run has its breakpoints from the first instruction.
   */
  async getCodeInjectionFlow(model: string, additionalInfo?: unknown): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    if (isC64CartridgeRun(additionalInfo)) return [{ type: "KeepPc" }];
    // --- The C64GS's KERNAL waits for a cartridge and never reaches READY (8c)
    const refusal = c64ModelRefusal(this.profile.modelId, "basic");
    if (refusal) throw new Error(refusal);
    return [
      { type: "ReachExecPoint", rom: 0, execPoint: KERNAL_KEY_WAIT.from, message: "The C64 is at READY" },
      { type: "Inject" },
      // --- The placement throws before anything is typed when the rules refuse the code; Run from disk (step 7l)
      // --- loads the build from drive 8 first
      {
        type: "TypeText",
        text: (code) =>
          code ? (runsFromDisk(code) ? C64_LOAD_FROM_DISK : "") + c64RunCommand(this.placeCode(code)) : ""
      },
      { type: "KeepPc" }
    ];
  }

  /**
   * Writes the code into RAM where it was assembled and BASIC's pointers after it; returns its entry. Run from disk
   * writes nothing: the IDE has put the build's disk into drive 8, and LOAD brings the code in.
   */
  injectCodeToRun(codeToInject: CodeToInject): number {
    const driveRefusal = runsFromDisk(codeToInject) ? c64ModelRefusal(this.profile.modelId, "iec") : undefined;
    if (driveRefusal) throw new Error(driveRefusal);
    const placement = this.placeCode(codeToInject);
    if (runsFromDisk(codeToInject)) return placement.entry;
    for (const segment of placement.segments) {
      for (let i = 0; i < segment.emittedCode.length; i++) {
        this.doWriteMemory((segment.startAddress + i) & 0xffff, segment.emittedCode[i]);
      }
    }
    for (const [address, value] of c64BasicPointerBytes(placement)) this.doWriteMemory(address, value);
    return placement.entry;
  }

  /** Types text through the KERNAL's keyboard buffer, a line at a time (`TypeText` steps; \r or \n ends a line) */
  typeText(text: string): void {
    const lines = text
      .replace(/\n/g, "\r")
      .split(/(?<=\r)/)
      .filter((line) => line.length > 0);
    this.typeWhenWaiting(lines);
  }
}

/** Whether Run loads the build from drive 8 (`C64_RUN_FROM_DISK_OPTION`, IDE_INTEGRATION.md step 7l) */
function runsFromDisk(code: CodeToInject): boolean {
  return code.options?.[C64_RUN_FROM_DISK_OPTION] === true;
}
