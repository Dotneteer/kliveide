import { appendFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import type { NextMachine, NextRtcOptions } from "../core/machines";
import { toBcd } from "@emu/machines/zxNext/nextRtc";
import type { NextProfileId } from "@emu/machines/zxNext/nextProfiles";
import { buildNextCodeInjectionFlow } from "@emu/machines/zxNext/nextMachineInfo";
import { isZxNextIdeMachine } from "@emu/machines/zxNext/IZxNextIdeMachine";
import {
  decodeInterruptEvent,
  decodeInterruptEvents,
  type NextInterruptState,
  type NextIntEvent
} from "@common/zxnext/interrupts/interruptState";
import type { NextDmaState } from "@common/zxnext/dma/dmaState";
import { decodeDmaLog, type DmaLogRecord } from "@common/zxnext/dma/dmaLog";
import { decodeDmaBus, type DmaBusHold } from "@common/zxnext/dma/dmaBus";
import { decodeDmaTransfers, type DmaTransfer } from "@common/zxnext/dma/dmaTransfers";
import type { BeamPosition } from "@common/utils/beamGeometry";
import type {
  CopperState,
  NextSpriteState,
  NextTilemapState,
  NextLayer2State,
  NextLayerState,
  NextMemoryMapping,
  NextRegDescriptors,
  NextRegState,
  PaletteDeviceInfo,
  PaletteWriteEvent,
  UlaState
} from "@common/messaging/EmuApi";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import {
  NEXT_LAYER_BITS,
  NO_LAYER_DEBUG,
  type NextLayerDebug,
  type NextLayerId,
  type NextPixelProbe,
  type RecomposeStatus
} from "@common/zxnext/layers/layerMix";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { decodeHistoryPage, type HistoryRecord } from "@common/history/historyRecord";
import type { ExecutionHistoryInfo } from "@common/history/historyTypes";
import type { ProfileCounts, ProfileEdge, ProfileInfo, ProfileTouchedByte } from "@common/profile/profileTypes";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { FAST_LOAD, NEXT_AUDIO_OUTPUT, NEXT_RTC_CLOCK, NEXT_RTC_KEEP, SAVED_TO_TAPE, TAPE_MODE } from "@emu/machines/machine-props";
import type { NextRtcClockMode } from "@emu/machines/zxNext/nextRtcHost";
import { MEDIA_TAPE } from "@common/structs/project-const";
import type { TapeDataBlock } from "@common/structs/TapeDataBlock";
import {
  beginSourceStep,
  type MachineView,
  type SourceDebugIndex,
  type SourceStep,
  type SourceStepKind
} from "@emu/machines/SourceStepDecision";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { loadNexFileContents, type NexFileContents } from "@renderer/appIde/DocumentPanels/Next/nexFileLoader";

import { framePng } from "../core/capture";
import { compileNexFile } from "../core/compile-nex";
import { captureFrame, pixelHex, rowRuns, type Frame, type RowRun } from "../core/frame";
import { loadNexDirect, readNextReg, writeNextReg } from "@common/headless/nexLoad";
import { createCore, readNextRegDirect } from "../core/machines";
import { evaluateProbe, type Probe } from "../cases/probes";
import { FrameRunner } from "../browser/frame-runner";
import { InMemorySdMessenger, MemorySdCard, type SdCardBacking } from "./sd-card";
import { uartPeerOf, type UartFrame, type UartIndex } from "./uart-peer";
import { piI2sSourceOf, type PiI2sSamples } from "./pi-i2s";
import type { PiI2sSource } from "@emu/machines/zxNext/piI2s/PiI2sSource";
import type { PiI2sStatus } from "@common/zxnext/piI2s";
import { keyCode, type NextKey } from "./keys";
import { joyBits, setJoystickState, type JoyButton, type JoySide } from "./joystick";
import { mouseButtonBits, sendMousePacket, type MouseEvent } from "./mouse";
import { createSp48Session } from "../../sp48";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import { readWasmLayout } from "@emu/machines/state/wasmLayout";

/*
 * The scripting layer of the ZX Spectrum Next test harness: one real machine (the WASM core), driven
 * only through what the hardware exposes - Z80 code, ports, NextRegs, memory - and observed the same
 * way, plus the picture and the audio the app would show and play.
 *
 * Rules every method follows (keep them when adding one; see README.md "Adding a method"):
 * - It never reaches into a device object to set state the hardware could not set. Reading device
 *   state for an assertion is allowed only when the method says so (`nextRegValue`).
 * - A wait never hangs: every run has a frame limit and fails with the PC and what it waited for.
 */

/** The NextReg a test program writes `$A5` to when its setup is done (`SignalReady()`). */
export const READY_REG = 0x7f;
export const READY_VALUE = 0xa5;

/** 8K MMU pages the NEX format (and `loadCode`) promises: ROM, bank 5, bank 2, bank 0. */
const DEFAULT_MMU = [0xff, 0xff, 10, 11, 4, 5, 0, 1];
const NEXT_MODEL = 4;

export type SessionOptions = {
  /** Enables `audio()`. The core reads the rate at setup, so it cannot be switched on later. */
  audioSampleRate?: number;
  /**
   * The Next model to run (`nextProfiles.ts`): its WASM artifact, ROM set and identity. The implicit
   * one (`ks2-30201`) by default; `forEachProfile` runs a test on several.
   */
  profile?: NextProfileId;
  /**
   * The real-time clock's host side, set before the clock is seeded: what it follows, keeping it, the
   * store and a fake host clock. Unset: emulated time, not kept (deterministic). Change it live with
   * `setRtcOptions`.
   */
  rtc?: NextRtcOptions;
};

/** A NextReg write the core caught for an armed watch, as `takeNextRegHit` reports it. */
export type NextRegHit = {
  reg: number;
  /** What the register held immediately before the write. */
  oldValue: number;
  newValue: number;
  /** Which writer performed it. Copper writes are only ever caught when the watch asked for them. */
  origin: "cpu" | "copper";
};

/** A sprite attribute write the core caught for an armed sprite watch, as `takeSpriteHit` reports it. */
export type SpriteHit = {
  /** The sprite whose attribute byte was written, 0..127 */
  sprite: number;
  /** Which attribute byte, 0..4 */
  attribute: number;
  /** What the byte held immediately before the write */
  oldValue: number;
  newValue: number;
  /** Port $57 by the CPU, the DMA, a NextReg mirror by the CPU, or a NextReg mirror by the Copper */
  origin: "port" | "dma" | "nextreg" | "copper";
};

/** A Copper instruction the core caught for an armed Copper watch, as `takeCopperHit` reports it. */
export type CopperHit = {
  /** The list index of the instruction that completed */
  index: number;
  /** WAIT (satisfied), MOVE or NOP (issued) */
  kind: "wait" | "move" | "nop";
  /** `cvc` at the hit */
  line: number;
  /** `hc_ula` at the hit */
  hc: number;
};

export type Registers = {
  a: number; f: number; bc: number; de: number; hl: number;
  af_: number; bc_: number; de_: number; hl_: number;
  ix: number; iy: number; sp: number; pc: number; i: number; r: number;
  iff1: boolean; iff2: boolean; im: number;
};

export type WritableRegisters = Partial<Omit<Registers, "im">>;

export type AudioSample = { left: number; right: number };

/** A DS1307 time: `year` is 0-99 (or a full year), `day` the day of week 1-7, hours 0-23. */
export type RtcTime = { year: number; month: number; date: number; day: number; hours: number; minutes: number; seconds: number };

export type Program = {
  /** Value of a label or `.equ` symbol. Throws for an unknown name. */
  symbol(name: string): number;
  entry: number;
  /** Code segments as [start address, bytes]. */
  segments: Array<[number, Uint8Array]>;
};

type RunLimit = { maxFrames?: number };

/** An assembler output `loadOutput` takes (`Z80Assembler.compileProgram`'s). */
type CompiledOutput = Awaited<ReturnType<Z80Assembler["compileProgram"]>>;

/** What the IDE's Next panels would show; see `ideState`. */
export type IdeState = {
  descriptors: NextRegDescriptors["descriptors"];
  nextRegs: NextRegState;
  memoryMapping: NextMemoryMapping;
  palette: PaletteDeviceInfo;
  ula: UlaState;
};

/** The function-key hotkeys `pressHotkey` can press. */
export type Hotkey = "F2" | "F3" | "F5" | "F6" | "F7" | "F8" | "F9" | "F10";
const HOTKEY_COMMANDS: Record<Hotkey, string> = {
  F2: "toggleScandoubler",
  F3: "toggle5060Hz",
  F7: "adjustScanlineWeight",
  F5: "enableExpansionBus",
  F6: "disableExpansionBus",
  F8: "cycleCpuSpeed",
  F9: "multifaceNmi",
  F10: "divmmcNmi"
};

export class NextTestSession {
  /** Completed frames since the session was created (or since `hardReset`). */
  frames = 0;
  private lastFrame?: Frame;
  private program?: Program;
  private recording?: AudioSample[];
  private sd?: InMemorySdMessenger;
  private mouseButtons = 0;
  private checkpoint?: { key: string; frames: number; lastFrame?: Frame };

  private constructor(
    /** Escape hatch. Prefer adding a session method over using it in a test; see README.md. */
    readonly machine: NextMachine,
    private readonly options: SessionOptions
  ) {}

  static async create(options: SessionOptions = {}): Promise<NextTestSession> {
    return new NextTestSession(
      await createCore({ audioSampleRate: options.audioSampleRate, hardReset: true, profile: options.profile, rtc: options.rtc }),
      options
    );
  }

  /** Power-on reset of the whole machine. */
  hardReset(): this {
    this.machine.hardReset();
    this.frames = 0;
    this.lastFrame = undefined;
    return this;
  }

  /** Soft reset (the reset button / NextReg `$02` bit 0): what hardware keeps across it, stays. */
  reset(): this {
    this.machine.reset();
    this.lastFrame = undefined;
    return this;
  }

  /**
   * Presses a Next function-key hotkey, as the PS/2 keyboard (and the app's machine menu) does:
   * F5 enables and F6 disables the expansion bus, F8 steps the programmed CPU speed. zxnext.vhd
   * ~6290-6293 gates all three with NextReg `$06` bit 7, so they do nothing while it is clear.
   *
   * F9 and F10 are the M1 (Multiface) and DRIVE (DivMMC) NMI buttons (~6294-6295, `hotkey_m1`,
   * `hotkey_drive`): one-cycle pulses into the NMI arbiter, gated there by NextReg `$06` bits 3 / 4
   * (~2046-2047). F10 also needs the DivMMC port enabled (`port_divmmc_io_en`, `$83` bit 0).
   *
   * F2, F3 and F7 are the app's display hotkeys (machine menu): F2 toggles the scandoubler (`$05`
   * bit 0), F3 toggles 50/60 Hz (`$05` bit 2, only while `$06` bit 5 enables the hotkey), F7 steps
   * the scanline weight (`$09` bits 1-0). The value the app shows for them is `lastHotkeyResult`.
   */
  async pressHotkey(key: Hotkey): Promise<this> {
    this.lastHotkeyResult = await this.machine.executeCustomCommand(HOTKEY_COMMANDS[key]);
    return this;
  }

  /** What the last `pressHotkey` returned to the app (the new setting, or `undefined` when gated). */
  lastHotkeyResult: unknown;

  // ==========================================================================================
  // Execution history (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md`): the core's recorder, as the IDE
  // reads it through `IExecutionHistorySource`

  /**
   * The partition the machine names for an address now (`getPartition`): what source mapping,
   * partitioned breakpoints and `page()` see. In slots 0-1 the Multiface (undefined) and the DivMMC
   * (`DM` -7, `M0`..`MF` -8..-23) overlay the MMU page.
   */
  partition(address: number): number | undefined {
    return this.machine.getPartition(address & 0xffff);
  }

  /** Turns the execution-history recorder on or off, as a debug session does (D8). */
  recordHistory(on = true): this {
    this.machine.setHistoryEnabled(on);
    return this;
  }

  /** Empties the history ring, as the controller does on a start from Stopped or a restore. */
  clearHistory(): this {
    this.machine.clearHistory();
    return this;
  }

  /** What the ring holds: capacity, count, newest and oldest sequence, generation, enabled. */
  historyInfo(): ExecutionHistoryInfo {
    return this.machine.getHistoryInfo()!;
  }

  /**
   * The newest `count` history records (all held when omitted), oldest first, decoded, with full
   * sequence numbers. Each holds the state *before* its instruction or event.
   */
  history(count?: number): HistoryRecord[] {
    const info = this.historyInfo();
    const n = Math.min(count ?? info.count, info.count);
    if (n === 0) return [];
    return decodeHistoryPage(this.machine.readHistory(info.newestSequence - n + 1, n)!);
  }

  /** History records from `fromSequence` on: the reader's page, decoded, with its `gone` flag. */
  historyFrom(fromSequence: number, count: number): { records: HistoryRecord[]; gone: boolean } {
    const page = this.machine.readHistory(fromSequence, count)!;
    return { records: decodeHistoryPage(page), gone: page.gone };
  }

  // ==========================================================================================
  // Access profile (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md`): code coverage, the heat map and the
  // profiler's time, as the IDE reads them through `IAccessProfileSource`. Offsets are physical
  // offsets into the Next's memory (`src/common/profile/layouts/zxnext.ts` names them).

  /**
   * Turns the access profile on or off; `counters` keeps counts and time as well as the flags (D2),
   * `calls` runs the call tracker too (`dev/plans/PROFILER_PLAN.md` D1), which an off leaves as it is.
   */
  profile(on = true, { counters = true, calls }: { counters?: boolean; calls?: boolean } = {}): this {
    this.machine.setProfiling(on, counters);
    if (calls !== undefined) this.machine.setProfileCalls(calls);
    return this;
  }

  /** Clears every flag, count and time bucket, as `coverage reset` does. */
  resetProfile(): this {
    this.machine.resetProfile();
    return this;
  }

  /** The profile's header: enabled, sizes, the pool, the time buckets (28 MHz ticks), the generation. */
  profileInfo(): ProfileInfo {
    return this.machine.getProfileInfo()!;
  }

  /** The flag bytes (`PF_*`) of `length` physical bytes from profile offset `offset`. */
  profileFlags(offset: number, length = 1): number[] {
    return Array.from(this.machine.readProfileFlags(offset, length)!);
  }

  /** The counters of `length` physical bytes from `offset`; `counted` is 0 where the page has none. */
  profileCounts(offset: number, length = 1): ProfileCounts {
    return this.machine.readProfileCounts(offset, length)!;
  }

  /** Every touched byte (with one of `mask`'s flags), with its counters where kept. */
  profileTouched(mask?: number): ProfileTouchedByte[] {
    return this.machine.readProfileTouched(mask)!;
  }

  /** The call graph's edges (`dev/plans/PROFILER_PLAN.md` D12), keyed by physical offset, open frames folded in. */
  profileEdges(): ProfileEdge[] {
    return this.machine.readProfileEdges()!;
  }

  // ==========================================================================================
  // Checkpoints

  /**
   * Captures the whole machine under `key`, mid-frame or not, so `restoreCheckpoint` can put it back.
   * `ZxNextWasmV2Machine.captureCheckpoint` copies the core's linear memory, which holds every device.
   * The core keeps one checkpoint: a new capture replaces the last. The session's frame count and last displayed
   * frame are kept with it.
   */
  captureCheckpoint(key: string): this {
    this.machine.captureCheckpoint(key);
    this.checkpoint = { key, frames: this.frames, lastFrame: this.lastFrame };
    return this;
  }

  /**
   * What the IDE's machine controller does when a run starts (a start, a continue, every step):
   * the machine's `onRunStart`. The Next clears its palette's "written since the last stop" marks
   * there; the run methods here do not call it.
   */
  beginRun(): this {
    this.machine.onRunStart?.();
    return this;
  }

  /** Puts the machine back to the checkpoint captured under `key` (see captureCheckpoint). */
  restoreCheckpoint(key: string): this {
    if (this.checkpoint?.key !== key || !this.machine.tryRestoreCheckpoint(key)) throw new Error(`No checkpoint "${key}" to restore.`);
    this.frames = this.checkpoint.frames;
    this.lastFrame = this.checkpoint.lastFrame;
    return this;
  }

  // ==========================================================================================
  // SD card

  /**
   * Puts an SD card in slot 0: a flat image (a whole number of 512-byte sectors) or any `SdCardBacking`. The machines read and write
   * sectors through frame commands answered by the main process in the app; here the async run methods
   * (`runFramesAsync`, `runUntilReadyAsync`) answer them from this image with the machine's own
   * `processFrameCommand`. Writes land in `sdImage`. The sync run methods still fail on a frame command.
   */
  attachSdCard(card: Uint8Array | SdCardBacking): this {
    this.sd = new InMemorySdMessenger(card instanceof Uint8Array ? new MemorySdCard(card) : card);
    return this;
  }

  /**
   * A second SD card (card 1) beside the one `attachSdCard` gave (which must come first), for a model
   * with two readers (the KS3); then the machine's card sizes are loaded again, as the app does at
   * setup, so card 1 is present before the guest looks at it. On a one-reader model card 1 stays empty.
   */
  async attachSdCard2(card: Uint8Array | SdCardBacking): Promise<this> {
    if (!this.sd) throw new Error("Attach card 0 first (attachSdCard)");
    this.sd.card2 = card instanceof Uint8Array ? new MemorySdCard(card) : card;
    await this.machine.ensureSdCardInfo(this.sd, true);
    return this;
  }

  /** The attached flat image, with the machine's writes in it. */
  get sdImage(): Uint8Array {
    if (!(this.sd?.card instanceof MemorySdCard)) throw new Error("No flat SD image attached (attachSdCard with a Uint8Array)");
    return this.sd.card.image;
  }

  /** Main-API calls the machine made to the attached card, by method (`readSdCardSector`, ...). */
  get sdCalls(): Record<string, number> {
    if (!this.sd) throw new Error("No SD card attached (attachSdCard)");
    return { ...this.sd.calls };
  }

  /** `runFrames`, answering the machine's SD frame commands from the attached image. */
  async runFramesAsync(count = 1): Promise<this> {
    for (let n = 0; n < count; n++) {
      const start = this.frames;
      while (this.frames === start) await this.executeAsync(n === count - 1);
    }
    return this;
  }

  /** `runUntilReady`, answering the machine's SD frame commands from the attached image. */
  async runUntilReadyAsync({ maxFrames = 50 }: RunLimit = {}): Promise<this> {
    const limit = this.frames + maxFrames;
    while (this.nextRegValue(READY_REG) !== READY_VALUE) {
      if (this.frames >= limit) {
        throw new Error(`Timed out after ${maxFrames} frames waiting for the ready marker ($A5 in NextReg $7F) (PC=${hex(this.machine.pc, 4)})`);
      }
      await this.executeAsync(true);
    }
    return this;
  }

  /**
   * Has NextZXOS load a `.nex` file with the real `.nexload`, with the keys the IDE's Run types, and stops
   * before the instruction at `entry`, the program's first one. The machine must be at the NextZXOS main
   * menu (`bootNextZxos`), with the file on its card. Go on with the async runs: the program may read the card.
   * @param path The file's path on the card
   * @param entry The program's entry address
   */
  async nexload(path: string, entry: number, { maxFrames = 1_500 }: RunLimit = {}): Promise<this> {
    if (!this.sd) throw new Error("No SD card attached; boot NextZXOS first (bootNextZxos)");
    const runner = new FrameRunner(this.machine, this.sd, () => {
      this.frames++;
      this.lastFrame = captureFrame(this.machine);
    });
    // --- The boot has passed the welcome pages, so there is no `autoexec.1st` key to press
    await runner.runInjectionFlow(buildNextCodeInjectionFlow(false, path), () => {});
    await runner.runToExecPoint(entry, maxFrames);
    return this;
  }

  private async executeAsync(capture: boolean): Promise<FrameTerminationMode> {
    const termination = this.execute(capture, true);
    if (this.machine.getFrameCommand()) {
      if (!this.sd) this.failOnFrameCommand();
      await this.machine.processFrameCommand(this.sd!);
      this.machine.setFrameCommand(null);
    }
    return termination;
  }

  // ==========================================================================================
  // UART peer: the device on the other end of UART 0 (ESP) / UART 1 (Pi)

  /**
   * The peer sends frames on the Next's RX line: bytes, or `{ value, error: "parity" | "framing" }` for a
   * frame with a wrong parity bit (only matters with parity on) or a low stop bit. They go back to back
   * after anything already queued, at the Next's own baud rate and framing, sampled at each frame's
   * start. The peer honours the Next's RTR: with flow control on it starts no frame while the Next is
   * not ready. Time runs with the machine: run frames (or `runTo`) for the bytes to arrive.
   */
  uartSend(uart: UartIndex, frames: ArrayLike<UartFrame>): this {
    uartPeerOf(this.machine).send(uart, frames);
    return this;
  }

  /**
   * The peer holds the Next's RX line low (after its queued frames) until released. Modelled as at least
   * one frame long; the receiver reports a framing error, then a break once 8 more bit times pass.
   */
  uartBreak(uart: UartIndex, on: boolean): this {
    uartPeerOf(this.machine).setBreak(uart, on);
    return this;
  }

  /** The peer's RTS into the Next's CTS: with `$163B` bit 5 set, the Next transmits only while clear. */
  uartSetCts(uart: UartIndex, clear: boolean): this {
    uartPeerOf(this.machine).setCts(uart, clear);
    return this;
  }

  /** A wire from the Next's TX to its own RX (the peer stops driving the RX line meanwhile). */
  uartLoopback(uart: UartIndex, on: boolean): this {
    uartPeerOf(this.machine).setLoopback(uart, on);
    return this;
  }

  /** The Next's RTR output as the peer sees it (`o_Rx_rtr_n` = 0). */
  uartReadyToReceive(uart: UartIndex): boolean {
    return uartPeerOf(this.machine).readyToReceive(uart);
  }

  /** The bytes the Next has transmitted on the UART since power-on, whole frames only (the last 4096). */
  uartOutput(uart: UartIndex): number[] {
    return uartPeerOf(this.machine).output(uart);
  }

  // ==========================================================================================
  // Pi I2S: the Raspberry Pi's audio stream on the Next's I2S input

  /**
   * The Pi starts streaming: a source (`TonePiI2sSource`, `PcmPiI2sSource`, ...) or a function of the
   * sample index. Sample 0 starts now and the machine delivers the samples frame by frame, as the IDE
   * does; NextReg $A2 decides what the Next makes of them. Each sample's left word lands half a sample
   * period after it starts, the right word at its end. A stream with a length stops clocking after its
   * last sample, and the receiver holds its last words.
   */
  piI2sConnect(stream: PiI2sSource | PiI2sSamples): this {
    this.machine.connectPiI2sSource(piI2sSourceOf(stream));
    return this;
  }

  /** The Pi stops clocking: the receiver holds its last words. */
  piI2sDisconnect(): this {
    this.machine.connectPiI2sSource(undefined);
    return this;
  }

  /** The stream's state: rate, the sample the receiver latches next, ended. Device state, for assertions. */
  piI2sStatus(): PiI2sStatus | undefined {
    return this.machine.getPiI2sStatus();
  }

  /**
   * The receiver's latched words as they stand now (10-bit offset binary, $200 at rest) and its EAR
   * bit, before NextReg $A2's selection and muting. Device state, for assertions.
   */
  piI2sReceiver(): { left: number; right: number; ear: boolean } {
    const ex = this.machine.wasmV2Runtime!.exports;
    return { left: ex.zxnextGetPiI2sLatchLeft(), right: ex.zxnextGetPiI2sLatchRight(), ear: ex.zxnextGetPiI2sFeEar() !== 0 };
  }

  // ==========================================================================================
  // Keyboard

  /**
   * Presses keys on the Next's membrane and keeps them down: the 40 matrix keys ("CAPS", "Z", ...,
   * "SYM", "ENTER", "SPACE", "0"-"9") and the 16 extra keys ("UP", "EDIT", ";", ...). The machines see
   * them at once; run frames for a program (or the ROM's interrupt scan) to notice.
   */
  keyDown(...keys: NextKey[]): this {
    for (const key of keys) this.machine.setKeyStatus(keyCode(key), true);
    return this;
  }

  /** Releases keys pressed by `keyDown`. */
  keyUp(...keys: NextKey[]): this {
    for (const key of keys) this.machine.setKeyStatus(keyCode(key), false);
    return this;
  }

  // ==========================================================================================
  // Joysticks

  /**
   * Holds exactly these buttons on a joystick connector (none: everything released): "UP", "DOWN",
   * "LEFT", "RIGHT", "B" (fire 1), "C" (fire 2) and the MD pad's "A", "START", "X", "Y", "Z", "MODE".
   * What the machine makes of them depends on NextReg $05 (Kempston ports, keys, MD pad) and $0B.
   */
  joystick(side: JoySide, ...buttons: JoyButton[]): this {
    setJoystickState(this.machine, side, joyBits(buttons));
    return this;
  }

  // ==========================================================================================
  // Mouse

  /**
   * The PS/2 mouse sends one packet: `dx` / `dy` (-255..255, right / up), `wheel` (-8..7) and the
   * `buttons` held - left out, the buttons of the previous packet stay held, as a mouse reports them.
   * NextReg $0A's DPI and button reverse act on the packet as it arrives.
   */
  mouse({ dx = 0, dy = 0, wheel = 0, buttons }: MouseEvent = {}): this {
    if (buttons) this.mouseButtons = mouseButtonBits(buttons);
    sendMousePacket(this.machine, this.mouseButtons, dx, dy, wheel);
    return this;
  }

  // ==========================================================================================
  // Real-time clock

  /**
   * Sets the DS1307 on the I2C bus to a time (24-hour mode, oscillator running), as a clock set before
   * the test and kept by its battery; the current second starts now. It then runs with the machine:
   * 28M clocks of 28 MHz are one second. Nothing else of the chip changes (RAM, control register).
   */
  setRtcTime(t: RtcTime): this {
    const regs = [t.seconds, t.minutes, t.hours, -1, t.date, t.month, t.year % 100].map((v, i) => (i === 3 ? t.day & 0x07 : toBcd(v)));
    const [sec, min, hour, day, date, month, year] = regs;
    this.machine.wasmV2Runtime!.exports.zxnextRtcSetTime(sec, min, hour, day, date, month, year);
    return this;
  }

  /**
   * A DS1307 register ($00-$3F) as a read starting now would see it, without a bus transaction and
   * without changing the chip: the time registers are brought up to the machine's clock on a copy.
   */
  rtcRegister(index: number): number {
    return this.machine.wasmV2Runtime!.exports.zxnextRtcPeekRegister(index & 0x3f);
  }

  /**
   * Changes the clock's options live, as the Settings dialog does through the emulator panel: what it
   * follows (the time it shows does not change) and keeping it (turned on, it saves at once).
   */
  setRtcOptions({ clock, keep }: { clock?: NextRtcClockMode; keep?: boolean }): this {
    if (clock) this.machine.setMachineProperty(NEXT_RTC_CLOCK, clock);
    if (keep !== undefined) this.machine.setMachineProperty(NEXT_RTC_KEEP, keep);
    return this;
  }

  /**
   * The Settings dialog's Kept clock buttons, as the main process sends them: "setToHost" (the host's
   * time now) or "forget" (RAM cleared, time from the host; the store's entry is main's to delete).
   */
  async rtcCommand(command: "setToHost" | "forget"): Promise<this> {
    await this.machine.executeCustomCommand(command === "setToHost" ? "rtcSetToHost" : "rtcForget");
    return this;
  }

  /** How many registers the bus has written to the DS1307: all of them, and those of the time (0-6) */
  rtcWriteCounts(): { all: number; time: number } {
    const ex = this.machine.wasmV2Runtime!.exports;
    return { all: ex.zxnextRtcGetWriteCount() >>> 0, time: ex.zxnextRtcGetTimeWriteCount() >>> 0 };
  }

  // ==========================================================================================
  // Loading code

  /**
   * Assembles Z80N source (Klive syntax) into memory and points PC at it; no NEX file involved.
   *
   * The MMU gets the NEX layout (ROM, bank 5, bank 2, bank 0), interrupts are disabled, SP is $BFF0.
   * `.model Next` is added when missing. PC is `.ent`, else `entry`, else the first segment. The
   * source cannot `#include` relative files (it has no folder) - use `loadProgramFile` for that.
   */
  async loadCode(source: string, options: { entry?: number | string; sp?: number } = {}): Promise<Program> {
    const text = /^\s*\.model\b/im.test(source) ? source : `  .model Next\n${source}`;
    const options_ = new AssemblerOptions();
    options_.currentModel = NEXT_MODEL;
    const output = await new Z80Assembler().compile(text, options_);
    // --- Warnings (e.g. unbanked code above $BFFF under .model Next) do not stop a test program
    const errors = output.errors.filter((e) => !e.isWarning);
    if (errors.length) {
      throw new Error(
        "Assembly failed:\n" + errors.map((e) => `  line ${e.line}:${e.startColumn} ${e.errorCode}: ${e.message}`).join("\n")
      );
    }
    if (output.segments.some((s) => s.bank !== undefined)) {
      throw new Error("loadCode does not place .bank segments; use loadProgramFile with .savenex instead.");
    }
    const segments: Array<[number, Uint8Array]> = output.segments
      .filter((s) => s.emittedCode.length)
      .map((s) => [s.startAddress, Uint8Array.from(s.emittedCode)]);
    if (!segments.length) throw new Error("The source emits no code.");

    DEFAULT_MMU.forEach((page, slot) => writeNextReg(this.machine, 0x50 + slot, page));
    for (const [start, bytes] of segments) this.poke(start, bytes);

    const symbol = (name: string) => {
      const s = output.getSymbol(name);
      if (!s?.value) throw new Error(`Unknown symbol '${name}'`);
      return s.value.value as number;
    };
    const entry =
      typeof options.entry === "string" ? symbol(options.entry) : (options.entry ?? output.entryAddress ?? segments[0][0]);
    this.program = { symbol, entry, segments };
    this.machine.sp = options.sp ?? 0xbff0;
    this.machine.pc = entry;
    this.machine.iff1 = this.machine.iff2 = false;
    // --- F3 (`test/vhdl/f3/`): with F3_CAPTURE set, every program a test loads is recorded so it
    // --- can be replayed on the simulated FPGA core. Off by default; no effect on the test.
    const capture = process.env.F3_CAPTURE;
    if (capture) {
      const { expect } = await import("vitest");
      const state = expect.getState();
      const record = { testPath: state.testPath, testName: state.currentTestName, source, entry: options.entry, sp: options.sp };
      appendFileSync(capture, JSON.stringify(record) + "\n");
    }
    return this.program;
  }

  /**
   * Makes the machine ready for code that calls the 48K BASIC ROM, as a program started by
   * `.nexload` finds it: ROM 3 (48K BASIC) in slots 0-1, selected through `$1FFD` bit 2 and `$7FFD`
   * bit 4 as the ROM paging does, and the screen, a 48K BASIC system-variable area, calculator
   * workspace and machine stack, copied from the 48K harness after `bootToBasic()` (`$4000-$5AFF`,
   * `$5C00-$5FFF`, `$FF00-$FFFF`): the cleared screen and its attributes are what BASIC leaves.
   * IY is `$5C3A` and the interrupt mode is 1; interrupts stay disabled. Sets the NEX MMU layout, so
   * call it before or after `loadCode`. An approximation of what NextZXOS leaves: see README.md
   * "Direct load".
   */
  async prepareBasic(): Promise<this> {
    const snapshot = await basicSnapshot();
    DEFAULT_MMU.forEach((page, slot) => writeNextReg(this.machine, 0x50 + slot, page));
    this.out(0x1ffd, 0x04); // ROM select high bit, no special paging
    this.out(0x7ffd, 0x10); // ROM select low bit, bank 0 at $C000
    DEFAULT_MMU.forEach((page, slot) => writeNextReg(this.machine, 0x50 + slot, page)); // $7FFD set MMU 6-7
    for (const [start, bytes] of snapshot) this.poke(start, bytes);
    this.machine.iy = 0x5c3a;
    this.machine.interruptMode = 1;
    return this;
  }

  /**
   * Loads a `.nex` file, or compiles an `.asm` file with `.savenex` pragmas first, with the harness's
   * direct NEX loader (banks, MMU, border, SP, PC). No NextZXOS: see README.md "Direct load".
   */
  async loadProgramFile(path: string): Promise<NexFileContents> {
    let contents: NexFileContents;
    if (path.toLowerCase().endsWith(".nex")) {
      const parsed = loadNexFileContents(new Uint8Array(await readFile(path)));
      if (parsed.error || !parsed.fileInfo) throw new Error(`${path}: ${parsed.error}`);
      contents = parsed.fileInfo;
    } else {
      contents = (await compileNexFile(path)).contents;
    }
    loadNexDirect(this.machine, contents);
    this.program = undefined;
    return contents;
  }

  /**
   * Writes an assembler output built for the Next (`compileProgram`, a Klive BASIC build) into
   * memory with the NEX MMU layout (ROM, bank 5, bank 2, bank 0): unbanked code at its address,
   * each `.bank`/`.page` segment into its 8K page, through MMU slot 7 (restored afterwards), as the
   * NEX loader places pages. Throws on assembly errors. Does not change PC or SP.
   */
  loadOutput(output: CompiledOutput, options: { entry?: number | string } = {}): Program {
    const errors = output.errors.filter((e) => !e.isWarning);
    if (errors.length) {
      throw new Error(
        "Assembly failed:\n" +
          errors.map((e) => `  ${e.filename} line ${e.line}:${e.startColumn} ${e.errorCode}: ${e.message}`).join("\n")
      );
    }
    const used = output.segments.filter((s) => s.emittedCode.length);
    if (!used.length) throw new Error("The output emits no code.");
    DEFAULT_MMU.forEach((page, slot) => writeNextReg(this.machine, 0x50 + slot, page));
    for (const s of used) {
      if (s.bank === undefined) {
        this.poke(s.startAddress, s.emittedCode);
        continue;
      }
      // --- A banked segment: its 16K bank and offset name the 8K page(s) it lands in
      const offset = s.bankOffset ?? s.startAddress % 0x4000;
      for (let i = 0; i < s.emittedCode.length; i++) this.pokePage(s.bank * 2 + ((offset + i) >> 13), (offset + i) & 0x1fff, s.emittedCode[i]);
    }
    const symbol = (name: string): number => {
      // --- "core.X": the runtime's module; a dotted name of the program's own is a symbol as it is
      const parts = name.split(".");
      let module: Pick<CompiledOutput, "getSymbol" | "getNestedModule"> | undefined = output;
      for (const part of parts.slice(0, -1)) module = module?.getNestedModule(part);
      const s = module?.getSymbol(parts[parts.length - 1]) ?? output.getSymbol(name);
      if (!s?.value) throw new Error(`Unknown symbol '${name}'`);
      return s.value.value as number;
    };
    const entry =
      typeof options.entry === "string" ? symbol(options.entry) : (options.entry ?? output.entryAddress ?? used[0].startAddress);
    this.program = { symbol, entry, segments: used.map((s) => [s.startAddress, Uint8Array.from(s.emittedCode)]) };
    return this.program;
  }

  /** Reads a byte of an 8K RAM page whatever is mapped, through MMU slot 7 (restored afterwards). */
  peekPage(page: number, offset: number): number {
    const saved = readNextRegDirect(this.machine, 0x57);
    writeNextReg(this.machine, 0x57, page);
    const value = this.peek(0xe000 + (offset & 0x1fff));
    writeNextReg(this.machine, 0x57, saved);
    return value;
  }

  /**
   * A live view of `count` consecutive 8K RAM pages from `firstPage`: the core's own physical RAM
   * (`ZXNEXT_OFFS_NEXT_RAM` + page * 8K in `zxnext-memory.c`), not a copy. Reading it is as fast as
   * reading an array, for tests that compare whole pages after every instruction. It bypasses MMU
   * slots and overlays (DivMMC, Multiface), so it shows what is stored, not what the CPU sees.
   * Writing through it is not a hardware action: use `poke`/`pokePage` to change memory.
   */
  ramPages(firstPage: number, count = 1): Uint8Array {
    const RAM_OFFSET = 0x40000;
    const memory = this.machine.wasmV2Runtime!.memory;
    const start = RAM_OFFSET + firstPage * 0x2000;
    const end = start + count * 0x2000;
    if (firstPage < 0 || end > memory.length) throw new Error(`ramPages(${firstPage}, ${count}) is outside the Next's RAM`);
    return memory.subarray(start, end);
  }

  /**
   * A live view of the core's whole physical memory, laid out as the Next's SRAM is (ROMs at $00000,
   * the alternate ROMs at $18000, RAM page n at $40000 + n * 8K; `zxnext-memory.c`). For tooling that
   * hands the memory to another implementation of the machine (`test/vhdl/f3/`); read-only by
   * convention, like `ramPages`.
   */
  physicalMemory(): Uint8Array {
    return this.machine.wasmV2Runtime!.memory;
  }

  /**
   * `length` bytes of SRAM from a physical address (`$000000-$1FFFFF`, and on a KS3 up to `$3FFFFF`),
   * as stored: banks 5 and 7 here are the block RAM the MMU and the ULA use. The core keeps a KS3's
   * upper 2 MB after its 8K error page (`zxnext.c`, `zxnextSramOffset`); this reads it at its physical
   * address. Read-only, like `physicalMemory`.
   */
  sramBytes(physical: number, length = 1): number[] {
    const memory = this.machine.wasmV2Runtime!.memory;
    return Array.from({ length }, (_, i) => {
      const address = physical + i;
      const offset = address < 0x200000 ? address : address + 0x2000;
      if (offset >= memory.length) throw new Error(`sramBytes: $${address.toString(16)} is beyond this board's SRAM`);
      return memory[offset];
    });
  }

  /** Writes a byte of an 8K RAM page whatever is mapped, through MMU slot 7 (restored afterwards). */
  pokePage(page: number, offset: number, value: number): this {
    const saved = readNextRegDirect(this.machine, 0x57);
    writeNextReg(this.machine, 0x57, page);
    this.poke(0xe000 + (offset & 0x1fff), value);
    writeNextReg(this.machine, 0x57, saved);
    return this;
  }

  /**
   * The character at a ULA text cell (row 0-23, column 0-31), matched against the 48K ROM's font at
   * $3D00 (plain or inverse): needs the ROM in slot 0, as `prepareBasic` leaves it. Undefined for a
   * cell that is no ROM character.
   */
  screenChar(row: number, col: number): string | undefined {
    const cell: number[] = [];
    for (let line = 0; line < 8; line++) cell.push(this.peek(0x4000 | ((row & 0x18) << 8) | (line << 8) | ((row & 0x07) << 5) | col));
    for (let code = 32; code < 128; code++) {
      const base = 0x3d00 + (code - 32) * 8;
      let same = true;
      let inverse = true;
      for (let line = 0; line < 8; line++) {
        const glyph = this.peek(base + line);
        if (cell[line] !== glyph) same = false;
        if (cell[line] !== (~glyph & 0xff)) inverse = false;
      }
      if (same || inverse) return String.fromCharCode(code);
    }
    return undefined;
  }

  /** A ULA text row as text (`?` for a cell that is no ROM character), trailing blanks removed. */
  screenLine(row: number): string {
    let text = "";
    for (let col = 0; col < 32; col++) text += this.screenChar(row, col) ?? "?";
    return text.replace(/\s+$/, "");
  }

  /** The 8K page mapped into an MMU slot (0-7), from its NextReg. */
  mmuPage(slot: number): number {
    return readNextRegDirect(this.machine, 0x50 + (slot & 7));
  }

  // ==========================================================================================
  // Breakpoints and source-level steps (the same API as the 48K harness)

  /** Attaches a fresh `DebugSupport` (the emulator's breakpoint store) and returns it. */
  attachDebugSupport(): DebugSupport {
    const debugSupport = new DebugSupport(undefined, []);
    // --- Conditions read this machine and compile against its facts, as in the IDE's emulator
    connectConditionSupport(debugSupport, this.machine);
    this.machine.executionContext.debugSupport = debugSupport;
    return debugSupport;
  }

  /**
   * The palette write or live-bank flip a `pal:` breakpoint last stopped on (what the IDE's stop
   * message and Breakpoints panel read), or undefined.
   */
  lastPaletteWrite(): PaletteWriteEvent | undefined {
    return this.machine.lastPaletteWrite;
  }

  /** Continues in debug mode until a breakpoint stops the machine; returns the PC. */
  continueToBreakpoint(options: { returnTo?: number } & RunLimit = {}): number {
    const { maxFrames = 100, returnTo } = options;
    const ctx = this.machine.executionContext;
    if (!ctx.debugSupport) throw new Error("Call attachDebugSupport() first.");
    ctx.debugStepMode = DebugStepMode.StopAtBreakpoint;
    const limit = this.frames + maxFrames;
    try {
      while (true) {
        if (this.frames >= limit) throw new Error(`No breakpoint hit in ${maxFrames} frames (PC=${hex(this.machine.pc, 4)})`);
        if (this.execute(true) === FrameTerminationMode.DebugEvent) return this.machine.pc;
        if (returnTo !== undefined && this.machine.pc === returnTo) {
          throw new Error(`The program returned to ${hex(returnTo, 4)} without hitting a breakpoint.`);
        }
      }
    } finally {
      ctx.debugStepMode = DebugStepMode.NoDebug;
    }
  }

  /**
   * A source-level step of a compiled program, as the IDE runs it: starts the step at the current
   * state and runs in debug mode until it stops. Returns the step; undefined when the program
   * returned to `returnTo` first.
   */
  sourceStep(
    index: SourceDebugIndex,
    kind: SourceStepKind,
    options: { targetFrame?: number; targetCallable?: number; returnTo?: number; stopInInterrupts?: boolean } & RunLimit = {}
  ): SourceStep | undefined {
    const { maxFrames = 100, returnTo, ...stepOptions } = options;
    const ctx = this.machine.executionContext;
    const debugSupport = ctx.debugSupport;
    if (!debugSupport) throw new Error("Call attachDebugSupport() first.");
    const step = beginSourceStep(index, this.machineView(), kind, { ...stepOptions, previous: debugSupport.sourceStep });
    debugSupport.sourceStep = step;
    ctx.debugStepMode = DebugStepMode.SourceStep;
    const limit = this.frames + maxFrames;
    try {
      while (true) {
        if (this.frames >= limit) throw new Error(`The source step did not stop in ${maxFrames} frames (PC=${hex(this.machine.pc, 4)})`);
        if (this.execute(true) === FrameTerminationMode.DebugEvent) return step;
        if (returnTo !== undefined && this.machine.pc === returnTo) return undefined;
      }
    } finally {
      ctx.debugStepMode = DebugStepMode.NoDebug;
    }
  }

  /** The machine as the source-level debugger reads it: registers, memory and PC's partition. */
  machineView(): MachineView {
    const m = this.machine;
    return {
      pc: m.pc,
      sp: m.sp,
      ix: m.ix,
      readWord: (a: number) => this.peekWord(a),
      readByte: (a: number) => this.peek(a),
      partitionOf: (a: number) => m.getPartition(a & 0xffff),
      interruptDepth: this.interruptDepth()
    };
  }

  /** How many interrupt handlers are running (the core's shadow stack, plan §10.2.7). */
  interruptDepth(): number {
    return this.machine.getInterruptDepth?.() ?? 0;
  }

  /** A label of the last `loadCode` program. */
  symbol(name: string): number {
    if (!this.program) throw new Error("symbol() needs a program loaded with loadCode()");
    return this.program.symbol(name);
  }

  private address(where: number | string): number {
    return typeof where === "string" ? this.symbol(where) : where & 0xffff;
  }

  // ==========================================================================================
  // Running

  /**
   * Runs `count` whole frames the way the emulator panel does (execute, then show). After a mid-frame
   * stop (`runTo`, `step`) the first one finishes that frame.
   */
  runFrames(count = 1): this {
    for (let n = 0; n < count; n++) this.runOneFrame(n === count - 1);
    return this;
  }

  /** Runs whole frames until `done()` is true (checked before each frame). */
  runUntil(done: (s: NextTestSession) => boolean, what: string, { maxFrames = 500 }: RunLimit = {}): this {
    const limit = this.frames + maxFrames;
    while (!done(this)) {
      if (this.frames >= limit) throw new Error(`Timed out after ${maxFrames} frames waiting for ${what} (PC=${hex(this.machine.pc, 4)})`);
      this.runOneFrame(true);
    }
    return this;
  }

  /**
   * Runs in debug mode until the CPU writes `value` to NextReg `reg`, and stops right after the
   * instruction that wrote it: mid-frame, unlike `runUntilReady`, which runs whole frames. A NextReg
   * write breakpoint does the stopping, as in the IDE; any breakpoints attached before are restored.
   * For comparing the machine's state at one exact instruction (`test/vhdl/f3/`).
   */
  runToNextRegWrite(reg: number, value: number, { maxFrames = 50 }: RunLimit = {}): this {
    const ctx = this.machine.executionContext;
    const saved = ctx.debugSupport;
    ctx.debugSupport = new DebugSupport(undefined, [{ nextReg: reg & 0xff, nextRegValue: value & 0xff }]);
    try {
      this.continueToBreakpoint({ maxFrames });
    } finally {
      ctx.debugSupport = saved;
    }
    return this;
  }

  /** Runs until the program wrote `$A5` to NextReg `$7F` (the `SignalReady()` macro). */
  runUntilReady(limit: RunLimit = { maxFrames: 50 }): this {
    return this.runUntil((s) => s.nextRegValue(READY_REG) === READY_VALUE, "the ready marker ($A5 in NextReg $7F)", limit);
  }

  /** Runs until PC reaches the address or label, stopping mid-frame before that instruction executes. */
  runTo(where: number | string, { maxFrames = 100 }: RunLimit = {}): this {
    const target = this.address(where);
    const ctx = this.machine.executionContext;
    ctx.frameTerminationMode = FrameTerminationMode.UntilExecutionPoint;
    ctx.terminationPoint = target;
    const limit = this.frames + maxFrames;
    try {
      while (true) {
        if (this.frames >= limit) throw new Error(`Timed out after ${maxFrames} frames running to ${hex(target, 4)} (PC=${hex(this.machine.pc, 4)})`);
        if (this.execute(true) === FrameTerminationMode.UntilExecutionPoint) return this;
      }
    } finally {
      ctx.frameTerminationMode = FrameTerminationMode.Normal;
      ctx.terminationPoint = undefined;
    }
  }

  /** Executes `count` Z80 instructions. */
  step(count = 1): this {
    const ctx = this.machine.executionContext;
    ctx.debugStepMode = DebugStepMode.StepInto;
    try {
      for (let i = 0; i < count; i++) this.execute(true);
    } finally {
      ctx.debugStepMode = DebugStepMode.NoDebug;
    }
    return this;
  }

  /**
   * Calls a routine: pushes a return address, jumps, and runs until it returns there. The return
   * address is the current PC unless given; the routine must not execute that address itself.
   */
  call(where: number | string, options: { returnTo?: number } & RunLimit = {}): this {
    const ret = options.returnTo ?? this.machine.pc;
    const sp = (this.machine.sp - 2) & 0xffff;
    this.pokeWord(sp, ret);
    this.machine.sp = sp;
    this.machine.pc = this.address(where);
    return this.runTo(ret, options);
  }

  /** Executes until the current frame completes (a mid-frame stop finishes its frame). */
  private runOneFrame(capture: boolean): void {
    const start = this.frames;
    while (this.frames === start) this.execute(capture);
  }

  private execute(capture: boolean, frameCommandsAnswered = false): FrameTerminationMode {
    const termination = this.machine.executeMachineFrame();
    if (this.machine.frameJustCompleted && termination === FrameTerminationMode.Normal && capture) {
      this.lastFrame = captureFrame(this.machine);
    }
    this.afterExecute();
    if (!frameCommandsAnswered) this.failOnFrameCommand();
    return termination;
  }

  private afterExecute(): void {
    if (!this.machine.frameJustCompleted) return;
    this.frames++;
    if (this.recording) for (const s of this.machine.getAudioSamples()) this.recording.push({ left: s.left, right: s.right });
  }

  private failOnFrameCommand(): void {
    if (this.machine.getFrameCommand()) {
      throw new Error(
        `The machine issued a frame command (${JSON.stringify(this.machine.getFrameCommand())}); attach an image (attachSdCard) and run it with runFramesAsync / runUntilReadyAsync, or use the browser tier.`
      );
    }
  }

  // ==========================================================================================
  // Memory, ports, NextRegs, CPU

  /** Reads through the current paging, like the CPU. */
  peek(address: number): number {
    return this.machine.doReadMemory(address & 0xffff);
  }
  peekWord(address: number): number {
    return this.peek(address) | (this.peek(address + 1) << 8);
  }
  peekBytes(address: number, length: number): Uint8Array {
    return Uint8Array.from({ length }, (_, i) => this.peek(address + i));
  }

  poke(address: number, value: number | ArrayLike<number>): this {
    if (typeof value === "number") this.machine.doWriteMemory(address & 0xffff, value & 0xff);
    else for (let i = 0; i < value.length; i++) this.machine.doWriteMemory((address + i) & 0xffff, value[i] & 0xff);
    return this;
  }
  pokeWord(address: number, value: number): this {
    return this.poke(address, [value & 0xff, (value >> 8) & 0xff]);
  }

  /** An OUT, with every side effect the hardware has. */
  out(port: number, value: number): this {
    this.machine.doWritePort(port & 0xffff, value & 0xff);
    return this;
  }
  /** An IN, with every side effect the hardware has (e.g. reading $303B clears sprite status). */
  in(port: number): number {
    return this.machine.doReadPort(port & 0xffff);
  }

  /** Writes a NextReg through $243B/$253B, as Z80 code would. */
  setNextReg(reg: number, value: number): this {
    writeNextReg(this.machine, reg, value);
    return this;
  }
  /** Reads a NextReg through $243B/$253B (changes the selected register, like the hardware). */
  readNextReg(reg: number): number {
    return readNextReg(this.machine, reg);
  }
  /** The stored NextReg value, with no port side effects. For assertions and wait conditions. */
  nextRegValue(reg: number): number {
    return readNextRegDirect(this.machine, reg);
  }

  /**
   * Arms the core's NextReg write watch for one register, the way a NextReg write breakpoint does.
   *
   * Not "setting device state the hardware could not set": the watch table is the debugger's, not
   * the machine's - the emulated Next cannot see it and behaves identically either way. It is here
   * for the same reason `dev/plans/NEXTREG_WRITE_BREAKPOINTS_PLAN.md` §4.2 puts the matching in the
   * core: several NextReg writes can happen inside one Z80 instruction, and only the core sees
   * them all.
   *
   * **This arms the core directly, and the debug loop owns that table.** `ZxNextWasmV2Machine`
   * pushes it from `DebugSupport` on entry, or clears it when no NextReg breakpoint is armed - so a
   * run that goes through the loop (`call`, `runTo`, `step`) wipes what this set. Drive a watched
   * program with `runFrames`, which takes the non-debug path. The host-level route, where a real
   * `BreakpointInfo` arms the same table, is covered by
   * `test/wasm/zxNext/wasm-next-nextreg-breakpoint.test.ts`.
   *
   * @param reg The register to watch, `$00..$FF`
   * @param options `copper` also watches Copper writes; `value` (with an optional `mask`) matches
   *   only that value. A zero or absent mask matches any value.
   */
  watchNextRegWrite(
    reg: number,
    { copper = false, value, mask = 0xff }: { copper?: boolean; value?: number; mask?: number } = {}
  ): this {
    const watch = this.machine.wasmV2Runtime!.nextRegWatch;
    const index = reg & 0xff;
    watch[index] = 0x01 | (copper ? 0x02 : 0x00);
    watch[0x100 + index] = (value ?? 0) & 0xff;
    watch[0x200 + index] = value === undefined ? 0 : mask & 0xff;
    return this;
  }

  /** Clears every armed NextReg write watch and any latched hit. */
  clearNextRegWatches(): this {
    this.machine.wasmV2Runtime!.exports.zxnextClearNextRegWatch();
    return this;
  }

  /**
   * Takes the latched NextReg write, if a watched one has happened, and clears the latch.
   *
   * Returns `undefined` when nothing was caught. The latch holds the **first** watched write since
   * it was last taken, with the value the register held before it - which is what lets the IDE
   * report `$00 -> $03` for a stop that physically happens after the write has landed.
   */
  takeNextRegHit(): NextRegHit | undefined {
    const packed = this.machine.wasmV2Runtime!.exports.zxnextTakeNextRegHit();
    if ((packed & 0x8000_0000) === 0) return undefined;
    return {
      reg: packed & 0xff,
      oldValue: (packed >>> 8) & 0xff,
      newValue: (packed >>> 16) & 0xff,
      origin: ((packed >>> 24) & 0x03) === 2 ? "copper" : "cpu"
    };
  }

  /**
   * Arms the core's Copper-instruction watch, as `cu:` breakpoints and the IDE's "Step Copper" do
   * (`dev/plans/COPPER_DEBUGGING_PLAN.md` §4.6). `indexes` are list indexes `$000..$3FF`; `any` makes
   * every completed instruction a hit. Replaces any earlier watch and clears a latched hit.
   *
   * Like `watchNextRegWrite`, a run through the debug loop (`call`, `runTo`, `step`) re-pushes the
   * watch from `DebugSupport` and wipes this; drive a watched program with `runFrames`.
   */
  watchCopper(indexes: number[], { any = false }: { any?: boolean } = {}): this {
    const runtime = this.machine.wasmV2Runtime!;
    runtime.copperWatch.fill(0);
    for (const index of indexes) runtime.copperWatch[(index & 0x3ff) >> 3] |= 1 << (index & 7);
    runtime.exports.zxnextSetCopperWatchMode(indexes.length > 0 ? 1 : 0, any ? 1 : 0);
    return this;
  }

  /** Disarms the Copper watch and clears any latched hit. */
  clearCopperWatch(): this {
    this.machine.wasmV2Runtime!.exports.zxnextSetCopperWatchMode(0, 0);
    return this;
  }

  /**
   * Takes the latched Copper hit - the **first** watched instruction the Copper completed since the
   * latch was last taken, with the beam where it completed - and clears it. `undefined` if none.
   */
  takeCopperHit(): CopperHit | undefined {
    const packed = this.machine.wasmV2Runtime!.exports.zxnextTakeCopperHit();
    if ((packed & 0x8000_0000) === 0) return undefined;
    const kind = (packed >>> 28) & 0x03;
    return {
      index: packed & 0x3ff,
      kind: kind === 1 ? "wait" : kind === 2 ? "move" : "nop",
      line: (packed >>> 10) & 0x1ff,
      hc: (packed >>> 19) & 0x1ff
    };
  }

  /**
   * Arms the core's sprite-attribute watch, as `sp:` breakpoints do (G3.8, sprite half). Each entry
   * names a sprite `0..127` and, optionally, which attribute bytes (`0..4`) to watch; all five by
   * default. Replaces any earlier watch and clears a latched hit. Like `watchCopper`, a run through
   * the debug loop re-pushes the watch from `DebugSupport`; drive a watched program with `runFrames`.
   */
  watchSpriteAttributes(sprites: Array<number | { sprite: number; attributes?: number[] }>): this {
    const runtime = this.machine.wasmV2Runtime!;
    runtime.spriteWatch.fill(0);
    for (const entry of sprites) {
      const sprite = typeof entry === "number" ? entry : entry.sprite;
      const attributes = typeof entry === "number" ? undefined : entry.attributes;
      const mask = attributes ? attributes.reduce((m, a) => m | (1 << a), 0) : 0x1f;
      runtime.spriteWatch[sprite & 0x7f] |= mask;
    }
    runtime.exports.zxnextSetSpriteWatchArmed(sprites.length > 0 ? 1 : 0);
    return this;
  }

  /** Disarms the sprite-attribute watch and clears any latched hit. */
  clearSpriteWatch(): this {
    this.machine.wasmV2Runtime!.exports.zxnextSetSpriteWatchArmed(0);
    return this;
  }

  /**
   * Takes the latched sprite-attribute hit - the **first** watched attribute byte written since the
   * latch was last taken, with the value it replaced - and clears it. `undefined` if none.
   */
  takeSpriteHit(): SpriteHit | undefined {
    const packed = this.machine.wasmV2Runtime!.exports.zxnextTakeSpriteHit();
    if ((packed & 0x8000_0000) === 0) return undefined;
    const origin = (packed >>> 26) & 0x07;
    return {
      sprite: packed & 0x7f,
      attribute: (packed >>> 7) & 0x07,
      oldValue: (packed >>> 10) & 0xff,
      newValue: (packed >>> 18) & 0xff,
      origin: origin === 1 ? "port" : origin === 2 ? "dma" : origin === 3 ? "nextreg" : "copper"
    };
  }

  /**
   * The Copper as the IDE's Copper views read it (`IZxNextIdeMachine.getCopperState`): a copy of the
   * list RAM, mode, PC, write pointer, `$64`, the beam at the CPU's tact and the live timing. No side
   * effects on the machine.
   */
  copperState(): CopperState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getCopperState();
  }

  /**
   * The interrupt system as the IDE's Interrupts panel reads it (`IZxNextIdeMachine.getInterruptState`): each source's
   * enable, status, pending and in-service bits and
   * its vector table word, the modes, the CPU's IM/IFF/I, the NMI arbiter. No side effects.
   */
  interruptState(): NextInterruptState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getInterruptState();
  }

  /**
   * The DMA as the IDE's DMA panel reads it (`IZxNextIdeMachine.getDmaState`): its registers, start and working
   * addresses, counter, sequencers and, on core 3.03, the
   * zxnDDMA settings. No side effects: unlike reading port $6B, it does not move the read sequence.
   */
  dmaState(): NextDmaState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getDmaState();
  }

  /** Switches the DMA Port Log's ring on or off, as the DMA Port Log document does. */
  recordDmaLog(on: boolean): this {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    m.setDmaLogRecording(on);
    return this;
  }

  /** The DMA Port Log's records held now, oldest first, decoded. Empty unless `recordDmaLog(true)` ran. */
  dmaLog(): DmaLogRecord[] {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return decodeDmaLog(m.getDmaLog());
  }

  /** Switches the DMA Bus Timeline's ring on or off, as its document does. */
  recordDmaBus(on: boolean): this {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    m.setDmaBusRecording(on);
    return this;
  }

  /** The DMA Bus Timeline's holds held now, oldest first, decoded. Empty unless `recordDmaBus(true)` ran. */
  dmaBus(): DmaBusHold[] {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return decodeDmaBus(m.getDmaBus());
  }

  /** Switches the DMA Transfers' ring on or off, as its document does. */
  recordDmaTransfers(on: boolean): this {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    m.setDmaTransfersRecording(on);
    return this;
  }

  /** The DMA Transfers held now, oldest first, decoded. Empty unless `recordDmaTransfers(true)` ran. */
  dmaTransfers(): DmaTransfer[] {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return decodeDmaTransfers(m.getDmaTransfers());
  }

  /** Switches the interrupt event ring on or off, as the Interrupt Timeline document does (§4.1). */
  recordInterrupts(on: boolean): this {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    m.setInterruptRecording(on);
    return this;
  }

  /** Forgets the interrupt event ring's records. */
  clearInterruptEvents(): this {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    m.clearInterruptEvents();
    return this;
  }

  /** The interrupt events recorded since `since` (all held ones by default), decoded, oldest first. */
  interruptEvents(since?: number): NextIntEvent[] {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return decodeInterruptEvents(m.getInterruptEvents(since));
  }

  /**
   * Arms the core's interrupt-stop watch, as interrupt stops do (§5): the event kinds
   * (`NextIntEventKind`), the chain sources an acknowledge must come from, the NMI devices (bit 0
   * Multiface, 1 DivMMC, 2 other) and a WAIT limit in CPU T-states. No kinds disarms it. Clears a
   * latched hit.
   */
  watchInterrupts({
    kinds = [],
    ackSources = [],
    nmiSources = 0x07,
    waitLimit = 0
  }: { kinds?: number[]; ackSources?: number[]; nmiSources?: number; waitLimit?: number } = {}): this {
    const kindMask = kinds.reduce((m, k) => m | (1 << k), 0);
    const sourceMask = ackSources.reduce((m, s) => m | (1 << s), 0);
    this.machine.wasmV2Runtime!.exports.zxnextSetIntWatch(kindMask, sourceMask, nmiSources, waitLimit);
    return this;
  }

  /** The first watched interrupt event since last taken, or `undefined`. */
  takeInterruptHit(): NextIntEvent | undefined {
    const runtime = this.machine.wasmV2Runtime!;
    if (!runtime.exports.zxnextTakeIntHit()) return undefined;
    return decodeInterruptEvent(runtime.interruptHitRecord, 0, 0);
  }

  /**
   * The sprites as the IDE's Sprite Inspector reads them (`IZxNextIdeMachine.getNextSpriteState`):
   * copies of the attribute slots and the raw 16K pattern RAM, the core-resolved table (relatives
   * composed onto their anchors, all 128 slots), `$15`, `$19`, `$4B`, the `$303B` status (peeked, not
   * cleared) and the upload pointers. No side effects on the machine.
   */
  spriteState(): NextSpriteState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getNextSpriteState();
  }

  /**
   * What the IDE's Tilemap Inspector reads (`getNextTilemapState`): the tilemap registers, copies of
   * banks 5 and 7, the slots' physical offsets and whether the Copper runs. No side effects.
   */
  tilemapState(): NextTilemapState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getNextTilemapState();
  }

  /**
   * What the IDE's Layer 2 Inspector reads (`getNextLayer2State`): the Layer 2 registers, 80K copies
   * of the displayed banks (and of the shadow banks with `shadow`), the slots' physical offsets and
   * whether the Copper runs. No side effects.
   */
  layer2State(options?: { shadow?: boolean }): NextLayer2State {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m.getNextLayer2State(options);
  }

  // ==========================================================================================
  // Layer debugging (`dev/plans/LAYER_COMPOSITION_PLAN.md`): the IDE's debug view of the mixer. None of
  // these changes the machine; they are what the emulator window and the Layers document call.

  private ideMachine() {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return m;
  }

  /**
   * Sets the layer debug view (D1, D5): `hide` the named layers, show `solo` alone over a checker,
   * paint the uncovered pixels with `showTransparent`. Omitted fields are off.
   */
  setLayerDebug({ hide = [], solo, showTransparent = false }: { hide?: NextLayerId[]; solo?: NextLayerId; showTransparent?: boolean } = {}): this {
    const debug: NextLayerDebug = {
      ...NO_LAYER_DEBUG,
      hidden: hide.reduce((bits, id) => bits | NEXT_LAYER_BITS[id], 0),
      solo: solo ? NEXT_LAYER_BITS[solo] : 0,
      showTransparent
    };
    this.ideMachine().setLayerDebug(debug);
    return this;
  }

  /** The debug view as the core holds it. */
  layerDebug(): NextLayerDebug {
    return this.ideMachine().getLayerDebug();
  }

  /** Switches the layer capture (§4.3) on or off. */
  setLayerCapture(on: boolean): this {
    this.ideMachine().setLayerCapture(on);
    return this;
  }

  /**
   * Recomposes the paused picture with the debug view, as the emulator window does on a paused
   * toggle; `frame` is what the screen then shows. The machine's own picture is unchanged
   * (`machinePicture`).
   */
  recomposeLayers(): { status: RecomposeStatus; frame: Frame } {
    const status = this.ideMachine().recomposeForDebug();
    const frame = captureFrame(this.machine);
    // --- Back to the machine's picture, as running again would do
    this.ideMachine().dropLayerPreview();
    return { status, frame };
  }

  /** The machine's own pixel buffer now - mid-frame too, unlike `screen()` - never the debug preview. */
  machinePicture(): Frame {
    const runtime = this.machine.wasmV2Runtime!;
    const width = this.machine.screenWidthInPixels;
    const height = this.machine.screenHeightInPixels;
    const start = this.machine.getBufferStartOffset();
    const words = runtime.pixelBuffer;
    const bytes = new Uint8Array(words.buffer, words.byteOffset + start * 4, width * height * 4);
    return { width, height, rgba: new Uint8Array(bytes) };
  }

  // ==========================================================================================
  // The beam position overlay (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md`): where the raster is and the
  // paused picture rendered up to it. Neither changes the machine.

  /** Where the raster is now, as the overlay reads it (D4). */
  beamPosition(): BeamPosition {
    return this.machine.getBeamPosition();
  }

  /**
   * The paused picture rendered up to the beam (D3), as the emulator window shows it; the machine's
   * own picture is unchanged (`machinePicture`). With a layer debug recompose up, draws over it.
   */
  renderToBeam(): Frame {
    this.machine.renderToBeamPreview();
    const frame = captureFrame(this.machine);
    // --- Back to the machine's picture, as running again would do
    this.ideMachine().dropLayerPreview();
    return frame;
  }

  /** The pixel probe (D7) at buffer pixel (x, y). */
  probePixel(x: number, y: number): NextPixelProbe {
    return this.ideMachine().probePixel(x, y);
  }

  /** What the Layers document reads (D9). */
  layerState(options?: { thumbnails?: boolean }): NextLayerState {
    return this.ideMachine().getNextLayerState(options);
  }

  /** The span tables of the capture (T7): counts, overflow and completeness of this and last frame. */
  layerCaptureStatus(): { current: number; currentOverflow: boolean; previous: number; previousOverflow: boolean } {
    const v = this.machine.wasmV2Runtime!.exports.zxnextGetLayerCaptureStatus() >>> 0;
    return {
      current: v & 0x1fff,
      currentOverflow: ((v >> 13) & 1) !== 0,
      previous: (v >> 16) & 0x1fff,
      previousOverflow: ((v >> 29) & 1) !== 0
    };
  }

  /**
   * One of the 8 transformed copies the core keeps of 8-bit pattern `pattern` (`0..63`), or with
   * `fourBit` of 4-bit pattern `pattern` (`0..127`, one nibble per pixel): `variant` is
   * `rotate << 2 | xmirror << 1 | ymirror`, and entry `sy * 16 + sx` is the pixel the engine draws at
   * screen position (sx, sy) of the unscaled sprite.
   */
  spritePatternVariant(pattern: number, variant: number, { fourBit = false }: { fourBit?: boolean } = {}): Uint8Array {
    const ex = this.machine.wasmV2Runtime!.exports;
    if (fourBit) {
      // --- 4-bit pattern `0..127`: one nibble per pixel
      const row = ((pattern & 0x7f) << 3) | (variant & 7);
      return Uint8Array.from({ length: 256 }, (_, i) => ex.zxnextGetSpritePatternByte4(row, i) & 0x0f);
    }
    const row = ((pattern & 0x3f) << 3) | (variant & 7);
    return Uint8Array.from({ length: 256 }, (_, i) => ex.zxnextGetSpritePatternByte8(row, i) & 0xff);
  }

  /**
   * What the IDE's Next panels would show now - Next Registers, Memory Mapping, Palettes, ULA & I/O -
   * through `IZxNextIdeMachine`, the machine's contract with the IDE. Reading it has no
   * side effects on the machine.
   */
  ideState(): IdeState {
    const m = this.machine;
    if (!isZxNextIdeMachine(m)) throw new Error("The machine does not implement IZxNextIdeMachine");
    return {
      descriptors: m.getNextRegDescriptors(),
      nextRegs: m.getNextRegState(),
      memoryMapping: m.getNextMemoryMapping(),
      palette: m.getPaletteDeviceInfo(),
      ula: m.getNextUlaState()
    };
  }

  registers(): Registers {
    const m = this.machine;
    return {
      a: m.a, f: m.f, bc: m.bc, de: m.de, hl: m.hl, af_: m.af_, bc_: m.bc_, de_: m.de_, hl_: m.hl_,
      ix: m.ix, iy: m.iy, sp: m.sp, pc: m.pc, i: m.i, r: m.r, iff1: m.iff1, iff2: m.iff2, im: m.interruptMode
    };
  }
  setRegisters(values: WritableRegisters): this {
    const m = this.machine as unknown as Record<string, number | boolean>;
    for (const [k, v] of Object.entries(values)) if (v !== undefined) m[k] = v;
    return this;
  }

  /** Total CPU tacts (T-states at the machine's base clock) since reset. */
  get tacts(): number {
    return this.machine.tacts;
  }

  // ==========================================================================================
  // Screen

  /**
   * The last displayed frame: 720x288 RGBA, captured exactly when the app would paint it. Updated by
   * every `runFrames`/`runUntil*` and by `runTo`/`step` when they complete a frame.
   */
  screen(): Frame {
    if (!this.lastFrame) throw new Error("No frame displayed yet: run at least one whole frame first.");
    return this.lastFrame;
  }
  /** `#RRGGBB` of a buffer pixel in the last displayed frame. */
  pixel(x: number, y: number): string {
    return pixelHex(this.screen(), x, y);
  }
  rowRuns(y: number): RowRun[] {
    return rowRuns(this.screen(), y);
  }
  /** Throws with the probe's detail (first wrong pixel, colours seen) unless it passes. */
  expectProbe(probe: Probe): this {
    const r = evaluateProbe(probe, this.screen());
    if (!r.pass) throw new Error(`Probe ${probe.name ?? probe.kind} failed: ${r.detail}`);
    return this;
  }
  async saveScreenPng(path: string): Promise<void> {
    writeFileSync(path, await framePng(this.screen()));
  }

  // ==========================================================================================
  // Audio

  /** Starts collecting the mixed audio samples of every completed frame. */
  startAudio(): this {
    if (!this.options.audioSampleRate) throw new Error("Create the session with { audioSampleRate } to record audio.");
    this.recording = [];
    return this;
  }
  /**
   * Chooses which of the Next's outputs the audio stream plays, as the IDE's Sound Output setting
   * does: `"jack"` (the default: the sum's low 12 bits, wrapping past 4,095), `"speaker"` (the mono
   * speaker mix, NextReg $08 bit 4 and $06 bit 6) or `"hdmi"` (the whole sum, point-sampled, NextReg
   * $09 bit 2). A host setting, not machine state: no reset changes it.
   */
  audioOutput(output: "jack" | "speaker" | "hdmi"): this {
    this.machine.setMachineProperty(NEXT_AUDIO_OUTPUT, output);
    return this;
  }
  /**
   * Puts a tape in the deck, as the IDE does (`MEDIA_TAPE`): the blocks `tapeBlocksOf` makes from a
   * `.tap` or `.tzx`, fast load on unless asked otherwise. ROM 3's LD-BYTES then plays or fast-loads
   * them.
   */
  insertTape(blocks: TapeDataBlock[], { fastLoad = true }: { fastLoad?: boolean } = {}): this {
    this.machine.setMachineProperty(FAST_LOAD, fastLoad);
    this.machine.setMachineProperty(MEDIA_TAPE, blocks);
    return this;
  }
  /**
   * Starts (`"load"`) or stops (`"passive"`) the deck by hand, as the IDE's tape mode does; normally
   * LD-BYTES starts it. Playing ends at the tape's end or when the CPU reaches $0008.
   */
  tapeMode(mode: "passive" | "load"): this {
    this.machine.setMachineProperty(TAPE_MODE, mode === "load" ? 1 : 0);
    return this;
  }
  /** The Next's conditioned EAR input now: the socket after the debounce and the relaxation (device state) */
  tapeInput(): number {
    return this.machine.wasmV2Runtime!.exports.zxnextTapeGetInputBit();
  }
  /** The TZX a SAVE produced (the machine's `SAVED_TO_TAPE`), or undefined */
  savedTape(): { name: string; contents: Uint8Array } | undefined {
    return this.machine.getMachineProperty(SAVED_TO_TAPE);
  }
  /** The samples recorded since `startAudio` (left/right, the mixer's output range). */
  audio(): AudioSample[] {
    if (!this.recording) throw new Error("Call startAudio() first.");
    return this.recording;
  }
  /**
   * The audio mixer's per-source gains and taps, as the IDE's mixer
   * drives them: a host setting, which changes only what the recorded audio hears.
   */
  get audioMixer(): IAudioChannelMixer {
    return this.machine.audioMixer;
  }
  /**
   * Where this core's memory differs from another session's (up to 8 addresses), outside the volatile
   * statics and the C stack: what a state file keeps and reverse debugging's keyframes compare. Empty
   * when the two machines are in the same state.
   */
  memoryDifferences(other: NextTestSession): number[] {
    const runtime = this.machine.wasmV2Runtime!;
    const layout = readWasmLayout(runtime.module);
    if (!layout) throw new Error("The core has no layout stamp");
    const skip: [number, number][] = layout.volatile.map((v) => [v.address, v.address + v.size]);
    if (layout.stack) skip.push([layout.stack.address, layout.stack.address + layout.stack.size]);
    const a = new Uint8Array(runtime.memoryBuffer);
    const b = new Uint8Array(other.machine.wasmV2Runtime!.memoryBuffer);
    const out: number[] = [];
    for (let i = 0; i < a.length && out.length < 8; i++) {
      if (a[i] !== b[i] && !skip.some(([from, to]) => i >= from && i < to)) out.push(i);
    }
    return out;
  }
}

/** Creates a session: a freshly set up, hard-reset machine. */
export function createSession(options?: SessionOptions): Promise<NextTestSession> {
  return NextTestSession.create(options);
}

export function hex(value: number, digits = 2): string {
  return "$" + value.toString(16).toUpperCase().padStart(digits, "0");
}

/** The 48K BASIC state `prepareBasic` installs, read once from a booted 48K harness. */
let basicSnapshotPromise: Promise<Array<[number, Uint8Array]>> | undefined;

function basicSnapshot(): Promise<Array<[number, Uint8Array]>> {
  basicSnapshotPromise ??= (async () => {
    const sp48 = await createSp48Session();
    sp48.bootToBasic();
    const region = (start: number, end: number): [number, Uint8Array] => [
      start,
      Uint8Array.from({ length: end - start + 1 }, (_, i) => sp48.peek(start + i))
    ];
    return [region(0x4000, 0x5aff), region(0x5c00, 0x5fff), region(0xff00, 0xffff)];
  })();
  return basicSnapshotPromise;
}
