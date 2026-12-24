import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import { CodeToInject } from "@abstractions/CodeToInject";
import { ILiteEvent } from "@abstractions/ILiteEvent";
import { KeyMapping } from "@abstractions/KeyMapping";
import { MachineConfigSet } from "@common/machines/info-types";
import { MessengerBase } from "@common/messaging/MessengerBase";
import { CallStackInfo } from "@emu/abstractions/CallStack";
import { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import { ExecutionContext } from "@emu/abstractions/ExecutionContext";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import { IMachineEventHandler } from "./IMachineEventHandler";
import { IAnyCpu } from "@emu/abstractions/IAnyCpu";
import { CpuState } from "@common/messaging/EmuApi";
import { SysVar } from "@abstractions/SysVar";
import { IMemorySection } from "@abstractions/MemorySection";
import type { ConditionStore } from "@emu/machines/conditionStore";
import type { BeamPosition } from "@common/utils/beamGeometry";
import type { IoLog, IoPortMap } from "@common/ioLog/ioLog";
import type { CharacterLcdState } from "@common/frontPanel/frontPanelTypes";
import type { TypedKey } from "@common/input/typedKey";
import type { SerialByte } from "@common/serial/serialTypes";
import type { PartitionInfoSet, PartitionRole } from "@common/annotations/partitionInfo";

/**
 * This interface defines the behavior of a virtual machine that integrates the emulator from
 * separate hardware components, including the a CPU, the memory, screen, keyboard,
 * and many other devices.
 */
export interface IAnyMachine extends IAnyCpu, IMachineEventHandler {
  /**
   * The unique identifier of the machine type
   */
  machineId: string;

  /**
   * Apply a soft reset on the first start?
   */
  readonly softResetOnFirstStart?: boolean;

  /**
   * The machine's sound sources one by one, for the audio mixer.
   * Undefined on a machine without sound, and on one whose core does not offer them yet: the mixer is
   * not offered for it.
   */
  readonly audioMixer?: IAudioChannelMixer;

  /**
   * The machine configuration
   */
  readonly config: MachineConfigSet;

  /**
   * The dynamic machine configuration (can be set after the machine is created)
   */
  dynamicConfig?: MachineConfigSet;

  /**
   * This property stores the execution context where the emulated machine runs its execution loop.
   */
  executionContext: ExecutionContext;

  /**
   * Sets up the machine (async)
   */
  setup(): Promise<void>;

  /**
   * Configures the machine after setting it up
   */
  configure(): Promise<void>;

  /**
   * Dispose the resources held by the machine
   */
  dispose(): void;

  /**
   * Gets the value of the machine property with the specified key
   * @param key Machine property key
   * @returns Value of the property, if found; otherwise, undefined
   */
  getMachineProperty(key: string): any;

  /**
   * Sets the value of the specified machine property
   * @param key Machine property key
   * @param value Machine property value
   */
  setMachineProperty(key: string, value?: any): void;

  /**
   * This event fires when the state of a machine property changes.
   */
  machinePropertyChanged?: ILiteEvent<{ propertyName: string; newValue?: any }>;

  /**
   * This property gets or sets the value of the target clock multiplier to set when the next machine frame starts.
   *
   * By default, the CPU works with its regular (base) clock frequency; however, you can use an integer clock
   * frequency multiplier to emulate a faster CPU.
   */
  targetClockMultiplier: number;

  /**
   * Executes the machine frame using the current execution context.
   * @returns The value indicates the termination reason of the loop.
   */
  executeMachineFrame(): FrameTerminationMode;

  /**
   * The number of consequtive frames after which the UI should be refreshed
   */
  readonly uiFrameFrequency: number;

  /**
   * The frame tact multiplier
   */
  readonly frameTactMultiplier: number;

  /**
   * Cleans up machine resources on stop
   */
  onStop(): void;

  /**
   * Called when a run starts: a start, a continue and every step, a resume from a pause included.
   * A machine clears what it reports as "since the last stop" here.
   */
  onRunStart?(): void;

  /**
   * Width of the screen in native machine screen pixels
   */
  get screenWidthInPixels(): number;

  /**
   * Height of the screen in native machine screen pixels
   */
  get screenHeightInPixels(): number;

  /**
   * Use canvas size multipliers
   * @returns The aspect ratio of the screen
   */
  getAspectRatio?: () => [number, number];

  /**
   * The colour around the picture, for a machine whose picture has no border of its own.
   *
   * The emulator display has rounded corners, which would otherwise clip the picture's corner
   * pixels. A Spectrum's picture includes its emulated border, so its corners are border and it
   * leaves this undefined. The Cambridge Z88's LCD is picture edge to edge, so it reports the colour
   * the glass shows around it (issue #1374). A machine colour, not a theme colour: it is in the
   * pixel buffer's own packing (ABGR words, the bytes read as RGBA), may change from frame to frame
   * (the Z88's LCD turns grey when it is off), and is shown as it is in both themes.
   */
  getScreenSurroundColor?(): number;

  /**
   * Gets the buffer that stores the rendered pixels
   */
  getPixelBuffer(): Uint32Array;

  /**
   * Gets the rendered pixels as RGBA bytes when the backend can expose them directly.
   */
  getPixelBufferBytes?(): Uint8ClampedArray;

  /**
   * A front-panel machine's lights (`dev/ai/front-panel-machines.md`): one brightness byte (0-255) per
   * light, `persisted` (what the eye sees, updated at every frame end) or `latch` (what is lit this instant)
   */
  getIndicatorBuffer?(kind?: "persisted" | "latch"): Uint8Array;

  /**
   * A machine that routes one host key to one of several keys (the TEC-1G's PC keys): the key it last pressed for
   * `key`, which the panel and the keyboard split show pressed
   */
  shownKeyOf?(key: number): number;

  /**
   * A machine with a serial line the Serial Terminal talks to (`dev/plans/TEC1G_PLAN.md` §3.7, D14): the bytes the
   * machine sent since the last call (`framingError` set on a byte whose stop bit was 0, a break when it is 00h),
   * queueing bytes for it to receive (returns how many were taken), the bytes still waiting, and the line's baud.
   * A machine with more lines than one names them in `serialPorts`, and `port` is a name's index
   */
  readonly serialPorts?: readonly string[];
  serialReceive?(port?: number): SerialByte[];
  serialSend?(bytes: ArrayLike<number>, port?: number): number;
  serialPending?(port?: number): number;
  serialClear?(port?: number): void;
  getSerialBaud?(port?: number): number;
  setSerialBaud?(baud: number): void;

  /**
   * What the machine's keyboard takes: key positions (the default, `getKeyCodeSet` and `setKeyStatus`), or the
   * characters the user types on any host layout (`dev/plans/Z80_MBC2_PLAN.md` §3.2). A machine that takes characters has
   * `typeKey`, which returns whether it took the key, and `pasteText` for pasted text, which returns whether all of it fit
   */
  readonly keyboardMode?: "keys" | "characters";
  typeKey?(key: TypedKey): boolean;
  pasteText?(text: string): boolean;

  /**
   * The machine's whole configuration when the emulated machine changed a setting it keeps itself (the Z80-MBC2's IOS and
   * its EEPROM, `dev/plans/Z80_MBC2_PLAN.md` G5); undefined when nothing changed since the last call
   */
  takeConfigChanges?(): MachineConfigSet | undefined;

  /** What the machine printed since the last call; undefined when nothing (the Z80-MBC2's printer adapter) */
  takePrinted?(): Uint8Array | undefined;

  /**
   * Puts the code into memory and starts nothing: the Inject command, on a machine whose `injectCodeToRun` restarts the
   * board. Without it, Inject uses `injectCodeToRun`
   */
  injectCode?(codeToInject: CodeToInject): void;

  /** A front panel with a character LCD (`characterLcd`): what the LCD shows now */
  getCharacterLcdState?(): CharacterLcdState | undefined;

  /**
   * A core with the shared I/O log (`src/emu/z80/wasm/z80-io-log.c`): the CPU's port accesses recorded
   * since `since`, switching the recording, forgetting it, and the machine's port map
   */
  getIoLog?(since?: number): IoLog;
  setIoLogRecording?(enabled: boolean): void;
  /** Logs every byte of a sector transfer, not one row for it, on a machine that has them (`IoOperation.block`) */
  setIoLogEachByte?(on: boolean): void;
  clearIoLog?(): void;
  getIoPortMap?(): IoPortMap;

  /**
   * Whether the last complete frame had no usable sync, so that a real television would have shown
   * noise rather than a picture (a ZX81 running a program in FAST mode, a ZX80 computing). The
   * screen shows TV noise for it when the setting asks for it. Reading it never changes the
   * machine; a machine without it always has a picture.
   */
  isVideoSignalLost?(): boolean;

  /**
   * This method renders the entire screen frame as the shadow screen
   * @param savedPixelBuffer Optional pixel buffer to save the rendered screen
   * @returns The pixel buffer that represents the previous screen
   */
  renderInstantScreen(savedPixelBuffer?: Uint32Array): Uint32Array;

  /*
   * Gets the offset of the pixel buffer in the memory
   */
  getBufferStartOffset(): number;

  /**
   * Where the raster is now, for the beam position overlay (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md`
   * D4): the beam's line, tact and pixel in the displayed buffer, the machine's raster timing, and
   * how much of the picture is this frame's (T1). A machine without one shows no overlay. Reading it
   * never changes the machine.
   */
  getBeamPosition?(): BeamPosition;

  /**
   * Brings the paused picture up to the beam without changing what the machine renders later (D3,
   * T2): afterwards the pixel buffer getters return everything the beam has drawn this frame, and
   * the previous frame's pixels only past it.
   */
  renderToBeamPreview?(): void;

  /**
   * Gets the key code set used for the machine
   */
  getKeyCodeSet(): KeyCodeSet;

  /**
   * Gets the default key mapping for the machine
   */
  getDefaultKeyMapping(): KeyMapping;

  /**
   * Set the status of the specified ZX Spectrum key.
   * @param key Key code
   * @param isDown Indicates if the key is pressed down
   */
  setKeyStatus(key: number, isDown: boolean): void;

  /**
   * Emulates queued keystrokes as if those were pressed by the user
   */
  emulateKeystroke(): void;

  /**
   * Adds an emulated keypress to the queue of the provider.
   * @param frameOffset Number of frames to start the keypress emulation
   * @param frames Number of frames to hold the emulation
   * @param primary Primary key code
   * @param secondary Optional secondary key code
   *
   * The keyboard provider can play back emulated key strokes
   */
  queueKeystroke(
    frameOffset: number,
    frames: number,
    primary: number,
    secondary?: number,
    ternary?: number
  ): void;

  /**
   * Gets the length of the key emulation queue
   */
  getKeyQueueLength(): number;

  /**
   * Gets the main execution point information of the machine
   * @param model Machine model to use for code execution
   * @param additionalInfo Additional information for code execution
   */
  getCodeInjectionFlow(model: string, additionalInfo?: any, code?: CodeToInject): Promise<CodeInjectionFlow>;

  /**
   * The flow that starts the tape in the deck loading after a reset: `LOAD ""` on a 48K, the Tape
   * Loader on a 128K or +2/+3. Absent on a machine that cannot load a tape this way.
   */
  getTapeLoadFlow?(): CodeInjectionFlow;

  /**
   * The flow that boots the disk in drive A after a reset (the Pentagon's Beta 128: TR-DOS, then
   * `RUN`). Absent on a machine that cannot boot a disk this way.
   */
  getDiskBootFlow?(): CodeInjectionFlow;
  /** The Interface 1's Microdrive Loader: RUN, which loads "run" from Microdrive 1 (MICRODRIVE_PLAN) */
  getMicrodriveBootFlow?(): CodeInjectionFlow | undefined;

  /**
   * Injects the specified code into the ZX Spectrum machine
   * @param codeToInject Code to inject into the machine
   */
  injectCodeToRun(codeToInject: CodeToInject): number;

  /**
   * Captures the machine's entire current state under the given key, replacing any state held
   * before. Optional: a machine that cannot serialise itself simply does not implement it.
   * @param key Identifies what the captured state represents
   */
  captureCheckpoint?(key: string): void;

  /**
   * Restores the state captured under the given key.
   * @param key The key the state was captured under
   * @returns True when the machine was restored; false when it holds no valid state for that key,
   * in which case the caller has to reach that state the long way round.
   */
  tryRestoreCheckpoint?(key: string): boolean;

  /**
   * Drops any held checkpoint, because something it was captured against has changed underneath it.
   */
  invalidateCheckpoints?(): void;

  /**
   * Gets the partition in which the specified address is paged in
   * @param address Address to get the partition for
   */
  getPartition(address: number): number | undefined;

  /**
   * Parses a partition label to get the partition number
   * @param label Label to parse
   */
  parsePartitionLabel(label: string): number | undefined;

  /**
   * The core's breakpoint condition evaluator (`src/emu/z80/wasm/z80-condition.c`): its program
   * store. Z80 WASM machines only; absent elsewhere, where conditions are not offered (C18).
   */
  getConditionStore?(): ConditionStore | undefined;

  /**
   * Gets the label of the specified partition
   * @param partition Partition index
   */
  getPartitionLabels(): Record<number, string>;

  /**
   * A human-readable name for each partition, keyed the same way as `getPartitionLabels()`.
   *
   * Presentation only. The *label* is a partition's identity — it is what a key contains, what a
   * bank column shows, and what `parsePartitionLabel` accepts; a description is what a chooser
   * spells out beside it ("Alt ROM 0" for `X0`). Never parsed, never put in a key.
   *
   * May be empty, or may cover only some partitions: a machine that supplies none simply shows
   * labels everywhere. See `dev/plans/PARTITION_NAMING_UNIFICATION_PLAN.md` §3.
   */
  getPartitionDescriptions(): Record<number, string>;

  /**
   * The caption each partition sits under in a chooser, keyed like `getPartitionLabels()`.
   *
   * Presentation only, and a *shared* string: every partition in a group returns the same one, so a
   * chooser can print it once above the block instead of repeating it on every chip. A machine that
   * supplies none simply gets no captions.
   */
  getPartitionGroups(): Record<number, string>;

  /**
   * What each partition is - its kind, size, card and the Bank map's layout
   * (`@common/annotations/partitionInfo`). Changes only with the configuration (a Z88 card). A
   * machine without it gets the generic model built from its label maps.
   */
  getPartitionInfo?(): PartitionInfoSet;

  /**
   * Which partitions hold the screens, Layer 2 and the tilemap right now, from live register state
   * (D8). Recomputed on every memory refresh, never stored.
   */
  getPartitionRoles?(): Record<number, PartitionRole[]>;

  /**
   * Gets the current call stack information
   */
  getCallStack(frames?: number): CallStackInfo;

  /**
   * Executes the specified custom command
   * @param command Command to execute
   */
  executeCustomCommand(command: string): Promise<any>;

  /**
   * Get the 64K of addressable memory of the computer
   * @returns Bytes of the flat memory
   */
  get64KFlatMemory(): Uint8Array;

  /**
   * Get the specified 16K partition (page or bank) of the computer
   * @param index Partition index
   * @returns Bytes of the partition
   */
  getMemoryPartition(index: number): Uint8Array;

  /**
   * Writes one byte of a partition (a RAM bank or page) whatever is paged in. Use this, not a
   * write into `getMemoryPartition`'s array: a core may keep a copy of the paged-in memory (the
   * 128K's and the +2A/+3's flat 64K) that a write into the bank's own storage would leave stale.
   * @param index Partition index, as for `getMemoryPartition`
   * @param offset Offset within the partition
   * @param value Byte to write
   */
  writeMemoryPartition?(index: number, offset: number, value: number): void;

  /**
   * Gets the current partition values for all 16K/8K partitions
   */
  getCurrentPartitions(): number[];

  /**
   * Gets the selected ROM page number
   */
  getSelectedRomPage(): number;

  /**
   * Gets the selected RAM bank number
   */
  getSelectedRamBank(): number;

  /**
   * Gets the current partition labels for all 16K/8K partitions
   */
  getCurrentPartitionLabels(): string[];

  /**
   * Gets a flag for each 8K page that indicates if the page is a ROM
   */
  getRomFlags(): boolean[];

  /**
   * Indicates if the machine's operating system is initialized
   */
  get isOsInitialized(): boolean;

  /**
   * Gets the current frame command
   */
  getFrameCommand(): any;

  /**
   * Sets a frame command that terminates the current frame for execution.
   * @param command
   */
  setFrameCommand(command: any): void;

  /**
   * Processes the frame command
   */
  processFrameCommand(messenger: MessengerBase): Promise<void>;

  /**
   * Indicates that the frame has just completed
   */
  frameJustCompleted: boolean;

  /**
   * Stores the last rendered machine frame tact.
   */
  lastRenderedFrameTact: number;

  /**
   * Gets the current CPU state to be displayed in the debugger
   */
  getCpuState(): CpuState;

  /**
   * Another CPU's state (`MachineInfo.cpus` index, the C64's drive 8 is 1); `undefined` when the machine has
   * no such CPU (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g)
   */
  getCpuStateOf?(cpuIndex: number): CpuState | undefined;

  /** Another CPU's 64K as that CPU reads it, without side effects (the C64's drive 8: its RAM, VIAs and ROM) */
  getCpuMemoryOf?(cpuIndex: number): Uint8Array | undefined;

  /** Sets another CPU's register (`PC`, `A`, `X`, `Y`, `S`, `P`); false when there is no such CPU or register */
  setCpuRegisterOf?(cpuIndex: number, register: string, value: number): boolean;

  /** The CPU the debugger steps (`cpus` index); a machine with one CPU has none */
  getDebugTarget?(): number;

  /** Makes another CPU the one the debugger steps */
  setDebugTarget?(cpuIndex: number): void;

  /**
   * Gets the structure describing system variables
   */
  get sysVars(): SysVar[];

  /**
   * The machine's execution loop calls this method when it is about to initialize a new frame.
   * @param clockMultiplierChanged Indicates if the clock multiplier has been changed since the execution of the
   * previous frame.
   */
  onInitNewFrame(clockMultiplierChanged: boolean): void;

  /**
   * Emulates queued key strokes as if those were pressed by the user
   */
  emulateKeystroke(): void;

  /**
   * Adds an emulated keypress to the queue of the provider.
   * @param frameOffset Number of frames to start the keypress emulation
   * @param frames Number of frames to hold the emulation
   * @param primary Primary key code
   * @param secondary Optional secondary key code
   *
   * The keyboard provider can play back emulated key strokes
   */
  queueKeystroke(
    frameOffset: number,
    frames: number,
    primary: number,
    secondary?: number,
    ternary?: number
  ): void;

  /**
   * Gets the length of the key emulation queue
   */
  getKeyQueueLength(): number;

  /**
   * Injects the specified code into the ZX Spectrum machine
   * @param codeToInject Code to inject into the machine
   */
  injectCodeToRun(codeToInject: CodeToInject): number;

  /**
   * Optional diagnostics hook invoked after a complete CPU instruction.
   * @param pcBefore PC value captured immediately before instruction execution.
   */
  traceInstructionExecuted?(pcBefore: number): void;

  /**
   * Gets the current frame command
   */
  getFrameCommand(): any;

  /**
   * Sets a frame command that terminates the current frame for execution.
   * @param command
   */
  setFrameCommand(command: any): void;

  /**
   * Gets a disassembly section of the machine with the specified options.
   * @param _options The options for the disassembly section.
   * @returns The disassembly section.
   */
  getDisassemblySections(_options: Record<string, any>): IMemorySection[];
}
