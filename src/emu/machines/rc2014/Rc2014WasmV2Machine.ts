import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { Rc2014SerialPort, Rc2014State } from "@common/messaging/EmuApi";
import type { SdRevertResult, SdUndoEntry, SdUndoLog } from "@emu/machines/reverse/SdUndoLog";
import type { IoPortMap } from "@common/ioLog/ioLog";
import type { Rc2014WasmV2LoaderOptions, Rc2014WasmV2Runtime } from "./wasm/Rc2014WasmV2Loader";

import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import type { MessageKey } from "@common/i18n/keys.generated";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import {
  MC_RC2014_BACKSPACE,
  MC_RC2014_CF_PROTECT,
  MC_RC2014_CLOCK,
  MC_RC2014_DIGITAL_IO,
  MC_RC2014_FLOW,
  MC_RC2014_ROM,
  MC_RC2014_ROM_BANK,
  MC_RC2014_ROM_FILE,
  MC_RC2014_ROM_PAGE,
  MC_RC2014_RTC_RAM,
  MC_RC2014_RUN,
  MC_RC2014_TERMINAL,
  MC_RC2014_TERMINAL_COLOR
} from "@common/machines/constants";
import { CPM_PROGRAM_NAME, CPM_PROGRAM_START, CPM_PROMPT } from "@common/cpm/comProgram";
import { cpmDriveLetter } from "@common/diskfs/cpmCard";
import { t } from "@common/i18n/i18n";
import {
  describeRc2014PlacementProblem,
  isRc2014PlacementProblem,
  placeRc2014Code,
  rc2014ComImage,
  rc2014RomImage,
  rc2014RunRefusal
} from "@common/rc2014/codePlacement";
import { rc2014PortMapOf } from "@common/rc2014/portMap";
import { rc2014RomEntries, type Rc2014RomEntry } from "@common/rc2014/romLabels";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { createFixedAudioMixer, RC2014_AUDIO_CHANNELS } from "../audioChannelTables";
import { DC_FILTER_CUTOFF_HZ, readStereoSamples } from "../coreAudioSamples";
import { AUDIO_SAMPLE_RATE } from "../machine-props";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { TerminalBoardWasmMachine, type SerialLine } from "../z80board/TerminalBoardWasmMachine";
import { TERMINAL_ROWS, TERMINAL_ROWS_TALL, type TerminalColor } from "../z80board/terminalScreen";
import { loadRc2014WasmV2 } from "./wasm/Rc2014WasmV2Loader";
import { Rc2014CfCard } from "./Rc2014CfCard";
import { Rc2014KeyCode, rc2014KeyMappings } from "./Rc2014KeyCode";
import {
  fillRc2014Socket,
  isRc2014Monitor,
  isRc2014RomSize,
  rc2014CpmLoaderOf,
  rc2014RomChoiceOf,
  rc2014RomWindowOf,
  readRc2014RomFile,
  type Rc2014RomChoice,
  type Rc2014RomWindow
} from "./rc2014Rom";
import { RC2014_MONITOR_ROM } from "./Rc2014Roms";
import { RC2014_ZED_PROFILE } from "@common/profile/layouts/rc2014";
import {
  RC2014_CLOCK,
  RC2014_MEMORY,
  RC2014_SERIAL,
  RC2014_SOUND,
  RC2014_TACTS_IN_FRAME,
  rc2014ClockOf,
  rc2014HasPageRegister,
  rc2014HasPortB,
  rc2014HasRtc,
  rc2014HasUart,
  rc2014ProfileOf,
  rc2014RunsUnderCpm,
  rc2014SoundOf,
  type Rc2014Profile,
  type Rc2014Sound
} from "./rc2014Profiles";
import {
  RC2014_PARTITION_NONE,
  rc2014PartitionLabels,
  rc2014PartitionOf,
  rc2014PartitionRange,
  type Rc2014MemoryView
} from "./rc2014Partitions";

/** The monitor's prompt, and how long it must have stood there alone: the monitor then waits for a command */
const MONITOR_PROMPT = "*";
const PROMPT_FRAMES = 3;
/** The monitor tests the RAM and sweeps the LEDs first, for about half a second */
const MONITOR_BOOT_FRAMES = 500;
const CPM_BOOT_FRAMES = 1500;
/** The clock chip's RAM, and the frames it must have stood before the configuration takes it: a program writes byte by byte */
const RTC_RAM_SIZE = 31;
const RTC_RAM_FRAMES = 50;

