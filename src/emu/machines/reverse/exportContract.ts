/*
 * The export contract (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D7, Phase 1).
 *
 * Replay is exact only if every way the host changes a core is in the input journal. Every export of
 * every WASM core therefore has a class:
 *
 * - `pure`: reads state, changes nothing in the core's image;
 * - `debug`: changes only *volatile* statics - breakpoints, watches, the history recorder, the trace,
 *   the layer debug view, RZX buffers - which a keyframe leaves out and replay does not need;
 * - `execution`: runs the machine (the frame loop and the single-instruction step); replay calls them
 *   itself;
 * - `journaled`: changes machine state; every call is recorded with its position and replayed there.
 *
 * `pure` and `debug` are claims a test checks: `test/wasm/reverse/export-contract.test.ts` calls every
 * such export of every core and requires the image to be unchanged. An export the rules below do not
 * classify fails that test, so a new input path cannot silently break replay: classify it here.
 *
 * Whether a journaled call *ends* the timeline (a user reset, a snapshot load: D2) is the
 * controller's policy, not the export's class - the same `HardReset` is a journaled input when the
 * program requests it through NextReg $02 (T11).
 */

export type ExportClass = "pure" | "debug" | "execution" | "journaled";

/** The cores and the prefixes of their own exports */
export const CORE_EXPORT_PREFIXES: Record<string, readonly string[]> = {
  sp48: ["sp48"],
  timex: ["timex", "sp48"],
  sp128: ["sp128"],
  spp3e: ["spp3e"],
  zxnext: ["zxnext"],
  z88: ["z88"],
  zx8081: ["zx8081"],
  ht1080z: ["ht1080z"],
  tvc: ["tvc"],
  ep: ["ep"],
  sam: ["sam"],
  sc: ["sc"],
  tec1: ["tec1"],
  tec1g: ["tec1g"],
  mbc2: ["mbc2"],
  rc2014: ["rc2014"],
  c64: ["c64"],
  vic20: ["vic20"]
};

/** Exports shared by every Z80 core, by exact name prefix */
const SHARED: [RegExp, ExportClass][] = [
  // --- The execution-history recorder: volatile ring, header and stop target
  [/^z80History/, "debug"],
  // --- The 6502's recorder (`m6502-history.c`), the same volatile ring, header and stop target
  [/^m6502History/, "debug"],
  // --- The access profile: volatile flags, page map, counter pool and header
  // --- (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` T4, T7)
  [/^z80Profile/, "debug"],
  // --- The I/O log (`z80-io-log.c`): a volatile ring and its switch
  [/^z80IoLog/, "debug"],
  // --- The breakpoint condition evaluator: volatile arena, slots and environment
  [/^cond/, "debug"]
];

/**
 * Exceptions to the rules, by name without the core prefix. An entry here says the rule's guess is
 * wrong for this export; the comment says why.
 */
