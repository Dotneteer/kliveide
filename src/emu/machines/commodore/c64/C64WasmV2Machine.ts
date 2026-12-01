import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { M6502CpuState } from "@common/messaging/EmuApi";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { cbmRomPath } from "@common/commodore/cbmRoms";
import { MC_C64_PAL_BLEND, MC_C64_SWAP_PORTS } from "@common/machines/constants";
import {
  JOY_B,
  JOY_DOWN,
  JOY_LEFT,
  JOY_RIGHT,
  JOY_UP,
  type IHostJoystickMachine,
  type JoystickConnector
} from "@emu/machines/IHostInputMachine";
import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { EmulatedKeyStroke, tactsPast, toTactCounter } from "@emu/structs/EmulatedKeyStroke";
import { M6502MachineBase, M6502_FRAME_KINDS, type M6502CallFrame } from "@emu/machines/M6502MachineBase";

import { C64KeyCode, C64_RESTORE_CODE } from "./C64KeyCode";
import { c64KeyMappings } from "./C64KeyMappings";
import { c64BlendedPalette, c64Palette } from "./c64Palette";
import {
  C64_CHIP_6569,
  C64_PAL_CLOCK,
  C64_PAL_FRAME_CYCLES,
  C64_PAL_PIXEL_ASPECT,
  C64_SCREEN_FIRST_COLUMN,
  C64_SCREEN_FIRST_LINE,
  C64_SCREEN_HEIGHT,
  C64_SCREEN_WIDTH
} from "./c64MachineInfo";
import { loadC64Wasm, type C64WasmLoaderOptions, type C64WasmRuntime } from "./wasm/C64WasmLoader";

/*
 * The Commodore 64 in the IDE (`dev/plans/commodore/C64.md`, COMMODORE_PLAN.md Phase 3b): the host of the
 * WASM core (`wasm/c64/c64.c`). It loads the core and the bundled ROMs, runs whole frames, crops the TV
 * window out of the core's frame buffer and maps its colour indices to RGBA, and puts host keys on the
 * keyboard matrix.
 *
 * Phase 3's skeleton: debugging (the in-core debug loop's host side, conditions, history), code injection,
 * tape, disk and state files come with Phase 7 (IDE_INTEGRATION.md). The registers read and write the core
 * directly, as `BareM6502Host`'s do.
 */
export class C64WasmV2Machine extends M6502MachineBase implements IHostJoystickMachine {
  runtime?: C64WasmRuntime;

  /** The key strokes to emulate (queued by the IDE) */
  private readonly emulatedKeyStrokes: EmulatedKeyStroke[] = [];

