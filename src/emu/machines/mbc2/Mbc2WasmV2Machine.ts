import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { IoPortMap } from "@common/ioLog/ioLog";
import type { TypedKey } from "@common/input/typedKey";
import type { SerialByte } from "@common/serial/serialTypes";
import type { Z80BoardWasmRuntime } from "../z80board/z80BoardWasmLoader";
import type { SdRevertResult, SdUndoEntry, SdUndoLog } from "@emu/machines/reverse/SdUndoLog";
import type { Mbc2WasmV2LoaderOptions, Mbc2WasmV2Runtime } from "./wasm/Mbc2WasmV2Loader";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import {
  MC_MBC2_AUTOEXEC,
  MC_MBC2_BACKSPACE,
  MC_MBC2_BAUD,
  MC_MBC2_BOOT,
  MC_MBC2_CLOCK,
  MC_MBC2_DISK_SET,
  MC_MBC2_FLOW,
  MC_MBC2_GPIO,
  MC_MBC2_PRINTER,
  MC_MBC2_RTC,
  MC_MBC2_RUN,
  MC_MBC2_RX_BUFFER,
  MC_MBC2_SD_PROTECT,
  MC_MBC2_TERMINAL,
  MC_MBC2_TERMINAL_COLOR
} from "@common/machines/constants";
import { bootModeCode, diskSetOf, MBC2_BOOT_MODES } from "@common/mbc2/bootModes";
import {
  describeMbc2PlacementProblem,
  isMbc2PlacementProblem,
  MBC2_CPM_PROGRAM,
  MBC2_CPM_START,
  mbc2ComImage,
  mbc2ProgramDisk,
  placeMbc2Code
} from "@common/mbc2/codePlacement";
import { IOS_NO_OPERATION, iosOperation } from "@common/mbc2/iosOperations";
import { MBC2_BOOT_FILE_BASE, MBC2_PROGRAM_DISK_FILE, mbc2CardFileName } from "@common/mbc2/cardFiles";
import { t } from "@common/i18n/i18n";
import type { CpuState, Mbc2IosState } from "@common/messaging/EmuApi";
import { MBC2_PORT_MAP } from "@common/mbc2/portMap";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { Z80BoardWasmMachine } from "../z80board/Z80BoardWasmMachine";
import { loadMbc2WasmV2 } from "./wasm/Mbc2WasmV2Loader";
import { bytesOfPastedText, bytesOfTypedKey } from "./mbc2Typing";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { Mbc2Card } from "./Mbc2Card";
import { Mbc2KeyCode, mbc2KeyMappings } from "./Mbc2KeyCode";
import {
  MBC2_BAUD_RATES,
  MBC2_CLOCK_HIGH,
  MBC2_CLOCK_LOW,
  MBC2_DEFAULT_BAUD,
  MBC2_CELL_HEIGHT,
  MBC2_SCREEN_WIDTH,
  MBC2_TERMINAL_COLORS,
  MBC2_TERMINAL_COLUMNS,
  MBC2_TERMINAL_PAPER,
  MBC2_TERMINAL_ROWS,
  MBC2_UTERM_ROWS,
  type Mbc2TerminalColor,
  mbc2TactsInFrame
} from "./mbc2MachineInfo";
import {
  MBC2_PARTITION_COMMON,
  MBC2_PARTITION_LABELS,
  MBC2_PARTITION_SIZE,
  mbc2PartitionBase,
  mbc2PartitionOf
} from "./mbc2Partitions";

/** `MBC2_BOOT_NO_CARD` (`mbc2-boot.c`): the boot file cannot be read, and IOS waits for a key */
const BOOT_STATE_NO_CARD = 4;
const SYSFLAG_LAST_RX_EMPTY = 0x08;
/** CP/M's prompt, also with a user number, as some command processors show it */
const CPM_PROMPT = /^[A-P]\d*>$/;
/** How long the prompt must stand, and how long CP/M may take to show it, in 20 ms frames */
const CPM_PROMPT_FRAMES = 10;
const CPM_BOOT_FRAMES = 1500;