const OVERRIDES: Record<string, ExportClass> = {
  // --- Getters that change state: reading consumes or latches something
  TakeResetRequest: "journaled", // clears the NextReg $02 request (non-volatile)
  // --- The debug loop begins its frames through this; the fast path does the same itself (T17)
  BeginAudioFrame: "execution",
  // --- The classic cores' DivMMC (`zx-spectrum-divmmc-classic.c`): its getters read, but the
  // --- device noun would class them as inputs - the hosts ask them around every debug step
  DivMmcGetPresent: "pure",
  DivMmcGetPortE3: "pure",
  DivMmcGetMapped: "pure",
  DivMmcGetAutoMapActive: "pure",
  DivMmcGetPageSource: "pure",
  DivMmcMemorySize: "pure",
  // --- RZX: the play and record buffers and the mode are volatile (an RZX load ends the timeline, D2) ...
  RzxSetMode: "debug",
  RzxSetPlayFrame: "debug",
  RzxClearRec: "debug",
  RzxRecMarkBlockStart: "debug",
  // --- ... but these move the machine's own tact counter
  RzxSetFrameTact: "journaled",
  // --- The audio mixer's gains and tap switch (`zx-spectrum-audio-channels.c`) are volatile: the
  // --- user's listening setup, which the machine never reads and replay does not need
  AudioSetChannelGain: "debug",
  AudioSetTapsEnabled: "debug",
  // --- The layer debug view and the beam preview write only their volatile buffers
  ProbePixel: "debug",
  RecomposeForDebug: "debug",
  RenderLayerComposite: "debug",
  RenderPreviewToBeam: "debug",
  ResolveSpritesForIde: "debug",
  ComposeLayer2Sample: "debug",
  SetLayerDebug: "debug",
  SetLayerCapture: "debug",
  SetCopperWatchMode: "debug",
  ClearNextRegWatch: "debug",
  TakeNextRegHit: "debug",
  TakeCopperHit: "debug",
  SetSpriteWatchArmed: "debug",
  TakeSpriteHit: "debug",
  // --- The Next's palette tracking and palette-breakpoint watch:
  // --- the written marks, the watch and the latch are volatile; the write count is never changed here
  ClearPaletteDirty: "debug",
  SetPaletteWatchFlags: "debug",
  TakePaletteHit: "debug",
  TakeAutoRunHit: "debug",
  // --- The Next's interrupt event ring and interrupt-stop watch: all volatile, and recording never changes what the machine does
  SetIntWatch: "debug",
  TakeIntHit: "debug",
  IntEventsSetEnabled: "debug",
  IntEventsClear: "debug",
  IntEventsGetCount: "pure",
  IntEventsGetEnabled: "pure",
  // --- The Next's DMA Port Log: volatile, never changes the DMA
  DmaLogSetEnabled: "debug",
  DmaLogClear: "debug",
  DmaLogGetCount: "pure",
  DmaLogGetEnabled: "pure",
  // --- The Next's DMA-stop watch: volatile, never changes the DMA
  SetDmaWatch: "debug",
  SetDmaWatchSlot: "debug",
  TakeDmaHit: "debug",
  // --- The Next's DMA Bus Timeline: volatile, never changes the machine
  DmaBusSetEnabled: "debug",
  DmaBusClear: "debug",
  DmaBusGetCount: "pure",
  DmaBusGetEnabled: "pure",
  // --- The Next's DMA Transfers: volatile, never changes the machine
  DmaXferSetEnabled: "debug",
  DmaXferClear: "debug",
  DmaXferGetCount: "pure",
  DmaXferGetEnabled: "pure",
  // --- The ZX81 auto-RUN watch lives in a non-volatile static
  ArmAutoRun: "journaled",
  // --- Reads that look like reads but have device side effects (status latches, FIFOs, counters)
  ReadPort: "journaled",
  ReadPsgRegisterValue: "pure",
  DmaReadStatusByte: "journaled",
  CopperRead: "pure",
  SpriteReadPort303b: "journaled",
  JoystickReadPort1f: "pure",
  JoystickReadPort37: "pure",
  // --- The Next's mouse reads count themselves; the UART peer and the beeper sample getters bring
  // --- their device up to the current tact (test-only exports, but they change the image)
  MouseReadPortFadf: "journaled",
  MouseReadPortFbdf: "journaled",
  MouseReadPortFfdf: "journaled",
  UartPeerReadyToReceive: "journaled",
  UartPeerOutputCount: "journaled",
  GetBeeperSampleLeftMilli: "journaled",
  GetBeeperSampleRightMilli: "journaled",
  I2cReadSclPort: "pure",
  I2cReadSdaPort: "pure",
  DiskReadData: "pure",
  // --- Plain getters the verb rules cannot see
  ArenaCapacity: "pure",
  SlotCapacity: "pure",
  MaxProgramWords: "pure",
  BusEventFieldsSize: "pure",
  ChecksumPhysicalMemory: "pure",
  ExpansionEffectivePortEnable: "pure",
  ExpansionShouldPropagateIo: "pure",
  MousePortReadCount: "pure",
  Peek: "pure"
};