  /** The TV window as RGBA, rebuilt from the core's colour indices after every frame */
  private readonly screen = new Uint32Array(C64_SCREEN_WIDTH * C64_SCREEN_HEIGHT);
  private readonly screenBytes = new Uint8ClampedArray(this.screen.buffer);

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
    this.cpuVariant = 1; // --- the 6510 (`m6502.h`)
    this.baseClockFrequency = C64_PAL_CLOCK;
    this.clockMultiplier = 1;
    this.reset();
  }

  /** The core's exports; undefined until `setup` loads it */
  private get core() {
    return this.runtime?.exports;
  }

  /** Loads the core (once), uploads the bundled ROMs and powers the machine on */
  async setup(): Promise<void> {
    this.runtime ??= await loadC64Wasm(this.loaderOptions);
    const runtime = this.runtime;
    const rom = async (id: Parameters<typeof cbmRomPath>[0]) =>
      this.loadRomFromResource(cbmRomPath(id).replace(/^roms\//, "").replace(/\.rom$/, ""));
    runtime.basic.set((await rom("c64-basic-901226-01")).subarray(0, 0x2000));
    runtime.kernal.set((await rom("c64-kernal-901227-03")).subarray(0, 0x2000));
    runtime.chargen.set((await rom("c64-chargen-901225-01")).subarray(0, 0x1000));
    runtime.exports.c64Init(C64_CHIP_6569);
    this.preparePalette();
    this.baseClockFrequency = C64_PAL_CLOCK;
    this.setTactsInFrame(runtime.exports.c64GetFrameCycles());
    this.syncFromCore();
  }

  /** Power on: the RAM pattern, every chip reset, the ROMs kept */
  override hardReset(): void {
    super.hardReset();
    this.reset();
    this.core?.c64Init(C64_CHIP_6569);
    this.syncFromCore();
  }

  /** The RESET line: the CPU and the chips restart, RAM keeps its contents */
  override reset(): void {
    super.reset();
    this.clockMultiplier = 1;
    this.emulatedKeyStrokes.length = 0;
    this.executionContext.lastTerminationReason = null;
    this.setTactsInFrame(C64_PAL_FRAME_CYCLES);
    this.core?.c64Reset();
    this.syncFromCore();
  }

  // ==========================================================================================
  // Registers: the core's

  override get pc(): number {
    return this.core ? this.core.c64GetCpuPc() : 0;
  }
  override set pc(value: number) {
    this.core?.c64SetCpuPc(value & 0xffff);
  }
  override get a(): number {
    return this.core ? this.core.c64GetCpuA() : 0;
  }
  override set a(value: number) {
    this.core?.c64SetCpuA(value & 0xff);
  }
  override get x(): number {
    return this.core ? this.core.c64GetCpuX() : 0;
  }
  override set x(value: number) {
    this.core?.c64SetCpuX(value & 0xff);
  }
  override get y(): number {
    return this.core ? this.core.c64GetCpuY() : 0;
  }
  override set y(value: number) {
    this.core?.c64SetCpuY(value & 0xff);
  }
  override get s(): number {
    return this.core ? this.core.c64GetCpuS() : 0;
  }
  override set s(value: number) {
    this.core?.c64SetCpuS(value & 0xff);
  }
  override get p(): number {
    return this.core ? this.core.c64GetCpuP() : 0x24;
  }
  override set p(value: number) {
    this.core?.c64SetCpuP(value & 0xff);
  }

  /** The CPU's view of a byte, without side effects */
  override doReadMemory(address: number): number {
    return this.core ? this.core.c64Peek(address & 0xffff) : 0;
  }

  /** Writes the RAM underneath */
  override doWriteMemory(address: number, value: number): void {
    if (this.runtime) this.runtime.ram[address & 0xffff] = value & 0xff;
  }

  /** The core's time and CPU flags, into the fields the base keeps */
  private syncFromCore(): void {
    const core = this.core;
    if (!core) return;
    this.tacts = core.c64GetCpuCycles();
    this.frames = core.c64GetFrames();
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
      const word = core.c64GetCallFrame(i) >>> 0;
      return { returnAddress: word & 0xffff, kind: M6502_FRAME_KINDS[(word >>> 16) & 0xff] ?? "jsr" };
    });
  }

  override getInterruptDepth(): number {
    return this.core ? this.core.c64GetInterruptDepth() : 0;
  }

  override markStepOutAddress(): void {
    const address = this.core ? this.core.c64GetStepOutAddress() >>> 0 : 0xffffffff;
    this.stepOutAddress = address === 0xffffffff ? -1 : address;
  }

  // ==========================================================================================
  // Running

  /** Runs one frame (Phase 3: no debugging yet; Phase 7 adds the in-core debug loop's host side) */
  executeMachineFrame(): FrameTerminationMode {
    const core = this.core;
    if (!core) throw new Error("The C64 WASM core is not loaded; call setup() first.");
    this.emulateKeystroke();
    core.c64ExecuteFrame();
    this.syncFromCore();
    this.renderScreen();
    this.frameCompleted = core.c64GetFrameCompleted() !== 0;
    this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
    return FrameTerminationMode.Normal;
  }

  // ==========================================================================================
  // Screen

  get screenWidthInPixels(): number {
    return C64_SCREEN_WIDTH;
  }

  get screenHeightInPixels(): number {
    return C64_SCREEN_HEIGHT;
  }

  getAspectRatio = (): [number, number] => [C64_PAL_PIXEL_ASPECT, 1];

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
    for (let y = 0; y < C64_SCREEN_HEIGHT; y++) {
      let at = (C64_SCREEN_FIRST_LINE + y) * stride + C64_SCREEN_FIRST_COLUMN;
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
  // Keyboard

  getKeyCodeSet(): KeyCodeSet {
    return C64KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return c64KeyMappings;
  }

  setKeyStatus(key: number, isDown: boolean): void {
    const core = this.core;
    if (!core) return;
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

  /** Holds a host joystick side's pins (`IHostJoystickMachine`) on its control port, in CIA1's bit order */
  setJoystickState(side: JoystickConnector, bits: number): void {
    const switches =
      (bits & JOY_UP ? 0x01 : 0) | (bits & JOY_DOWN ? 0x02 : 0) | (bits & JOY_LEFT ? 0x04 : 0) | (bits & JOY_RIGHT ? 0x08 : 0) | (bits & JOY_B ? 0x10 : 0);
    this.core?.c64SetJoystick(this.portOf(side), switches);
  }

  /** `swapPorts:<0|1>` swaps the control ports live (the menu also saves `MC_C64_SWAP_PORTS`) */
  override async executeCustomCommand(command: string): Promise<any> {
    const swap = /^swapPorts:([01])$/.exec(command);
    if (swap) {
      // --- A held direction stays on the port it was pressed on otherwise; release both
      this.core?.c64SetJoystick(1, 0);
      this.core?.c64SetJoystick(2, 0);
      this.swappedPorts = swap[1] === "1";
      return;
    }
    return super.executeCustomCommand(command);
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

  getKeyQueueLength(): number {
    return this.emulatedKeyStrokes.length;
  }

  // ==========================================================================================
  // Memory

  /** The 64K as the CPU sees it now (ROM and I/O where they are banked in) */
  get64KFlatMemory(): Uint8Array {
    const flat = new Uint8Array(0x10000);
    for (let address = 0; address < 0x10000; address++) flat[address] = this.doReadMemory(address);
    return flat;
  }

  /** One partition: the RAM (Phase 7 adds the ROMs as partitions of their own) */
  getMemoryPartition(_index: number): Uint8Array {
    return this.runtime ? this.runtime.ram : new Uint8Array(0x10000);
  }

  getCurrentPartitions(): number[] {
    return [];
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

  getRomFlags(): boolean[] {
    return [];
  }

  get isOsInitialized(): boolean {
    return true;
  }

  parsePartitionLabel(_label: string): number | undefined {
    return undefined;
  }

  getPartitionLabels(): Record<number, string> {
    return {};
  }

  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [{ startAddress: 0x0000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
  }

  // ==========================================================================================
  // Code injection: Phase 7

  async getCodeInjectionFlow(_model: string): Promise<CodeInjectionFlow> {
    return [];
  }

  injectCodeToRun(_codeToInject: CodeToInject): number {
    return 0;
  }
}