/** What the strip says is in the ROM socket (`Rc2014BoardStrip`): a text of Klive's, a bank of the user's chip, or its file */
export type Rc2014RomName = { key: MessageKey } | { bank: number } | { file: string } | undefined;

/**
 * The RC2014 on its WASM core (`wasm/rc2014/`, plan `dev/plans/RC2014_PLAN.md`). Everything a Z80 board shares is
 * `Z80BoardWasmMachine`, and the terminal is `TerminalBoardWasmMachine`; this class is the kit's own: the modules the
 * model has (`rc2014Profiles.ts`), the ROM socket and its jumpers, the Digital I/O module and the RESET button.
 */
export class Rc2014WasmV2Machine extends TerminalBoardWasmMachine {
  declare wasmV2Runtime?: Rc2014WasmV2Runtime;

  /** The kit's modules */
  readonly profile: Rc2014Profile;

  /** Nothing is in the ROM socket: the CPU reads FFh there (`Rc2014BoardStrip` says so) */
  romMissing = false;

  /** The chip the configuration chose, and whether a program that runs as the ROM has taken its place (plan §3.7) */
  private chosenRom?: Uint8Array;
  /** What the chosen chip holds, when Klive knows it */
  private romEntries?: readonly Rc2014RomEntry[];
  private programInRom = false;

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: Rc2014WasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, { ...(modelInfo?.config ?? {}), ...(config ?? {}) }, messenger, "rc2014");
    this.profile = rc2014ProfileOf(modelInfo?.modelId);
    this.sound = rc2014SoundOf(this.profile, this.config);
    if (this.sound !== "none") {
      this.audioMixer = createFixedAudioMixer("rc2014", RC2014_AUDIO_CHANNELS, () => this.wasmV2Runtime);
      this.getAudioSamples = () => this.readAudioSamples();
    }
    this.reset();
  }

  // ==========================================================================================
  // The kit

  protected loadCore(): Promise<Rc2014WasmV2Runtime> {
    return loadRc2014WasmV2(this.wasmV2LoaderOptions);
  }

  /** The modules, the ROM chip and the terminal, before power-on */
  protected async configureCore(): Promise<void> {
    const core = this.rc2014;
    core.Configure(
      this.profile.memory,
      this.profile.serial,
      this.hasDigitalIo ? 1 : 0,
      this.profile.compactFlash ? 1 : 0,
      rc2014HasRtc(this.config) ? 1 : 0,
      RC2014_SOUND[this.sound]
    );
    this.plugRtcBattery();
    await this.loadCardInfo();
    core.SetClock(rc2014ClockOf(this.profile, this.config[MC_RC2014_CLOCK]));
    this.chosenRom = await this.loadRomImage();
    this.plugChosenRom();
    // --- "none" is the board's own behaviour: a character the program is late for is lost (plan §3.3)
    this.pushFlowControl();
    core.TerminalConfigure(this.terminalRows, 1);
    this.pushTerminalColor();
  }

  private get romChoice(): Rc2014RomChoice {
    return this.profile.runsMonitor ? rc2014RomChoiceOf(this.config[MC_RC2014_ROM]) : "file";
  }

  /** The Digital I/O module is in its slot, unless the user took it out */
  private get hasDigitalIo(): boolean {
    return this.config[MC_RC2014_DIGITAL_IO] !== false;
  }

  /** The monitor, or the user's ROM file; undefined when no file is chosen */
  private async loadRomImage(): Promise<Uint8Array | undefined> {
    this.romEntries = undefined;
    if (this.romChoice === "scm") return this.loadRomFromResource(RC2014_MONITOR_ROM.name);
    const file = this.config[MC_RC2014_ROM_FILE] as string | undefined;
    if (!file) return undefined;
    const image = readRc2014RomFile(file, await this.loadRomFromFile(file));
    if (!image) throw new Error(t("emu.rc2014.badRomHex", { file }));
    if (!isRc2014RomSize(image.length, this.profile.romSocketSize)) {
      throw new Error(t("emu.rc2014.badRomSize", { size: image.length, max: this.profile.romSocketSize / 1024 }));
    }
    this.romEntries = rc2014RomEntries(file, image);
    return image;
  }

  /** Puts a chip with this content into the ROM socket, or empties it. The CPU sees it at once */
  plugRom(image: Uint8Array | undefined): void {
    this.romMissing = !image;
    const runtime = this.requireWasmV2Runtime();
    const { romSocketSize } = this.profile;
    const socket = image ? fillRc2014Socket(image, romSocketSize) : new Uint8Array(romSocketSize).fill(0xff);
    writeCoreBytes(runtime, runtime.memory.subarray(0, romSocketSize), socket);
    this.rc2014.FlashSetUnchanged();
  }

  /** What the program wrote to the Zed's flash chip stays in it while another chip is in the socket */
  private keepWrittenChip(): void {
    if (!this.programInRom && this.rc2014.FlashGetChanged()) this.chosenRom = this.romChip();
  }

  /** The chip's content now, with what the program wrote to it */
  private romChip(): Uint8Array {
    return this.requireWasmV2Runtime().memory.slice(0, this.profile.romSocketSize);
  }

  /** The configuration's chip, with its jumpers; what a program that ran as the ROM left there comes out */
  private plugChosenRom(): void {
    this.programInRom = false;
    this.plugRom(this.chosenRom);
    this.pushRomWindow();
  }

  private pushRomWindow(): void {
    const { bank, pages } = this.configuredRomWindow;
    this.rc2014.SetRomBank(bank, pages);
  }

  private pushFlowControl(): void {
    const paced = this.config[MC_RC2014_FLOW] === "none" ? 0 : 1;
    this.rc2014.SerialSetPaced(paced);
    this.rc2014.BSerialSetPaced(paced);
  }

  /** What is in the ROM window, for the board strip */
  get romName(): Rc2014RomName {
    if (this.programInRom) return { key: "emu.rc2014.bank.program" };
    if (this.romMissing) return undefined;
    if (this.romChoice === "scm") return { key: "emu.rc2014.bank.monitor" };
    // --- Without jumpers the whole chip is there
    if (!this.profile.romJumpers) return { file: String(this.config[MC_RC2014_ROM_FILE]).split(/[\\/]/).pop()! };
    const { romBank: bank, romPages: pages } = this.memoryView;
    const here = this.romEntries?.filter((e) => e.bank === bank);
    const key = (here?.find((e) => e.pages === pages) ?? here?.[0])?.name;
    return key ? { key } : { bank };
  }

  private get configuredRomWindow(): Rc2014RomWindow {
    return rc2014RomWindowOf(this.config, this.profile, this.romEntries);
  }

  protected defaultClockFrequency(): number {
    return RC2014_CLOCK;
  }

  protected defaultTactsInFrame(): number {
    return RC2014_TACTS_IN_FRAME;
  }

  /** The core's functions, with the RC2014's own */
  get rc2014(): Rc2014WasmV2Runtime["core"] {
    return (this.requireWasmV2Runtime() as Rc2014WasmV2Runtime).core;
  }

  /** The Zed's pages are 16K, so its profile offsets have names of their own */
  override get profileMachineId(): string {
    return this.profile?.memory === RC2014_MEMORY.zed ? RC2014_ZED_PROFILE : super.profileMachineId;
  }

  getRomFlags(): boolean[] {
    return this.getCurrentPartitions().map((p) => p < 0 && p !== RC2014_PARTITION_NONE);
  }

  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [{ startAddress: 0x0000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
  }

  getIoPortMap(): IoPortMap {
    return rc2014PortMapOf(this.profile, { digitalIo: this.hasDigitalIo, rtc: rc2014HasRtc(this.config), sound: this.sound });
  }

  // ==========================================================================================
  // The Compact Flash card (`Rc2014CfCard.ts`): its sectors are frame commands

  readonly card = new Rc2014CfCard({
    runtime: () => this.wasmV2Runtime,
    // --- Read when asked: the profile comes after the fields
    fitted: () => this.profile.compactFlash,
    isWriteProtected: () => this.config[MC_RC2014_CF_PROTECT] === true
  });

  /** The card's size before the first power-on (the harness gives its own card) */
  protected loadCardInfo(): Promise<void> {
    return this.card.loadInfo(this.messenger);
  }

  override hardReset(): void {
    if (this.wasmV2Runtime) this.setRtcTime();
    super.hardReset();
    this.card.powerOn();
    // --- A machine nobody answers (`klive run`, the unit tests) keeps the card it was set up with, or none
    if (this.messenger) this.card.requestInfo();
  }

  protected override hostRequestPending(): boolean {
    return !!this.card.sync();
  }

  override getFrameCommand(): any {
    return this.card.getFrameCommand();
  }

  override setFrameCommand(command: any): void {
    this.card.setFrameCommand(command);
  }

  override async processFrameCommand(messenger?: MessengerBase): Promise<void> {
    if (messenger) await this.card.process(messenger);
  }

  /** A request for a sector stops the frame; the controller has the answer before the next instruction */
  override executeMachineFrame(): FrameTerminationMode {
    if (this.card.infoPending) {
      this.frameCompleted = false;
      this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
      return FrameTerminationMode.Normal;
    }
    const result = super.executeMachineFrame();
    if (this.card.sync()) this.frameCompleted = false;
    return result;
  }

  attachSdUndoLog(log: SdUndoLog | undefined): void {
    this.card.attachUndoLog(log);
  }

  async revertSdWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    return this.card.revertWrites(entries, messenger);
  }

  // ==========================================================================================
  // The clock module: a DS1302 with a battery

  /** The host's time in ms; a test sets its own */
  clockNow: () => number = () => Date.now();

  /** The time follows this computer's clock at power-on; what a program sets holds until the next one */
  private setRtcTime(): void {
    if (!rc2014HasRtc(this.config)) return;
    const now = new Date(this.clockNow());
    const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds());
    this.rc2014.Ds1302SetTime(Math.max(0, Math.floor((local - Date.UTC(2000, 0, 1)) / 1000)));
  }

  private get rtcRam(): Uint8Array {
    return new Uint8Array(this.requireWasmV2Runtime().memoryBuffer, this.rc2014.Ds1302RamPtr(), RTC_RAM_SIZE);
  }

  /** The battery comes in: the time, and the RAM as the configuration kept it */
  private plugRtcBattery(): void {
    if (!rc2014HasRtc(this.config)) return;
    this.setRtcTime();
    const kept = String(this.config[MC_RC2014_RTC_RAM] ?? "");
    const ram = Uint8Array.from({ length: RTC_RAM_SIZE }, (_, i) => parseInt(kept.slice(i * 2, i * 2 + 2), 16) || 0);
    writeCoreBytes(this.requireWasmV2Runtime(), this.rtcRam, ram);
    this.rtcRamSeen = undefined;
  }

  private rtcRamSeen?: { hex: string; frame: number };

  /** The clock chip's RAM goes into the configuration once a program has finished writing it (RomWBW keeps its settings there) */
  takeConfigChanges(): MachineConfigSet | undefined {
    if (!this.wasmV2Runtime || !rc2014HasRtc(this.config)) return undefined;
    const hex = Array.from(this.rtcRam, (b) => b.toString(16).padStart(2, "0")).join("");
    if (hex === (this.config[MC_RC2014_RTC_RAM] ?? "0".repeat(2 * RTC_RAM_SIZE))) {
      this.rtcRamSeen = undefined;
      return undefined;
    }
    if (this.rtcRamSeen?.hex !== hex) this.rtcRamSeen = { hex, frame: this.frames };
    if (this.frames - this.rtcRamSeen.frame < RTC_RAM_FRAMES) return undefined;
    this.config[MC_RC2014_RTC_RAM] = hex;
    return { ...this.config };
  }

  // ==========================================================================================
  // The sound module. A machine without it has no sound at all, so it has neither of these two

  private readonly sound: Rc2014Sound;
  readonly audioMixer?: IAudioChannelMixer;
  /** The current frame's samples */
  readonly getAudioSamples?: () => AudioSample[];
  private readonly audioSamples: AudioSample[] = [];

  protected override onCorePoweredOn(): void {
    this.pushAudioSampleRate();
  }

  protected override onMachineProperty(_runtime: unknown, key: string): void {
    if (key === AUDIO_SAMPLE_RATE) this.pushAudioSampleRate();
  }

  private pushAudioSampleRate(): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate !== "number" || rate <= 0) return;
    this.rc2014.SetAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
  }

  private readAudioSamples(): AudioSample[] {
    const core = this.rc2014;
    const count = core.GetAudioSampleCount();
    const values = new Float64Array(this.requireWasmV2Runtime().memoryBuffer, core.AudioSamplesPtr(), count * 2);
    return readStereoSamples(values, count, this.audioSamples);
  }

  // ==========================================================================================
  // The Digital I/O module's buttons; its LEDs are the indicators 1-8

  /** The buttons held down, a bit each; undefined without the module */
  getDigitalButtons(): number | undefined {
    return this.wasmV2Runtime && this.hasDigitalIo ? this.rc2014.DigitalGetButtons() : undefined;
  }

  setDigitalButton(bit: number, down: boolean): void {
    const held = this.getDigitalButtons();
    if (held === undefined) return;
    this.rc2014.DigitalSetButtons(down ? held | (1 << bit) : held & ~(1 << bit));
  }

  // ==========================================================================================
  // The button

  getKeyCodeSet(): KeyCodeSet {
    return Rc2014KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return rc2014KeyMappings;
  }

  /** RESET starts the CPU again; the 68B50 and the terminal are not on its line (RP §3) */
  setKeyStatus(key: number, isDown: boolean): void {
    const runtime = this.wasmV2Runtime;
    if (runtime == null || key !== Rc2014KeyCode.Reset || !isDown) return;
    runtime.core.ResetLine();
    this.syncCpuFromWasmV2(runtime);
  }

  // ==========================================================================================
  // The terminal's settings

  override get terminalRows(): number {
    return this.config[MC_RC2014_TERMINAL] === "30" ? TERMINAL_ROWS_TALL : TERMINAL_ROWS;
  }

  protected get terminalColor(): TerminalColor | undefined {
    return this.config[MC_RC2014_TERMINAL_COLOR] as TerminalColor | undefined;
  }

  protected get backspaceDeletes(): boolean {
    return this.config[MC_RC2014_BACKSPACE] === "del";
  }

  // ==========================================================================================
  // The serial line's host half, with the second port of the SIO or the second 16C550 (`IAnyMachine`: `port` 1)

  get serialPorts(): readonly string[] | undefined {
    return rc2014HasPortB(this.profile.serial) ? ["A", "B"] : undefined;
  }

  /** The speed the program set in the serial chip */
  getSerialBaud(port = 0): number {
    if (!this.wasmV2Runtime) return 0;
    return port ? this.rc2014.BSerialGetBaud() : this.rc2014.SerialGetBaud();
  }

  protected override serialLine(port: number): SerialLine {
    if (!port) return super.serialLine(0);
    const core = this.rc2014;
    return {
      read: core.BSerialTxRead,
      write: core.BSerialRxWrite,
      pending: core.BSerialRxPending,
      clear: core.BSerialRxClear
    };
  }

  /** The panels' view (`Rc2014SerialPanel`, `Rc2014MemoryPanel`): no read here has a side effect */
  getRc2014State(): Rc2014State {
    const core = this.rc2014;
    const { serial } = this.profile;
    const hasSio = serial === RC2014_SERIAL.sio;
    const hasUart = rc2014HasUart(serial);
    const sio = (channel: number, from: number, count: number) =>
      Array.from({ length: count }, (_, n) => core.SioGetRegister(channel, from + n));
    const status = core.AciaGetStatus();
    // --- RTS, the characters received and the interrupt, as each chip has them
    const rtsHigh = (port: number) => {
      if (hasUart) return core.UartGetRegister(port, 12) !== 0;
      return (hasSio ? core.SioGetRegister(port, 13) : core.AciaGetRtsHigh()) !== 0;
    };
    const received = (port: number) => {
      if (hasUart) return core.UartGetRegister(port, 10);
      return hasSio ? core.SioGetRegister(port, 11) : status & 1;
    };
    const irq = () => {
      if (hasUart) return core.UartGetRegister(0, 13) !== 0;
      return (hasSio ? core.SioGetRegister(0, 16) : status & 0x80) !== 0;
    };
    const ports: Rc2014SerialPort[] = [
      {
        baud: core.SerialGetBaud(),
        rtsHigh: rtsHigh(0),
        received: received(0),
        waiting: core.SerialRxPending(),
        lost: core.SerialGetRxLost()
      }
    ];
    if (rc2014HasPortB(serial)) {
      ports.push({
        baud: core.BSerialGetBaud(),
        rtsHigh: rtsHigh(1),
        received: received(1),
        waiting: core.BSerialRxPending(),
        lost: core.BSerialGetRxLost()
      });
    }
    return {
      irqLine: irq(),
      ports,
      acia: serial === RC2014_SERIAL.acia ? { control: core.AciaGetControl(), status } : undefined,
      uarts: hasUart
        ? ports.map((_, chip) => {
            const reg = (n: number) => core.UartGetRegister(chip, n);
            return {
              interrupts: reg(1),
              cause: reg(2),
              fifo: reg(8),
              line: reg(3),
              modem: reg(4),
              lineStatus: reg(5),
              modemStatus: reg(6),
              divisor: reg(9),
              sending: reg(11)
            };
          })
        : undefined,
      sio: hasSio
        ? {
            channels: [0, 1].map((ch) => ({ write: sio(ch, 0, 8), read: sio(ch, 8, 3) })),
            vector: core.SioGetRegister(1, 10),
            underService: core.SioGetRegister(0, 14),
            syncModes: core.SioGetRegister(0, 15)
          }
        : undefined,
      memory: this.memoryState,
      card: this.profile.compactFlash ? this.cardState : undefined
    };
  }

  private get memoryState(): Rc2014State["memory"] {
    const { memory, romBank, romPages, page, windows } = this.memoryView;
    const zed = memory === RC2014_MEMORY.zed;
    const labels = this.getCurrentPartitionLabels();
    const map: Rc2014State["memory"]["map"] = [];
    labels.forEach((label, slot) => {
      const start = slot * 0x2000;
      const part = map.at(-1);
      // --- A 16K window of the Zed is a part of its own, also beside one with the same page
      if (part && (part.label ?? "-") === label && !(zed && slot % 2 === 0)) part.end = start + 0x1fff;
      else map.push({ start, end: start + 0x1fff, label: label === "-" ? undefined : label });
    });
    return {
      page: zed || rc2014HasPageRegister(memory) ? page : undefined,
      windows: zed ? [...windows!] : undefined,
      romBank,
      romPages,
      map
    };
  }

  private get cardState(): Rc2014State["card"] {
    const core = this.rc2014;
    const reg = (n: number) => core.CfGetRegister(n);
    return {
      sectors: core.CfGetSectors(),
      isProtected: core.CfGetProtected() !== 0,
      lba: reg(3) | (reg(4) << 8) | (reg(5) << 16) | ((reg(6) & 0x0f) << 24),
      count: reg(2),
      position: reg(10),
      eightBit: reg(9) !== 0,
      status: reg(7),
      error: reg(1)
    };
  }

  /** The Machine menu's settings that a running machine takes (`rc2014-menus.ts`): `setting:value` */
  override async executeCustomCommand(command: string): Promise<any> {
    const [name, value] = command.split(":");
    switch (name) {
      case "color":
        this.config[MC_RC2014_TERMINAL_COLOR] = value;
        if (this.wasmV2Runtime) this.pushTerminalColor();
        return;
      case "backspace":
        this.config[MC_RC2014_BACKSPACE] = value;
        return;
      case "bank":
        // --- The jumpers, `bank:<bank>:<window in K>`: the CPU sees another bank from the next RESET on (plan §3.6)
        this.config[MC_RC2014_ROM_BANK] = Number(value) || 0;
        this.config[MC_RC2014_ROM_PAGE] = Number(command.split(":")[2]) || 8;
        if (this.wasmV2Runtime && !this.programInRom) this.pushRomWindow();
        return;
      case "protect":
        this.config[MC_RC2014_CF_PROTECT] = value === "on";
        this.card.pushWriteProtection();
        return;
      case "romChip":
        // --- For a file: what the user's own chip holds, not a program that Run left in the socket
        return this.programInRom || !this.wasmV2Runtime ? undefined : this.romChip();
      case "run":
        this.config[MC_RC2014_RUN] = value;
        return;
      case "flow":
        this.config[MC_RC2014_FLOW] = value;
        if (this.wasmV2Runtime) this.pushFlowControl();
        return;
    }
  }

  // ==========================================================================================
  // Partitions (`rc2014Partitions.ts`)

  /** What the CPU sees now */
  get memoryView(): Rc2014MemoryView {
    const { memory } = this.profile;
    if (!this.wasmV2Runtime) {
      const { bank, pages } = this.configuredRomWindow;
      return { memory, romBank: bank, romPages: pages, page: false };
    }
    const core = this.rc2014;
    return {
      memory,
      romBank: core.GetRomBank(),
      romPages: core.GetRomPages(),
      page: core.GetPage() !== 0,
      windows: [0, 1, 2, 3].map((w) => core.GetWindowPage(w))
    };
  }

  override getPartition(address: number): number | undefined {
    return rc2014PartitionOf(address & 0xffff, this.memoryView);
  }

  /** The partition each 8K slot shows */
  override getCurrentPartitions(): number[] {
    const view = this.memoryView;
    return [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => rc2014PartitionOf(slot * 0x2000, view) ?? RC2014_PARTITION_NONE);
  }

  override getCurrentPartitionLabels(): string[] {
    const labels = this.getPartitionLabels();
    return this.getCurrentPartitions().map((p) => labels[p] ?? "-");
  }

  override getPartitionLabels(): Record<number, string> {
    return rc2014PartitionLabels(this.memoryView);
  }

  override parsePartitionLabel(label: string): number | undefined {
    const wanted = label.trim().toUpperCase();
    const found = Object.entries(this.getPartitionLabels()).find(([, value]) => value === wanted);
    return found && Number(found[0]);
  }

  /** A partition's bytes from the core's store */
  override getMemoryPartition(index: number): Uint8Array {
    const range = rc2014PartitionRange(index);
    if (!range) return new Uint8Array(0x2000).fill(0xff);
    return this.requireWasmV2Runtime().memory.subarray(range.start, range.start + range.size);
  }

  // ==========================================================================================
  // Running a program (plan §3.7): through the monitor, or as the ROM chip

  /** The program waits for a key: what `shows` looks for has stood on the terminal for a while */
  private waitFor(shows: () => boolean, maxFrames: number, failure: () => string): CodeInjectionFlow[number] {
    let since: number | undefined;
    const until = () => {
      if (!shows()) {
        since = undefined;
        return false;
      }
      since ??= this.frames;
      return this.frames - since >= PROMPT_FRAMES;
    };
    return { type: "WaitFor", until, maxFrames, failure };
  }

  /**
   * @param code The program: where it was assembled says how it runs. Without one (the unit tests), through the monitor
   */
  async getCodeInjectionFlow(model: string, _additionalInfo?: any, code?: CodeToInject): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    if (code && this.runsUnderCpm) return this.cpmFlow();
    const placed = code && this.place(code);
    // --- The Zed starts without RAM, and the monitor does not page any in
    if (!this.profile.runsMonitor && placed?.target === "ram") throw new Error(rc2014RunRefusal(this.profile));
    // --- With the chip in its socket the machine starts from power-on, and that is at the program's first instruction
    if (placed?.target === "rom") return [{ type: "Inject" }];
    const { bank, pages } = this.configuredRomWindow;
    if (!this.chosenRom || !isRc2014Monitor(this.chosenRom, bank, pages)) {
      throw new Error(rc2014RunRefusal(this.profile));
    }
    if (this.programInRom || this.card.getProgramDrive()) {
      this.card.setProgram(undefined);
      this.plugChosenRom();
      this.hardReset();
    }
    return [
      this.waitFor(() => this.cursorLine === MONITOR_PROMPT, MONITOR_BOOT_FRAMES, () => t("emu.rc2014.run.noPrompt")),
      { type: "Inject" },
      {
        type: "TypeText",
        text: (c) => `G ${(c ? this.place(c).entry : 0x8000).toString(16).toUpperCase().padStart(4, "0")}\n`
      },
      { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
      { type: "KeepPc" }
    ];
  }

  private get runsUnderCpm(): boolean {
    return rc2014RunsUnderCpm(this.profile, this.config);
  }

  /**
   * CP/M starts from the user's card, by the software in the ROM window, and starts the program from the drive that Klive
   * puts in the place of the card's last one (plan §9 (g))
   */
  private cpmFlow(): CodeInjectionFlow {
    const loader = this.chosenRom && rc2014CpmLoaderOf(this.chosenRom, this.configuredRomWindow);
    if (!loader) throw new Error(t("emu.rc2014.run.needsCpmRom"));
    const noStart = () => t("emu.rc2014.run.noCpm");
    const shows = (text: string) => () => this.getTerminalText().some((line) => line.includes(text));
    const answer = (question: string, text: string): CodeInjectionFlow => [
      this.waitFor(shows(question), MONITOR_BOOT_FRAMES, noStart),
      { type: "TypeText", text }
    ];
    const start: CodeInjectionFlow =
      loader === "monitor"
        ? [
            this.waitFor(() => this.cursorLine === MONITOR_PROMPT, MONITOR_BOOT_FRAMES, noStart),
            { type: "TypeText", text: "CPM\n" }
          ]
        : [...answer("Press [SPACE]", " "), ...answer("Type ? for options", "X"), ...answer("Boot CP/M?", "Y")];
    const cpmWaits = () => {
      // --- The app has yet to say which card is in the slot
      if (this.card.infoPending) return false;
      if (!this.card.getProgramDrive()) throw new Error(t("emu.rc2014.run.needsCard"));
      return CPM_PROMPT.test(this.cursorLine);
    };
    return [
      { type: "Inject" },
      ...start,
      this.waitFor(cpmWaits, CPM_BOOT_FRAMES, noStart),
      {
        type: "TypeText",
        text: () => {
          this.card.programStarted();
          return `${cpmDriveLetter(this.card.getProgramDrive()!.partition)}${CPM_PROGRAM_NAME}\n`;
        }
      },
      { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
      { type: "KeepPc" }
    ];
  }

  private place(code: CodeToInject) {
    const placed = placeRc2014Code(code.segments, code.entryAddress, this.profile.maxRomPages * 0x2000);
    if (isRc2014PlacementProblem(placed)) throw new Error(describeRc2014PlacementProblem(placed));
    return placed;
  }

  /** The Inject command: the bytes into the RAM as it is; nothing restarts, and nothing writes a ROM */
  injectCode(codeToInject: CodeToInject): void {
    if (this.runsUnderCpm) {
      this.comImage(codeToInject);
      this.writeSegments(codeToInject);
      return;
    }
    if (this.place(codeToInject).target === "rom") throw new Error(t("emu.rc2014.code.injectRom"));
    this.writeSegments(codeToInject);
  }

  /** Into RAM where it was assembled; or, a program for 0000h, into the ROM socket, and the machine starts with it */
  injectCodeToRun(codeToInject: CodeToInject): number {
    if (this.runsUnderCpm) {
      const data = this.comImage(codeToInject);
      if (this.programInRom) this.plugChosenRom();
      this.hardReset();
      this.card.setProgram({ name: `${CPM_PROGRAM_NAME}.COM`, kind: "code", data });
      return CPM_PROGRAM_START;
    }
    const placed = this.place(codeToInject);
    if (placed.target === "rom") {
      const image = rc2014RomImage(placed);
      this.keepWrittenChip();
      this.plugRom(image);
      this.rc2014.SetRomBank(0, image.length / 0x2000);
      this.programInRom = true;
      this.hardReset();
    } else {
      this.writeSegments(codeToInject);
    }
    return placed.entry;
  }

  private comImage(code: CodeToInject): Uint8Array {
    const com = rc2014ComImage(code.segments, code.entryAddress);
    if ("code" in com) throw new Error(describeRc2014PlacementProblem(com));
    return com;
  }

  private writeSegments(codeToInject: CodeToInject): void {
    for (const { startAddress, emittedCode } of codeToInject.segments) {
      emittedCode.forEach((value, i) => this.doWriteMemory((startAddress + i) & 0xffff, value));
    }
  }
}