/** Exceptions that hold for one core only */
const CORE_OVERRIDES: Record<string, Record<string, ExportClass>> = {
  z88: {
    // --- The serial output buffer is volatile (host-side capture the guest never reads)
    ClearUartTx: "debug"
  },
  spp3e: {
    // --- The CPU's and the ULA's reads latch the floating-bus value; the host reads with the
    // --- side-effect-free `spp3ePeekMemory` / `spp3ePeekScreenMemoryOffset`
    ReadMemory: "journaled",
    ReadScreenMemoryOffset: "journaled",
    // --- Brings the PSG up to the current tact first (test-only)
    GetPsgCurrentOutput: "journaled"
  },
  tvc: {
    // --- Picks the CRTC type (Hitachi or Motorola 6845), machine state the image holds
    CrtcSetMotorola: "journaled"
  },
  ep: {
    // --- A byte of the 4 MB physical space, without a bus cycle
    ReadPhysical: "pure",
    // --- NICK's power-on register seed and the palette's levels: machine state the image holds
    NickSetSeed: "journaled",
    NickSetLinearPalette: "journaled",
    // --- Klive's FILE: device (`ep-ports.c`): reading the request is pure; taking it and answering it
    // --- let the waiting CPU go on
    HostFsGetRequest: "pure",
    HostFsTake: "journaled",
    HostFsDone: "journaled"
  },
  sam: {
    // --- A byte of an internal page, without a bus cycle (FFh for a page not fitted)
    ReadPage: "pure"
  },
  sc: {
    // --- Fills the front panel's latch view from the lit set: a volatile buffer only the host reads
    RefreshIndicatorLatchView: "debug"
  },
  tec1: {
    // --- As the Southern Cross's (`latch-display.c`)
    RefreshIndicatorLatchView: "debug",
    // --- The IDE's port read (`tec1-ports.c`): no latch strobe and no I/O log row, unlike the CPU's IN
    ReadPort: "pure"
  },
  tec1g: {
    // --- As the TEC-1's
    RefreshIndicatorLatchView: "debug",
    ReadPort: "pure",
    // --- Board and switch settings: power-on, RESET and immediate configuration, journaled like any host input
    SetBoard: "journaled",
    SetRomSwitches: "journaled",
    SetConfig: "journaled",
    SetFn: "journaled",
    SetClockFrequency: "journaled",
    // --- The matrix keyboard and the joystick: host input, as the keypad's keys
    SetMatrixKey: "journaled",
    SetJoystickBits: "journaled",
    // --- The serial line: the terminal's baud and the bytes it sends are host input; reading the decoded TX
    // --- bytes consumes the core's queue, which a replay refills as it re-runs the frames
    SerialSetBaud: "journaled",
    SerialSetLoopback: "journaled",
    // --- The cards: fitting one is a host setting; the RTC's time set from the host's clock is host input
    SetCards: "journaled",
    RtcPoke: "journaled",
    RtcPeek: "pure",
    // --- The SD card's sectors: the host's answers are input, the requests' getters are pure
    SetSdCardInfo: "journaled",
    SetSdReadResponse: "journaled",
    SetSdWriteResponse: "journaled",
    ClearSdHostCommand: "journaled",
    GetSdHostCommand: "pure",
    GetSdHostSector: "pure",
    GetSdWriteBufferPtr: "pure",
    GetSdWriteBufferLength: "pure",
    SerialRxWrite: "journaled",
    SerialRxClear: "journaled",
    SerialTxRead: "journaled",
    // --- Counters the terminal and the Ports panel read: no state changes
    SerialTxFramingErrors: "pure",
    SerialRxPending: "pure",
    // --- The port decoder as a function, for the IDE and the tests
    DecodeDevice: "pure",
    // --- Fills the LCD's view buffer for the host: volatile, the machine never reads it
    LcdRefresh: "debug"
  },
  mbc2: {
    RefreshIndicatorLatchView: "debug",
    // --- The I/O log's row for a sector or for each of its bytes, a volatile switch
    IoLogSetEachByte: "debug",
    // --- The IDE's port read (`mbc2-ios.c`): takes no character and leaves the stored opcode, unlike the CPU's IN
    ReadPort: "pure",
    // --- The serial line: settings and characters are host input; reading what the terminal received consumes the
    // --- core's queue, which a replay refills
    SerialSetBaud: "journaled",
    SerialSetPaced: "journaled",
    SerialSetRxBuffer: "journaled",
    SerialRxWrite: "journaled",
    SerialRxClear: "journaled",
    SerialTxRead: "journaled",
    SerialGetBaud: "pure",
    SerialRxPending: "pure",
    SerialGetRxCount: "pure",
    SerialGetRxLost: "pure",
    SerialGetTxFree: "pure",
    // --- The request for IOS's menu at the next RESET (Machine > Boot Menu), a user's input
    WantBootMenu: "journaled",
    // --- The SD card's answer to a request (`mbc2-disk.c`)
    HostAnswer: "journaled",
    CardChanged: "journaled",
    // --- The terminal: its size is a power-on setting. The picture and its colours are volatile: the host asks for a
    // --- picture of the grid, and the machine never reads it (`vt-terminal.c`)
    TerminalConfigure: "journaled",
    TerminalSetColours: "debug",
    TerminalRender: "debug",
    TerminalGlyphPtr: "pure",
    TerminalAttrPtr: "pure",
    TerminalPixelsPtr: "pure",
    TerminalGetRows: "pure",
    TerminalGetCursor: "pure",
    TerminalGetModes: "pure",
    TerminalGetBells: "pure",
    TerminalGetUnknown: "pure"
  },
  rc2014: {
    RefreshIndicatorLatchView: "debug",
    // --- The IDE's port read (`rc2014.c`): it leaves the 68B50's received character, unlike the CPU's IN
    ReadPort: "pure",
    DecodePort: "pure",
    // --- The serial line, as the Z80-MBC2's: the setting and the characters are host input
    SerialSetPaced: "journaled",
    SerialRxWrite: "journaled",
    SerialRxClear: "journaled",
    SerialTxRead: "journaled",
    SerialGetBaud: "pure",
    SerialRxPending: "pure",
    SerialGetRxLost: "pure",
    // --- The Compact Flash card: its size and the sectors the host answers with
    CfSetCard: "journaled",
    CfGetSectors: "pure",
    CfGetProtected: "pure",
    CfGetHostRequest: "pure",
    CfGetHostSector: "pure",
    CfBufferPtr: "pure",
    CfHostAnswer: "journaled",
    CfGetRegister: "pure",
    // --- The SIO's port B
    BSerialSetPaced: "journaled",
    BSerialRxWrite: "journaled",
    BSerialRxClear: "journaled",
    BSerialTxRead: "journaled",
    BSerialGetBaud: "pure",
    BSerialRxPending: "pure",
    BSerialGetRxLost: "pure",
    SioGetRegister: "pure",
    UartGetRegister: "pure",
    // --- The Zed's flash chip: whether a program wrote it, for the host's file
    FlashGetChanged: "pure",
    FlashSetUnchanged: "journaled",
    // --- The clock module: the time comes from the host's clock
    Ds1302SetTime: "journaled",
    Ds1302GetRegister: "pure",
    Ds1302RamPtr: "pure",
    // --- The sound module's registers, for the tests
    GetPsgRegisterIndex: "pure",
    GetPsgRegisterValue: "pure",
    GetPage: "pure",
    GetWindowPage: "pure",
    GetRomPages: "pure",
    SetClock: "journaled",
    AciaGetControl: "pure",
    AciaGetStatus: "pure",
    AciaGetRtsHigh: "pure",
    // --- The Digital I/O module's buttons are the user's
    DigitalSetButtons: "journaled",
    DigitalGetButtons: "pure",
    DigitalGetLeds: "pure",
    // --- The terminal, as the Z80-MBC2's
    TerminalConfigure: "journaled",
    TerminalSetColours: "debug",
    TerminalRender: "debug",
    TerminalGlyphPtr: "pure",
    TerminalAttrPtr: "pure",
    TerminalPixelsPtr: "pure",
    TerminalGetRows: "pure",
    TerminalGetCursor: "pure",
    TerminalGetModes: "pure",
    TerminalGetBells: "pure",
    TerminalGetUnknown: "pure"
  },
  c64: {
    // --- The host frame (a frame, then the instruction it ended in), the instruction's end alone, and the
    // --- test runs by cycles and to the debug cartridge's exit
    ExecuteHostFrame: "execution",
    FinishInstruction: "execution",
    Run: "execution",
    RunUntilExit: "execution",
    // --- Power on: the chips' reset and the RAM pattern
    Init: "journaled",
    ReleaseAllKeys: "journaled",
    // --- The access log's capture flag and the debug target are volatile (`build-c64-wasm.cjs`)
    SetCapture: "debug",
    SetDebugTarget: "debug",
    // --- A half-track's buffer size, a constant
    DiskTrackBytes: "pure",
    // --- The expansion port (`c64-cart.c`, IDE_INTEGRATION.md step 7n): a cartridge in or out changes the PLA's
    // --- GAME/EXROM lines and the memory map. The host power-cycles around both (`restartWithMedia`), but the calls
    // --- change the image, so they are journaled like every other Insert/Remove
    CartInsert: "journaled",
    CartRemove: "journaled",
    // --- The host has taken an EasyFlash's written banks (as `DiskClearDirty`)
    CartClearDirty: "journaled"
  },
  // --- As the C64's
  vic20: {
    ExecuteHostFrame: "execution",
    FinishInstruction: "execution",
    Run: "execution",
    RunUntilExit: "execution",
    // --- Power on: the VIC, the RAM expansion and the RAM pattern
    Init: "journaled",
    ReleaseAllKeys: "journaled",
    SetCapture: "debug",
    SetDebugTarget: "debug",
    DiskTrackBytes: "pure",
    // --- The cartridge's blocks go into the memory map
    CartInsert: "journaled"
  }
};

