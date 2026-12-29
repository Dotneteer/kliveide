import { t } from "@common/i18n/i18n";
import type { KeyMapping } from "@abstractions/KeyMapping";
import type { SysVar } from "@abstractions/SysVar";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { PartitionInfoSet, PartitionKind } from "@common/annotations/partitionInfo";
import {
  VIC20_MAP_BASIC,
  VIC20_MAP_CART,
  VIC20_MAP_CHAR,
  VIC20_MAP_KERNAL,
  VIC20_PARTITIONS,
  VIC20_PARTITION_BASIC,
  VIC20_PARTITION_CHAR,
  VIC20_PARTITION_COLOR,
  VIC20_PARTITION_KERNAL,
  VIC20_PARTITION_LABELS,
  VIC20_PARTITION_RAM
} from "@common/commodore/vic20Partitions";
import type { CbmPlacement } from "@common/commodore/basicProgram";
import { describeVic20PlacementProblem, isVic20PlacementProblem, placeVic20Code } from "@common/commodore/vic20CodePlacement";
import { MC_VIC20_DRIVE_SOUND, MC_VIC20_PORT_DEVICE, MC_VIC20_RAM } from "@common/machines/constants";
import { MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { createFixedAudioMixer, VIC20_AUDIO_CHANNELS } from "@emu/machines/audioChannelTables";
import {
  JOY_B,
  JOY_DOWN,
  JOY_LEFT,
  JOY_RIGHT,
  JOY_UP,
  MOUSE_LEFT,
  MOUSE_RIGHT,
  type HostLightPen,
  type IHostJoystickMachine,
  type IHostLightPenMachine,
  type IHostMouseMachine,
  type JoystickConnector
} from "@emu/machines/IHostInputMachine";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";

import { CbmMachineBase } from "../CbmMachineBase";
import { TAP_PLATFORM_VIC20 } from "../TapFile";
import type { CbmViaDebugState } from "../cbmViaState";
import { placeVic20Cartridge, vic20RomStartsItself, type Vic20CartImage } from "./Vic20CartFile";
import { Vic20KeyCode, VIC20_RESTORE_CODE } from "./Vic20KeyCode";
import { readVic20VicDebugState, readVic20ViaDebugState, type Vic20VicDebugState } from "./Vic20DebugState";
import { vic20SysVars } from "./Vic20SysVars";
import { vic20KeyMappings } from "./Vic20KeyMappings";
import { vic20RamBlocks, VIC20_RAM_BLK5, VIC20_TIMINGS, type Vic20Timing } from "./vic20MachineInfo";
import { vic20Palette } from "./vic20Palette";
import { vic20PortDevice, type Vic20PortDevice } from "./vic20PortDevices";
import { VIC20_BASIC_ROM, vic20ProfileOf, type Vic20Profile } from "./vic20Profiles";
import { loadVic20Wasm, type Vic20WasmLoaderOptions, type Vic20WasmRuntime } from "./wasm/Vic20WasmLoader";

/*
 * The VIC-20 in the IDE (`dev/plans/commodore/VIC20.md`, step 9d): the host of the WASM core (`wasm/vic20/vic20.c`).
 * `CbmMachineBase.ts` has what the Commodore machines share. Here is the VIC-20's own: it loads the core and the
 * model's ROMs, fits the RAM expansion, crops the TV window out of the core's frame buffer and maps its colour indices
 * to RGBA, puts host keys on the keyboard matrix, plugs the host's joystick and mouse into the control port, and a cartridge
 * into the expansion port. It places Run's code by the RAM fitted.
 */

/**
 * The three KERNALs' loop waiting for a key (`test/vic20-hw/boot.test.ts` finds it by running them). A tape's program loads as
 * soon as it is found: unlike the C64's, they do not wait for C= (`test/vic20-hw/tape.test.ts`)
 */
const VIC20_KERNAL = { keyWait: { from: 0xe5e8, to: 0xe5ef } };

/** The colour RAM on the CPU's bus: 1K of nybbles at $9400 */
const COLOR_RAM_START = 0x9400;
const COLOR_RAM_END = 0x9800;

/** The control port's switches in the core's bits (`vic20-input.c`, `VIC20_JOY_*`) */
const PORT_UP = 0x01;
const PORT_DOWN = 0x02;
const PORT_LEFT = 0x04;
const PORT_RIGHT = 0x08;
const PORT_FIRE = 0x10;
/** What the core takes as nothing on the paddle inputs, and as a light pen off the screen */
const NO_PADDLE = 0x100;
const NO_PEN = 0xffff;

export class Vic20WasmV2Machine
  extends CbmMachineBase<Vic20WasmRuntime>
  implements IHostJoystickMachine, IHostMouseMachine, IHostLightPenMachine
{
  protected readonly coreName = "VIC-20";
  protected readonly kernal = VIC20_KERNAL;
  protected readonly commodoreKey = Vic20KeyCode.Cbm;
  protected readonly driveSoundSetting = MC_VIC20_DRIVE_SOUND;
  /** Without `,1`: BASIC's start depends on the RAM fitted, and the KERNAL moves the program to it, so RUN finds it */
  protected override readonly diskLoadCommand = 'LOAD"*",8';
  protected override readonly firstRasterCycle = 0;
  readonly reverseFrameExport = "vic20ExecuteHostFrame";

  get reverseCoreId(): string {
    return "vic20";
  }

  protected get clockHz(): number {
    return this.timing.clockHz;
  }
  protected get cyclesPerLine(): number {
    return this.timing.cyclesPerLine;
  }
  protected get nominalFrameTacts(): number {
    return this.timing.cyclesPerLine * this.timing.lines;
  }
  protected get hasDrive8(): boolean {
    return true;
  }
  protected get hasDatasette(): boolean {
    return true;
  }
  protected override get tapeHeader(): { platform: number; video: number } {
    return { platform: TAP_PLATFORM_VIC20, video: this.profile.timing === "pal" ? 0 : 1 };
  }

  /** The core's own exports; undefined until `setup` loads it */
  private get core() {
    return this.runtime?.exports;
  }

  /** The model's profile (`vic20Profiles.ts`): its VIC and ROMs */
  readonly profile: Vic20Profile;
  /** The model's timing and TV window */
  private readonly timing: Vic20Timing;

  /** The audio mixer's gains and taps: the VIC's three voices and its noise (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer = createFixedAudioMixer("vic20", VIC20_AUDIO_CHANNELS, () => this.runtime);

  /** The TV window as RGBA, rebuilt from the core's colour indices after every frame */
  private readonly screen: Uint32Array;
  private readonly screenBytes: Uint8ClampedArray;
  private readonly palette = vic20Palette();

  constructor(
    readonly machineId: string,
    readonly modelInfo?: MachineModel,
    config?: MachineConfigSet,
    protected readonly messenger?: MessengerBase,
    private readonly loaderOptions?: Vic20WasmLoaderOptions
  ) {
    super(config ?? modelInfo?.config ?? {});
    this.profile = vic20ProfileOf(modelInfo?.modelId);
    this.timing = VIC20_TIMINGS[this.profile.timing];
    this.device = vic20PortDevice(this.config?.[MC_VIC20_PORT_DEVICE]);
    this.screen = new Uint32Array(this.timing.width * this.timing.height);
    this.screenBytes = new Uint8ClampedArray(this.screen.buffer);
    this.baseClockFrequency = this.timing.clockHz;
    this.clockMultiplier = 1;
    this.reset();
  }

  /** Loads the core (once), uploads the bundled ROMs and powers the machine on */
  async setup(): Promise<void> {
    this.runtime ??= await loadVic20Wasm(this.loaderOptions);
    const runtime = this.runtime;
    runtime.basic.set((await this.loadCbmRom(VIC20_BASIC_ROM)).subarray(0, 0x2000));
    runtime.kernal.set((await this.loadCbmRom(this.profile.kernal)).subarray(0, 0x2000));
    runtime.chargen.set((await this.loadCbmRom(this.profile.chargen)).subarray(0, 0x1000));
    await this.loadDriveRom();
    // --- Before the power-on, so it starts with the machine. Only here and when it changes: `vic20Init` leaves it in the
    // --- port, so a hard reset keeps the one a loaded state brought
    this.insertCartridge(this.getMachineProperty(MEDIA_VIC20_CARTRIDGE));
    this.powerOnCore();
    this.attachMedia();
    this.applyPortDevices();
    this.applyDriveSound();
    this.syncAudioSampleRate();
    this.baseClockFrequency = this.timing.clockHz;
    this.setTactsInFrame(runtime.exports.vic20GetFrameCycles());
    this.syncFromCore();
  }

  /** Interlaced fields on NTSC are longer than the others: the host's pace follows, and with it the sound */
  protected override syncFromCore(): void {
    super.syncFromCore();
    const frameCycles = this.core?.vic20GetFrameCycles();
    if (frameCycles && frameCycles !== this.tactsInFrame) this.setTactsInFrame(frameCycles);
  }

  /** The RAM blocks fitted (`MC_VIC20_RAM`, `VIC20_RAM_*`) */
  get ramBlocks(): number {
    return vic20RamBlocks(this.config?.[MC_VIC20_RAM]);
  }

  protected powerOnCore(): void {
    const core = this.requireRuntime().exports;
    core.vic20Init(this.profile.chip, this.ramBlocks);
    core.vic20SetDrive8(this.hasDrive8 ? 1 : 0);
  }

  // ==========================================================================================
  // The cartridge (`Vic20CartFile.ts`; D-9.4)

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    if (key === MEDIA_VIC20_CARTRIDGE) this.insertCartridge(value);
  }

  /**
   * A cartridge (a `Vic20CartImage` from the media store) into the expansion port, or out of it. The main process powers the
   * machine on around a change, so an autostart cartridge starts with it
   */
  private insertCartridge(value: unknown): void {
    const runtime = this.runtime;
    if (!runtime) return;
    const image = value as Vic20CartImage | undefined;
    const { blocks, rom } = placeVic20Cartridge(image?.chips ? image : { name: "", chips: [] });
    writeCoreBytes(runtime, runtime.cartRom, rom);
    runtime.exports.vic20CartInsert(blocks);
  }

  /** The blocks a cartridge holds, in the RAM expansion's bits (`VIC20_RAM_*`); 0 without one */
  get cartridgeBlocks(): number {
    return this.core?.vic20GetCartBlocks() ?? 0;
  }

  // ==========================================================================================
  // Screen

  get screenWidthInPixels(): number {
    return this.timing.width;
  }

  get screenHeightInPixels(): number {
    return this.timing.height;
  }

  getAspectRatio = (): [number, number] => [this.timing.pixelAspect, 1];

  /** Crops the TV window out of the core's frame buffer and maps its colour indices to RGBA */
  protected renderScreen(): void {
    const runtime = this.runtime;
    if (!runtime) return;
    const stride = runtime.exports.vic20GetScreenWidth();
    const { pixels } = runtime;
    const { palette, screen } = this;
    const { firstColumn, width, firstLine, height } = this.timing;
    let out = 0;
    for (let y = 0; y < height; y++) {
      let at = (firstLine + y) * stride + firstColumn;
      for (let x = 0; x < width; x++) screen[out++] = palette[pixels[at++] & 0x0f];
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
    return Vic20KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return vic20KeyMappings;
  }

  setKeyStatus(key: number, isDown: boolean): void {
    if (key === VIC20_RESTORE_CODE) this.core?.vic20SetRestore(isDown ? 1 : 0);
    else this.core?.vic20SetKey(key >> 3, key & 7, isDown ? 1 : 0);
  }

  // ==========================================================================================
  // The control port (`dev/plans/commodore/VIC20.md`, step 9g)

  private device: Vic20PortDevice;
  /** The switches its device holds closed, `PORT_*` */
  private switches = 0;
  /** The two paddles' counts */
  private paddleX = 128;
  private paddleY = 128;
  private pen: HostLightPen | undefined;

  /** The device in the control port */
  get portDevice(): Vic20PortDevice {
    return this.device;
  }

  /** The host's left joystick plays on the only port (`IHostJoystickMachine`); the right one has none */
  setJoystickState(side: JoystickConnector, bits: number): void {
    if (side !== "left" || this.device !== "joystick") return;
    this.switches =
      (bits & JOY_UP ? PORT_UP : 0) |
      (bits & JOY_DOWN ? PORT_DOWN : 0) |
      (bits & JOY_LEFT ? PORT_LEFT : 0) |
      (bits & JOY_RIGHT ? PORT_RIGHT : 0) |
      (bits & JOY_B ? PORT_FIRE : 0);
    this.sendHostInputs();
  }

  /**
   * The captured host mouse turns the paddles (`IHostMouseMachine`), as on the C64: X the first, Y the second, right and
   * up raising the counts. The left button is the first paddle's (the port's left line), the right one the second's.
   */
  mousePacket(buttons: number, dx: number, dy: number, _dz: number): void {
    if (this.device !== "paddles") return;
    this.paddleX = Math.max(0, Math.min(255, this.paddleX + dx));
    this.paddleY = Math.max(0, Math.min(255, this.paddleY + dy));
    this.switches = (buttons & MOUSE_LEFT ? PORT_LEFT : 0) | (buttons & MOUSE_RIGHT ? PORT_RIGHT : 0);
    this.sendHostInputs();
  }

  /** How often software has read the paddles: rising, it draws its own pointer (`IHostMouseMachine`) */
  mousePortReadCount(): number {
    return this.core?.vic20GetPotReads() ?? 0;
  }

  /**
   * The host's pointer holds the light pen (`IHostLightPenMachine`). The left button is the pen's switch, wired as the
   * joystick's up line: pens differed, and this is what VICE calls the "up trigger".
   */
  setLightPen(pen: HostLightPen | undefined): void {
    if (this.device !== "lightpen") return;
    this.pen = pen;
    this.switches = pen?.pressed ? PORT_UP : 0;
    this.sendHostInputs();
  }

  /** Plugs `device` into the control port of the running machine (the menu also saves it) */
  setPortDevice(device: Vic20PortDevice): void {
    this.device = device;
    this.switches = 0;
    this.pen = undefined;
    this.sendHostInputs();
  }

  /** After a power-on, which empties the port in the core */
  protected applyPortDevices(): void {
    this.sendHostInputs();
  }

  protected sendHostInputs(): void {
    const core = this.core;
    if (!core) return;
    const { device, pen, timing } = this;
    core.vic20SetJoystick(this.switches);
    if (device === "paddles") core.vic20SetPot(this.paddleX, this.paddleY);
    else core.vic20SetPot(NO_PADDLE, NO_PADDLE);
    if (pen) {
      core.vic20SetLightPenAt(timing.firstColumn + Math.floor(pen.x * timing.width), timing.firstLine + Math.floor(pen.y * timing.height));
    } else core.vic20SetLightPenAt(NO_PEN, NO_PEN);
  }

  /** `portDevice:<device>` plugs a device in, live (the menu also saves the configuration) */
  override async executeCustomCommand(command: string): Promise<any> {
    const plug = /^portDevice:(\w+)$/.exec(command);
    if (plug) this.setPortDevice(vic20PortDevice(plug[1]));
    else return super.executeCustomCommand(command);
  }

  // ==========================================================================================
  // Memory

  /** Writes the RAM at the address, or the colour RAM where the CPU has it; no RAM lies under it */
  override doWriteMemory(address: number, value: number): void {
    const a = address & 0xffff;
    if (this.runtime && a >= COLOR_RAM_START && a < COLOR_RAM_END) {
      this.writeMemoryPartition(VIC20_PARTITION_COLOR, a - COLOR_RAM_START, value);
    } else super.doWriteMemory(a, value);
  }

  /** One partition's bytes (`@common/commodore/vic20Partitions.ts`), straight from the core */
  getMemoryPartition(index: number): Uint8Array {
    const runtime = this.runtime;
    if (!runtime) return new Uint8Array(VIC20_PARTITIONS[index]?.size ?? 0x10000);
    switch (index) {
      case VIC20_PARTITION_BASIC:
        return runtime.basic;
      case VIC20_PARTITION_KERNAL:
        return runtime.kernal;
      case VIC20_PARTITION_CHAR:
        return runtime.chargen;
      case VIC20_PARTITION_COLOR:
        return runtime.colorRam;
      default:
        return runtime.ram;
    }
  }

  /** The Memory view writes the RAM and the colour RAM (only its low nybble exists); the ROMs are read-only */
  writeMemoryPartition(index: number, offset: number, value: number): void {
    const runtime = this.runtime;
    if (!runtime) return;
    if (index === VIC20_PARTITION_RAM) writeCoreBytes(runtime, runtime.ram, [value & 0xff], offset & 0xffff);
    else if (index === VIC20_PARTITION_COLOR) writeCoreBytes(runtime, runtime.colorRam, [value & 0x0f], offset & 0x3ff);
  }

  /** The VIC-20 has no banking: no slot names a partition */
  getCurrentPartitions(): number[] {
    return [];
  }

  getCurrentPartitionLabels(): string[] {
    return [];
  }

  getSelectedRomPage(): number {
    return 0;
  }

  getSelectedRamBank(): number {
    return 0;
  }

  /** The ROM an address reads, when it is BASIC or the KERNAL, as the C64 names them */
  override getPartition(address: number): number | undefined {
    switch (this.core?.vic20GetMap((address & 0xffff) >> 10)) {
      case VIC20_MAP_BASIC:
        return VIC20_PARTITION_BASIC;
      case VIC20_MAP_KERNAL:
        return VIC20_PARTITION_KERNAL;
      default:
        return undefined;
    }
  }

  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    return new Map([
      [VIC20_PARTITION_BASIC, this.getMemoryPartition(VIC20_PARTITION_BASIC).slice()],
      [VIC20_PARTITION_KERNAL, this.getMemoryPartition(VIC20_PARTITION_KERNAL).slice()]
    ]);
  }

  /** The 64K as eight 8K slots: a slot is ROM when its first page is the character ROM, a cartridge, BASIC or the KERNAL */
  getRomFlags(): boolean[] {
    const core = this.core;
    return [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => {
      if (!core) return slot === 4 || slot === 6 || slot === 7;
      const kind = core.vic20GetMap(slot * 8);
      return [VIC20_MAP_CHAR, VIC20_MAP_BASIC, VIC20_MAP_KERNAL, VIC20_MAP_CART].includes(kind);
    });
  }

  get isOsInitialized(): boolean {
    return true;
  }

  parsePartitionLabel(label: string): number | undefined {
    const wanted = label.trim().toUpperCase();
    const found = Object.entries(VIC20_PARTITION_LABELS).find(([, name]) => name === wanted);
    return found ? Number(found[0]) : undefined;
  }

  getPartitionLabels(): Record<number, string> {
    return { ...VIC20_PARTITION_LABELS };
  }

  getPartitionDescriptions(): Record<number, string> {
    return {
      [VIC20_PARTITION_RAM]: t("emu.vic20.partition.ram"),
      [VIC20_PARTITION_BASIC]: t("emu.vic20.partition.basic"),
      [VIC20_PARTITION_KERNAL]: t("emu.vic20.partition.kernal"),
      [VIC20_PARTITION_CHAR]: t("emu.vic20.partition.char"),
      [VIC20_PARTITION_COLOR]: t("emu.vic20.partition.color")
    };
  }

  /** The partitions as the shared frame shows them: their real sizes and kinds, in one run of chips */
  getPartitionInfo(): PartitionInfoSet {
    const descriptions = this.getPartitionDescriptions();
    const partitions = Object.keys(VIC20_PARTITIONS)
      .map(Number)
      .map((id) => ({
        id,
        name: VIC20_PARTITION_LABELS[id],
        description: descriptions[id],
        kind: (VIC20_PARTITIONS[id].rom ? "rom" : "ram") as PartitionKind,
        size: VIC20_PARTITIONS[id].size
      }));
    return { partitions, layout: [{ key: "vic20", shape: "chips", ids: partitions.map((p) => p.id) }] };
  }

  /** The documented zero-page and page 2-3 variables, for the System Variables panel */
  get sysVars(): SysVar[] {
    return vic20SysVars;
  }

  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [{ startAddress: 0x0000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
  }

  // ==========================================================================================
  // The IDE's chip panels (step 9l), read without side effects

  getVic20VicState(): Vic20VicDebugState {
    return readVic20VicDebugState(this.requireRuntime().exports, this.palette);
  }

  /** VIA `index`: 0 = VIA 1 ($9110), 1 = VIA 2 ($9120) */
  getVic20ViaState(index: number): CbmViaDebugState {
    return readVic20ViaDebugState(this.requireRuntime().exports, index);
  }

  // ==========================================================================================
  // Run (`@common/commodore/vic20CodePlacement.ts`; the flow is the Commodore machines')

  /**
   * Where the code goes on this machine's RAM
   * @throws when the rules refuse it, with the reason as the message
   */
  placeCode(codeToInject: CodeToInject): CbmPlacement {
    const placement = placeVic20Code(codeToInject.segments, codeToInject.entryAddress, this.ramBlocks, this.cartridgeBlocks);
    if (isVic20PlacementProblem(placement)) throw new Error(describeVic20PlacementProblem(placement));
    return placement;
  }

  /** A cartridge that starts itself leaves no BASIC to type RUN into */
  protected override get basicRefusal(): string | undefined {
    const runtime = this.runtime;
    // --- The core's cartridge ROM: BLK1, 2, 3 and 5, 8K each
    const starts = runtime && this.cartridgeBlocks & VIC20_RAM_BLK5 && vic20RomStartsItself(runtime.cartRom.subarray(0x6000));
    return starts ? t("emu.vic20.code.cartridgeStarts") : undefined;
  }
}
