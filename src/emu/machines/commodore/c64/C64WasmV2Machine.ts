import { encodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { t } from "@common/i18n/i18n";
import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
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
  C64_PARTITION_RAM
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
import { C64_SCREEN_FIRST_COLUMN, C64_SCREEN_WIDTH, C64_TIMINGS, type C64Timing } from "./c64MachineInfo";
import { c64ModelRefusal, c64ProfileOf, type C64Profile } from "./c64Profiles";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import { C64_CART_CHANGES } from "@emu/machines/machine-props";
import { C64_AUDIO_CHANNELS, createFixedAudioMixer } from "@emu/machines/audioChannelTables";
import { c1351Count, c64PortDevice, type C64PortDevice } from "./c64PortDevices";
import { loadC64Wasm, type C64WasmLoaderOptions, type C64WasmRuntime } from "./wasm/C64WasmLoader";
import {
  c64BasicPointerBytes,
  c64RunCommand,
  describeC64PlacementProblem,
  isC64PlacementProblem,
  placeC64Code,
  type C64Placement
} from "@common/commodore/codePlacement";
import {
  C64_LOAD_FROM_DISK,
  C64_RUN_FROM_DISK_OPTION,
  isC64CartridgeRun
} from "@common/commodore/programFiles";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import type { CartBankChanges } from "../CrtFile";
import { CbmMachineBase } from "../CbmMachineBase";
import { C64CartPort, type C64CartExports } from "./C64CartPort";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";

/*
 * The Commodore 64 in the IDE (`dev/plans/commodore/C64.md`, COMMODORE_PLAN.md Phase 3b): the host of the
 * WASM core (`wasm/c64/c64.c`). `CbmMachineBase.ts` has what the Commodore machines share: the debugger, drive 8, the
 * Datasette, state files, typing. Here is the C64's own: it loads the core and the model's ROMs, crops the TV window
 * out of the core's frame buffer and maps its colour indices to RGBA, puts host keys on the keyboard matrix, and
 * drives the control ports, the SID's settings, the cartridge port, the PLA's partitions and Run.
 */

/** KERNAL 901227-03: its loop waiting for a key (the screen editor's input), and its wait after a tape's FOUND <name> */
const C64_KERNAL = { keyWait: { from: 0xe5cd, to: 0xe5d4 }, tapeFoundWait: { from: 0xe4e0, to: 0xe4eb } };

export class C64WasmV2Machine extends CbmMachineBase<C64WasmRuntime> implements IHostJoystickMachine, IHostMouseMachine {
  protected readonly coreName = "C64";
  protected readonly kernal = C64_KERNAL;
  protected readonly commodoreKey = C64KeyCode.Cbm;
  protected readonly driveSoundSetting = MC_C64_DRIVE_SOUND;
  readonly reverseFrameExport = "c64ExecuteHostFrame";

  get reverseCoreId(): string {
    return "c64";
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
  /** The model's ports (8c): the C64GS has neither; the SX-64 has no cassette port */
  protected get hasDrive8(): boolean {
    return this.profile.iec;
  }
  protected get hasDatasette(): boolean {
    return this.profile.datasette;
  }

  /** The core's own exports; undefined until `setup` loads it */
  private get core() {
    return this.runtime?.exports;
  }

  /** The model's profile (`c64Profiles.ts`): its chips, KERNAL and video standard */
  readonly profile: C64Profile;
  /** The model's timing and TV window */
  private readonly timing: C64Timing;

  /** The TV window as RGBA, rebuilt from the core's colour indices after every frame */
  private readonly screen: Uint32Array;
  private readonly screenBytes: Uint8ClampedArray;

  /** The audio mixer's gains and taps: the SID's three voices (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer = createFixedAudioMixer("c64", C64_AUDIO_CHANNELS, () => this.runtime as any);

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

  /** Loads the core (once), uploads the bundled ROMs and powers the machine on */
  async setup(): Promise<void> {
    this.runtime ??= await loadC64Wasm(this.loaderOptions);
    const runtime = this.runtime;
    runtime.basic.set((await this.loadCbmRom("c64-basic-901226-01")).subarray(0, 0x2000));
    runtime.kernal.set((await this.loadCbmRom(this.profile.kernal)).subarray(0, 0x2000));
    runtime.chargen.set((await this.loadCbmRom("c64-chargen-901225-01")).subarray(0, 0x1000));
    await this.loadDriveRom();
    this.cartPort ??= new C64CartPort(() => this.requireRuntime().exports as unknown as C64CartExports, runtime);
    // --- The cartridge before the power-on: it boots with the machine (D-7.17)
    this.applyCartridge(this.getMachineProperty(MEDIA_C64_CARTRIDGE));
    // --- The CIAs' generation survives a power-on (`cia6526Reset`); the VIC-II sets the rest (`c64Init`)
    runtime.exports.c64SetCiaModel(this.profile.newCia ? 1 : 0);
    this.powerOnCore();
    this.attachMedia();
    this.applyPortDevices();
    this.applySidFilter();
    this.applyDriveSound();
    this.syncAudioSampleRate();
    this.preparePalette();
    this.baseClockFrequency = this.timing.clockHz;
    this.setTactsInFrame(runtime.exports.c64GetFrameCycles());
    this.syncFromCore();
  }

  /** The VIC-II's chip sets the board (`c64Init`); the model's ports (8c): the C64GS has no serial port, so no drive 8 */
  protected powerOnCore(): void {
    const core = this.requireRuntime().exports;
    core.c64Init(this.profile.chip);
    core.c64SetDrive8(this.profile.iec ? 1 : 0);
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
  protected renderScreen(): void {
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

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    if (key === MEDIA_C64_CARTRIDGE) this.applyCartridge(value);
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

  protected override publishMediaChanges(force: boolean): void {
    this.publishCartridgeChanges(this.cartPort?.publish(force));
  }

  protected override afterStateLoad(): void {
    this.cartPort?.afterStateLoad();
  }

  // ==========================================================================================
  // Sound settings

  /** The 6581's filter (`MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`; SID_STAGE_B.md B4), host settings, applied live */
  private sidFilterLinear?: boolean;
  private sidFilterBias?: number;

  private applySidFilter(): void {
    const linear = this.sidFilterLinear ?? c64SidFilterLinear(this.config?.[MC_C64_SID_FILTER]);
    const bias = this.sidFilterBias ?? c64SidFilterBias(this.config?.[MC_C64_SID_FILTER_BIAS]);
    this.core?.c64SetSidFilterQuality(linear ? 0 : 1);
    this.core?.c64SetSidFilterBias(bias);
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
  protected applyPortDevices(): void {
    this.applyPortDevice(1);
    this.applyPortDevice(2);
  }

  /** The values only: a device plugged in again would restart its POT sync (`c64SetPotDevice`) */
  protected sendHostInputs(): void {
    for (const port of [1, 2] as const) {
      this.sendPots(port);
      this.sendSwitches(port);
    }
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
  // Memory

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
      { type: "ReachExecPoint", rom: 0, execPoint: this.kernal.keyWait.from, message: "The C64 is at READY" },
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

}

/** Whether Run loads the build from drive 8 (`C64_RUN_FROM_DISK_OPTION`, IDE_INTEGRATION.md step 7l) */
function runsFromDisk(code: CodeToInject): boolean {
  return code.options?.[C64_RUN_FROM_DISK_OPTION] === true;
}
