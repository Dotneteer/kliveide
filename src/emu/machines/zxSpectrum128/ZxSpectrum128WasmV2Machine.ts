import { WasmHistorySource } from "../history/WasmHistorySource";
import { WasmProfileSource } from "../profile/WasmProfileSource";
import type { IExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import type { IAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import { conditionStoreOf, type ConditionStore } from "../conditionStore";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { Sp128WasmV2LoaderOptions, Sp128WasmV2Runtime } from "./wasm/Sp128WasmV2Loader";
import { type TapeDataBlock, tapeBlockUploadBytes } from "@common/structs/TapeDataBlock";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import {
  hasWasmAccessBreakpoint,
  runWasmDebugLoop,
  type WasmDebugLoopHost,
  shouldStopAtWasmBreakpoint,
  stepOutAddressFromCore
} from "../wasmDebugLoop";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { TapeMode } from "@emu/abstractions/TapeMode";
import {
  AUDIO_SAMPLE_RATE,
  DISK_A_CHANGES,
  DISK_A_UNSAVED,
  DISK_A_WP,
  DISK_B_CHANGES,
  DISK_B_UNSAVED,
  DISK_B_WP,
  FAST_LOAD,
  ULA_LATE_TIMING,
  ULA_SNOW,
  REWIND_REQUESTED,
  SAVED_TO_TAPE,
  TAPE_MODE,
  TRDOS_ROM_FILE,
  ESXDOS_ROM_FILE,
  IF1_ROM_FILE
} from "../machine-props";
import { MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_TAPE } from "@common/structs/project-const";
import type { SectorChanges } from "@emu/abstractions/SectorChanges";
import { Beta128Disks } from "./Beta128Disks";
import { trdosDiskBootFlow } from "./trdosFlows";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import { BinaryWriter } from "@utils/BinaryWriter";
import { loadSp128WasmV2 } from "./wasm/Sp128WasmV2Loader";
import { TzxHeader } from "../tape/TzxHeader";
import { TzxStandardSpeedBlock } from "../tape/TzxStandardSpeedBlock";
import { IF1_PARTITION, ZxSpectrum128WasmHost } from "./ZxSpectrum128WasmHost";
import { importAccessLog } from "../wasmAccessLog";
import type { SpectrumSnapshot } from "@common/spectrum/snapshot/spectrumSnapshot";
import { restoreSpectrumSnapshot } from "../zxSpectrum/spectrumSnapshotRestore";
import {
  captureSpectrumSnapshot,
  type SpectrumSnapshotCaptureMedia
} from "../zxSpectrum/spectrumSnapshotCapture";
import {
  captureWasmImage,
  restoreWasmImage,
  type MachineStateParts
} from "../state/wasmStateImage";
import { assertSnapshotFitsMachine } from "../zxSpectrum/spectrumSnapshotFit";
import { RzxCoreBridge } from "../zxSpectrum/rzx/rzxCoreBridge";
import type { IRzxMachine, IRzxSession } from "../zxSpectrum/rzx/rzxSession";
import { spectrumWasmBeamPosition } from "../zxSpectrum/WasmSpectrumSupport";
import type { BeamPosition } from "@common/utils/beamGeometry";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { DivMmcSupport } from "../zxSpectrum/divmmc/divMmcCoreBridge";
import { Interface1MachineSupport } from "../zxSpectrum/if1/Interface1MachineSupport";
import { sp128MicrodriveBootFlow } from "../zxSpectrum/if1/microdriveBootFlows";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { SdRevertResult, SdUndoEntry, SdUndoLog } from "@emu/machines/reverse/SdUndoLog";
import { createSpectrumAudioMixer } from "../zxSpectrum/spectrumAudioChannels";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";

const WASM_AUDIO_SAMPLE_SCALE = 32768.0;

export type Sp128WasmV2Diagnostics = {
  backend: "wasm";
  engine: "v2";
  artifactName: string;
  frames: number;
  tacts: number;
  audioSamples: number;
  normalFrames: number;
  keyboardLineWrites: number;
  audioRateWrites: number;
  cpuRegisterSyncs: number;
  interruptsRaised: number;
  interruptLineActive: boolean;
  tapeUploads: number;
  tapeBlocks: number;
  tapeBytes: number;
  tapeLoaded: boolean;
  tapeMode: number;
  tapeCurrentBlockIndex: number;
  tapeSavedBlocks: number;
  tapeSavedRevision: number;
};

/**
 * Full-machine WASM v2 adapter for the ZX Spectrum 128K migration path.
 */
export class ZxSpectrum128WasmV2Machine
  extends ZxSpectrum128WasmHost
  implements IExecutionHistorySource, IAccessProfileSource, IRzxMachine
{
  // ==============================================================================================
  // Execution history (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md`): the shared recorder in the
  // core, read through the shared reader; the machine id names the context decoder

  get historyMachineId(): string {
    return this.machineId;
  }

  private readonly wasmV2History = new WasmHistorySource(
    () => this.wasmV2Runtime?.exports,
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

  // ==============================================================================================
  // The access profile (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md`): the shared module in the core,
  // read through the shared reader; the machine id names the layout (the Scorpion has its own)

  get profileMachineId(): string {
    return this.machineId;
  }

  private readonly wasmV2Profile = new WasmProfileSource(
    () => this.wasmV2Runtime?.exports,
    () => this.profileMachineId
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

  public readonly implementation = "wasm" as const;
  public wasmV2Runtime?: Sp128WasmV2Runtime;

  /** The audio mixer's gains and taps (`spectrumAudioChannels.ts`) */
  readonly audioMixer: IAudioChannelMixer = createSpectrumAudioMixer("sp128", () => this.wasmV2Runtime, () => true);
  /** The RZX session playing or recording on this machine (`dev/plans/RZX_PLAN.md` §4.3) */
  public rzxSession?: IRzxSession;
  private rzxCoreBridge?: RzxCoreBridge;
  private readonly wasmV2AudioSamples: AudioSample[] = [];
  private readonly wasmV2KeyboardRows = new Uint8Array(8);
  private wasmV2KeyboardRowsValid = false;
  private wasmV2AudioSampleRate = -1;
  private wasmV2TargetClockMultiplier = -1;
  private wasmV2NormalFrames = 0;
  private wasmV2KeyboardLineWrites = 0;
  private wasmV2AudioRateWrites = 0;
  private wasmV2CpuRegisterSyncs = 0;
  private wasmV2TapeUploadCount = 0;
  private wasmV2SavedTapeRevision = 0;
  private wasmV2ContentionPauseBase = 0;
  /** The TR-DOS ROM, when the model has the Beta 128 and the user named a readable 16K ROM */
  protected trdosRom?: Uint8Array;

  /**
   * The DivMMC (`dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md` C4): on the 128K model with `MC_DIVMMC`,
   * connected at setup with the user's esxDOS ROM
   */
  readonly divMmc = new DivMmcSupport("sp128", {
    getDivMmcRuntime: () => this.wasmV2Runtime,
    loadDivMmcRom: (path) => this.loadRomFromResource(path)
  });
  /** The ZX Interface 1 and its Microdrives (`dev/plans/MICRODRIVE_PLAN.md`): with `MC_INTERFACE1` */
  readonly if1 = new Interface1MachineSupport("sp128", {
    getIf1Runtime: () => this.wasmV2Runtime,
    getMachineProperty: (key) => this.getMachineProperty(key),
    setMachinePropertyRaw: (key, value) => this.setPropertyRaw(key, value),
    loadRom: (path) => this.loadRomFromResource(path)
  });
  /** Why the Beta 128 is off on a model that has it (no ROM named, unreadable, wrong size) */
  trdosRomProblem?: string;
  private beta128Disks?: Beta128Disks;
  /** Warnings from the last disk insert (an `.scl` checksum, for example) */
  diskWarnings: string[] = [];

  constructor(
    public readonly requestedModelInfo?: MachineModel,
    public readonly requestedConfig?: MachineConfigSet,
    private readonly wasmV2LoaderOptions?: Sp128WasmV2LoaderOptions
  ) {
    super(requestedModelInfo, requestedConfig);
  }

  // --- CPU registers: the core owns them. Reads come from it and every write is pushed into it, so the
  // --- IDE's register editor reaches the core and a register read after a normal frame (which
  // --- refreshes only PC and the counters) is never stale - `getMemoryContents` reads them directly.

  override get af(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuAf() : super.af;
  }

  override set af(value: number) {
    super.af = value;
    this.wasmV2Runtime?.exports.sp128SetCpuAf(super.af);
  }

  override get bc(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuBc() : super.bc;
  }

  override set bc(value: number) {
    super.bc = value;
    this.wasmV2Runtime?.exports.sp128SetCpuBc(super.bc);
  }

  override get de(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuDe() : super.de;
  }

  override set de(value: number) {
    super.de = value;
    this.wasmV2Runtime?.exports.sp128SetCpuDe(super.de);
  }

  override get hl(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuHl() : super.hl;
  }

  override set hl(value: number) {
    super.hl = value;
    this.wasmV2Runtime?.exports.sp128SetCpuHl(super.hl);
  }

  override get af_(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuAfAlt() : super.af_;
  }

  override set af_(value: number) {
    super.af_ = value;
    this.wasmV2Runtime?.exports.sp128SetCpuAfAlt(super.af_);
  }

  override get bc_(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuBcAlt() : super.bc_;
  }

  override set bc_(value: number) {
    super.bc_ = value;
    this.wasmV2Runtime?.exports.sp128SetCpuBcAlt(super.bc_);
  }

  override get de_(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuDeAlt() : super.de_;
  }

  override set de_(value: number) {
    super.de_ = value;
    this.wasmV2Runtime?.exports.sp128SetCpuDeAlt(super.de_);
  }

  override get hl_(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuHlAlt() : super.hl_;
  }

  override set hl_(value: number) {
    super.hl_ = value;
    this.wasmV2Runtime?.exports.sp128SetCpuHlAlt(super.hl_);
  }

  override get ix(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuIx() : super.ix;
  }

  override set ix(value: number) {
    super.ix = value;
    this.wasmV2Runtime?.exports.sp128SetCpuIx(super.ix);
  }

  override get iy(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuIy() : super.iy;
  }

  override set iy(value: number) {
    super.iy = value;
    this.wasmV2Runtime?.exports.sp128SetCpuIy(super.iy);
  }

  override get ir(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuIr() : super.ir;
  }

  override set ir(value: number) {
    super.ir = value;
    this.wasmV2Runtime?.exports.sp128SetCpuIr(super.ir);
  }

  override get wz(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuWz() : super.wz;
  }

  override set wz(value: number) {
    super.wz = value;
    this.wasmV2Runtime?.exports.sp128SetCpuWz(super.wz);
  }

  override get pc(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuPc() : super.pc;
  }

  override set pc(value: number) {
    super.pc = value;
    this.wasmV2Runtime?.exports.sp128SetCpuPc(super.pc);
  }

  override get sp(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetCpuSp() : super.sp;
  }

  override set sp(value: number) {
    super.sp = value;
    this.wasmV2Runtime?.exports.sp128SetCpuSp(super.sp);
  }

  // --- The 8-bit halves: `Z80Cpu` writes them into its own register views, which the core never
  // --- sees; the register editor (`setRegisterValue`) sets them one by one. They go through the pairs.

  override get a(): number {
    return this.af >> 8;
  }

  override set a(value: number) {
    this.af = ((value & 0xff) << 8) | (this.af & 0xff);
  }

  override get f(): number {
    return this.af & 0xff;
  }

  override set f(value: number) {
    this.af = (this.af & 0xff00) | (value & 0xff);
  }

  override get b(): number {
    return this.bc >> 8;
  }

  override set b(value: number) {
    this.bc = ((value & 0xff) << 8) | (this.bc & 0xff);
  }

  override get c(): number {
    return this.bc & 0xff;
  }

  override set c(value: number) {
    this.bc = (this.bc & 0xff00) | (value & 0xff);
  }

  override get d(): number {
    return this.de >> 8;
  }

  override set d(value: number) {
    this.de = ((value & 0xff) << 8) | (this.de & 0xff);
  }

  override get e(): number {
    return this.de & 0xff;
  }

  override set e(value: number) {
    this.de = (this.de & 0xff00) | (value & 0xff);
  }

  override get h(): number {
    return this.hl >> 8;
  }

  override set h(value: number) {
    this.hl = ((value & 0xff) << 8) | (this.hl & 0xff);
  }

  override get l(): number {
    return this.hl & 0xff;
  }

  override set l(value: number) {
    this.hl = (this.hl & 0xff00) | (value & 0xff);
  }

  override get xh(): number {
    return this.ix >> 8;
  }

  override set xh(value: number) {
    this.ix = ((value & 0xff) << 8) | (this.ix & 0xff);
  }

  override get xl(): number {
    return this.ix & 0xff;
  }

  override set xl(value: number) {
    this.ix = (this.ix & 0xff00) | (value & 0xff);
  }

  override get yh(): number {
    return this.iy >> 8;
  }

  override set yh(value: number) {
    this.iy = ((value & 0xff) << 8) | (this.iy & 0xff);
  }

  override get yl(): number {
    return this.iy & 0xff;
  }

  override set yl(value: number) {
    this.iy = (this.iy & 0xff00) | (value & 0xff);
  }

  override get i(): number {
    return this.ir >> 8;
  }

  override set i(value: number) {
    this.ir = ((value & 0xff) << 8) | (this.ir & 0xff);
  }

  override get r(): number {
    return this.ir & 0xff;
  }

  override set r(value: number) {
    this.ir = (this.ir & 0xff00) | (value & 0xff);
  }

  override async setup(): Promise<void> {
    this.wasmV2Runtime = await loadSp128WasmV2(this.wasmV2LoaderOptions);
    const runtime = this.requireWasmV2Runtime();
    const roms = await this.loadMachineRoms();
    if (this.beta128Model) await this.loadTrdosRomForBeta128();

    this.hardResetWasmV2(runtime);
    this.uploadRomBytes(-1, roms.rom0);
    this.uploadRomBytes(-2, roms.rom1);
    if (roms.service) {
      for (let i = 0; i < roms.service.length; i++) runtime.exports.sp128UploadRomByte(3, i, roms.service[i]);
    }
    if (this.trdosRom) {
      for (let i = 0; i < this.trdosRom.length; i++) runtime.exports.sp128UploadRomByte(2, i, this.trdosRom[i]);
      this.beta128Disks = new Beta128Disks(runtime.exports as never);
      this.syncBetaDisksToWasmV2();
    }
    if (this.divMmcModel) {
      await this.divMmc.connect(this.getMachineProperty(ESXDOS_ROM_FILE) as string | undefined);
      // --- The interface resets with the machine: it boots esxDOS from the first fetch at $0000
      runtime.exports.sp128Reset();
    }
    // --- The Interface 1 pages in at the first error restart; nothing to reset
    await this.if1.connect(this.interface1Model, this.getMachineProperty(IF1_ROM_FILE) as string | undefined);
    this.syncAudioSampleRateToWasmV2(runtime);
    this.syncTargetClockMultiplierToWasmV2(runtime);
    this.syncTapeStateToWasmV2(runtime);
    this.syncCpuFromWasmV2(runtime);
  }

  override hardReset(): void {
    super.hardReset();
    // --- A card swapped while the machine was stopped: its size is asked for again
    this.divMmc.cardChanged();
    if (this.wasmV2Runtime != null) {
      this.hardResetWasmV2(this.wasmV2Runtime);
      this.syncAudioSampleRateToWasmV2(this.wasmV2Runtime);
      this.syncTargetClockMultiplierToWasmV2(this.wasmV2Runtime);
      this.syncTapeStateToWasmV2(this.wasmV2Runtime);
      this.syncCpuFromWasmV2(this.wasmV2Runtime);
    }
  }

  override reset(): void {
    super.reset();
    if (this.wasmV2Runtime != null) {
      this.wasmV2Runtime.exports.sp128Reset();
      this.wasmV2ContentionPauseBase = 0;
      this.invalidateWasmV2Sync();
      this.syncAudioSampleRateToWasmV2(this.wasmV2Runtime);
      this.syncTargetClockMultiplierToWasmV2(this.wasmV2Runtime);
      this.syncTapeStateToWasmV2(this.wasmV2Runtime);
      this.syncCpuFromWasmV2(this.wasmV2Runtime);
    }
  }

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      this.syncTapePropertyToWasmV2(runtime, key, value);
      this.syncBetaDiskPropertyToWasmV2(key, value);
      this.if1.onProperty(key, value);
    }
  }

  /** Sets a property without reacting to it (the Interface 1's write-back bookkeeping) */
  private setPropertyRaw(key: string, value?: unknown): void {
    super.setMachineProperty(key, value);
  }

  /** The Microdrive Loader, with the Interface 1 connected (MICRODRIVE_PLAN 4.3) */
  getMicrodriveBootFlow(): CodeInjectionFlow | undefined {
    if (this.if1.present) return sp128MicrodriveBootFlow();
    if (this.interface1Model) throw new Error(this.if1.problem ?? "The Interface 1 is not connected.");
    return undefined;
  }

  /** The running Microdrive motors, bit n drive n + 1 (the controller runs a fast Microdrive unthrottled) */
  get microdriveMotors(): number {
    return this.if1.motors;
  }

  // ==============================================================================================
  // The Beta 128 (`dev/plans/BETA128_TRDOS_PLAN.md`)

  /** Is the Beta 128 connected: a model that has it, with a TR-DOS ROM */
  get beta128Active(): boolean {
    return this.trdosRom != null;
  }

  /** Reads the TR-DOS ROM the user named (the machine property `TRDOS_ROM_FILE`, from the settings) */
  protected async loadTrdosRom(path: string): Promise<Uint8Array> {
    return await this.loadRomFromResource(path);
  }

  /**
   * The ROMs the machine boots: the 128K editor and 48K BASIC ROMs (the Scorpion adds its service
   * ROM, and may bring its own TR-DOS)
   */
  protected async loadMachineRoms(): Promise<{ rom0: Uint8Array; rom1: Uint8Array; service?: Uint8Array }> {
    return {
      rom0: await this.loadRomFromResource("sp128", 0),
      rom1: await this.loadRomFromResource("sp128", 1)
    };
  }

  /** Reads the TR-DOS ROM for the Beta 128 (the user's, from the settings) */
  protected async loadTrdosRomForBeta128(): Promise<void> {
    this.trdosRom = undefined;
    const path = this.getMachineProperty(TRDOS_ROM_FILE) as string | undefined;
    if (!path) {
      this.trdosRomProblem = "No TR-DOS ROM is set: Klive cannot ship it; name your copy in the settings";
      return;
    }
    try {
      const rom = await this.loadTrdosRom(path);
      if (rom.length !== 0x4000) {
        this.trdosRomProblem = `The TR-DOS ROM must be 16384 bytes; ${path} has ${rom.length}`;
        return;
      }
      this.trdosRom = rom;
      this.trdosRomProblem = undefined;
    } catch (err) {
      this.trdosRomProblem = `Cannot read the TR-DOS ROM ${path}: ${(err as Error)?.message ?? err}`;
    }
  }

  private syncBetaDisksToWasmV2(): void {
    if (!this.beta128Disks) return;
    this.diskWarnings = [
      ...this.beta128Disks.insert(0, this.getMachineProperty(MEDIA_DISK_A), !!this.getMachineProperty(DISK_A_WP)),
      ...this.beta128Disks.insert(1, this.getMachineProperty(MEDIA_DISK_B), !!this.getMachineProperty(DISK_B_WP))
    ];
  }

  private syncBetaDiskPropertyToWasmV2(key: string, value?: any): void {
    const disks = this.beta128Disks;
    if (!disks) return;
    if (key === MEDIA_DISK_A || key === MEDIA_DISK_B) {
      const drive = key === MEDIA_DISK_A ? 0 : 1;
      this.diskWarnings = disks.insert(drive, value, !!this.getMachineProperty(drive ? DISK_B_WP : DISK_A_WP));
      super.setMachineProperty(drive ? DISK_B_UNSAVED : DISK_A_UNSAVED, undefined);
    } else if (key === DISK_A_WP || key === DISK_B_WP) {
      disks.setWriteProtected(key === DISK_A_WP ? 0 : 1, !!value);
    }
  }

  /** Hands the guest's disk writes to the controller, which writes them back to `.trd` files */
  private publishBetaDiskChanges(): void {
    const published = this.beta128Disks?.publish();
    if (published) this.mergeBetaDiskPublish(published);
  }

  /**
   * After a reverse-debugging fork (REVERSE_DEBUGGING_PLAN D13): every sector of the inserted disks
   * goes to the write-back, so the `.trd` files follow the restored in-core disks
   * @returns true when there was a disk to write back
   */
  republishDisks(): boolean {
    const microdrives = this.if1.republishAll();
    const published = this.beta128Disks?.republishAll();
    if (!published) return microdrives;
    this.mergeBetaDiskPublish(published);
    return true;
  }

  private mergeBetaDiskPublish(published: NonNullable<ReturnType<Beta128Disks["publish"]>>): void {
    const props = [DISK_A_CHANGES, DISK_B_CHANGES];
    published.changes.forEach((changes, drive) => {
      if (!changes) return;
      const pending = this.getMachineProperty(props[drive]) as SectorChanges | undefined;
      if (pending) changes.forEach((data, key) => pending.set(key, data));
      else super.setMachineProperty(props[drive], changes);
    });
    published.unsaved.forEach((unsaved, drive) => {
      if (unsaved) super.setMachineProperty(drive ? DISK_B_UNSAVED : DISK_A_UNSAVED, true);
    });
  }

  /** Boots the disk in drive A through TR-DOS; only with the Beta 128 connected */
  getDiskBootFlow(): CodeInjectionFlow | undefined {
    if (!this.beta128Active) {
      if (this.beta128Model) throw new Error(this.trdosRomProblem ?? "The Beta 128 has no TR-DOS ROM.");
      return undefined;
    }
    return trdosDiskBootFlow();
  }

  /** The disk in a drive as a `.trd` (to save an `.scl` disk the guest changed) */
  exportBetaDiskAsTrd(drive: number): Uint8Array | undefined {
    return this.beta128Disks?.exportTrd(drive);
  }

  override executeMachineFrame(): FrameTerminationMode {
    const runtime = this.wasmV2Runtime;
    if (runtime == null) {
      throw new Error("The ZX Spectrum 128K WASM core is not loaded; call setup() first.");
    }

    if (
      this.executionContext.debugStepMode !== DebugStepMode.NoDebug ||
      this.executionContext.frameTerminationMode !== FrameTerminationMode.Normal
    ) {
      return this.executeWasmV2DebugLoop(runtime);
    }

    this.emulateKeystroke();
    const rzx = this.rzxSession?.active ? this.rzxSession : undefined;
    // --- While a recording plays, every port value comes from the file (trap 8)
    if (rzx?.mode !== "play") this.syncKeyboardToWasmV2(runtime);
    this.syncAudioSampleRateToWasmV2(runtime);
    this.syncTargetClockMultiplierToWasmV2(runtime);
    if (rzx) {
      if (!rzx.runFastFrame(() => runtime.exports.sp128ExecuteFrame())) {
        return this.stopForRzx(runtime);
      }
    } else {
      runtime.exports.sp128ExecuteFrame();
    }
    this.wasmV2NormalFrames++;
    this.syncFrameCountersFromWasmV2(runtime);
    this.publishSavedTapeFromWasmV2(runtime);
    this.publishBetaDiskChanges();
    this.if1.publish();
    // --- The DivMMC's SD card stopped the frame for a sector: the controller answers it, and the
    // --- frame goes on where it stopped
    this.frameCompleted = this.divMmc.syncFrameCommand() ? runtime.exports.sp128GetFrameCompleted() !== 0 : true;
    this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
    return FrameTerminationMode.Normal;
  }

  /** The core's RZX module */
  get rzxCore(): RzxCoreBridge {
    const runtime = this.requireWasmV2Runtime();
    if (this.rzxCoreBridge == null) {
      this.rzxCoreBridge = new RzxCoreBridge("sp128", runtime.exports, runtime.exports.memory);
    }
    return this.rzxCoreBridge;
  }

  /** An RZX session stopped: the frame ends as a debug stop, which pauses the machine (D11, D12) */
  private stopForRzx(runtime: Sp128WasmV2Runtime): FrameTerminationMode {
    this.finishWasmV2DebugLoop(FrameTerminationMode.DebugEvent);
    this.syncFrameCountersFromWasmV2(runtime);
    // --- The call that sees the stop completes no frame (the last picture was reported already)
    this.frameCompleted = false;
    return FrameTerminationMode.DebugEvent;
  }

  override readScreenMemory(offset: number): number {
    return this.requireWasmV2Runtime().exports.sp128ReadScreenMemoryOffset(offset & 0x3fff);
  }

  override get64KFlatMemory(): Uint8Array {
    return this.requireWasmV2Runtime().memory;
  }

  override get isOsInitialized(): boolean {
    const runtime = this.wasmV2Runtime;
    return runtime != null ? runtime.exports.sp128GetCpuIy() === 0x5c3a : super.isOsInitialized;
  }

  override getMemoryPartition(index: number): Uint8Array {
    const runtime = this.requireWasmV2Runtime();
    const divMmcMemory = index <= -16 ? this.divMmc.partitionMemory(index) : undefined;
    if (divMmcMemory) return divMmcMemory;
    if (index === -3) {
      // --- The Beta 128's TR-DOS ROM (partition "R2")
      return this.trdosRom ?? new Uint8Array(0x4000);
    }
    if (index === IF1_PARTITION && this.interface1Model) {
      // --- The Interface 1's 8K ROM, mirrored over the 16K slot as the CPU sees it (partition "IF")
      return this.if1.romView();
    }
    if (index < 0) {
      const romIndex = index === -2 ? 1 : 0;
      return runtime.rom.subarray(romIndex * 0x4000, (romIndex + 1) * 0x4000);
    }
    const bank = index & 0x07;
    return runtime.ram.subarray(bank * 0x4000, (bank + 1) * 0x4000);
  }

  /** A RAM bank goes through the core, which keeps its flat copy of the paged-in memory in step */
  override writeMemoryPartition(index: number, offset: number, value: number): void {
    if (index < 0) {
      super.writeMemoryPartition(index, offset, value);
      return;
    }
    this.writeRamBank(index & 0x07, offset, value);
  }

  /** Writes a byte of a RAM bank with the core's `sp128WriteRamBank` (no contention, no machine time) */
  protected writeRamBank(bank: number, offset: number, value: number): void {
    if (offset < 0 || offset >= 0x4000) return;
    this.requireWasmV2Runtime().exports.sp128WriteRamBank(bank, offset, value & 0xff);
  }

  override getCurrentPartitions(): number[] {
    const wasm = this.requireWasmV2Runtime().exports;
    const slot0 = wasm.sp128GetCurrentPartition(0);
    const slot1 = wasm.sp128GetCurrentPartition(1);
    const slot2 = wasm.sp128GetCurrentPartition(2);
    const slot3 = wasm.sp128GetCurrentPartition(3);
    // --- The DivMMC's ROM and RAM bank over $0000-$3FFF while it is mapped
    const [page0, page1] = this.divMmcModel ? this.divMmc.pagePartitions() : [undefined, undefined];
    return [page0 ?? slot0, page1 ?? slot0, slot1, slot1, slot2, slot2, slot3, slot3];
  }

  /** "divMmcNmi": the DivMMC's button (Machine › SD Card) */
  override async executeCustomCommand(command: string): Promise<any> {
    if (command === "divMmcNmi") {
      this.divMmc.pressNmi();
      return true;
    }
    return super.executeCustomCommand(command);
  }

  // --- The DivMMC's SD card requests are this machine's frame commands
  override getFrameCommand(): any {
    return this.divMmc.getFrameCommand();
  }

  override setFrameCommand(command: any): void {
    this.divMmc.setFrameCommand(command);
  }

  override async processFrameCommand(messenger?: MessengerBase): Promise<void> {
    if (messenger && this.divMmc.handles(this.divMmc.getFrameCommand())) {
      await this.divMmc.processFrameCommand(messenger);
    }
  }

  /** The timeline's SD undo log while one runs (REVERSE_DEBUGGING_PLAN D14) */
  attachSdUndoLog(log: SdUndoLog | undefined): void {
    this.divMmc.attachSdUndoLog(log);
  }

  async revertSdWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    return this.divMmc.revertSdWrites(entries, messenger);
  }

  override getSelectedRomPage(): number {
    const wasm = this.requireWasmV2Runtime().exports;
    // --- While the Beta 128 pages TR-DOS in, it is ROM 2; the Interface 1's ROM is partition -4, ROM 3
    if (this.interface1Model && wasm.sp128If1GetPaged()) return 3;
    return wasm.sp128BetaGetPaged() ? 2 : wasm.sp128GetSelectedRom();
  }

  override getSelectedRamBank(): number {
    return this.requireWasmV2Runtime().exports.sp128GetSelectedBank();
  }

  override getPartition(address: number): number | undefined {
    return this.getCurrentPartitions()[(address >>> 13) & 0x07];
  }

  override doReadMemory(address: number): number {
    const runtime = this.requireWasmV2Runtime();
    const value = runtime.exports.sp128ReadMemory(address & 0xffff);
    this.importWasmV2BusAccess(runtime);
    return value;
  }

  override doWriteMemory(address: number, value: number): void {
    const runtime = this.requireWasmV2Runtime();
    runtime.exports.sp128WriteMemory(address & 0xffff, value & 0xff);
    this.importWasmV2BusAccess(runtime);
  }

  override delayAddressBusAccess(address: number): void {
    this.requireWasmV2Runtime().exports.sp128DelayAddressBusAccess(address & 0xffff);
    this.syncFrameCountersFromWasmV2(this.requireWasmV2Runtime());
  }

  override doReadPort(address: number): number {
    const runtime = this.requireWasmV2Runtime();
    this.syncKeyboardToWasmV2(runtime);
    const value = runtime.exports.sp128ReadPort(address & 0xffff);
    this.importWasmV2BusAccess(runtime);
    return value;
  }

  override delayPortRead(address: number): void {
    this.requireWasmV2Runtime().exports.sp128DelayPortRead(address & 0xffff);
    this.syncFrameCountersFromWasmV2(this.requireWasmV2Runtime());
  }

  override doWritePort(address: number, value: number): void {
    const runtime = this.requireWasmV2Runtime();
    runtime.exports.sp128WritePort(address & 0xffff, value & 0xff);
    this.syncPagingStateFromWasmV2(runtime);
    this.importWasmV2BusAccess(runtime);
  }

  override delayPortWrite(address: number): void {
    this.requireWasmV2Runtime().exports.sp128DelayPortWrite(address & 0xffff);
    this.syncFrameCountersFromWasmV2(this.requireWasmV2Runtime());
  }

  override setTacts(value: number): void {
    super.setTacts(value);
    if (this.wasmV2Runtime != null) {
      this.wasmV2Runtime.exports.sp128SetTacts(value >>> 0);
      this.syncFrameCountersFromWasmV2(this.wasmV2Runtime);
    }
  }

  override uploadRomBytes(partition: number, data: Uint8Array): void {
    const runtime = this.requireWasmV2Runtime();
    const romIndex = partition === -2 ? 1 : 0;
    const romSize = 0x4000; // --- one 16K ROM page (the core holds three: ROM 0, ROM 1, the Scorpion's service ROM)
    if (data.length !== romSize) {
      throw new Error(`Invalid ZX Spectrum 128K ROM size: ${data.length}. Expected ${romSize}.`);
    }
    for (let i = 0; i < data.length; i++) {
      runtime.exports.sp128UploadRomByte(romIndex, i, data[i]);
    }
  }

  override get screenWidthInPixels(): number {
    return this.requireWasmV2Runtime().exports.sp128GetScreenWidth();
  }

  override get screenHeightInPixels(): number {
    return this.requireWasmV2Runtime().exports.sp128GetScreenHeight();
  }

  override get tactsInDisplayLine(): number {
    return this.screenWidthInPixels / 2;
  }

  override getPixelBuffer(): Uint32Array {
    return this.requireWasmV2Runtime().pixelBuffer;
  }

  override getPixelBufferBytes(): Uint8ClampedArray {
    return this.requireWasmV2Runtime().pixelBufferBytes;
  }

  override renderInstantScreen(savedPixelBuffer?: Uint32Array): Uint32Array {
    const runtime = this.requireWasmV2Runtime();
    const pixels = runtime.pixelBuffer;
    const snapshot = new Uint32Array(pixels);
    if (savedPixelBuffer != null) {
      pixels.set(savedPixelBuffer.subarray(0, pixels.length));
    } else {
      runtime.exports.sp128RenderInstantScreen();
    }
    return snapshot;
  }

  override getBufferStartOffset(): number {
    return this.requireWasmV2Runtime().exports.sp128GetPixelBufferStartOffset();
  }

  /** The beam position overlay (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` §4.3, D4) */
  getBeamPosition(): BeamPosition {
    const ex = this.requireWasmV2Runtime().exports;
    return spectrumWasmBeamPosition(
      (field) => ex.sp128GetBeamInfo(field),
      this.screenWidthInPixels,
      this.screenHeightInPixels,
      this.getBufferStartOffset(),
      this.beamPixelScale
    );
  }

  /** Renders the paused picture up to the beam: the ULA's own catch-up, which changes nothing later (T2) */
  renderToBeamPreview(): void {
    this.requireWasmV2Runtime().exports.sp128RenderToBeam();
  }

  /** Buffer pixels per Spectrum pixel */
  protected get beamPixelScale(): number {
    return 1;
  }

  override getAudioSamples(): AudioSample[] {
    const runtime = this.requireWasmV2Runtime();
    const words = runtime.audioSamples;
    const sampleCount = runtime.exports.sp128GetAudioSampleCount();
    this.wasmV2AudioSamples.length = 0;
    for (let i = 0; i < sampleCount; i++) {
      this.wasmV2AudioSamples.push({
        left: words[i * 2] / WASM_AUDIO_SAMPLE_SCALE,
        right: words[i * 2 + 1] / WASM_AUDIO_SAMPLE_SCALE
      });
    }
    return this.wasmV2AudioSamples;
  }

  override getCpuState(): any {
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      this.syncCpuFromWasmV2(runtime);
      this.importWasmV2BusAccess(runtime);
    }
    return super.getCpuState();
  }

  getWasmV2Diagnostics(): Sp128WasmV2Diagnostics {
    const runtime = this.requireWasmV2Runtime();
    return {
      backend: "wasm",
      engine: "v2",
      artifactName: runtime.artifactName,
      frames: runtime.exports.sp128GetFrames(),
      tacts: runtime.exports.sp128GetTacts(),
      audioSamples: runtime.exports.sp128GetAudioSampleCount(),
      normalFrames: this.wasmV2NormalFrames,
      keyboardLineWrites: this.wasmV2KeyboardLineWrites,
      audioRateWrites: this.wasmV2AudioRateWrites,
      cpuRegisterSyncs: this.wasmV2CpuRegisterSyncs,
      interruptsRaised: runtime.exports.sp128GetInterruptsRaised(),
      interruptLineActive: runtime.exports.sp128GetInterruptLineActive() !== 0,
      tapeUploads: this.wasmV2TapeUploadCount,
      tapeBlocks: runtime.exports.sp128TapeGetBlockCount(),
      tapeBytes: runtime.exports.sp128TapeGetDataLength(),
      tapeLoaded: runtime.exports.sp128TapeGetLoaded() !== 0,
      tapeMode: runtime.exports.sp128TapeGetMode(),
      tapeCurrentBlockIndex: runtime.exports.sp128TapeGetCurrentBlockIndex(),
      tapeSavedBlocks: runtime.exports.sp128TapeGetSavedBlockCount(),
      tapeSavedRevision: runtime.exports.sp128TapeGetSavedRevision()
    };
  }

  protected hardResetWasmV2(runtime: Sp128WasmV2Runtime): void {
    runtime.exports.sp128HardReset(this.timing.coreTiming, this.beta128Active ? 1 : 0);
    this.wasmV2ContentionPauseBase = 0;
    this.invalidateWasmV2Sync();
    this.wasmV2SavedTapeRevision = 0;
    this.setTactsInFrame(runtime.exports.sp128GetTactsInFrame());
    this.syncPagingStateFromWasmV2(runtime);
  }

  private syncTapeStateToWasmV2(runtime: Sp128WasmV2Runtime): void {
    const tapeBlocks = this.getMachineProperty(MEDIA_TAPE);
    if (Array.isArray(tapeBlocks)) {
      this.uploadTapeToWasmV2(runtime, tapeBlocks);
    } else {
      runtime.exports.sp128TapeClear();
      this.wasmV2SavedTapeRevision = 0;
    }
    this.syncTapeControlPropertiesToWasmV2(runtime);
  }

  private syncTapePropertyToWasmV2(runtime: Sp128WasmV2Runtime, key: string, value?: any): void {
    switch (key) {
      case MEDIA_TAPE:
        if (Array.isArray(value)) {
          this.uploadTapeToWasmV2(runtime, value);
        } else {
          runtime.exports.sp128TapeClear();
          this.wasmV2SavedTapeRevision = 0;
        }
        this.syncTapeControlPropertiesToWasmV2(runtime);
        break;

      case TAPE_MODE:
        runtime.exports.sp128TapeSetMode(this.normalizeTapeMode(value));
        break;

      case REWIND_REQUESTED:
        if (value === true || value === undefined) {
          runtime.exports.sp128TapeRewind();
          this.syncTapeControlPropertiesToWasmV2(runtime);
        }
        break;

      case FAST_LOAD:
        runtime.exports.sp128TapeSetFastLoad(value ? 1 : 0);
        break;

      // --- The ULA's late timing and snow (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phases 4, 5)
      case ULA_LATE_TIMING:
        runtime.exports.sp128SetLateTiming(value ? 1 : 0);
        break;

      case ULA_SNOW:
        runtime.exports.sp128SetSnowEffect(value === false ? 0 : 1);
        break;
    }
  }

  private syncTapeControlPropertiesToWasmV2(runtime: Sp128WasmV2Runtime): void {
    runtime.exports.sp128TapeSetFastLoad(this.getMachineProperty(FAST_LOAD) ? 1 : 0);
    runtime.exports.sp128TapeSetMode(this.normalizeTapeMode(this.getMachineProperty(TAPE_MODE)));
  }

  private uploadTapeToWasmV2(runtime: Sp128WasmV2Runtime, blocks: TapeDataBlock[]): void {
    // --- A block of pulses uploads its entries in place of data (`tapeBlockUploadBytes`)
    const uploads = blocks.map(tapeBlockUploadBytes);
    const totalDataLength = uploads.reduce((sum, bytes) => sum + bytes.length, 0);
    const wasm = runtime.exports;
    if (totalDataLength > runtime.tapeData.length) {
      throw new Error(
        `ZX Spectrum 128K WASM v2 tape is too large: ${totalDataLength} bytes. Capacity: ${runtime.tapeData.length}.`
      );
    }

    if (wasm.sp128TapeBeginUpload(blocks.length, totalDataLength) === 0) {
      throw new Error(`ZX Spectrum 128K WASM v2 rejected tape upload with ${blocks.length} blocks.`);
    }

    let offset = 0;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      writeCoreBytes(runtime, runtime.tapeData, uploads[i], offset);
      if (
        wasm.sp128TapeSetBlock(
          i,
          offset,
          uploads[i].length,
          block.pauseAfter,
          block.pilotPulseLength,
          block.sync1PulseLength,
          block.sync2PulseLength,
          block.zeroBitPulseLength,
          block.oneBitPulseLength,
          block.endSyncPulseLength,
          block.lastByteUsedBits ?? 8,
          block.pilotPulseCount ?? 0
        ) === 0
      ) {
        throw new Error(`ZX Spectrum 128K WASM v2 rejected tape block ${i}.`);
      }
      if (block.pulses && wasm.sp128TapeSetBlockPulses(i, 1) === 0) {
        throw new Error(`The core rejected tape block ${i}'s pulses.`);
      }
      offset += uploads[i].length;
    }

    if (wasm.sp128TapeFinishUpload() === 0) {
      throw new Error("ZX Spectrum 128K WASM v2 could not finish tape upload.");
    }
    this.wasmV2SavedTapeRevision = 0;
    this.wasmV2TapeUploadCount++;
  }

  private publishSavedTapeFromWasmV2(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    const revision = wasm.sp128TapeGetSavedRevision();
    if (revision === this.wasmV2SavedTapeRevision || revision === 0) {
      return;
    }

    this.wasmV2SavedTapeRevision = revision;
    const blockCount = wasm.sp128TapeGetSavedBlockCount();
    if (blockCount === 0) {
      return;
    }

    const writer = new BinaryWriter();
    new TzxHeader().writeTo(writer);
    let savedName = "export";

    for (let i = 0; i < blockCount; i++) {
      const offset = wasm.sp128TapeGetSavedBlockOffset(i);
      const length = wasm.sp128TapeGetSavedBlockLength(i);
      const blockData = new Uint8Array(runtime.tapeSaveData.subarray(offset, offset + length));
      if (blockData.length === 0x13 && blockData[0] === 0x00) {
        savedName = this.getSpectrumHeaderName(blockData) ?? savedName;
      }

      const tzxBlock = new TzxStandardSpeedBlock();
      tzxBlock.pauseAfter = 1000;
      tzxBlock.dataLength = blockData.length;
      tzxBlock.data = blockData;
      tzxBlock.writeTo(writer);
    }

    super.setMachineProperty(SAVED_TO_TAPE, {
      name: `${savedName}.tzx`,
      contents: writer.buffer
    });
  }

  private getSpectrumHeaderName(blockData: Uint8Array): string | undefined {
    const chars: string[] = [];
    for (let i = 2; i < 12; i++) {
      const charCode = blockData[i];
      if (charCode >= 32 && charCode <= 126) {
        chars.push(String.fromCharCode(charCode));
      }
    }
    const name = chars.join("").trim();
    return name.length > 0 ? name : undefined;
  }

  private normalizeTapeMode(value: unknown): TapeMode {
    return typeof value === "number" && value >= TapeMode.Passive && value <= TapeMode.Save
      ? value
      : TapeMode.Passive;
  }

  private syncKeyboardToWasmV2(runtime: Sp128WasmV2Runtime): void {
    for (let line = 0; line < 8; line++) {
      const lineValue = this.keyboardDevice.getKeyLineValue(line) & 0x1f;
      if (this.wasmV2KeyboardRowsValid && this.wasmV2KeyboardRows[line] === lineValue) {
        continue;
      }
      const oldLineValue = this.wasmV2KeyboardRowsValid ? this.wasmV2KeyboardRows[line] : 0;
      const changedBits = oldLineValue ^ lineValue;
      for (let bit = 0; bit < 5; bit++) {
        const mask = 1 << bit;
        if ((changedBits & mask) !== 0) {
          runtime.exports.sp128SetKeyStatus(line * 5 + bit, (lineValue & mask) !== 0 ? 1 : 0);
        }
      }
      this.wasmV2KeyboardRows[line] = lineValue;
      this.wasmV2KeyboardLineWrites++;
    }
    this.wasmV2KeyboardRowsValid = true;
  }

  private syncAudioSampleRateToWasmV2(runtime: Sp128WasmV2Runtime): void {
    const audioRate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof audioRate === "number" && audioRate !== this.wasmV2AudioSampleRate) {
      runtime.exports.sp128SetAudioSampleRate(audioRate);
      this.wasmV2AudioSampleRate = audioRate;
      this.wasmV2AudioRateWrites++;
    }
  }

  private syncTargetClockMultiplierToWasmV2(runtime: Sp128WasmV2Runtime): void {
    if (this.targetClockMultiplier !== this.wasmV2TargetClockMultiplier) {
      runtime.exports.sp128SetTargetClockMultiplier(this.targetClockMultiplier);
      this.wasmV2TargetClockMultiplier = this.targetClockMultiplier;
    }
  }

  private syncPagingStateFromWasmV2(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    this.selectedRom = wasm.sp128GetSelectedRom();
    this.selectedBank = wasm.sp128GetSelectedBank();
    this.pagingEnabled = wasm.sp128GetPagingEnabled() !== 0;
    this.useShadowScreen = wasm.sp128GetUseShadowScreen() !== 0;
  }

  protected readPsgExport(name: string, ...args: number[]): number | undefined {
    const fn = this.wasmV2Runtime?.exports[`sp128${name}` as keyof Sp128WasmV2Runtime["exports"]];
    return typeof fn === "function" ? fn(...args) : undefined;
  }

  protected writePsgIndex(index: number): void {
    this.wasmV2Runtime?.exports.sp128SetPsgRegisterIndex(index & 0x0f);
  }

  protected writePsgValue(value: number): void {
    this.wasmV2Runtime?.exports.sp128WritePsgRegisterValue(value & 0xff);
  }

  /**
   * Runs instructions one at a time until the frame ends or something asks the loop to stop.
   *
   * Everything outside `NoDebug` + `Normal` arrives here, which includes the plain non-debug
   * `ReachExecPoint` steps of a code-injection flow - so this loop, not just the debugger, carries
   * the machine's boot whenever the IDE starts a compiled project. It therefore only mirrors per
   * instruction what the stop tests below actually read. The full register set is mirrored once, on
   * the way out, by `finishWasmV2DebugLoop()`.
   */
  /** The debug loop's hooks, built once per core instance and RZX session: a stable object lets the JIT inline them */
  private wasmV2DebugLoopHost?: { runtime: Sp128WasmV2Runtime; rzx: IRzxSession | undefined; host: WasmDebugLoopHost };

  private executeWasmV2DebugLoop(runtime: Sp128WasmV2Runtime): FrameTerminationMode {
    const rzx = this.rzxSession?.active ? this.rzxSession : undefined;
    const cached = this.wasmV2DebugLoopHost;
    if (cached?.runtime !== runtime || cached.rzx !== rzx) {
      this.wasmV2DebugLoopHost = { runtime, rzx, host: this.createWasmV2DebugLoopHost(runtime, rzx) };
    }
    return runWasmDebugLoop(this.wasmV2DebugLoopHost!.host);
  }

  private createWasmV2DebugLoopHost(runtime: Sp128WasmV2Runtime, rzx: IRzxSession | undefined): WasmDebugLoopHost {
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
        return self.pc;
      },
      get stepOutAddress() {
        return self.stepOutAddress;
      },
      getFrameCommand: () => this.getFrameCommand(),
      enter: () => {
        // --- A sector the DivMMC's card waits for is answered before another instruction runs
        if (this.divMmc.syncFrameCommand()) {
          const termination = this.finishWasmV2DebugLoop(FrameTerminationMode.Normal);
          this.frameCompleted = false;
          return termination;
        }
        if (this.frameCompleted) {
          this.onInitNewFrame(false);
          this.frameCompleted = false;
        }

        this.syncCpuFromWasmV2(runtime);

        // --- Frame-level concerns, done once per entry exactly as the full-frame path above does them.
        // --- Queued keystrokes are timed in tacts and held for whole frames, so the queue cannot
        // --- advance faster than the frame counter it is measured against anyway.
        this.emulateKeystroke();
        if (rzx?.mode !== "play") this.syncKeyboardToWasmV2(runtime);
        this.syncAudioSampleRateToWasmV2(runtime);
        this.syncTargetClockMultiplierToWasmV2(runtime);
        return undefined;
      },
      // --- An RZX session decides around every instruction call (`zx-spectrum-rzx.c`)
      beforeInstruction: rzx
        ? () => (rzx.beforeInstruction() ? undefined : FrameTerminationMode.DebugEvent)
        : undefined,
      executeInstruction: () => {
        wasm.sp128ExecuteInstruction();
      },
      afterInstruction: rzx ? () => rzx.afterInstruction() : undefined,
      // --- The core's own loop runs to the next place the stop policy may stop at (z80-debug-loop.c);
      // --- an RZX session decides around every instruction call, so it keeps the run in TypeScript
      executeUntilStop: (extraStop, mask, accessMask) => wasm.sp128ExecuteUntilStop(extraStop, mask, accessMask),
      lastOpStart: () => wasm.sp128GetDebugOpStart(),
      pushBreakpointFlags: (flags) => runtime.breakpointFlags.set(flags),
      conditionPlan: () => runtime.condPlan,
      canRunInCore: () => rzx === undefined,
      // --- In playback a frame completes only at an RZX frame end
      coreFrameCompleted: () => (rzx?.mode === "play" ? false : wasm.sp128GetFrameCompleted() !== 0),
      // --- Past this class's `pc` setter, which would push the value just read from the core back into it
      mirrorPc: () => {
        const pc = wasm.sp128GetCpuPc();
        this.setPcMirror(pc);
        return pc;
      },
      historyStopReached: () => wasm.z80HistoryCheckStop() !== 0,
      importBusAccess: () => this.importWasmV2BusAccess(runtime),
      // --- The DivMMC's card asked for a sector: the loop ends at its frame-command test
      afterStep: this.divMmcModel
        ? () => {
            this.divMmc.syncFrameCommand();
            return undefined;
          }
        : undefined,
      hasAccessBreakpoint: () => this.hasWasmV2AccessBreakpoint(),
      shouldStopAtBreakpoint: (instructionsExecuted) => this.shouldStopAtWasmV2Breakpoint(instructionsExecuted),
      finish: (termination) => this.finishWasmV2DebugLoop(termination)
    };
  }

  /**
   * Single exit of the debug loop: brings the TypeScript-side machine state back in step with the
   * WASM core before anyone can observe it. The loop itself only keeps the handful of fields its
   * stop tests read up to date, so the registers, counters and bus mirror are refreshed here.
   */
  private finishWasmV2DebugLoop(termination: FrameTerminationMode): FrameTerminationMode {
    const runtime = this.requireWasmV2Runtime();
    const rzx = this.rzxSession;
    if (rzx?.active && !rzx.afterRun(this.frameCompleted)) {
      termination = FrameTerminationMode.DebugEvent;
    }
    this.syncCpuFromWasmV2(runtime);
    this.importWasmV2BusAccess(runtime);
    this.publishSavedTapeFromWasmV2(runtime);
    this.publishBetaDiskChanges();
    this.if1.publish();
    this.executionContext.lastTerminationReason = termination;
    return termination;
  }

  /**
   * Records where a step-out should land, reading the core's shadow stack.
   *
   * The inherited implementation walks a stack that `Z80Cpu` pushes on every CALL and RST — code
   * that never runs here, because the CPU executes inside the WASM core. It therefore always
   * produced -1, so `stepOutAddress === pc` could never be true and step-out had nothing to stop
   * on. The core keeps the equivalent stack now; this reads the top of it.
   *
   * `0xffffffff` is the core's "nothing has been called" sentinel, mapped back to the -1 the rest
   * of the debugger expects.
   */
  /** Interrupt handlers running now, from the core's shadow stack (source stepping, plan §10.2.7). */
  override getInterruptDepth(): number {
    const w = this.wasmV2Runtime?.exports;
    return w ? w.sp128GetInterruptDepth() : super.getInterruptDepth();
  }

  override markStepOutAddress(): void {
    this.stepOutAddress = stepOutAddressFromCore(this.requireWasmV2Runtime().exports.sp128GetStepOutAddress());
  }

  private shouldStopAtWasmV2Breakpoint(instructionsExecuted: number): boolean {
    return shouldStopAtWasmBreakpoint(
      this,
      instructionsExecuted,
      () => this.sp,
      () => ({ af: this.af, bc: this.bc, de: this.de, hl: this.hl })
    );
  }

  private hasWasmV2AccessBreakpoint(): boolean {
    return hasWasmAccessBreakpoint(
      this.executionContext.debugSupport,
      this,
      (address) => this.getPartition(address),
      this.lastMemoryReadValues,
      this.lastMemoryWriteValues
    );
  }

  /**
   * The WASM backend owns the contention counters, so the JS-side fields are refreshed from the
   * backend whenever machine state is synced. `contentionDelaySincePause` restarts at every run, so
   * it is reported relative to the backend value captured at the last reset.
   */
  override resetContentionDelaySincePause(): void {
    this.wasmV2ContentionPauseBase =
      this.wasmV2Runtime?.exports.sp128GetContentionDelaySincePause() ?? 0;
    this.contentionDelaySincePause = 0;
  }

  private syncContentionCountersFromWasmV2(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    this.totalContentionDelaySinceStart = wasm.sp128GetTotalContentionDelaySinceStart();
    this.contentionDelaySincePause =
      wasm.sp128GetContentionDelaySincePause() - this.wasmV2ContentionPauseBase;
  }

  /**
   * The core's breakpoint condition evaluator: its program store. The shared C evaluator reads the
   * registers and memory inside the core (`dev/plans/BREAKPOINT_CONDITIONS_IN_C_PLAN.md`).
   */
  getConditionStore(): ConditionStore | undefined {
    return this.wasmV2Runtime ? conditionStoreOf(this.wasmV2Runtime) : undefined;
  }


  private syncCpuFromWasmV2(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    super.af = wasm.sp128GetCpuAf();
    super.bc = wasm.sp128GetCpuBc();
    super.de = wasm.sp128GetCpuDe();
    super.hl = wasm.sp128GetCpuHl();
    super.ix = wasm.sp128GetCpuIx();
    super.iy = wasm.sp128GetCpuIy();
    super.pc = wasm.sp128GetCpuPc();
    super.sp = wasm.sp128GetCpuSp();
    this.tacts = wasm.sp128GetTacts();
    this.frames = wasm.sp128GetFrames();
    this.clockMultiplier = wasm.sp128GetClockMultiplier();
    this.tactsInCurrentFrame = wasm.sp128GetTactsInCurrentFrame();
    this.frameTacts = this.tacts % this.tactsInCurrentFrame;
    this.currentFrameTact = this.frameTacts;
    this.halted = wasm.sp128GetCpuHalted() !== 0;
    this.iff1 = wasm.sp128GetCpuIff1() !== 0;
    this.iff2 = wasm.sp128GetCpuIff2() !== 0;
    this.interruptMode = wasm.sp128GetCpuInterruptMode();
    this.opCode = wasm.sp128GetCpuPrefix();
    this.syncPagingStateFromWasmV2(runtime);
    this.syncContentionCountersFromWasmV2(runtime);
    this.wasmV2CpuRegisterSyncs++;
  }

  private syncFrameCountersFromWasmV2(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    super.pc = wasm.sp128GetCpuPc();
    this.tacts = wasm.sp128GetTacts();
    this.frames = wasm.sp128GetFrames();
    this.clockMultiplier = wasm.sp128GetClockMultiplier();
    this.tactsInCurrentFrame = wasm.sp128GetTactsInCurrentFrame();
    this.frameTacts = this.tacts % this.tactsInCurrentFrame;
    this.currentFrameTact = this.frameTacts;
    this.syncPagingStateFromWasmV2(runtime);
    this.syncContentionCountersFromWasmV2(runtime);
  }

  private importWasmV2BusAccess(runtime: Sp128WasmV2Runtime): void {
    const wasm = runtime.exports;
    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
    importAccessLog(this, runtime.accessLog, wasm.sp128GetAccessLogCount());

    const portAddress = wasm.sp128GetLastPortAddress();
    const portValue = wasm.sp128GetLastPortValue();
    if (wasm.sp128GetLastPortIsWrite() !== 0) {
      this.lastIoWritePort = portAddress;
      this.lastIoWriteValue = portValue;
    } else if (portAddress !== 0 || portValue !== 0) {
      this.lastIoReadPort = portAddress;
      this.lastIoReadValue = portValue;
    }
  }

  /**
   * Replaces the machine's state with a snapshot's (`dev/plans/ZX_SPECTRUM_SNAPSHOT_PLAN.md` §4.4).
   * Call it through `IMachineController.restoreState`, which leaves the machine Paused.
   * @returns The frame tact the machine stands at
   * @throws When the snapshot needs another machine
   */
  loadSnapshotState(snapshot: SpectrumSnapshot): number {
    assertSnapshotFitsMachine(snapshot, this.machineId, undefined);
    const runtime = this.requireWasmV2Runtime();
    const frameTact = restoreSpectrumSnapshot(
      { prefix: "sp128", exports: runtime.exports, ram: runtime.ram, reset: () => this.reset() },
      snapshot
    );
    this.invalidateWasmV2Sync();
    this.syncCpuFromWasmV2(runtime);
    return frameTact;
  }

  /**
   * Reads the machine's state as a snapshot model, without changing it
   * (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.1). The machine must be paused.
   * @param media The tape and disk files the media store holds
   * @throws When the CPU stands inside a prefixed instruction
   */
  captureSnapshotState(media?: SpectrumSnapshotCaptureMedia): SpectrumSnapshot {
    const runtime = this.requireWasmV2Runtime();
    return captureSpectrumSnapshot(
      { prefix: "sp128", exports: runtime.exports, ram: runtime.ram, modelId: undefined },
      media
    );
  }

  /**
   * Captures the machine's whole state: the core's memory image plus this wrapper's own fields
   * (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.5). The machine must be paused.
   */
  saveMachineState(): MachineStateParts {
    const runtime = this.requireWasmV2Runtime();
    return {
      ...captureWasmImage("sp128", runtime.module, runtime.exports.memory.buffer),
      host: this.captureHostState()
    };
  }

  // ------------------------------------------------------------------------------------------------
  // Reverse debugging (`dev/plans/REVERSE_DEBUGGING_PLAN.md` §4.2, `reverse/Timeline.ts`)

  /** The core, as the export contract names it */
  get reverseCoreId(): string {
    return "sp128";
  }

  get reverseRuntime(): Sp128WasmV2Runtime | undefined {
    return this.wasmV2Runtime;
  }

  readonly reverseFrameExport = "sp128ExecuteFrame";

  isAtFrameBoundary(): boolean {
    return this.wasmV2Runtime?.exports.sp128GetFrameCompleted() !== 0;
  }

  /** The wrapper's own fields: what a state file and a keyframe keep besides the image */
  captureHostState(): Record<string, unknown> {
    return { normalFrames: this.wasmV2NormalFrames };
  }

  /**
   * After the core changed under the wrapper (a replay, a return to the present, T7): the wrapper's
   * fields from `state`, the mirrors re-read from the core. Nothing live is pushed - the controller
   * calls `invalidateHostSync` when live input resumes - and queued keystrokes of the replaced run go.
   * What the core holds - a saved tape, the disks' written sectors - is not published again as new.
   */
  restoreHostState(state: unknown): void {
    const runtime = this.requireWasmV2Runtime();
    const host = (state ?? {}) as { normalFrames?: number };
    this.wasmV2NormalFrames = host.normalFrames ?? 0;
    this.wasmV2AudioSamples.length = 0;
    this.emulatedKeyStrokes.length = 0;
    this.wasmV2SavedTapeRevision = runtime.exports.sp128TapeGetSavedRevision();
    this.beta128Disks?.followCoreRevision();
    this.if1.followCoreRevision();
    this.frameCompleted = runtime.exports.sp128GetFrameCompleted() !== 0;
    this.syncFrameCountersFromWasmV2(runtime);
    this.syncCpuFromWasmV2(runtime);
  }

  /**
   * Puts the machine back into a saved state. The core's memory - tape and disks included - comes
   * from the state; the host-side caches are invalidated so the next frame pushes the live host's
   * keyboard, audio rate and clock speed. Queued work of the run being replaced is dropped.
   * @throws MachineStateMismatchError when the state was saved by another core or layout
   */
  loadMachineState(parts: MachineStateParts): void {
    const runtime = this.requireWasmV2Runtime();
    restoreWasmImage(parts, "sp128", runtime.module, runtime.exports.memory.buffer);
    const host = parts.host as { normalFrames?: number };
    this.wasmV2NormalFrames = host.normalFrames ?? 0;
    this.wasmV2AudioSamples.length = 0;
    this.invalidateWasmV2Sync();
    // --- What the core already holds must not be published again as new
    this.wasmV2SavedTapeRevision = runtime.exports.sp128TapeGetSavedRevision();
    this.beta128Disks?.afterStateLoad();
    this.if1.afterStateLoad();
    this.syncFrameCountersFromWasmV2(runtime);
    this.syncCpuFromWasmV2(runtime);
  }

  /** Forgets what was last pushed into the core, so the next frame pushes the live state (D8) */
  invalidateHostSync(): void {
    this.invalidateWasmV2Sync();
  }

  private invalidateWasmV2Sync(): void {
    this.wasmV2KeyboardRowsValid = false;
    this.wasmV2AudioSampleRate = -1;
    this.wasmV2TargetClockMultiplier = -1;
  }

  protected requireWasmV2Runtime(): Sp128WasmV2Runtime {
    if (this.wasmV2Runtime == null) {
      throw new Error("ZX Spectrum 128K WASM v2 runtime has not been loaded.");
    }
    return this.wasmV2Runtime;
  }
}
