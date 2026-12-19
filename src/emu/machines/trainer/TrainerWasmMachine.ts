import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { IMemorySection } from "@abstractions/MemorySection";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { IExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import type { IAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { CpuState } from "@common/messaging/EmuApi";
import type { FrontPanel } from "@common/frontPanel/frontPanelTypes";
import type { TrainerWasmRuntime } from "./trainerWasmLoader";

import { WasmHistorySource } from "../history/WasmHistorySource";
import { WasmProfileSource } from "../profile/WasmProfileSource";
import { captureWasmImage, restoreWasmImage, type MachineStateParts } from "../state/wasmStateImage";
import { conditionStoreOf, type ConditionStore } from "../conditionStore";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import {
  hasWasmAccessBreakpoint,
  runWasmDebugLoop,
  type WasmDebugLoopHost,
  shouldStopAtWasmBreakpoint,
  stepOutAddressFromCore
} from "../wasmDebugLoop";
import { importAccessLog } from "../wasmAccessLog";
import { EmulatedKeyStroke, tactsPast, toTactCounter } from "@emu/structs/EmulatedKeyStroke";
import { Z80MachineBase } from "../Z80MachineBase";
import { createFixedAudioMixer } from "../audioChannelTables";
import { AUDIO_SAMPLE_RATE } from "../machine-props";
import { copyIoLogRing, IO_LOG_RECORD_SIZE, type IoLog, type IoPortMap } from "@common/ioLog/ioLog";
import { createFrontPanelRaster, type FrontPanelRaster } from "@common/frontPanel/frontPanelRaster";
import type { CharacterLcdState } from "@common/frontPanel/frontPanelTypes";

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
const DC_FILTER_CUTOFF_HZ = 1.4;

/** One raster per panel description, shared by every machine instance */
const rasters = new Map<string, FrontPanelRaster>();
function panelRaster(panel: FrontPanel): FrontPanelRaster {
  let raster = rasters.get(panel.id);
  if (raster == null) {
    raster = createFrontPanelRaster(panel);
    rasters.set(panel.id, raster);
  }
  return raster;
}

/**
 * A trainer board on its WASM core: the part the Southern Cross and the TEC-1 share
 * (`dev/plans/TEC1_PLAN.md` §4). It holds everything that does not depend on the board's wiring:
 * - the CPU registers, read live from the core and every write pushed into it;
 * - the frame loop, fast and debug (the debugger runs instruction by instruction, or the core runs on to
 *   the next candidate stop, as on the HT-1080Z);
 * - the keystroke queue Run uses to press the monitor's keys;
 * - the speaker's samples, the front panel's lights and picture, the I/O log;
 * - history, access profile, state files and reverse debugging: the core's linear memory is the state.
 *
 * The board supplies the core (`loadCore`), the ROM, the panel, the port map, the memory sections, the keys
 * and the run recipe. The core's functions are called without their prefix, through `runtime.core`.
 */
export abstract class TrainerWasmMachine
  extends Z80MachineBase
  implements IExecutionHistorySource, IAccessProfileSource
{
  public readonly implementation = "wasm" as const;
  public wasmV2Runtime?: TrainerWasmRuntime<string>;

  /** A machine-menu command (`MachineController.customCommand`); a board overrides it for its own */
  async executeCustomCommand(_command: string): Promise<any> {
    return undefined;
  }

  /** The key strokes to emulate (the IDE's typing, Run's monitor keys) */
  protected readonly emulatedKeyStrokes: EmulatedKeyStroke[] = [];

  private syncedTargetClockMultiplier = -1;
  private readonly wasmV2AudioSamples: AudioSample[] = [];

  /** The audio mixer's gain and tap for the speaker (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer;

  constructor(
    public readonly machineId: string,
    public readonly modelInfo: MachineModel | undefined,
    config: MachineConfigSet | undefined,
    protected readonly messenger: MessengerBase | undefined,
    /** The core's export prefix, as the state image and the export contract name it */
    public readonly reverseCoreId: string
  ) {
    super(config ?? modelInfo?.config ?? {});
    this.audioMixer = createFixedAudioMixer(
      reverseCoreId,
      this.audioChannels(),
      () => this.wasmV2Runtime as never
    );
    this.baseClockFrequency = this.defaultClockFrequency();
    this.clockMultiplier = 1;
  }

  // ==========================================================================================
  // What the board supplies

  /** Loads the core (a fresh instance) */
  protected abstract loadCore(): Promise<TrainerWasmRuntime<string>>;
  /** Uploads the ROM image(s) and pushes the board's configuration into the core, before power-on */
  protected abstract configureCore(runtime: TrainerWasmRuntime<string>): Promise<void>;
  /** The clock before the core says otherwise */
  protected abstract defaultClockFrequency(): number;
  /** The frame length before the core says otherwise */
  protected abstract defaultTactsInFrame(): number;
  /** The audio mixer's channel table */
  protected abstract audioChannels(): Parameters<typeof createFixedAudioMixer>[1];
  /** The machine property that makes the panel show the latch view (`getIndicatorBuffer`) */
  protected abstract latchViewProperty(): string;
  /** The front panel description */
  abstract get frontPanel(): FrontPanel;
  /** The board's ports, for the I/O log, port breakpoints and the disassembly */
  abstract getIoPortMap(): IoPortMap;
  /** The key code of the RESET key (not on the encoder) */
  protected abstract resetKeyCode(): number;
  /** The first code that is not a key of the encoder */
  protected abstract firstSwitchKey(): number;
  /** The monitor ROM, as its own partition (`-1`), for the ROM annotations */
  protected abstract romPartitionRange(): { start: number; size: number };
  abstract getDisassemblySections(options: Record<string, any>): IMemorySection[];
  abstract getKeyCodeSet(): KeyCodeSet;
  abstract getDefaultKeyMapping(): KeyMapping;
  abstract getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow>;
  abstract injectCodeToRun(codeToInject: CodeToInject): number;
  /** The address space as 8K pages, true for ROM */
  abstract getRomFlags(): boolean[];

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

  // ==========================================================================================
  // Execution history (the shared recorder in the core)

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

  // ==========================================================================================
  // Access profile (the shared module in the core)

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

  // ==========================================================================================
  // CPU registers: read live from the core, every write pushed into it

  protected get w() {
    return this.wasmV2Runtime?.core;
  }

  override get af(): number {
    return this.w ? this.w.GetCpuAf() : super.af;
  }
  override set af(value: number) {
    super.af = value;
    this.w?.SetCpuAf(super.af);
  }
  override get bc(): number {
    return this.w ? this.w.GetCpuBc() : super.bc;
  }
  override set bc(value: number) {
    super.bc = value;
    this.w?.SetCpuBc(super.bc);
  }
  override get de(): number {
    return this.w ? this.w.GetCpuDe() : super.de;
  }
  override set de(value: number) {
    super.de = value;
    this.w?.SetCpuDe(super.de);
  }
  override get hl(): number {
    return this.w ? this.w.GetCpuHl() : super.hl;
  }
  override set hl(value: number) {
    super.hl = value;
    this.w?.SetCpuHl(super.hl);
  }
  override get af_(): number {
    return this.w ? this.w.GetCpuAfAlt() : super.af_;
  }
  override set af_(value: number) {
    super.af_ = value;
    this.w?.SetCpuAfAlt(super.af_);
  }
  override get bc_(): number {
    return this.w ? this.w.GetCpuBcAlt() : super.bc_;
  }
  override set bc_(value: number) {
    super.bc_ = value;
    this.w?.SetCpuBcAlt(super.bc_);
  }
  override get de_(): number {
    return this.w ? this.w.GetCpuDeAlt() : super.de_;
  }
  override set de_(value: number) {
    super.de_ = value;
    this.w?.SetCpuDeAlt(super.de_);
  }
  override get hl_(): number {
    return this.w ? this.w.GetCpuHlAlt() : super.hl_;
  }
  override set hl_(value: number) {
    super.hl_ = value;
    this.w?.SetCpuHlAlt(super.hl_);
  }
  override get ix(): number {
    return this.w ? this.w.GetCpuIx() : super.ix;
  }
  override set ix(value: number) {
    super.ix = value;
    this.w?.SetCpuIx(super.ix);
  }
  override get iy(): number {
    return this.w ? this.w.GetCpuIy() : super.iy;
  }
  override set iy(value: number) {
    super.iy = value;
    this.w?.SetCpuIy(super.iy);
  }
  override get ir(): number {
    return this.w ? this.w.GetCpuIr() : super.ir;
  }
  override set ir(value: number) {
    super.ir = value;
    this.w?.SetCpuIr(super.ir);
  }
  override get wz(): number {
    return this.w ? this.w.GetCpuWz() : super.wz;
  }
  override set wz(value: number) {
    super.wz = value;
    this.w?.SetCpuWz(super.wz);
  }
  override get pc(): number {
    return this.w ? this.w.GetCpuPc() : super.pc;
  }
  override set pc(value: number) {
    super.pc = value;
    this.w?.SetCpuPc(super.pc);
  }
  override get sp(): number {
    return this.w ? this.w.GetCpuSp() : super.sp;
  }
  override set sp(value: number) {
    super.sp = value;
    this.w?.SetCpuSp(super.sp);
  }

  // --- The 8-bit halves go through the pairs: `Z80MachineBase` keeps them in views the core never sees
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
  override get iff1(): boolean {
    return this.w ? this.w.GetCpuIff1() !== 0 : super.iff1;
  }
  override set iff1(value: boolean) {
    super.iff1 = value;
    this.w?.SetCpuIff1(value ? 1 : 0);
  }
  override get iff2(): boolean {
    return this.w ? this.w.GetCpuIff2() !== 0 : super.iff2;
  }
  override set iff2(value: boolean) {
    super.iff2 = value;
    this.w?.SetCpuIff2(value ? 1 : 0);
  }
  override get interruptMode(): number {
    return this.w ? this.w.GetCpuInterruptMode() : super.interruptMode;
  }
  override set interruptMode(value: number) {
    super.interruptMode = value;
    this.w?.SetCpuInterruptMode(value);
  }

  override setTacts(value: number): void {
    super.setTacts(value);
    this.w?.SetTacts(value >>> 0);
  }

  // ==========================================================================================
  // Lifecycle

  /** Loads the core (once), lets the board configure it and powers the machine on */
  async setup(): Promise<void> {
    if (this.wasmV2Runtime == null) {
      this.wasmV2Runtime = await this.loadCore();
    }
    const runtime = this.wasmV2Runtime;
    await this.configureCore(runtime);
    runtime.core.HardReset();
    this.syncClockSpeed(runtime);
    this.syncAudioSampleRate(runtime);
    this.syncCpuFromWasmV2(runtime);
  }

  /**
   * The clock the core runs at: a clock change keeps the frame's real-time length, so it changes the
   * T-states in it. The core switches at a frame boundary; this follows it.
   */
  protected syncClockSpeed(runtime: TrainerWasmRuntime<string>): void {
    const frequency = runtime.core.GetBaseClockFrequency();
    if (frequency === this.baseClockFrequency && this.tactsInFrame === runtime.core.GetTactsInFrame()) return;
    this.baseClockFrequency = frequency;
    this.setTactsInFrame(runtime.core.GetTactsInFrame());
  }

  /** The host's audio rate (`AUDIO_SAMPLE_RATE`) and the DC filter's coefficient for it */
  private syncAudioSampleRate(runtime: TrainerWasmRuntime<string>): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate === "number" && rate > 0) {
      runtime.core.SetAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
    }
  }

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    if (key === AUDIO_SAMPLE_RATE) this.syncAudioSampleRate(runtime);
    else this.onMachineProperty(runtime, key, value);
  }

  /** A machine property the board may push into its core */
  protected onMachineProperty(_runtime: TrainerWasmRuntime<string>, _key: string, _value?: any): void {}

  /** The current frame's samples (the speaker, mono in both channels), read from the core */
  getAudioSamples(): AudioSample[] {
    const runtime = this.requireWasmV2Runtime();
    const values = runtime.audioSamples;
    const count = runtime.core.GetAudioSampleCount();
    const samples = this.wasmV2AudioSamples;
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

  /** Power on: the core's hard reset (the board says what it clears) */
  override hardReset(): void {
    super.hardReset();
    this.reset();
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      runtime.core.HardReset();
      this.syncClockSpeed(runtime);
      this.syncCpuFromWasmV2(runtime);
    }
  }

  /**
   * The reset, and the end of every power-on (`hardReset` resets too). The frame length is set here:
   * `MachineCpuState.hardReset` leaves it at 1,000,000 tacts, and the controller paces the UI by it.
   * The core's reset is the board's /RESET.
   */
  override reset(): void {
    super.reset();
    this.clockMultiplier = this.targetClockMultiplier;
    this.executionContext.lastTerminationReason = null;
    this.emulatedKeyStrokes.length = 0;
    this.setTactsInFrame(this.defaultTactsInFrame());
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      this.syncTargetClockMultiplier(runtime);
      runtime.core.Reset();
      this.syncClockSpeed(runtime);
      this.syncCpuFromWasmV2(runtime);
    }
  }

  override getCpuState(): CpuState {
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      this.syncCpuFromWasmV2(runtime);
      this.importBusAccess(runtime);
    }
    return super.getCpuState();
  }

  // ==========================================================================================
  // Running

  override executeMachineFrame(): FrameTerminationMode {
    const runtime = this.requireWasmV2Runtime();
    if (
      this.executionContext.debugStepMode !== DebugStepMode.NoDebug ||
      this.executionContext.frameTerminationMode !== FrameTerminationMode.Normal
    ) {
      return this.executeDebugLoop(runtime);
    }
    this.emulateKeystroke();
    this.syncTargetClockMultiplier(runtime);
    runtime.core.ExecuteFrame();
    this.syncFrameCounters(runtime);
    this.frameCompleted = runtime.core.GetFrameCompleted() !== 0;
    this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
    return FrameTerminationMode.Normal;
  }

  /** The debug path, as the HT-1080Z's: one instruction at a time, or on to the next candidate stop */
  private debugLoopHost?: { runtime: TrainerWasmRuntime<string>; host: WasmDebugLoopHost };

  private executeDebugLoop(runtime: TrainerWasmRuntime<string>): FrameTerminationMode {
    if (this.debugLoopHost?.runtime !== runtime) {
      this.debugLoopHost = { runtime, host: this.createDebugLoopHost(runtime) };
    }
    return runWasmDebugLoop(this.debugLoopHost.host);
  }

  private createDebugLoopHost(runtime: TrainerWasmRuntime<string>): WasmDebugLoopHost {
    const core = runtime.core;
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
        // --- A device waiting for the host (the TEC-1G's SD card) is answered before another instruction runs
        if (this.hostRequestPending()) {
          const termination = this.finishDebugLoop(FrameTerminationMode.Normal);
          this.frameCompleted = false;
          return termination;
        }
        if (this.frameCompleted) {
          this.frameCompleted = false;
        }
        this.syncCpuFromWasmV2(runtime);
        this.emulateKeystroke();
        this.syncTargetClockMultiplier(runtime);
        return undefined;
      },
      // --- The instruction export returns whether the frame completed
      executeInstruction: () => core.ExecuteInstruction() !== 0,
      // --- The core's own loop runs to the next place the stop policy may stop at (z80-debug-loop.c)
      executeUntilStop: (extraStop, mask, accessMask) => core.ExecuteUntilStop(extraStop, mask, accessMask),
      lastOpStart: () => core.GetDebugOpStart(),
      pushBreakpointFlags: (flags) => runtime.breakpointFlags.set(flags),
      conditionPlan: () => runtime.condPlan,
      coreFrameCompleted: () => core.GetFrameCompleted() !== 0,
      // --- Past this class's `pc` setter, which would push the value just read from the core back into it
      mirrorPc: () => {
        const pc = core.GetCpuPc();
        this.setPcMirror(pc);
        return pc;
      },
      historyStopReached: () => runtime.exports.z80HistoryCheckStop() !== 0,
      // --- A device asked the host for something: the loop ends at its frame-command test
      afterStep: () => {
        this.hostRequestPending();
        return undefined;
      },
      importBusAccess: () => this.importBusAccess(runtime),
      hasAccessBreakpoint: () => this.hasAccessBreakpoint(),
      shouldStopAtBreakpoint: (instructionsExecuted) => this.shouldStopAtBreakpoint(instructionsExecuted),
      onFrameEnd: () => {},
      finish: (termination) => this.finishDebugLoop(termination)
    };
  }

  /**
   * Does a device wait for the host (a sector of the TEC-1G's SD card)? A machine with such a device turns the request
   * into its frame command here; the core stops its frame and its debug loop while one waits. None by default.
   */
  protected hostRequestPending(): boolean {
    return false;
  }

  private finishDebugLoop(termination: FrameTerminationMode): FrameTerminationMode {
    const runtime = this.requireWasmV2Runtime();
    this.syncCpuFromWasmV2(runtime);
    this.importBusAccess(runtime);
    this.executionContext.lastTerminationReason = termination;
    return termination;
  }

  override getInterruptDepth(): number {
    return this.w ? this.w.GetInterruptDepth() : super.getInterruptDepth();
  }

  override markStepOutAddress(): void {
    this.stepOutAddress = stepOutAddressFromCore(this.requireWasmV2Runtime().core.GetStepOutAddress());
  }

  private shouldStopAtBreakpoint(instructionsExecuted: number): boolean {
    return shouldStopAtWasmBreakpoint(
      this,
      instructionsExecuted,
      () => this.sp,
      () => ({ af: this.af, bc: this.bc, de: this.de, hl: this.hl })
    );
  }

  private hasAccessBreakpoint(): boolean {
    return hasWasmAccessBreakpoint(
      this.executionContext.debugSupport,
      this,
      (address) => this.getPartition(address),
      this.lastMemoryReadValues,
      this.lastMemoryWriteValues
    );
  }

  /** The shared core's data-access log and last port event, into the fields the host keeps */
  private importBusAccess(runtime: TrainerWasmRuntime<string>): void {
    const core = runtime.core;
    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
    importAccessLog(this, runtime.accessLog, core.GetAccessLogCount());
    const portAddress = core.GetLastPortAddress();
    const portValue = core.GetLastPortValue();
    if (core.GetLastPortIsWrite() !== 0) {
      this.lastIoWritePort = portAddress;
      this.lastIoWriteValue = portValue;
    } else if (portAddress !== 0 || portValue !== 0) {
      this.lastIoReadPort = portAddress;
      this.lastIoReadValue = portValue;
    }
  }

  // ==========================================================================================
  // Memory and ports

  override doReadMemory(address: number): number {
    return this.requireWasmV2Runtime().core.ReadMemory(address & 0xffff);
  }

  override doWriteMemory(address: number, value: number): void {
    this.requireWasmV2Runtime().core.WriteMemory(address & 0xffff, value & 0xff);
  }

  /** The monitor ROM as one partition, `-1`: its own file and ROM annotations */
  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    const core = this.requireWasmV2Runtime().core;
    const { start, size } = this.romPartitionRange();
    const image = new Uint8Array(size);
    for (let i = 0; i < size; i++) image[i] = core.ReadMemory(start + i);
    return new Map([[-1, image]]);
  }

  /** The 64K the CPU sees, through the memory map (the empty space reads as open bus) */
  get64KFlatMemory(): Uint8Array {
    const core = this.requireWasmV2Runtime().core;
    const flat = new Uint8Array(0x1_0000);
    for (let address = 0; address < 0x1_0000; address++) flat[address] = core.ReadMemory(address);
    return flat;
  }

  override doReadPort(address: number): number {
    return this.requireWasmV2Runtime().core.ReadPort(address & 0xffff);
  }

  override doWritePort(address: number, value: number): void {
    this.requireWasmV2Runtime().core.WritePort(address & 0xffff, value & 0xff);
  }

  // ==========================================================================================
  // Keypad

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

  /**
   * A keypad key goes down or up: the 20 encoder keys go to the 74C923 model in the core, which raises DA
   * after its debounce; RESET pulses /RESET when it goes down. A board with more switches overrides
   * `setSwitchStatus`.
   */
  setKeyStatus(key: number, isDown: boolean): void {
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    if (key === this.resetKeyCode()) {
      if (!isDown) return;
      runtime.core.ResetLine();
      this.syncCpuFromWasmV2(runtime);
      return;
    }
    if (key < this.firstSwitchKey()) runtime.core.SetKeyStatus(key, isDown ? 1 : 0);
    else this.setSwitchStatus(runtime, key, isDown);
  }

  /** A key that is neither on the encoder nor RESET */
  protected setSwitchStatus(_runtime: TrainerWasmRuntime<string>, _key: number, _isDown: boolean): void {}

  /** The 74C923's debounce, in T-states */
  get keyDebounceTacts(): number {
    return this.requireWasmV2Runtime().core.GetKeyDebounceTacts();
  }

  // ==========================================================================================
  // The front panel

  /**
   * The front panel's lights, one brightness byte (0-255) per light: `persisted`, what the eye sees,
   * updated at every frame end; or `latch`, what the latches light at this instant, at full brightness
   * (for a paused machine). With no kind, the one the latch-view setting picks.
   */
  /** A panel with a character LCD overrides this with what the LCD shows */
  getCharacterLcdState(): CharacterLcdState | undefined {
    return undefined;
  }

  getIndicatorBuffer(kind?: "persisted" | "latch"): Uint8Array {
    const runtime = this.requireWasmV2Runtime();
    kind ??= this.getMachineProperty(this.latchViewProperty()) ? "latch" : "persisted";
    if (kind === "latch") {
      runtime.core.RefreshIndicatorLatchView();
      return runtime.indicatorLatch;
    }
    return runtime.indicatorBuffer;
  }

  get screenWidthInPixels(): number {
    return panelRaster(this.frontPanel).width;
  }

  get screenHeightInPixels(): number {
    return panelRaster(this.frontPanel).height;
  }

  /** The display as the eye sees it; all dark before the core is loaded */
  getPixelBuffer(): Uint32Array {
    const raster = panelRaster(this.frontPanel);
    return this.wasmV2Runtime ? raster.draw(this.getIndicatorBuffer(), this.getCharacterLcdState()) : raster.draw([]);
  }

  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    return this.getPixelBuffer();
  }

  // ==========================================================================================
  // The I/O log

  /** The CPU's port accesses recorded since `since` (all held ones by default), oldest first */
  getIoLog(since?: number): IoLog {
    const runtime = this.requireWasmV2Runtime();
    const ex = runtime.exports;
    const capacity = ex.z80IoLogGetCapacity();
    const count = ex.z80IoLogGetCount() >>> 0;
    const ring = new Uint8Array(runtime.memoryBuffer, ex.z80IoLogGetRingOffset(), capacity * IO_LOG_RECORD_SIZE);
    const { firstSeq, records } = copyIoLogRing(ring, capacity, count, since ?? 0);
    return { enabled: ex.z80IoLogGetEnabled() !== 0, capacity, count, firstSeq, records };
  }

  /** Switches the I/O log's recording on or off */
  setIoLogRecording(enabled: boolean): void {
    this.requireWasmV2Runtime().exports.z80IoLogSetEnabled(enabled ? 1 : 0);
  }

  /** Forgets every recorded port access */
  clearIoLog(): void {
    this.requireWasmV2Runtime().exports.z80IoLogClear();
  }

  // ==========================================================================================
  // State files and reverse debugging

  /** Captures the machine's whole state: the core's memory image. The machine must be paused. */
  saveMachineState(): MachineStateParts {
    const runtime = this.requireWasmV2Runtime();
    return {
      ...captureWasmImage(this.reverseCoreId, runtime.module, runtime.exports.memory.buffer),
      host: this.captureHostState()
    };
  }

  /**
   * Puts the machine back into a saved state; the wrapper's mirrors of core state are re-read from it.
   * @throws MachineStateMismatchError when the state was saved by another core or layout
   */
  loadMachineState(parts: MachineStateParts): void {
    const runtime = this.requireWasmV2Runtime();
    restoreWasmImage(parts, this.reverseCoreId, runtime.module, runtime.exports.memory.buffer);
    this.syncedTargetClockMultiplier = -1;
    this.restoreHostState(parts.host);
  }

  get reverseRuntime(): TrainerWasmRuntime<string> | undefined {
    return this.wasmV2Runtime;
  }

  get reverseFrameExport(): string {
    return `${this.reverseCoreId}ExecuteFrame`;
  }

  isAtFrameBoundary(): boolean {
    return this.wasmV2Runtime?.core.GetFrameCompleted() !== 0;
  }

  /** The wrapper keeps no state of its own a keyframe needs: the core holds it all */
  captureHostState(): Record<string, unknown> {
    return {};
  }

  /** After the core changed under the wrapper: the mirrors re-read from the core, queued keystrokes dropped */
  restoreHostState(_state: unknown): void {
    const runtime = this.requireWasmV2Runtime();
    this.emulatedKeyStrokes.length = 0;
    this.frameCompleted = runtime.core.GetFrameCompleted() !== 0;
    this.syncCpuFromWasmV2(runtime);
  }

  getConditionStore(): ConditionStore | undefined {
    return this.wasmV2Runtime ? conditionStoreOf(this.wasmV2Runtime as never) : undefined;
  }

  // ==========================================================================================
  // Helpers

  /** Forgets what was last pushed into the core, so the next frame pushes the live state */
  invalidateHostSync(): void {
    this.syncedTargetClockMultiplier = -1;
  }

  private syncTargetClockMultiplier(runtime: TrainerWasmRuntime<string>): void {
    if (this.targetClockMultiplier !== this.syncedTargetClockMultiplier) {
      runtime.core.SetTargetClockMultiplier(this.targetClockMultiplier);
      this.syncedTargetClockMultiplier = this.targetClockMultiplier;
    }
  }

  protected syncCpuFromWasmV2(runtime: TrainerWasmRuntime<string>): void {
    const w = runtime.core;
    super.af = w.GetCpuAf();
    super.bc = w.GetCpuBc();
    super.de = w.GetCpuDe();
    super.hl = w.GetCpuHl();
    super.af_ = w.GetCpuAfAlt();
    super.bc_ = w.GetCpuBcAlt();
    super.de_ = w.GetCpuDeAlt();
    super.hl_ = w.GetCpuHlAlt();
    super.ix = w.GetCpuIx();
    super.iy = w.GetCpuIy();
    super.ir = w.GetCpuIr();
    super.wz = w.GetCpuWz();
    super.pc = w.GetCpuPc();
    super.sp = w.GetCpuSp();
    super.iff1 = w.GetCpuIff1() !== 0;
    super.iff2 = w.GetCpuIff2() !== 0;
    super.interruptMode = w.GetCpuInterruptMode();
    this.halted = w.GetCpuHalted() !== 0;
    this.opCode = w.GetCpuOpCode();
    this.syncFrameCounters(runtime);
  }

  private syncFrameCounters(runtime: TrainerWasmRuntime<string>): void {
    const w = runtime.core;
    super.pc = w.GetCpuPc();
    this.tacts = w.GetTacts();
    this.frames = w.GetFrames();
    this.clockMultiplier = w.GetClockMultiplier();
    this.tactsInCurrentFrame = w.GetTactsInCurrentFrame();
    this.frameTacts = w.GetFrameTacts();
    this.currentFrameTact = Math.floor(this.frameTacts / this.clockMultiplier);
    this.opStartAddress = w.GetOpStartAddress();
    this.sigINT = false;
    this.syncClockSpeed(runtime);
  }

  protected requireWasmV2Runtime(): TrainerWasmRuntime<string> {
    if (this.wasmV2Runtime == null) {
      throw new Error(`The ${this.machineId} WASM core is not loaded; call setup() first.`);
    }
    return this.wasmV2Runtime;
  }
}
