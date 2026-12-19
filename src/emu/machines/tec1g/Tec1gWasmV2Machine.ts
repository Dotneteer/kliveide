import type { Tec1gIoState } from "@common/messaging/EmuApi";
import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { CharacterLcdState, FrontPanel } from "@common/frontPanel/frontPanelTypes";
import { SERIAL_DEFAULT_BAUD, type SerialByte } from "@common/serial/serialTypes";
import type { IoPortMap } from "@common/ioLog/ioLog";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import type { SdRevertResult, SdUndoEntry, SdUndoLog } from "@emu/machines/reverse/SdUndoLog";
import { ds1302ClockRegisters, TEC1G_CARDS, TEC1G_SD_CARD_BIT, tec1gCardBits } from "./cards/tec1gCards";
import { Tec1gSdSupport } from "./cards/tec1gSdCard";
import type { TrainerWasmRuntime } from "../trainer/trainerWasmLoader";
import type { Tec1gExtraFunction, Tec1gWasmV2LoaderOptions, Tec1gWasmV2Runtime } from "./wasm/Tec1gWasmV2Loader";

import { IMemorySection, MemorySectionType } from "@abstractions/MemorySection";
import { fillCoreBytes, writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import {
  MC_TEC1G_CART,
  MC_TEC1G_CLOCK,
  MC_TEC1G_CONFIG,
  MC_TEC1G_G_INPUT,
  MC_TEC1G_JOYSTICK,
  MC_TEC1G_SERIAL_BAUD,
  MC_TEC1G_SERIAL_LOOPBACK,
  MC_TEC1G_MON3_FILE,
  MC_TEC1G_NMI,
  MC_TEC1G_ROM,
  MC_TEC1G_ROM_A14,
  MC_TEC1G_ROM_A15,
  MC_TEC1G_ROM_FILE,
  MC_TEC1G_U9,
  MC_TEC1G_U9_FILE
} from "@common/machines/constants";
import { t } from "@common/i18n/i18n";
import { TEC1G_PORT_MAP } from "@common/tec1g/portMap";
import { tec1gActiveMonitor, tec1gRunRecipe, type Tec1gMonitorId } from "@common/tec1g/monitors";
import {
  describeTec1gPlacementProblem,
  isTec1gPlacementProblem,
  placeTec1gCode,
  type Tec1gPlacement,
  type Tec1gPlacementOptions
} from "@common/tec1g/codePlacement";
import { TrainerWasmMachine } from "../trainer/TrainerWasmMachine";
import { TEC1G_AUDIO_CHANNELS } from "../audioChannelTables";
import { TEC1G_LATCH_VIEW } from "../machine-props";
import { loadTec1gWasmV2 } from "./wasm/Tec1gWasmV2Loader";
import {
  composeTec1gChip,
  isTec1gChipSize,
  TEC1G_DIAGS_ROM,
  tec1gNeedsMon3,
  tec1gRomChoiceOf,
  TEC1G_MON3_ROM,
  type Tec1gRomChoice
} from "./Tec1gRoms";
import { TEC1G_FRONT_PANEL, TEC1G_LCD_COLUMNS, TEC1G_LCD_ROWS } from "./tec1gFrontPanel";
import {
  TEC1G_PARTITION_NONE,
  TEC1G_PARTITION_SIZE,
  tec1gPartitionBase,
  tec1gPartitionDescriptions,
  tec1gPartitionGroups,
  tec1gPartitionLabels,
  tec1gPartitionOfOffset
} from "./tec1gPartitions";
import {
  Tec1gKeyCode,
  TEC1G_FIRST_JOYSTICK_KEY,
  TEC1G_FIRST_MATRIX_KEY,
  TEC1G_FIRST_PC_KEY,
  TEC1G_FIRST_SWITCH_KEY,
  TEC1G_PC_KEYS
} from "./Tec1gKeyCode";

/** CONFIG switch K, port 03h bit 0: the matrix keyboard (RP §5.2, §6.2) */
const TEC1G_CONFIG_K = 0x01;
import { tec1gKeyMappings } from "./Tec1gKeyMappings";
import {
  TEC1G_CLOCK_FAST,
  TEC1G_NMI_SOURCES,
  TEC1G_U9_CONTENTS,
  tec1gTactsInFrame,
  type Tec1gNmiSource,
  type Tec1gU9Content
} from "./tec1gMachineInfo";

/**
 * A TEC-1G on the WASM core (`wasm/tec1g/`, `dev/plans/TEC1G_PLAN.md`). Everything a trainer board shares is
 * `TrainerWasmMachine`; this class is the 1G's wiring: the ROM chip it composes, U9, the switches and jumpers, the
 * clock, the panel and keys, and Run's recipe per monitor.
 */
/**
 * The RTC card's battery-backed RAM (31 bytes, where MON3 keeps its settings and their checksum), carried from one
 * machine instance to the next within an app session: a configuration change makes a new instance, and on the board
 * the battery keeps the RAM through a power-off. Not saved across app sessions.
 */
let rtcBatteryRam: number[] | undefined;

export class Tec1gWasmV2Machine extends TrainerWasmMachine {
  declare wasmV2Runtime?: Tec1gWasmV2Runtime;

  /** The model (one: `tec1g`) */
  readonly modelId = "tec1g";
  /** Whether the chip the configuration asks for needed MON3 and none was loaded (DIAGs alone then, D2) */
  mon3Missing = false;

  constructor(
    machineId: string,
    modelInfo?: MachineModel,
    config?: MachineConfigSet,
    messenger?: MessengerBase,
    private readonly wasmV2LoaderOptions?: Tec1gWasmV2LoaderOptions
  ) {
    super(machineId, modelInfo, { ...(modelInfo?.config ?? {}), ...(config ?? {}) }, messenger, "tec1g");
    this.reset();
  }

  // ==========================================================================================
  // The board

  protected loadCore(): Promise<Tec1gWasmV2Runtime> {
    return loadTec1gWasmV2(this.wasmV2LoaderOptions);
  }

  /** The clock the configuration asks for (SW2, D5) */
  get configuredClock(): number {
    const hz = Number(this.config[MC_TEC1G_CLOCK]);
    return Number.isFinite(hz) && hz > 0 ? hz : TEC1G_CLOCK_FAST;
  }

  /** The ROM chip the configuration asks for */
  get romChoice(): Tec1gRomChoice {
    return tec1gRomChoiceOf(this.config[MC_TEC1G_ROM] as string | undefined);
  }

  get nmiSource(): Tec1gNmiSource {
    const value = this.config[MC_TEC1G_NMI] as string | undefined;
    return value && value in TEC1G_NMI_SOURCES ? (value as Tec1gNmiSource) : "none";
  }

  get u9Content(): Tec1gU9Content {
    const value = this.config[MC_TEC1G_U9] as string | undefined;
    return value && value in TEC1G_U9_CONTENTS ? (value as Tec1gU9Content) : "empty";
  }

  /** The ROM chip, U9, the switches, the jumper and the clock into the core */
  protected async configureCore(runtime: TrainerWasmRuntime<string>): Promise<void> {
    const core = this.tec1g;
    const chip = await this.composeChip();
    fillCoreBytes(runtime, runtime.rom, 0xff);
    writeCoreBytes(runtime, runtime.rom, chip);
    let u9Size = 0;
    if (this.u9Content === "rom") {
      const file = this.config[MC_TEC1G_U9_FILE] as string | undefined;
      if (!file) throw new Error(t("emu.tec1g.noU9File"));
      const image = await this.loadRomFromFile(file);
      // --- The core masks U9 offsets with its size: an EPROM's power of two (2716 to 27256)
      if (![0x800, 0x1000, 0x2000, 0x4000, 0x8000].includes(image.length)) {
        throw new Error(t("emu.tec1g.badU9Size", { size: image.length }));
      }
      u9Size = image.length;
      const view = new Uint8Array(runtime.memoryBuffer, core.U9Ptr(), 0x8000);
      fillCoreBytes(runtime, view, 0xff);
      writeCoreBytes(runtime, view, image.subarray(0, u9Size));
    }
    core.SetBoard(chip.length, TEC1G_U9_CONTENTS[this.u9Content], u9Size);
    this.pushSwitches();
    this.pushConfig();
    core.SetClockFrequency(this.configuredClock);
    // --- The cards are fitted at power-on (D16); the RTC's battery kept the host's time, as the Next's RTC reads it
    const cards = tec1gCardBits(this.config);
    core.SetCards(cards);
    if (cards & TEC1G_CARDS.find((c) => c.id === "rtc")!.bit) {
      ds1302ClockRegisters(new Date()).forEach((value, address) => core.RtcPoke(address, value));
      core.RtcPoke(7, 0x80); // --- the write-protect bit set, the power-on state MON3 clears (datasheet: undefined)
      rtcBatteryRam?.forEach((value, i) => core.RtcPoke(0x20 + i, value));
    }
    // --- The SD card's size, or an empty slot: MON3 looks for a card at its cold start
    await this.loadSdCardInfo();
  }

  /** Builds the chip the configuration names; a missing MON3 leaves DIAGs alone (D2) */
  private async composeChip(): Promise<Uint8Array> {
    let choice = this.romChoice;
    if (choice.id === "file") {
      const file = this.config[MC_TEC1G_ROM_FILE] as string | undefined;
      if (!file) throw new Error(t("emu.tec1g.noRomFile"));
      const image = await this.loadRomFromFile(file);
      if (!isTec1gChipSize(image.length)) throw new Error(t("emu.tec1g.badRomSize", { size: image.length }));
      return image;
    }
    const mon3File = this.config[MC_TEC1G_MON3_FILE] as string | undefined;
    this.mon3Missing = tec1gNeedsMon3(choice) && !mon3File;
    if (this.mon3Missing) choice = tec1gRomChoiceOf("diags");
    return composeTec1gChip(choice, async (part) => {
      if (part.kind === "mon3") {
        const image = await this.loadRomFromFile(mon3File!);
        if (image.length !== TEC1G_MON3_ROM.size) throw new Error(t("emu.tec1g.badMon3Size", { size: image.length }));
        return image;
      }
      if (part.kind === "tec1") return this.loadRomFromResource(part.image.name);
      return this.loadRomFromResource(part.name);
    });
  }

  /** SW3 and SW4 into the core: they take effect at the next RESET (D9) */
  private pushSwitches(): void {
    this.tec1g.SetRomSwitches(this.config[MC_TEC1G_ROM_A14] ? 1 : 0, this.config[MC_TEC1G_ROM_A15] ? 1 : 0);
  }

  /** JP1, CONFIG, G.INPUT, the cartridge and the joystick into the core: at once */
  private pushConfig(): void {
    this.tec1g.SetConfig(
      TEC1G_NMI_SOURCES[this.nmiSource],
      Number(this.config[MC_TEC1G_CONFIG] ?? 0) & 0x07,
      this.config[MC_TEC1G_G_INPUT] ? 1 : 0,
      this.config[MC_TEC1G_CART] ? 1 : 0,
      this.config[MC_TEC1G_JOYSTICK] ? 1 : 0
    );
    this.tec1g.SerialSetBaud(Number(this.config[MC_TEC1G_SERIAL_BAUD] ?? SERIAL_DEFAULT_BAUD));
    this.tec1g.SerialSetLoopback(this.config[MC_TEC1G_SERIAL_LOOPBACK] ? 1 : 0);
  }

  /**
   * The machine menu's commands (`tec1g-menus.ts`), which also save the setting in the configuration:
   * - `clock:<Hz>`: SW2 and the speed pot (D5), from the next frame;
   * - `romA14:0|1`, `romA15:0|1`: SW3 and SW4, from the next RESET (D9);
   * - `nmi:keypad|halt|none`: JP1; `config:<bits>`: the CONFIG switches; `gInput:0|1`; `cart:0|1`; `joystick:0|1`;
   *   `baud:<n>`, the Serial Terminal's line speed; `loopback:0|1`, a plug wiring TX to RX: at once.
   */
  override async executeCustomCommand(command: string): Promise<any> {
    const [name, value] = command.split(":");
    switch (name) {
      case "clock": {
        const hz = Number(value);
        if (!Number.isFinite(hz) || hz <= 0) return;
        this.config[MC_TEC1G_CLOCK] = hz;
        this.tec1g.SetClockFrequency(hz);
        return;
      }
      case "romA14":
        this.config[MC_TEC1G_ROM_A14] = value === "1";
        this.pushSwitches();
        return;
      case "romA15":
        this.config[MC_TEC1G_ROM_A15] = value === "1";
        this.pushSwitches();
        return;
      case "nmi":
        if (value in TEC1G_NMI_SOURCES) this.config[MC_TEC1G_NMI] = value;
        this.pushConfig();
        return;
      case "config":
        this.config[MC_TEC1G_CONFIG] = Number(value) & 0x07;
        this.pushConfig();
        return;
      case "gInput":
        this.config[MC_TEC1G_G_INPUT] = value === "1";
        this.pushConfig();
        return;
      case "cart":
        this.config[MC_TEC1G_CART] = value === "1";
        this.pushConfig();
        return;
      case "joystick":
        this.config[MC_TEC1G_JOYSTICK] = value === "1";
        this.pushConfig();
        return;
      case "loopback":
        this.config[MC_TEC1G_SERIAL_LOOPBACK] = value === "1";
        this.pushConfig();
        return;
      case "baud": {
        const baud = Number(value);
        if (Number.isFinite(baud) && baud > 0) this.setSerialBaud(baud);
        return;
      }
    }
  }

  protected defaultClockFrequency(): number {
    return this.configuredClock;
  }

  protected defaultTactsInFrame(): number {
    return tec1gTactsInFrame(this.configuredClock);
  }

  protected audioChannels() {
    return TEC1G_AUDIO_CHANNELS;
  }

  protected latchViewProperty(): string {
    return TEC1G_LATCH_VIEW;
  }

  protected resetKeyCode(): number {
    return Tec1gKeyCode.Reset;
  }

  protected firstSwitchKey(): number {
    return TEC1G_FIRST_SWITCH_KEY;
  }

  /** The ROM window as one partition (the chip's selected 16K) */
  protected romPartitionRange() {
    return { start: 0xc000, size: 0x4000 };
  }

  get frontPanel(): FrontPanel {
    return TEC1G_FRONT_PANEL;
  }

  /**
   * The keys that are not on the encoder (G6's third key class lives here, `setSwitchStatus` being the trainers'
   * hook): Fn pulls D5 low while held (RP §5.2); a matrix key sets its row bit (RP §6.2); a joystick key its column
   * bit (RP §6.3); a PC key goes where the board's switches send it (`routePcKey`).
   */
  protected override setSwitchStatus(_runtime: TrainerWasmRuntime<string>, key: number, isDown: boolean): void {
    if (key === Tec1gKeyCode.Fn) {
      this.tec1g.SetFn(isDown ? 1 : 0);
    } else if (key >= TEC1G_FIRST_PC_KEY) {
      this.routePcKey(key, isDown);
    } else if (key >= TEC1G_FIRST_JOYSTICK_KEY) {
      // --- The core holds the bits (power-on clears them), so a restored state keeps a held direction
      const bit = 1 << (key - TEC1G_FIRST_JOYSTICK_KEY);
      const bits = this.tec1g.GetJoystickBits();
      this.tec1g.SetJoystickBits(isDown ? bits | bit : bits & ~bit);
    } else if (key >= TEC1G_FIRST_MATRIX_KEY) {
      const index = key - TEC1G_FIRST_MATRIX_KEY;
      this.tec1g.SetMatrixKey(index >> 3, index & 7, isDown ? 1 : 0);
    }
  }

  /** Where each PC key went when it last went down, so its release reaches the same key whatever changed since */
  private readonly pcRoutes = new Map<number, number>();

  /**
   * A PC key (`TEC1G_PC_KEYS`): to the joystick when one is plugged in and the key is one of its own, else to the
   * matrix with CONFIG K on, else to the hex pad (plan §3.6). A key with no place under the current switches does
   * nothing.
   */
  private routePcKey(key: number, isDown: boolean): void {
    if (!isDown) {
      const target = this.pcRoutes.get(key);
      if (target !== undefined) this.setKeyStatus(target, false);
      return;
    }
    const pc = TEC1G_PC_KEYS[key - TEC1G_FIRST_PC_KEY];
    if (!pc) return;
    const matrixOn = (this.tec1g.GetConfig() & TEC1G_CONFIG_K) !== 0;
    const name =
      pc.joystick && this.config[MC_TEC1G_JOYSTICK] ? `J_${pc.joystick}` : matrixOn ? pc.matrix : pc.hex;
    const target = name === undefined ? undefined : Tec1gKeyCode[name];
    if (target === undefined) {
      this.pcRoutes.delete(key);
      return;
    }
    this.pcRoutes.set(key, target);
    this.setKeyStatus(target, true);
  }

  /** The key a PC key pressed last, for the panel and the keyboard split to show (`IAnyMachine.shownKeyOf`) */
  shownKeyOf(key: number): number {
    return key >= TEC1G_FIRST_PC_KEY ? (this.pcRoutes.get(key) ?? key) : key;
  }

  /** The core's functions, with the TEC-1G's own */
  get tec1g() {
    return this.requireWasmV2Runtime().core as Tec1gWasmV2Runtime["core"] & Record<Tec1gExtraFunction, unknown>;
  }

  /** The Ports panel's view (`Tec1gIoPanel`): every read here is side-effect free */
  getTec1gIoState(): Tec1gIoState {
    const c = this.tec1g;
    const lines = c.SerialGetLines();
    const nmiSource = (Object.keys(TEC1G_NMI_SOURCES) as Tec1gNmiSource[]).find(
      (k) => TEC1G_NMI_SOURCES[k] === c.GetNmiSource()
    );
    return {
      digits: c.GetDigitLatch(),
      segments: c.GetSegmentLatch(),
      systemLatch: c.GetSystemLatch(),
      keys: c.PeekKeys(),
      systemInput: c.PeekSystemInput(),
      digitsWriteFrame: c.GetLastDigitWriteFrame() >>> 0,
      digitsWriteTact: c.GetLastDigitWriteTact() >>> 0,
      lcdAc: c.LcdGetAc(),
      lcdEntryMode: c.LcdGetEntryMode(),
      lcdFlags: c.LcdRefresh(),
      lcdBusyTacts: c.LcdGetBusyTacts() >>> 0,
      lcdWritesWhileBusy: c.LcdGetWritesWhileBusy() >>> 0,
      serialTx: (lines & 1) !== 0,
      serialRx: (lines & 2) !== 0,
      serialBaud: c.SerialGetBaud(),
      serialPending: c.SerialRxPending(),
      serialFramingErrors: c.SerialTxFramingErrors() >>> 0,
      nmiSource: nmiSource ?? "none",
      nmiCount: c.GetNmiCount() >>> 0,
      lastNmiPc: c.GetLastNmiPc(),
      romA14: c.GetRomA14() !== 0,
      romA15: c.GetRomA15() !== 0,
      pendingRomA14: c.GetPendingRomA14() !== 0,
      pendingRomA15: c.GetPendingRomA15() !== 0,
      chipSize: c.GetChipSize() >>> 0,
      clockHz: c.GetBaseClockFrequency(),
      mon3Missing: this.mon3Missing
    };
  }

  // ==========================================================================================
  // The serial line (`tec1g-serial.c`): TX on port 01h bit 6, RX on port 03h bit 7 (RP §10)

  /** The bytes MON3 (or a program) sent since the last call */
  serialReceive(): SerialByte[] {
    if (!this.wasmV2Runtime) return [];
    const out: SerialByte[] = [];
    for (let v = this.tec1g.SerialTxRead() >>> 0; v !== 0xffffffff; v = this.tec1g.SerialTxRead() >>> 0) {
      out.push(v & 0x100 ? { value: v & 0xff, framingError: true } : { value: v & 0xff });
    }
    return out;
  }

  /** Queues bytes for the board to receive, at the line's pace; returns how many the queue took */
  serialSend(bytes: ArrayLike<number>): number {
    if (!this.wasmV2Runtime) return 0;
    let taken = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (!this.tec1g.SerialRxWrite(bytes[i] & 0xff)) break;
      taken++;
    }
    return taken;
  }

  serialPending(): number {
    return this.wasmV2Runtime ? this.tec1g.SerialRxPending() : 0;
  }

  serialClear(): void {
    if (this.wasmV2Runtime) this.tec1g.SerialRxClear();
  }

  getSerialBaud(): number {
    return this.wasmV2Runtime ? this.tec1g.SerialGetBaud() : Number(this.config[MC_TEC1G_SERIAL_BAUD] ?? SERIAL_DEFAULT_BAUD);
  }

  setSerialBaud(baud: number): void {
    this.config[MC_TEC1G_SERIAL_BAUD] = baud;
    if (this.wasmV2Runtime) this.tec1g.SerialSetBaud(baud);
  }

  /** The LCD (`tec1g-lcd.c`): its visible cells, CGRAM and display flags */
  override getCharacterLcdState(): CharacterLcdState | undefined {
    const runtime = this.wasmV2Runtime;
    if (!runtime) return undefined;
    const core = this.tec1g as unknown as Record<string, () => number>;
    const flags = core.LcdRefresh();
    return {
      cells: new Uint8Array(runtime.memoryBuffer, core.LcdViewPtr(), TEC1G_LCD_COLUMNS * TEC1G_LCD_ROWS).slice(),
      cgram: new Uint8Array(runtime.memoryBuffer, core.LcdCgramPtr(), 64).slice(),
      displayOn: (flags & 0x01) !== 0,
      cursorOn: (flags & 0x02) !== 0,
      blinkOn: (flags & 0x04) !== 0,
      cursorCell: core.LcdGetCursorCell() | 0
    };
  }

  /** The address space as 8 8K pages: the ROM window, and U9 when it holds a ROM */
  getRomFlags(): boolean[] {
    return [0, 1, 2, 3, 4, 5, 6, 7].map((page) => page >= 6 || ((page === 4 || page === 5) && this.u9Content === "rom"));
  }

  // ==========================================================================================
  // Partitions (`tec1gPartitions.ts`, plan §6): the chip's 16K quarters, the RAM banks, U9's halves

  private get chipSize(): number {
    return this.wasmV2Runtime ? this.tec1g.GetChipSize() : 0x8000;
  }

  override getPartition(address: number): number | undefined {
    if (!this.wasmV2Runtime) return undefined;
    const offset = this.tec1g.GetReadOffset(address & 0xffff);
    return offset < 0 ? undefined : tec1gPartitionOfOffset(offset);
  }

  /** The partition each 8K slot shows; slot 0 by its RAM part, 0800h-1FFFh, whatever the shadow shows below it */
  override getCurrentPartitions(): number[] {
    if (!this.wasmV2Runtime) return [];
    return [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => this.getPartition(slot * 0x2000 + 0x1fff) ?? TEC1G_PARTITION_NONE);
  }

  override getCurrentPartitionLabels(): string[] {
    const labels = this.getPartitionLabels();
    return this.getCurrentPartitions().map((p) => labels[p] ?? "");
  }

  override getPartitionLabels(): Record<number, string> {
    return tec1gPartitionLabels(this.chipSize, this.u9Content !== "empty");
  }

  override getPartitionDescriptions(): Record<number, string> {
    return tec1gPartitionDescriptions(this.chipSize, this.u9Content !== "empty");
  }

  override getPartitionGroups(): Record<number, string> {
    return tec1gPartitionGroups(this.chipSize, this.u9Content !== "empty");
  }

  override parsePartitionLabel(label: string): number | undefined {
    const wanted = label.trim().toUpperCase();
    for (const [key, value] of Object.entries(this.getPartitionLabels())) {
      if (value === wanted) return Number(key);
    }
    return undefined;
  }

  /** A partition's 16K from the core's store */
  override getMemoryPartition(index: number): Uint8Array {
    const base = tec1gPartitionBase(index);
    if (base === undefined) return new Uint8Array(TEC1G_PARTITION_SIZE).fill(0xff);
    return this.requireWasmV2Runtime().memory.subarray(base, base + TEC1G_PARTITION_SIZE);
  }

  /** The ROM as the annotations see it: each 16K quarter of the chip its own page (a smaller chip, its own bytes) */
  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    const images = new Map<number, Uint8Array>();
    const size = this.chipSize;
    for (const key of Object.keys(this.getPartitionLabels())) {
      const p = Number(key);
      if (p >= 0) continue;
      const image = this.getMemoryPartition(p);
      images.set(p, image.slice(0, Math.min(size, TEC1G_PARTITION_SIZE)));
    }
    return images;
  }

  /** The SW3/SW4 quarter in the window, as the core reset with it */
  override getSelectedRomPage(): number {
    if (!this.wasmV2Runtime) return 0;
    const offset = this.tec1g.GetReadOffset(0xc000);
    return offset < 0 ? 0 : offset >> 14;
  }

  /** The RAM and the ROM window as disassembly sections */
  getDisassemblySections(_options: Record<string, any>): IMemorySection[] {
    return [
      { startAddress: 0x0000, endAddress: 0x7fff, sectionType: MemorySectionType.Disassemble },
      ...(this.u9Content !== "empty"
        ? [{ startAddress: 0x8000, endAddress: 0xbfff, sectionType: MemorySectionType.Disassemble }]
        : []),
      { startAddress: 0xc000, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }
    ];
  }

  getKeyCodeSet(): KeyCodeSet {
    return Tec1gKeyCode;
  }

  getDefaultKeyMapping(): KeyMapping {
    return tec1gKeyMappings;
  }

  /** The GPIO SD card's sectors, as frame commands (`cards/tec1gSdCard.ts`) */
  readonly sd = new Tec1gSdSupport({
    getSdRuntime: () => this.wasmV2Runtime as never,
    sdFitted: () => !!this.wasmV2Runtime && (this.tec1g.GetCards() & TEC1G_SD_CARD_BIT) !== 0
  });

  /** The SD card image's size at power-on (the harness gives its own image) */
  protected async loadSdCardInfo(): Promise<void> {
    await this.sd.loadCardInfo(this.messenger);
  }

  /** A power-on from the controller: the SD card's size is asked for again before the CPU runs */
  override hardReset(): void {
    super.hardReset();
    this.sd.requestCardInfo();
  }

  protected override hostRequestPending(): boolean {
    return !!this.sd.syncFrameCommand();
  }

  override getFrameCommand(): any {
    return this.sd.getFrameCommand();
  }

  override setFrameCommand(command: any): void {
    this.sd.setFrameCommand(command);
  }

  override async processFrameCommand(messenger?: MessengerBase): Promise<void> {
    if (messenger && this.sd.handles(this.sd.getFrameCommand())) await this.sd.processFrameCommand(messenger);
  }

  attachSdUndoLog(log: SdUndoLog | undefined): void {
    this.sd.attachSdUndoLog(log);
  }

  async revertSdWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    return this.sd.revertSdWrites(entries, messenger);
  }

  /** Every second of machine time, the RTC's RAM goes to the battery (`rtcBatteryRam`); a sector request stops the frame */
  override executeMachineFrame(): FrameTerminationMode {
    if (this.sd.infoPending) {
      // --- Nothing runs until the controller answered the SD card's size
      this.frameCompleted = false;
      this.executionContext.lastTerminationReason = FrameTerminationMode.Normal;
      return FrameTerminationMode.Normal;
    }
    const result = super.executeMachineFrame();
    if (this.sd.syncFrameCommand()) this.frameCompleted = false;
    if (this.frameCompleted && this.wasmV2Runtime && (this.tec1g.GetCards() & 0x02) !== 0) {
      if (++this.framesSinceBattery >= 50) {
        this.framesSinceBattery = 0;
        rtcBatteryRam = Array.from({ length: 31 }, (_, i) => this.tec1g.RtcPeek(0x20 + i));
      }
    }
    return result;
  }
  private framesSinceBattery = 0;

  getIoPortMap(): IoPortMap {
    const fitted = TEC1G_CARDS.filter((card) => this.config[card.configKey]);
    if (fitted.length === 0) return TEC1G_PORT_MAP;
    const cardPorts = fitted.flatMap((card) => card.ports);
    return {
      ...TEC1G_PORT_MAP,
      ports: TEC1G_PORT_MAP.ports.map((p) => cardPorts.find((c) => c.port === p.port) ?? p)
    };
  }

  // ==========================================================================================
  // Code injection (`dev/plans/TEC1G_PLAN.md` §3.8, D13, D15)

  /** The monitor in the ROM window, by the switches the core reset with */
  get activeMonitorId(): Tec1gMonitorId {
    const running = this.wasmV2Runtime != null;
    return tec1gActiveMonitor({
      rom: this.config[MC_TEC1G_ROM] as string | undefined,
      romA14: running ? this.tec1g.GetRomA14() !== 0 : !!this.config[MC_TEC1G_ROM_A14],
      romA15: running ? this.tec1g.GetRomA15() !== 0 : !!this.config[MC_TEC1G_ROM_A15],
      mon3Loaded: !!this.config[MC_TEC1G_MON3_FILE]
    });
  }

  private get placementOptions(): Tec1gPlacementOptions {
    return { monitor: this.activeMonitorId, u9Ram: this.u9Content === "ram" };
  }

  /** Where the code goes, or an error naming the problem (`common/tec1g/codePlacement.ts`) */
  placeCode(codeToInject: CodeToInject): Tec1gPlacement {
    const placement = placeTec1gCode(this.placementOptions, codeToInject.segments, codeToInject.entryAddress);
    if (isTec1gPlacementProblem(placement)) throw new Error(describeTec1gPlacementProblem(this.placementOptions, placement));
    return placement;
  }

  /**
   * Run and Debug do what a learner does: wait for the monitor's key loop, write the code and the entry into the
   * monitor's address variable, then press the monitor's keys.
   */
  async getCodeInjectionFlow(model: string): Promise<CodeInjectionFlow> {
    if (model !== this.machineId) {
      throw new Error(`Code for machine model '${model}' cannot run on this virtual machine.`);
    }
    const recipe = tec1gRunRecipe(this.activeMonitorId);
    // --- Without the user's MON3 the default chip holds DIAGs only (D2): say what Run needs and where to load it
    if (!recipe) throw new Error(t(this.mon3Missing ? "emu.tec1g.runNeedsMon3" : "emu.tec1g.noRunRecipe"));
    return [
      { type: "ReachExecPoint", rom: 0, execPoint: recipe.keyLoop, message: "The monitor waits for a key" },
      { type: "Inject" },
      ...recipe.keys.map((primary, i) =>
        i === 0 ? { type: "QueueKey" as const, primary, wait: 0 } : { type: "QueueKey" as const, primary, delayFrames: 8, wait: 0 }
      ),
      // --- The keys play while the machine runs to the program's entry: Debug then starts it paused there, with
      // --- the stack the monitor gave it, instead of switching to debug mode after the program has run
      { type: "ReachExecPoint", rom: 0, execPoint: "entry" },
      { type: "KeepPc", message: "GO pressed" }
    ];
  }

  /** Writes the code where it was assembled and the entry into the monitor's address variable; returns the entry */
  injectCodeToRun(codeToInject: CodeToInject): number {
    const placement = this.placeCode(codeToInject);
    for (const segment of placement.segments) {
      for (let i = 0; i < segment.emittedCode.length; i++) {
        this.doWriteMemory((segment.startAddress + i) & 0xffff, segment.emittedCode[i]);
      }
    }
    const recipe = tec1gRunRecipe(this.activeMonitorId);
    if (recipe?.addressFormat === "nibbles") {
      [12, 8, 4, 0].forEach((shift, i) => this.doWriteMemory(recipe.addressVariable + i, (placement.entry >> shift) & 0x0f));
    } else if (recipe) {
      this.doWriteMemory(recipe.addressVariable, placement.entry & 0xff);
      this.doWriteMemory(recipe.addressVariable + 1, placement.entry >> 8);
    }
    return placement.entry;
  }

  /** The DIAGs image's name, for the panel's notice */
  static readonly diagsRom = TEC1G_DIAGS_ROM.name;
}