/**
 * The Z80-MBC2 on its WASM core (`wasm/mbc2/`, plan `dev/plans/Z80_MBC2_PLAN.md`). Everything a Z80 board shares is
 * `Z80BoardWasmMachine`; this class is the board's own: the settings IOS keeps in its EEPROM, the serial line, the
 * banks, the two buttons and the program IOS boots.
 *
 * Its screen is the serial terminal in the core (`common/wasm/vt-terminal.c`), and its keyboard sends characters. The board
 * has no ROM: Run gives IOS the program to boot (`mbc2-boot.c`).
 */
export class Mbc2WasmV2Machine extends Z80BoardWasmMachine {
  declare wasmV2Runtime?: Mbc2WasmV2Runtime;

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: Mbc2WasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, { ...(modelInfo?.config ?? {}), ...(config ?? {}) }, messenger, "mbc2");
    this.reset();
  }

  // ==========================================================================================
  // The board

  protected loadCore(): Promise<Mbc2WasmV2Runtime> {
    return loadMbc2WasmV2(this.wasmV2LoaderOptions);
  }

  /** The clock the configuration asks for; anything but 8 MHz is 4 MHz, as IOS reads its EEPROM (RP §9) */
  get configuredClock(): number {
    return Number(this.config[MC_MBC2_CLOCK]) === MBC2_CLOCK_HIGH ? MBC2_CLOCK_HIGH : MBC2_CLOCK_LOW;
  }

  /** The line speed the configuration asks for; an unknown one is 115200, as IOS has it (RP §9) */
  get configuredBaud(): number {
    const baud = Number(this.config[MC_MBC2_BAUD]);
    return (MBC2_BAUD_RATES as readonly number[]).includes(baud) ? baud : MBC2_DEFAULT_BAUD;
  }

  /** The settings IOS keeps, pushed into the core before power-on */
  protected async configureCore(_runtime: Z80BoardWasmRuntime<string>): Promise<void> {
    const core = this.mbc2;
    core.SetClockFrequency(this.configuredClock);
    core.SetAutoExec(this.config[MC_MBC2_AUTOEXEC] ? 1 : 0);
    core.SetBootMode(bootModeCode(this.config[MC_MBC2_BOOT]));
    core.SetDiskSet(diskSetOf(this.config[MC_MBC2_DISK_SET]));
    core.SetGpioPresent(this.config[MC_MBC2_GPIO] ? 1 : 0);
    // --- After the expander, whose pins it takes
    core.SetPrinterPresent(this.config[MC_MBC2_PRINTER] ? 1 : 0);
    this.pushRtc();
    core.SerialSetBaud(this.configuredBaud);
    // --- "none" is the board's own behaviour: a character that finds the buffer full is lost (plan D9)
    core.SerialSetPaced(this.config[MC_MBC2_FLOW] === "none" ? 0 : 1);
    core.SerialSetRxBuffer(Number(this.config[MC_MBC2_RX_BUFFER]) === 64 ? 64 : 128);
    // --- The uTerm answers no questions about itself (RP §11)
    core.TerminalConfigure(this.terminalRows, this.isUTerm ? 0 : 1);
    this.pushTerminalColor();
  }

  /** Local time in ms, the clock module's; a test sets its own */
  clockNow: () => number = () => Date.now();

  /** The clock module follows this computer's clock at every RESET, and runs on machine time in between */
  private pushRtc(): void {
    const now = new Date(this.clockNow());
    const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds());
    this.mbc2.SetRtc(this.config[MC_MBC2_RTC] === false ? 0 : 1, Math.max(0, Math.floor((local - Date.UTC(2000, 0, 1)) / 1000)));
  }

  override reset(): void {
    if (this.wasmV2Runtime) this.pushRtc();
    super.reset();
  }

  protected defaultClockFrequency(): number {
    return this.configuredClock;
  }

  protected defaultTactsInFrame(): number {
    return mbc2TactsInFrame(this.configuredClock);
  }

  /** The core's functions, with the Z80-MBC2's own */
  get mbc2(): Mbc2WasmV2Runtime["core"] {
    return (this.requireWasmV2Runtime() as Mbc2WasmV2Runtime).core;
  }

  /** The board has no ROM */
  getRomFlags(): boolean[] {
    return new Array(8).fill(false);
  }

  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [{ startAddress: 0x0000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
  }

  getIoPortMap(): IoPortMap {
    return MBC2_PORT_MAP;
  }

  /** The I/O log has one row for a sector's 512 bytes; with `on`, one for each */
  setIoLogEachByte(on: boolean): void {
    if (this.wasmV2Runtime) this.mbc2.IoLogSetEachByte(on ? 1 : 0);
  }

  /** The Z80 stands at 0000h while IOS holds it in reset: a breakpoint there is for the program */
  protected override shouldStopAtBreakpoint(instructionsExecuted: number): boolean {
    return this.mbc2.GetCpuHeld() === 0 && super.shouldStopAtBreakpoint(instructionsExecuted);
  }

  /** The Z80 executes nothing while IOS boots: its registers say nothing then */
  override getCpuState(): CpuState {
    const state = super.getCpuState();
    return this.wasmV2Runtime && this.mbc2.GetCpuHeld() !== 0 ? { ...state, inReset: true } : state;
  }

  /** The IOS panel's view (`Mbc2IosPanel`): no read here has a side effect */
  getMbc2IosState(): Mbc2IosState {
    const core = this.mbc2;
    const irq = core.GetIrqState();
    const disk = core.GetDiskState() >>> 0;
    const file = core.GetDiskFile() >>> 0;
    const opcode = core.GetOpcode();
    return {
      held: core.GetCpuHeld() !== 0,
      operation: opcode === IOS_NO_OPERATION ? undefined : { code: opcode, name: iosOperation(opcode)?.name },
      bytesDone: core.GetByteCount(),
      bank: core.GetOsBank(),
      cardMounted: core.GetCardMounted() !== 0,
      disk: file === 0xffffffff ? undefined : { name: diskNameOf(file), size: core.GetDiskFileSize() },
      track: disk & 0xffff,
      sector: (disk >>> 16) & 0xff,
      diskError: disk >>> 24,
      irqEnabled: irq & 0x03,
      irqCauses: (irq >> 4) & 0x03,
      irqLine: (irq & 0x100) !== 0,
      tickPeriod: core.GetTickPeriod(),
      baud: core.SerialGetBaud(),
      rxWaiting: core.SerialGetRxCount(),
      rxLost: core.SerialGetRxLost(),
      txFree: core.SerialGetTxFree(),
      sysFlags: core.GetSysFlags(),
      userLed: core.GetUserLed() !== 0,
      // --- Seconds since 2000 in local time; 0 without the clock module
      rtc: core.GetRtc() || undefined,
      gpio: this.config[MC_MBC2_GPIO]
        ? [0, 1].map((port) => ({ pins: core.GetGpioPins(port), inputs: core.GetGpioDirection(port) }))
        : undefined,
      clockHz: core.GetBaseClockFrequency()
    };
  }

  // ==========================================================================================
  // The port expander's pins

  /** What the printer adapter printed since the last call */
  takePrinted(): Uint8Array | undefined {
    if (!this.wasmV2Runtime) return undefined;
    const core = this.mbc2;
    const count = core.GetPrinterPending();
    if (count === 0) return undefined;
    const data = Uint8Array.from({ length: count }, (_, i) => core.GetPrinterByte(i));
    core.SetPrinterTaken(count);
    return data;
  }

  /** The panel's switches connect pins to ground: a 1 in `grounded`, port A in the low byte, B in the high */
  getGpioPanel(): { pins: number; inputs: number; grounded: number } | undefined {
    if (!this.wasmV2Runtime || !this.config[MC_MBC2_GPIO] || this.config[MC_MBC2_PRINTER]) return undefined;
    const core = this.mbc2;
    return {
      pins: core.GetGpioPins(0) | (core.GetGpioPins(1) << 8),
      inputs: core.GetGpioDirection(0) | (core.GetGpioDirection(1) << 8),
      grounded: core.GetGpioDriven(0) | (core.GetGpioDriven(1) << 8)
    };
  }

  /** Connects a pin (0-7 GPA0-GPA7, 8-15 GPB0-GPB7) to ground, or lets it go */
  toggleGpioSwitch(pin: number): void {
    if (!this.wasmV2Runtime) return;
    const port = pin >> 3;
    this.mbc2.SetGpioInputs(port, this.mbc2.GetGpioDriven(port) ^ (1 << (pin & 7)), 0);
  }

  // ==========================================================================================
  // The buttons

  getKeyCodeSet(): KeyCodeSet {
    return Mbc2KeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return mbc2KeyMappings;
  }

  /** RESET restarts IOS, which boots again; USER is read by programs and, at a RESET, by IOS */
  setKeyStatus(key: number, isDown: boolean): void {
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    if (key === Mbc2KeyCode.User) {
      runtime.core.SetUserKey(isDown ? 1 : 0);
    } else if (key === Mbc2KeyCode.Reset && isDown) {
      this.pushRtc();
      runtime.core.ResetLine();
      this.syncCpuFromWasmV2(runtime);
    }
  }

  // ==========================================================================================
  // The terminal: the picture and the keyboard

  private get isUTerm(): boolean {
    return this.config[MC_MBC2_TERMINAL] === "uterm";
  }

  get terminalRows(): number {
    return this.isUTerm ? MBC2_UTERM_ROWS : MBC2_TERMINAL_ROWS;
  }

  private pushTerminalColor(): void {
    const colors = MBC2_TERMINAL_COLORS[this.config[MC_MBC2_TERMINAL_COLOR] as Mbc2TerminalColor] ?? MBC2_TERMINAL_COLORS.green;
    this.mbc2.TerminalSetColours(colors.normal, colors.bold, MBC2_TERMINAL_PAPER);
  }

  get screenWidthInPixels(): number {
    return MBC2_SCREEN_WIDTH;
  }

  get screenHeightInPixels(): number {
    return this.terminalRows * MBC2_CELL_HEIGHT;
  }

  /** The text goes to the screen's edge: the glass around it is dark */
  getScreenSurroundColor(): number {
    return MBC2_TERMINAL_PAPER;
  }

  /** The terminal as it is now, drawn on request: a state restored or a step back shows at once */
  getPixelBuffer(): Uint32Array {
    const size = this.screenWidthInPixels * this.screenHeightInPixels;
    const runtime = this.wasmV2Runtime;
    if (!runtime) return new Uint32Array(size).fill(MBC2_TERMINAL_PAPER);
    this.mbc2.TerminalRender();
    return new Uint32Array(runtime.memoryBuffer, this.mbc2.TerminalPixelsPtr(), size);
  }

  /** The picture is always the terminal's present one: there is no beam to be ahead of */
  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    return this.getPixelBuffer();
  }

  /** The text on the screen, a string per row without the blanks at its end; line drawing and symbols show as `?` */
  getTerminalText(): string[] {
    const runtime = this.requireWasmV2Runtime();
    const cells = new Uint8Array(runtime.memoryBuffer, this.mbc2.TerminalGlyphPtr(), this.terminalRows * MBC2_TERMINAL_COLUMNS);
    return Array.from({ length: this.terminalRows }, (_, row) =>
      Array.from(cells.subarray(row * MBC2_TERMINAL_COLUMNS, (row + 1) * MBC2_TERMINAL_COLUMNS), (g) =>
        g < 0x20 ? "?" : String.fromCharCode(g)
      )
        .join("")
        .trimEnd()
    );
  }

  /** The terminal's keyboard sends what the user typed (plan §3.2) */
  readonly keyboardMode = "characters";

  typeKey(key: TypedKey): boolean {
    if (!this.wasmV2Runtime) return false;
    const bytes = bytesOfTypedKey(key, this.mbc2.TerminalGetModes(), this.config[MC_MBC2_BACKSPACE] === "del");
    if (!bytes) return false;
    this.serialSend(bytes);
    return true;
  }

  pasteText(text: string): boolean {
    const bytes = bytesOfPastedText(text);
    return this.serialSend(bytes) === bytes.length;
  }

  /** The Machine menu's settings that a running board takes (`mbc2-menus.ts`): `setting:value` */
  override async executeCustomCommand(command: string): Promise<any> {
    const [name, value] = command.split(":");
    switch (name) {
      case "color":
        this.config[MC_MBC2_TERMINAL_COLOR] = value;
        if (this.wasmV2Runtime) this.pushTerminalColor();
        return;
      case "backspace":
        this.config[MC_MBC2_BACKSPACE] = value;
        return;
      case "flow":
        this.config[MC_MBC2_FLOW] = value;
        if (this.wasmV2Runtime) this.mbc2.SerialSetPaced(value === "none" ? 0 : 1);
        return;
      // --- IOS reads these two from its EEPROM at a RESET
      case "baud":
        this.config[MC_MBC2_BAUD] = Number(value);
        if (this.wasmV2Runtime) this.mbc2.SerialSetBaud(this.configuredBaud);
        return;
      case "clock":
        this.config[MC_MBC2_CLOCK] = Number(value);
        if (this.wasmV2Runtime) this.mbc2.SetClockFrequency(this.configuredClock);
        return;
      case "autoexec":
        this.config[MC_MBC2_AUTOEXEC] = value === "1";
        if (this.wasmV2Runtime) this.mbc2.SetAutoExec(value === "1" ? 1 : 0);
        return;
      // --- A mode picked here takes the place of a program Run left, as one picked on the terminal does
      case "boot":
        this.config[MC_MBC2_BOOT] = value;
        if (this.wasmV2Runtime) {
          this.mbc2.SetBootMode(bootModeCode(value));
          this.mbc2.SetBootProgram(0, 0);
          this.card.setProgramDisk(undefined);
        }
        return;
      case "diskset":
        this.config[MC_MBC2_DISK_SET] = diskSetOf(value);
        if (this.wasmV2Runtime) this.mbc2.SetDiskSet(diskSetOf(value));
        return;
      case "card":
        this.card.changed();
        return;
      case "run":
        this.config[MC_MBC2_RUN] = value;
        return;
      // --- The main process, which writes the files, reads this one
      case "protect":
        this.config[MC_MBC2_SD_PROTECT] = value === "1";
        return;
      // --- RESET with USER held, in one step
      case "bootmenu":
        if (this.wasmV2Runtime) {
          this.mbc2.WantBootMenu();
          this.setKeyStatus(Mbc2KeyCode.Reset, true);
        }
        return;
    }
  }

  /**
   * What the user changed in IOS's menu on the terminal since the last call: the board keeps it in its EEPROM, Klive in
   * the machine's configuration (plan G5). Returns the whole configuration, or undefined when nothing changed.
   */
  takeConfigChanges(): MachineConfigSet | undefined {
    if (!this.wasmV2Runtime) return undefined;
    const core = this.mbc2;
    const changes: MachineConfigSet = {};
    const mode = core.GetBootMode();
    if (mode !== bootModeCode(this.config[MC_MBC2_BOOT])) changes[MC_MBC2_BOOT] = MBC2_BOOT_MODES[mode];
    const set = core.GetDiskSet();
    if (set !== diskSetOf(this.config[MC_MBC2_DISK_SET])) changes[MC_MBC2_DISK_SET] = set;
    const autoExec = core.GetAutoExec() !== 0;
    if (autoExec !== !!this.config[MC_MBC2_AUTOEXEC]) changes[MC_MBC2_AUTOEXEC] = autoExec;
    if (core.GetKeptClock() !== this.configuredClock) changes[MC_MBC2_CLOCK] = core.GetKeptClock();
    if (core.GetKeptBaud() !== this.configuredBaud) changes[MC_MBC2_BAUD] = core.GetKeptBaud();
    if (Object.keys(changes).length === 0) return undefined;
    Object.assign(this.config, changes);
    return { ...this.config };
  }

  // ==========================================================================================
  // The SD card (`Mbc2Card.ts`): IOS's requests, as frame commands

  readonly card = new Mbc2Card({ getRuntime: () => this.wasmV2Runtime });

  protected override hostRequestPending(): boolean {
    return !!this.card.sync();
  }

  override getFrameCommand(): any {
    return this.card.frameCommand;
  }

  override setFrameCommand(command: any): void {
    this.card.frameCommand = command;
  }

  override async processFrameCommand(messenger?: MessengerBase): Promise<void> {
    if (messenger) await this.card.process(messenger);
  }

  /** A request for the card stops the frame; the controller has the answer before the next instruction */
  override executeMachineFrame(): FrameTerminationMode {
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
  // The serial line (`mbc2-serial.c`), as the Serial Terminal's API has it

  /** The bytes the machine sent since the last call */
  serialReceive(): SerialByte[] {
    if (!this.wasmV2Runtime) return [];
    const out: SerialByte[] = [];
    for (let v = this.mbc2.SerialTxRead() >>> 0; v !== 0xffffffff; v = this.mbc2.SerialTxRead() >>> 0) {
      out.push({ value: v });
    }
    return out;
  }

  /** Queues bytes for the machine; returns how many the queue took */
  serialSend(bytes: ArrayLike<number>): number {
    if (!this.wasmV2Runtime) return 0;
    let sent = 0;
    while (sent < bytes.length && this.mbc2.SerialRxWrite(bytes[sent] & 0xff)) sent++;
    return sent;
  }

  /** Bytes queued that IOS has not received yet */
  serialPending(): number {
    return this.wasmV2Runtime ? this.mbc2.SerialRxPending() : 0;
  }

  serialClear(): void {
    if (this.wasmV2Runtime) this.mbc2.SerialRxClear();
  }

  getSerialBaud(): number {
    return this.wasmV2Runtime ? this.mbc2.SerialGetBaud() : this.configuredBaud;
  }

  // ==========================================================================================
  // Partitions (`mbc2Partitions.ts`): the OS banks and the common bank

  override getSelectedRamBank(): number {
    return this.wasmV2Runtime ? this.mbc2.GetOsBank() : 0;
  }

  override getPartition(address: number): number | undefined {
    return mbc2PartitionOf(address & 0xffff, this.getSelectedRamBank());
  }

  /** The partition each 8K slot shows */
  override getCurrentPartitions(): number[] {
    return [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => (slot < 4 ? this.getSelectedRamBank() : MBC2_PARTITION_COMMON));
  }

  override getCurrentPartitionLabels(): string[] {
    return this.getCurrentPartitions().map((p) => MBC2_PARTITION_LABELS[p]);
  }

  override getPartitionLabels(): Record<number, string> {
    return { ...MBC2_PARTITION_LABELS };
  }

  override parsePartitionLabel(label: string): number | undefined {
    const wanted = label.trim().toUpperCase();
    const found = Object.entries(MBC2_PARTITION_LABELS).find(([, value]) => value === wanted);
    return found && Number(found[0]);
  }

  /** A partition's 32K from the core's store */
  override getMemoryPartition(index: number): Uint8Array {
    const base = mbc2PartitionBase(index);
    if (base === undefined) return new Uint8Array(MBC2_PARTITION_SIZE).fill(0xff);
    return this.requireWasmV2Runtime().memory.subarray(base, base + MBC2_PARTITION_SIZE);
  }

  // ==========================================================================================
  // The program IOS boots

  /**
   * Gives IOS a program to boot, from the next RESET on: it is loaded into OS bank 0 and the common bank, with
   * `JP entry` at 0000h when the entry is elsewhere (`mbc2-boot.c`). Without segments, the program is taken away.
   */
  setBootProgram(segments: readonly { startAddress: number; emittedCode: ArrayLike<number> }[], entry: number): void {
    const runtime = this.requireWasmV2Runtime();
    const core = this.mbc2;
    const image = new Uint8Array(core.GetBootImageCapacity());
    const map = new Uint8Array(core.GetBootMapCapacity());
    let size = 0;
    for (const { startAddress, emittedCode } of segments) {
      for (let i = 0; i < emittedCode.length; i++) {
        const address = (startAddress + i) & 0xffff;
        image[address] = emittedCode[i];
        map[address >> 3] |= 1 << (address & 7);
      }
      size += emittedCode.length;
    }
    writeCoreBytes(runtime, new Uint8Array(runtime.memoryBuffer, core.BootImagePtr(), image.length), image);
    writeCoreBytes(runtime, new Uint8Array(runtime.memoryBuffer, core.BootMapPtr(), map.length), map);
    core.SetBootProgram(entry & 0xffff, size > 0 ? 1 : 0);
    this.card.setProgramDisk(undefined);
  }

  /** Where Run starts a program: under CP/M 2.2, or on the bare board */
  private get runsUnderCpm(): boolean {
    return this.config[MC_MBC2_RUN] === "cpm";
  }

  /** The line the cursor is on, up to it */
  private get cursorLine(): string {
    const cursor = this.mbc2.TerminalGetCursor();
    return (this.getTerminalText()[(cursor >> 8) & 0xff] ?? "").padEnd(cursor & 0xff).slice(0, cursor & 0xff);
  }

  /** CP/M waits for a command: its prompt has stood before the cursor for a while, and it found no character to read */
  private cpmPromptWatch(): () => boolean {
    let since: number | undefined;
    return () => {
      const core = this.mbc2;
      if (core.GetCpuHeld() !== 0 && core.GetBootState() === BOOT_STATE_NO_CARD) throw new Error(t("emu.mbc2.run.noCpm"));
      if (core.GetCpuHeld() !== 0 || !CPM_PROMPT.test(this.cursorLine) || !(core.GetSysFlags() & SYSFLAG_LAST_RX_EMPTY)) {
        since = undefined;
        return false;
      }
      since ??= this.frames;
      return this.frames - since >= CPM_PROMPT_FRAMES;
    };
  }

  /** Types a line on the terminal, for a flow (`TypeText`) */
  typeText(text: string): void {
    this.pasteText(text);
  }

  /**
   * IOS boots the program: Run is a power-on with it in the boot. The run to the entry ends the RESET and, for an entry
   * elsewhere, takes the `JP` at 0000h, so Debug begins at the program's first instruction.
   */
  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    if (this.runsUnderCpm) {
      // --- CP/M boots from the user's card and starts the program from Klive's own disk P:
      return [
        { type: "Inject" },
        { type: "WaitFor", until: this.cpmPromptWatch(), maxFrames: CPM_BOOT_FRAMES, failure: () => t("emu.mbc2.run.noPrompt") },
        { type: "TypeText", text: `P:${MBC2_CPM_PROGRAM}\n` },
        { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
        { type: "KeepPc" }
      ];
    }
    return [{ type: "Inject" }, { type: "ReachExecPoint", rom: 0, execPoint: "entry" }, { type: "KeepPc" }];
  }

  /** The Inject command: the bytes into the memory the Z80 sees now; nothing restarts */
  injectCode(codeToInject: CodeToInject): void {
    for (const { startAddress, emittedCode } of codeToInject.segments) {
      emittedCode.forEach((value, i) => this.doWriteMemory((startAddress + i) & 0xffff, value));
    }
  }

  injectCodeToRun(codeToInject: CodeToInject): number {
    if (this.runsUnderCpm) {
      const com = mbc2ComImage(codeToInject.segments, codeToInject.entryAddress);
      if ("code" in com) throw new Error(describeMbc2PlacementProblem(com));
      this.card.setProgramDisk(mbc2ProgramDisk(com));
      this.mbc2.SetCpmProgram(1);
      this.reset();
      return MBC2_CPM_START;
    }
    const placed = placeMbc2Code(codeToInject.segments, codeToInject.entryAddress);
    if (isMbc2PlacementProblem(placed)) throw new Error(describeMbc2PlacementProblem(placed));
    this.setBootProgram(placed.segments, placed.entry);
    this.reset();
    return placed.entry;
  }
}

/** A file IOS has open, by its name on the card; Klive's own disk P: has none there */
function diskNameOf(file: number): string {
  if (file === MBC2_PROGRAM_DISK_FILE) return `P: (${MBC2_CPM_PROGRAM}.COM)`;
  return mbc2CardFileName(file) ?? String(file % MBC2_BOOT_FILE_BASE);
}