/** Runs the machine */
const EXECUTION = /^(ExecuteFrame|ExecuteInstruction|ExecuteUntilStop)$/;

/** Reads state */
const PURE =
  /^([A-Z][a-z0-9]*)?(Get|Is|Has|Peek)([A-Z0-9]|$)|Ptr$|Capacity$|^Read(Memory|PhysicalMemory|RamBank|RomBank|ScreenMemoryOffset|FloatingBus)$/;

/** Volatile debugging state */
const DEBUG = /^(Trace)/;

/**
 * Changes machine state. The verbs and device nouns are listed, not matched loosely, so an export
 * with a new verb is unclassified and the contract test asks for a decision.
 */
const JOURNALED = new RegExp(
  "^(" +
    [
      // --- Verbs
      "Set",
      "Write",
      "Upload",
      "Insert",
      "Remove",
      "Eject",
      "Clear",
      "Reset",
      "HardReset",
      "Press",
      "Raise",
      "Signal",
      "Delay",
      "Advance",
      "Append",
      "Generate",
      "Prepare",
      "Process",
      "Render",
      "Draw",
      "Configure",
      // --- Devices whose exports (other than Get/Is/Has) change the device
      "Tape",
      "Disk",
      "Beta",
      "Fdc",
      "Dock",
      "DivMmc",
      // --- The Videoton TVC's HBF floppy card (`tvc-hbf.c`): the card, its disks, their write-back
      "Hbf",
      // --- The Enterprise's EXDOS card (`ep-exdos.c`): its disks and their write-back
      "Exdos",
      // --- The Interface 1 (`zx-spectrum-if1.c`): connect, ROM, paging, cartridges, write-back
      "If1",
      "Dma",
      "Sprite",
      "UartPeer",
      "I2c",
      "Mouse",
      "Joystick",
      "Expansion",
      "Rtc",
      // --- The Pi I2S sample source (`zxnext-pi-i2s.c`): connect, deliver, end
      "PiI2s",
      "Ctc",
      "Copper",
      // --- Test-only hooks that move clocks
      "Test"
    ].join("|") +
    ")([A-Z0-9]|$)"
);

