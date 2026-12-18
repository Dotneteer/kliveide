import { WasmHistorySource } from "../history/WasmHistorySource";
import { WasmProfileSource } from "../profile/WasmProfileSource";
import type { IExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import type { IAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import { captureWasmImage, restoreWasmImage, type MachineStateParts } from "../state/wasmStateImage";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { CpuState } from "@common/messaging/EmuApi";
import type { ScWasmV2LoaderOptions, ScWasmV2Runtime } from "./wasm/ScWasmV2Loader";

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
import { fillCoreBytes, writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { loadScWasmV2 } from "./wasm/ScWasmV2Loader";
import { ScWasmHost } from "./ScWasmHost";
import { SC_MONITOR_ROM, SC_ROM_SIZE } from "./ScRoms";
import { SC_FRONT_PANEL } from "./scFrontPanel";
import { ScKeyCode, SC_FIRST_SWITCH_KEY } from "./ScKeyCode";
import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import { createFixedAudioMixer, SC_AUDIO_CHANNELS } from "../audioChannelTables";
import { AUDIO_SAMPLE_RATE, SC_LATCH_VIEW, SC_SLOW_CLOCK } from "../machine-props";
import { copyIoLogRing, IO_LOG_RECORD_SIZE, type IoLog, type IoPortMap } from "@common/ioLog/ioLog";
import { SC_PORT_MAP } from "@common/southernCross/portMap";
import type { ScIoState } from "@common/messaging/EmuApi";

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
const DC_FILTER_CUTOFF_HZ = 1.4;
import { createFrontPanelRaster, type FrontPanelRaster } from "@common/frontPanel/frontPanelRaster";

/**
 * The picture the IDE's pixel consumers read (screenshots, thumbnails, recording, `klive run
 * --screenshot`): the front panel's display part, drawn from the indicator buffer
 * (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4.4). Made once, shared by every machine instance.
 */
let scRaster: FrontPanelRaster | undefined;
function scPanelRaster(): FrontPanelRaster {
  return (scRaster ??= createFrontPanelRaster(SC_FRONT_PANEL));
}

/**
 * A Southern Cross on the WASM core (`wasm/sc/`, `dev/plans/SOUTHERN_CROSS_PLAN.md`).
 *
 * The registers are read live from the core and every write is pushed into it; the debugger runs
 * instruction by instruction, or - when the stop policy can only stop at known addresses - the core
 * runs on to the next candidate, as on the HT-1080Z.
 *
 * The core carries the shared execution-history recorder and access profile, and its whole state is
 * its linear memory: state files and reverse debugging save and restore that image.
 */
export class ScWasmV2Machine extends ScWasmHost implements IExecutionHistorySource, IAccessProfileSource {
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

  public readonly implementation = "wasm" as const;
  public wasmV2Runtime?: ScWasmV2Runtime;

  private syncedTargetClockMultiplier = -1;

  /** The audio mixer's gain and tap for the speaker (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer = createFixedAudioMixer("sc", SC_AUDIO_CHANNELS, () => this.wasmV2Runtime);
  private readonly wasmV2AudioSamples: AudioSample[] = [];

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: ScWasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, config, messenger);
    this.reset();
  }

  // ==========================================================================================
  // CPU registers: read live from the core, every write pushed into it

  private get w() {
    return this.wasmV2Runtime?.exports;
  }

  override get af(): number {
    return this.w ? this.w.scGetCpuAf() : super.af;
  }
  override set af(value: number) {
    super.af = value;
    this.w?.scSetCpuAf(super.af);
  }
  override get bc(): number {
    return this.w ? this.w.scGetCpuBc() : super.bc;
  }
  override set bc(value: number) {
    super.bc = value;
    this.w?.scSetCpuBc(super.bc);
  }
  override get de(): number {
    return this.w ? this.w.scGetCpuDe() : super.de;
  }
  override set de(value: number) {
    super.de = value;
    this.w?.scSetCpuDe(super.de);
  }
  override get hl(): number {
    return this.w ? this.w.scGetCpuHl() : super.hl;
  }
  override set hl(value: number) {
    super.hl = value;
    this.w?.scSetCpuHl(super.hl);
  }
  override get af_(): number {
    return this.w ? this.w.scGetCpuAfAlt() : super.af_;
  }
  override set af_(value: number) {
    super.af_ = value;
    this.w?.scSetCpuAfAlt(super.af_);
  }
  override get bc_(): number {
    return this.w ? this.w.scGetCpuBcAlt() : super.bc_;
  }
  override set bc_(value: number) {
    super.bc_ = value;
    this.w?.scSetCpuBcAlt(super.bc_);
  }
  override get de_(): number {
    return this.w ? this.w.scGetCpuDeAlt() : super.de_;
  }
  override set de_(value: number) {
    super.de_ = value;
    this.w?.scSetCpuDeAlt(super.de_);
  }
  override get hl_(): number {
    return this.w ? this.w.scGetCpuHlAlt() : super.hl_;
  }
  override set hl_(value: number) {
    super.hl_ = value;
    this.w?.scSetCpuHlAlt(super.hl_);
  }
  override get ix(): number {
    return this.w ? this.w.scGetCpuIx() : super.ix;
  }
  override set ix(value: number) {
    super.ix = value;
    this.w?.scSetCpuIx(super.ix);
  }
  override get iy(): number {
    return this.w ? this.w.scGetCpuIy() : super.iy;
  }
  override set iy(value: number) {
    super.iy = value;
    this.w?.scSetCpuIy(super.iy);
  }
  override get ir(): number {
    return this.w ? this.w.scGetCpuIr() : super.ir;
  }
  override set ir(value: number) {
    super.ir = value;
    this.w?.scSetCpuIr(super.ir);
  }
  override get wz(): number {
    return this.w ? this.w.scGetCpuWz() : super.wz;
  }
  override set wz(value: number) {
    super.wz = value;
    this.w?.scSetCpuWz(super.wz);
  }
  override get pc(): number {
    return this.w ? this.w.scGetCpuPc() : super.pc;
  }
  override set pc(value: number) {
    super.pc = value;
    this.w?.scSetCpuPc(super.pc);
  }
  override get sp(): number {
    return this.w ? this.w.scGetCpuSp() : super.sp;
  }
  override set sp(value: number) {
    super.sp = value;
    this.w?.scSetCpuSp(super.sp);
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
    return this.w ? this.w.scGetCpuIff1() !== 0 : super.iff1;
  }
  override set iff1(value: boolean) {
    super.iff1 = value;
    this.w?.scSetCpuIff1(value ? 1 : 0);
  }
  override get iff2(): boolean {
    return this.w ? this.w.scGetCpuIff2() !== 0 : super.iff2;
  }
  override set iff2(value: boolean) {
    super.iff2 = value;
    this.w?.scSetCpuIff2(value ? 1 : 0);
  }
  override get interruptMode(): number {
    return this.w ? this.w.scGetCpuInterruptMode() : super.interruptMode;
  }
  override set interruptMode(value: number) {
    super.interruptMode = value;
    this.w?.scSetCpuInterruptMode(value);
  }

  override setTacts(value: number): void {
    super.setTacts(value);
    this.w?.scSetTacts(value >>> 0);
  }

  // ==========================================================================================
  // Lifecycle

  /** Loads the core (once), uploads the monitor ROM and powers the machine on */
  async setup(): Promise<void> {
    if (this.wasmV2Runtime == null) {
      this.wasmV2Runtime = await loadScWasmV2(this.wasmV2LoaderOptions);
    }
    const runtime = this.wasmV2Runtime;
    const rom = await this.loadRomFromResource(SC_MONITOR_ROM.name);
    fillCoreBytes(runtime, runtime.rom, 0xff);
    writeCoreBytes(runtime, runtime.rom, rom.subarray(0, SC_ROM_SIZE));
    runtime.exports.scSetSlowClock(this.getMachineProperty(SC_SLOW_CLOCK) ? 1 : 0);
    runtime.exports.scHardReset();
    this.syncClockSpeed(runtime);
    this.syncAudioSampleRate(runtime);
    this.syncCpuFromWasmV2(runtime);
  }

  /**
   * The clock the core runs at (SW1, D5): the frame stays 20 ms, so a switch changes the T-states in it.
   * The core switches at a frame boundary; this follows it.
   */
  private syncClockSpeed(runtime: ScWasmV2Runtime): void {
    const frequency = runtime.exports.scGetBaseClockFrequency();
    if (frequency === this.baseClockFrequency && this.tactsInFrame === runtime.exports.scGetTactsInFrame()) return;
    this.baseClockFrequency = frequency;
    this.setTactsInFrame(runtime.exports.scGetTactsInFrame());
  }

  /** The host's audio rate (`AUDIO_SAMPLE_RATE`) and the DC filter's coefficient for it */
  private syncAudioSampleRate(runtime: ScWasmV2Runtime): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate === "number" && rate > 0) {
      runtime.exports.scSetAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
    }
  }

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    switch (key) {
      case AUDIO_SAMPLE_RATE:
        this.syncAudioSampleRate(runtime);
        break;
      case SC_SLOW_CLOCK:
        runtime.exports.scSetSlowClock(value ? 1 : 0);
        break;
    }
  }

  /** The current frame's samples (the speaker, mono in both channels), read from the core */
  getAudioSamples(): AudioSample[] {
    const runtime = this.requireWasmV2Runtime();
    const values = runtime.audioSamples;
    const count = runtime.exports.scGetAudioSampleCount();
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

  /** Power on (D8): the RAM cleared, both latches cleared and every register reset */
  override hardReset(): void {
    super.hardReset();
    this.reset();
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      runtime.exports.scHardReset();
      this.syncClockSpeed(runtime);
      this.syncCpuFromWasmV2(runtime);
    }
  }

  /** The RESET key (D8): /RESET, which keeps the RAM and the segment latch and clears the scan latch */
  override reset(): void {
    super.reset();
    const runtime = this.wasmV2Runtime;
    if (runtime != null) {
      this.syncTargetClockMultiplier(runtime);
      runtime.exports.scReset();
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
    runtime.exports.scExecuteFrame();
    this.syncFrameCounters(runtime);
    this.frameCompleted = runtime.exports.scGetFrameCompleted() !== 0;
    this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
    return FrameTerminationMode.Normal;
  }

  /** The debug path, as the HT-1080Z's: one instruction at a time, or on to the next candidate stop */
  private debugLoopHost?: { runtime: ScWasmV2Runtime; host: WasmDebugLoopHost };

  private executeDebugLoop(runtime: ScWasmV2Runtime): FrameTerminationMode {
    if (this.debugLoopHost?.runtime !== runtime) {
      this.debugLoopHost = { runtime, host: this.createDebugLoopHost(runtime) };
    }
    return runWasmDebugLoop(this.debugLoopHost.host);
  }

  private createDebugLoopHost(runtime: ScWasmV2Runtime): WasmDebugLoopHost {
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
        if (this.frameCompleted) {
          this.frameCompleted = false;
        }
        this.syncCpuFromWasmV2(runtime);
        this.emulateKeystroke();
        this.syncTargetClockMultiplier(runtime);
        return undefined;
      },
      // --- The instruction export returns whether the frame completed
      executeInstruction: () => wasm.scExecuteInstruction() !== 0,
      // --- The core's own loop runs to the next place the stop policy may stop at (z80-debug-loop.c)
      executeUntilStop: (extraStop, mask, accessMask) => wasm.scExecuteUntilStop(extraStop, mask, accessMask),
      lastOpStart: () => wasm.scGetDebugOpStart(),
      pushBreakpointFlags: (flags) => runtime.breakpointFlags.set(flags),
      conditionPlan: () => runtime.condPlan,
      coreFrameCompleted: () => wasm.scGetFrameCompleted() !== 0,
      // --- Past this class's `pc` setter, which would push the value just read from the core back into it
      mirrorPc: () => {
        const pc = wasm.scGetCpuPc();
        this.setPcMirror(pc);
        return pc;
      },
      historyStopReached: () => wasm.z80HistoryCheckStop() !== 0,
      importBusAccess: () => this.importBusAccess(runtime),
      hasAccessBreakpoint: () => this.hasAccessBreakpoint(),
      shouldStopAtBreakpoint: (instructionsExecuted) => this.shouldStopAtBreakpoint(instructionsExecuted),
      onFrameEnd: () => {},
      finish: (termination) => this.finishDebugLoop(termination)
    };
  }

  private finishDebugLoop(termination: FrameTerminationMode): FrameTerminationMode {
    const runtime = this.requireWasmV2Runtime();
    this.syncCpuFromWasmV2(runtime);
    this.importBusAccess(runtime);
    this.executionContext.lastTerminationReason = termination;
    return termination;
  }

  override getInterruptDepth(): number {
    return this.w ? this.w.scGetInterruptDepth() : super.getInterruptDepth();
  }

  override markStepOutAddress(): void {
    this.stepOutAddress = stepOutAddressFromCore(this.requireWasmV2Runtime().exports.scGetStepOutAddress());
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
  private importBusAccess(runtime: ScWasmV2Runtime): void {
    const wasm = runtime.exports;
    this.lastIoReadPort = undefined;
    this.lastIoWritePort = undefined;
    importAccessLog(this, runtime.accessLog, wasm.scGetAccessLogCount());
    const portAddress = wasm.scGetLastPortAddress();
    const portValue = wasm.scGetLastPortValue();
    if (wasm.scGetLastPortIsWrite() !== 0) {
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
    return this.requireWasmV2Runtime().exports.scReadMemory(address & 0xffff);
  }

  override doWriteMemory(address: number, value: number): void {
    this.requireWasmV2Runtime().exports.scWriteMemory(address & 0xffff, value & 0xff);
  }

  /** The monitor ROM as one partition, `-1` ($0000-$1FFF): its own file and ROM annotations */
  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    const wasm = this.requireWasmV2Runtime().exports;
    const image = new Uint8Array(SC_ROM_SIZE);
    for (let i = 0; i < SC_ROM_SIZE; i++) image[i] = wasm.scReadMemory(i);
    return new Map([[-1, image]]);
  }

  /** The 64K the CPU sees, through the memory map (the empty space reads as open bus) */
  get64KFlatMemory(): Uint8Array {
    const wasm = this.requireWasmV2Runtime().exports;
    const flat = new Uint8Array(0x1_0000);
    for (let address = 0; address < 0x1_0000; address++) flat[address] = wasm.scReadMemory(address);
    return flat;
  }

  override doReadPort(address: number): number {
    return this.requireWasmV2Runtime().exports.scReadPort(address & 0xffff);
  }

  override doWritePort(address: number, value: number): void {
    this.requireWasmV2Runtime().exports.scWritePort(address & 0xffff, value & 0xff);
  }

  /** The segment latch (84h): bit 0..7 = a, b, c, d, e, f, g, dp */
  get segmentLatch(): number {
    return this.requireWasmV2Runtime().exports.scGetSegmentLatch();
  }

  /** The scan latch (85h): bits 0-5 the digits (bit 0 the rightmost), bit 6 TX, bit 7 the speaker */
  get scanLatch(): number {
    return this.requireWasmV2Runtime().exports.scGetScanLatch();
  }

  // ==========================================================================================
  // Keypad and display

  /**
   * The front panel's lights, one brightness byte (0-255) per light (`sc-display.c` numbers them):
   * `persisted`, what the eye sees, updated at every frame end; or `latch`, what the latches light at
   * this instant, at full brightness (for a paused machine, plan §3.2). With no kind, the one the
   * latch-view setting picks (`SC_LATCH_VIEW`).
   */
  getIndicatorBuffer(kind?: "persisted" | "latch"): Uint8Array {
    const runtime = this.requireWasmV2Runtime();
    kind ??= this.getMachineProperty(SC_LATCH_VIEW) ? "latch" : "persisted";
    if (kind === "latch") {
      runtime.exports.scRefreshIndicatorLatchView();
      return runtime.indicatorLatch;
    }
    return runtime.indicatorBuffer;
  }

  // ==========================================================================================
  // The I/O log and the port map (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6, D12)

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

  /** The ports as the I/O panel shows them; reading 86h here strobes nothing */
  getScIoState(): ScIoState {
    const ex = this.requireWasmV2Runtime().exports;
    return {
      segments: ex.scGetSegmentLatch(),
      scan: ex.scGetScanLatch(),
      keys: ex.scReadPort(0x86),
      segmentsWriteFrame: ex.scGetLastSegmentWriteFrame() >>> 0,
      segmentsWriteTact: ex.scGetLastSegmentWriteTact() >>> 0,
      scanWriteFrame: ex.scGetLastScanWriteFrame() >>> 0,
      scanWriteTact: ex.scGetLastScanWriteTact() >>> 0,
      slowClock: ex.scGetSlowClock() !== 0,
      clockHz: ex.scGetBaseClockFrequency()
    };
  }

  /** The board's ports: mask C7h, 80h-87h */
  getIoPortMap(): IoPortMap {
    return SC_PORT_MAP;
  }

  /**
   * A keypad key goes down or up (plan §3.3): the 20 encoder keys go to the 74C923 model in the core,
   * which raises DA after its debounce; RESET (D8) pulses /RESET when it goes down.
   */
  setKeyStatus(key: number, isDown: boolean): void {
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    if (key === ScKeyCode.Reset) {
      if (!isDown) return;
      runtime.exports.scResetLine();
      this.syncCpuFromWasmV2(runtime);
      return;
    }
    if (key < SC_FIRST_SWITCH_KEY) runtime.exports.scSetKeyStatus(key, isDown ? 1 : 0);
  }

  /** The 74C923's debounce, in T-states: an assumption until Q4 is measured */
  get keyDebounceTacts(): number {
    return this.requireWasmV2Runtime().exports.scGetKeyDebounceTacts();
  }

  get screenWidthInPixels(): number {
    return scPanelRaster().width;
  }

  get screenHeightInPixels(): number {
    return scPanelRaster().height;
  }

  /** The display as the eye sees it; all dark before the core is loaded */
  getPixelBuffer(): Uint32Array {
    const raster = scPanelRaster();
    return raster.draw(this.wasmV2Runtime ? this.getIndicatorBuffer() : []);
  }

  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    return this.getPixelBuffer();
  }

  // ==========================================================================================
  // State files and reverse debugging

  /** Captures the machine's whole state: the core's memory image. The machine must be paused. */
  saveMachineState(): MachineStateParts {
    const runtime = this.requireWasmV2Runtime();
    return {
      ...captureWasmImage("sc", runtime.module, runtime.exports.memory.buffer),
      host: this.captureHostState()
    };
  }

  /**
   * Puts the machine back into a saved state; the wrapper's mirrors of core state are re-read from it.
   * @throws MachineStateMismatchError when the state was saved by another core or layout
   */
  loadMachineState(parts: MachineStateParts): void {
    const runtime = this.requireWasmV2Runtime();
    restoreWasmImage(parts, "sc", runtime.module, runtime.exports.memory.buffer);
    this.syncedTargetClockMultiplier = -1;
    this.restoreHostState(parts.host);
  }

  /** The core, as the export contract names it */
  get reverseCoreId(): string {
    return "sc";
  }

  get reverseRuntime(): ScWasmV2Runtime | undefined {
    return this.wasmV2Runtime;
  }

  readonly reverseFrameExport = "scExecuteFrame";

  isAtFrameBoundary(): boolean {
    return this.wasmV2Runtime?.exports.scGetFrameCompleted() !== 0;
  }

  /** The wrapper keeps no state of its own a keyframe needs: the core holds it all */
  captureHostState(): Record<string, unknown> {
    return {};
  }

  /** After the core changed under the wrapper: the mirrors re-read from the core, queued keystrokes dropped */
  restoreHostState(_state: unknown): void {
    const runtime = this.requireWasmV2Runtime();
    this.emulatedKeyStrokes.length = 0;
    this.frameCompleted = runtime.exports.scGetFrameCompleted() !== 0;
    this.syncCpuFromWasmV2(runtime);
  }

  getConditionStore(): ConditionStore | undefined {
    return this.wasmV2Runtime ? conditionStoreOf(this.wasmV2Runtime) : undefined;
  }

  // ==========================================================================================
  // Helpers

  /** Forgets what was last pushed into the core, so the next frame pushes the live state */
  invalidateHostSync(): void {
    this.syncedTargetClockMultiplier = -1;
  }

  private syncTargetClockMultiplier(runtime: ScWasmV2Runtime): void {
    if (this.targetClockMultiplier !== this.syncedTargetClockMultiplier) {
      runtime.exports.scSetTargetClockMultiplier(this.targetClockMultiplier);
      this.syncedTargetClockMultiplier = this.targetClockMultiplier;
    }
  }

  private syncCpuFromWasmV2(runtime: ScWasmV2Runtime): void {
    const w = runtime.exports;
    super.af = w.scGetCpuAf();
    super.bc = w.scGetCpuBc();
    super.de = w.scGetCpuDe();
    super.hl = w.scGetCpuHl();
    super.af_ = w.scGetCpuAfAlt();
    super.bc_ = w.scGetCpuBcAlt();
    super.de_ = w.scGetCpuDeAlt();
    super.hl_ = w.scGetCpuHlAlt();
    super.ix = w.scGetCpuIx();
    super.iy = w.scGetCpuIy();
    super.ir = w.scGetCpuIr();
    super.wz = w.scGetCpuWz();
    super.pc = w.scGetCpuPc();
    super.sp = w.scGetCpuSp();
    super.iff1 = w.scGetCpuIff1() !== 0;
    super.iff2 = w.scGetCpuIff2() !== 0;
    super.interruptMode = w.scGetCpuInterruptMode();
    this.halted = w.scGetCpuHalted() !== 0;
    this.opCode = w.scGetCpuOpCode();
    this.syncFrameCounters(runtime);
  }

  private syncFrameCounters(runtime: ScWasmV2Runtime): void {
    const w = runtime.exports;
    super.pc = w.scGetCpuPc();
    this.tacts = w.scGetTacts();
    this.frames = w.scGetFrames();
    this.clockMultiplier = w.scGetClockMultiplier();
    this.tactsInCurrentFrame = w.scGetTactsInCurrentFrame();
    this.frameTacts = w.scGetFrameTacts();
    this.currentFrameTact = Math.floor(this.frameTacts / this.clockMultiplier);
    this.opStartAddress = w.scGetOpStartAddress();
    this.sigINT = false;
    this.syncClockSpeed(runtime);
  }

  private requireWasmV2Runtime(): ScWasmV2Runtime {
    if (this.wasmV2Runtime == null) {
      throw new Error("The Southern Cross WASM core is not loaded; call setup() first.");
    }
    return this.wasmV2Runtime;
  }
}