/** An export's name without its core's prefix, or undefined when it has none of them */
export function stripCorePrefix(coreId: string, name: string): string | undefined {
  for (const prefix of CORE_EXPORT_PREFIXES[coreId] ?? []) {
    if (name.startsWith(prefix) && name.length > prefix.length && /[A-Z]/.test(name[prefix.length])) {
      return name.slice(prefix.length);
    }
  }
  return undefined;
}

/**
 * The class of a core's export
 * @returns undefined for an export the contract does not classify (a contract-test failure)
 */
export function classifyExport(coreId: string, name: string): ExportClass | undefined {
  if (name === "memory") return "pure";
  for (const [pattern, cls] of SHARED) if (pattern.test(name)) return cls;
  const rest = stripCorePrefix(coreId, name);
  if (rest === undefined) return undefined;
  const override = CORE_OVERRIDES[coreId]?.[rest] ?? OVERRIDES[rest];
  if (override) return override;
  if (EXECUTION.test(rest)) return "execution";
  if (DEBUG.test(rest)) return "debug";
  if (PURE.test(rest)) return "pure";
  if (JOURNALED.test(rest)) return "journaled";
  return undefined;
}

/** The exports of a list the contract leaves unclassified */
export function unclassifiedExports(coreId: string, names: readonly string[]): string[] {
  return names.filter((n) => classifyExport(coreId, n) === undefined);
}

/**
 * A core's journaled exports, sorted: a debug recording's journal names them, so two builds whose
 * lists differ cannot replay each other's recordings (`dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` D3, T2)
 * @param names The module's export names (`WebAssembly.Module.exports`)
 */
export function journaledExportNames(coreId: string, names: readonly string[]): string[] {
  return names.filter((name) => classifyExport(coreId, name) === "journaled").sort();
}
