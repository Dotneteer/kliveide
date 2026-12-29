import type { SerialByte } from "@common/serial/serialTypes";
import type { PartitionInfoSet, PartitionRole } from "@common/annotations/partitionInfo";
import type { RomSource } from "@common/roms/romIdentity";
import type {
  DebugRecordingCompatibility,
  DebugRecordingLoadOptions,
  DebugRecordingLoadResult,
  DebugRecordingSaveOptions,
  DebugRecordingSaveResult
} from "@common/debugRecording/debugRecordingTypes";
import { PsgChipState } from "@emu/abstractions/PsgChipState";
import { MachineCommand } from "@abstractions/MachineCommand";
import { buildMessagingProxy } from "./MessageProxy";
import type { BreakpointHit } from "@common/automation/protocol";
import { MessengerBase } from "./MessengerBase";
import { BreakpointInfo, BreakpointScope } from "@abstractions/BreakpointInfo";
import { SysVar } from "@abstractions/SysVar";
import { CodeToInject } from "@abstractions/CodeToInject";
import { ResolvedBreakpoint } from "@emu/abstractions/ResolvedBreakpoint";
import { FloppyLogEntry } from "@abstractions/FloppyLogEntry";
import { MemoryPageInfo } from "@emu/machines/zxNext/nextMemoryLayout";
import { CallStackInfo } from "@emu/abstractions/CallStack";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { IMemorySection } from "@abstractions/MemorySection";
import type { SourceLevelDebugInfo } from "@abstractions/CompilerInfo";
import type { SourceActivationInfo, SourceStopInfo } from "@abstractions/SourceDebugInfo";
import type { SourceStepKind } from "@emu/machines/SourceStepDecision";
import type { EpDaveDebugState, EpNickDebugState } from "@emu/machines/enterprise/EpDebugState";
import type { SamAsicDebugState, SamSaaDebugState } from "@emu/machines/samcoupe/SamDebugState";
import type {
  C64CiaDebugState,
  C64SidDebugState,
  C64VicDebugState
} from "@emu/machines/commodore/c64/C64DebugState";
import type { CbmDrivePanelState } from "@emu/machines/commodore/cbmDriveState";
import type { CbmViaDebugState } from "@emu/machines/commodore/cbmViaState";
import type { Vic20VicDebugState } from "@emu/machines/commodore/vic20/Vic20DebugState";
import type { ExecutionHistoryInfo, ExecutionHistoryPage } from "@common/history/historyTypes";
import type {
  ProfileEdges,
  ProfileSample,
  ProfileStatus,
  ProfileTouched,
  ProfileTouchedByte,
  ProfileView
} from "@common/profile/profileTypes";
import type { HistoryServiceSpan } from "@common/history/serviceSpans";
import type {
  InterruptStopEvent,
  NextInterruptEvents,
  NextInterruptState
} from "@common/zxnext/interrupts/interruptState";
import type { NextDmaState } from "@common/zxnext/dma/dmaState";
import type { NextDmaLog } from "@common/zxnext/dma/dmaLog";
import type { IoLog, IoPortMap } from "@common/ioLog/ioLog";
import type { NextDmaBus } from "@common/zxnext/dma/dmaBus";
import type { NextDmaTransfers } from "@common/zxnext/dma/dmaTransfers";
import type { DmaHit, DmaStepMode } from "@common/zxnext/dma/dmaStops";
import type { HistoryRegisters } from "@common/history/historyRecord";
import type {
  HistoricalCpuInfo,
  HistoryNavigationOp,
  HistoryNavigationOptions,
  HistoryNavigationResult
} from "@common/history/historyNavigation";
import type { Z88SnapshotLoadMode, Z88SnapshotLoadResult } from "@common/z88/z88SnapshotLoadTypes";
import type { TilemapRegs } from "@common/zxnext/tilemap/tilemapDecode";
import type { Layer2Regs } from "@common/zxnext/layer2/layer2Decode";
import type { NextLayerDebug, NextPixelProbe } from "@common/zxnext/layers/layerMix";
import type {
  SpectrumSnapshotLoadMode,
  SpectrumSnapshotLoadOptions,
  SpectrumSnapshotLoadResult
} from "@common/spectrum/snapshot/spectrumSnapshotLoadTypes";
import type { SpectrumSnapshotSaveResult } from "@common/spectrum/snapshot/spectrumSnapshotSaveTypes";
import type { PiI2sSourceSpec, PiI2sStatus } from "@common/zxnext/piI2s";
import type { SpectrumSnapshotFormat } from "@common/spectrum/snapshot/spectrumSnapshot";
import type { SzxCreator } from "@common/spectrum/snapshot/szxWriter";
import type {
  MachineStateLoadMode,
  MachineStateLoadResult,
  MachineStateSaveResult,
  SdCardFingerprint
} from "@common/machineState/machineStateTypes";

import type {
  RzxPlayMode,
  RzxPlayOptions,
  RzxPlayResult,
  RzxRecordResult,
  RzxRollbackResult,
  RzxStopRecordingResult,
  RzxVideoOptions
} from "@common/spectrum/rzx/rzxCommandTypes";
import type { AudioMixerFrame } from "@common/audio/audioMixerModel";

const NO_PROXY_ERROR = "Method should be implemented by a proxy.";

/**
 * This class defines the shape of the Emu process API that can be called from
 * the main and Ide processes. The methods are called through a JavaScript proxy.
 */
class EmuApiImpl {
  /**
   * Sets the machine type and optional model/configuration.
   * @param _machineId The machine type ID.
   * @param _modelId Optional model ID.
   * @param _config Optional configuration object.
   */
  /**
   * @returns True if the requested machine became the live one; false if a later, concurrent
   * machine change superseded this call while it was still setting up.
   */
  async setMachineType(
    _machineId: string,
    _modelId?: string,
    _config?: Record<string, any>
  ): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Issues a machine command, optionally with a custom command string.
   * @param _command The machine command to issue.
   * @param _customCommand Optional custom command string.
   */
  async issueMachineCommand(_command: MachineCommand, _customCommand?: string): Promise<any> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Displays a registered EMU dialog.
   * @param _dialogId Numeric dialog ID.
   * @param _dialogData Optional dialog payload.
   */
  async displayDialog(_dialogId: number, _dialogData?: any): Promise<unknown | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets the tape file for the emulator.
   * @param _file The tape file name.
   * @param _contents The tape file contents as Uint8Array.
   * @param _confirm Optional flag to show confirmation.
   * @param _suppressError Optional flag to suppress errors.
   * @param _restoring The tape comes back from the last session at startup: a tape of another
   * machine waits for it without saying so (errors are still reported unless suppressed)
   */
  async setTapeFile(
    _file: string,
    _contents: Uint8Array,
    _confirm?: boolean,
    _suppressError?: boolean,
    _restoring?: boolean
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Inserts a `.dck` cartridge into a Timex 2068's DOCK (`dev/plans/TIMEX_SCORPION_PLAN.md` G9.4b); a
   * running machine restarts, since the ROM looks for a cartridge when it starts
   * @param _file The cartridge file
   * @param _contents Its bytes
   * @returns Why it cannot be inserted, or undefined
   */
  async setDockFile(_file: string, _contents: Uint8Array): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Removes the cartridge from the DOCK; a running machine restarts */
  async ejectDock(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Inserts a cartridge into the C64's expansion port (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n,
   * D-7.17): a `.crt` file, or a raw 8K/16K `.bin`/`.rom`; a running machine power-cycles
   * @param _file The cartridge file
   * @param _contents Its bytes
   * @returns Why it cannot be inserted, or undefined
   */
  async setC64CartridgeFile(_file: string, _contents: Uint8Array): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Removes the C64's cartridge; a running machine power-cycles */
  async ejectC64Cartridge(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Inserts a cartridge into the VIC-20's expansion port (`dev/plans/commodore/VIC20.md` step 9i): a `.crt` file, a raw ROM
   * image or a `.prg` at a cartridge block's address; a running machine power-cycles
   * @param _file The cartridge file
   * @param _contents Its bytes
   * @returns Why it cannot be inserted, or undefined
   */
  async setVic20CartridgeFile(_file: string, _contents: Uint8Array): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Removes the VIC-20's cartridge; a running machine power-cycles */
  async ejectVic20Cartridge(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Changes the LCD resolution of the live Cambridge Z88 and hard-resets it, keeping its ROM and its
   * cards with their contents (`applyZ88LcdSize`)
   * @param _screenSize The new `MC_SCREEN_SIZE` value, e.g. "640x200"
   * @returns false when the live machine is not a Z88 (nothing changes)
   */
  async setZ88LcdSize(_screenSize: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Loads a `.z88` (OZvm) snapshot into the emulator, rebuilding the machine as a Z88 that fits it
   * when needed (`dev/plans/Z88_SNAPSHOT_PLAN.md` §4.5).
   * @param _contents The `.z88` file
   * @param _mode "run": start; "debug": start debugging, stopping at the snapshot's PC before that
   * instruction runs
   * @returns What was loaded; rejects with the reason when the snapshot cannot be loaded
   */
  async loadZ88Snapshot(
    _contents: Uint8Array,
    _mode: Z88SnapshotLoadMode
  ): Promise<Z88SnapshotLoadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Loads a ZX Spectrum `.sna` / `.z80` / `.szx` snapshot into the emulator, switching to the
   * machine it needs (`dev/plans/ZX_SPECTRUM_SNAPSHOT_PLAN.md` §4.5).
   * @param _fileName The snapshot's file name (its extension picks the format)
   * @param _contents The snapshot file
   * @param _mode "run": start; "debug": start debugging, stopping at the snapshot's PC before that
   * instruction runs
   * @param _options `keepModel` (a project is open) and the disks the IDE read for a `.szx` file
   * @returns What was loaded; rejects with the reason when the snapshot cannot be loaded
   */
  async loadSpectrumSnapshot(
    _fileName: string,
    _contents: Uint8Array,
    _mode: SpectrumSnapshotLoadMode,
    _options?: SpectrumSnapshotLoadOptions & {
      disks?: { drive: number; fileName: string; contents: Uint8Array }[];
      microdrives?: { drive: number; fileName: string; contents: Uint8Array }[];
    }
  ): Promise<SpectrumSnapshotLoadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Plays an RZX input recording, switching to the machine it needs (`dev/plans/RZX_PLAN.md` §4.5)
   * @param _fileName The file's name, for messages
   * @param _contents The `.rzx` file
   * @param _mode "run", or "debug" (stop at the snapshot's PC before that instruction runs)
   * @param _options Keep the project's model; the segment to start at
   */
  async playRzx(
    _fileName: string,
    _contents: Uint8Array,
    _mode: RzxPlayMode,
    _options?: RzxPlayOptions
  ): Promise<RzxPlayResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Renders an RZX recording to video with the screen recorder (`dev/plans/RZX_PLAN.md` §4.7). Returns
   * once rendering has started; the video stops by itself at the recording's end or a desync.
   */
  async renderRzxToVideo(
    _fileName: string,
    _contents: Uint8Array,
    _options?: RzxVideoOptions
  ): Promise<RzxPlayResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts recording an RZX file from the machine's current state (D16)
   * @param _creator The program and version written into the file
   */
  async startRzxRecording(_creator: { name: string; major: number; minor: number }): Promise<RzxRecordResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Stops the RZX recording and returns the finalised file; the machine stays paused */
  async stopRzxRecording(): Promise<RzxStopRecordingResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Throws the RZX recording away */
  async discardRzxRecording(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Rolls the RZX recording back
   * @param _back 1: the latest rollback point, 2: the one before it, ...
   */
  async rollbackRzxRecording(_back?: number): Promise<RzxRollbackResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Inserts a rollback point at the next frame end */
  async insertRzxRollbackPoint(): Promise<{ frame: number }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves the running ZX Spectrum 48K, 128K or +2E/+3E as a `.sna`, `.z80` or `.szx` snapshot
   * (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.3). A running machine is paused for the
   * capture and runs on afterwards; a paused one stays paused.
   * @param _format The file format
   * @param _creator The program a `.szx` file names as its creator
   * @returns The file's bytes and what the format could not hold; rejects with the reason when the
   * machine cannot be saved in that format
   */
  async saveSpectrumSnapshot(
    _format: SpectrumSnapshotFormat,
    _creator?: SzxCreator
  ): Promise<SpectrumSnapshotSaveResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves the machine's complete state as a Klive state file (`.kls`;
   * `dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` §4.8). A running machine runs on afterwards.
   * @param _options The Klive version for the header; the Next SD card's fingerprint
   * @returns The file; rejects when the machine has no state or cannot save one
   */
  async saveMachineStateFile(_options: {
    kliveVersion: string;
    sdCard?: SdCardFingerprint;
  }): Promise<MachineStateSaveResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Loads a Klive state file, switching to the machine it was saved on, then runs or debugs it.
   * @param _fileName The file's name, for messages
   * @param _contents The file
   * @param _mode "run", or "debug" (stop at PC before that instruction runs)
   * @param _options The live SD card's fingerprint; load even when it has changed
   */
  async loadMachineStateFile(
    _fileName: string,
    _contents: Uint8Array,
    _mode: MachineStateLoadMode,
    _options?: { currentSdCard?: SdCardFingerprint; acceptChangedSdCard?: boolean }
  ): Promise<MachineStateLoadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves the reverse-debugging timeline as a debug recording (`.klr`;
   * `dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` §4.4). A running machine runs on afterwards.
   * @param _options What to save, and the IDE's part of it (version, watches, sources, SD card)
   * @returns The file; rejects when the machine keeps no timeline
   */
  async saveDebugRecording(_options: DebugRecordingSaveOptions): Promise<DebugRecordingSaveResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a debug recording: the machine it was made on, its timeline, paused where it was saved
   * (`dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` §4.4, D10)
   * @param _fileName The file's name, for messages
   * @param _contents The file
   * @param _kliveVersion This Klive's version (the same-build message, D3)
   * @param _options Where to land, `-verify`, `-nobreakpoints`, the end-state fallback, the SD card
   */
  async loadDebugRecording(
    _fileName: string,
    _contents: Uint8Array,
    _kliveVersion: string,
    _options?: DebugRecordingLoadOptions
  ): Promise<DebugRecordingLoadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Whether this build can replay a debug recording (the viewer, `dev/plans/DEBUG_SESSION_RECORDING_PLAN.md`
   * D19): known when the running machine has the recording's core
   * @param _header The recording's identity
   * @param _kliveVersion This Klive's version, for the message
   */
  async checkDebugRecording(
    _header: { kliveVersion: string; coreId: string; fingerprint: string; codeHash: string; contractHash: string; memorySize: number },
    _kliveVersion: string
  ): Promise<DebugRecordingCompatibility> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves the machine's state into its in-memory quick slot (D19 of
   * `dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md`); a running machine runs on.
   */
  async quickSaveMachineState(): Promise<{ machineName: string; pc: number }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Restores the machine's quick-saved state and leaves it Paused; rejects when there is none.
   */
  async quickRestoreMachineState(): Promise<{ pc: number }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets the disk file for the specified drive.
   * @param _diskIndex The disk drive index.
   * @param _file Optional disk file name.
   * @param _contents Optional disk file contents.
   * @param _confirm Optional flag to show confirmation.
   * @param _suppressError Optional flag to suppress errors.
   */
  async setDiskFile(
    _diskIndex: number,
    _file?: string,
    _contents?: Uint8Array,
    _confirm?: boolean,
    _suppressError?: boolean
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets write protection for a disk drive.
   * @param _index The disk drive index.
   * @param _protect True to enable write protection.
   */
  async setDiskWriteProtection(_index: number, _protect: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Puts a sample source on a ZX Spectrum Next's Raspberry Pi I2S input in place of the Pi, or takes it
   * off (`dev/plans/PI_I2S_AUDIO_PLAN.md` §4). The stream starts at once.
   * @param _spec The source: off, a tone, or a WAV file's bytes
   * @returns The stream's state afterwards
   * @throws when the machine is not a Next, or the WAV file cannot be decoded (the message names why)
   */
  async setPiI2sSource(_spec: PiI2sSourceSpec): Promise<PiI2sStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** The Next's Pi I2S stream, or undefined when nothing streams (or the machine is not a Next) */
  async getPiI2sStatus(): Promise<PiI2sStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Puts a cartridge (an `.mdr`'s bytes) into Microdrive 1 (0) or 2 (1), or ejects it (no contents)
   * (`dev/plans/MICRODRIVE_PLAN.md`)
   */
  async setMicrodriveFile(_drive: number, _file?: string, _contents?: Uint8Array): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Sets a Microdrive cartridge's write protection */
  async setMicrodriveWriteProtection(_drive: number, _protect: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A Microdrive's cartridge as an `.mdr`, with the guest's writes; undefined without one */
  async getMicrodriveImage(_drive: number): Promise<Uint8Array | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The Pentagon's TR-DOS disk in a drive as a `.trd` image, with the guest's writes (to save an
   * `.scl` disk, which is never written back); undefined without a Beta 128 or a disk
   */
  async getTrdosDiskImage(_index: number): Promise<Uint8Array | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The C64's drive 8 (`CbmDisks.ts`): the guest's writes not yet published, as the disk's whole new image (a D64,
   * or a G64 when it is no longer standard GCR), taken so they are not published again; undefined when there are none
   */
  async takeCbmDiskImage(): Promise<Uint8Array | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The C64's EasyFlash cartridge: the banks the program wrote and Klive has not saved yet, by bank (ROMH's plus 64),
   * taken so they are not published again; undefined when there are none
   */
  async takeC64CartridgeChanges(): Promise<Map<number, Uint8Array> | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the current CPU state. While the history cursor is in the past it is the state at the
   * cursor (`dev/plans/LITE_STEP_BACK_PLAN.md` D2), with `history` set; `present` asks for the live one.
   * `cpuIndex` names another of the machine's `cpus` (the C64's drive 8 is 1): its live state, which no
   * history records.
   */
  async getCpuState(_options?: { present?: boolean; cpuIndex?: number }): Promise<CpuState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The CPU the debugger steps, as an index into the machine's `cpus` (0 when the machine has one)
   * (`dev/plans/commodore/IDE_INTEGRATION.md` step 7g)
   */
  async getDebugTarget(): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Makes another of the machine's CPUs the one Step Into, Over and Out step; ignored by a machine with
   * one CPU
   * @param _cpuIndex An index into the machine's `cpus`
   */
  async setDebugTarget(_cpuIndex: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the current ULA state.
   */
  async getUlaState(): Promise<UlaState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the current PSG chip state.
   */
  async getPsgState(): Promise<PsgChipState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Videoton TVC's video circuit state.
   */
  async getTvcVideoState(): Promise<TvcVideoState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Southern Cross's port state: the two latches, the keypad buffer and the clock.
   */
  async getScIoState(): Promise<ScIoState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the TEC-1's port state: the two latches, port 0, the keypad's NMIs, MON SELECT and the clock.
   */
  async getTec1gIoState(): Promise<Tec1gIoState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** What the Z80-MBC2's firmware, IOS, stands at: the stored operation, the disk, the interrupts, the serial line */
  async getMbc2IosState(): Promise<Mbc2IosState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** The RC2014's serial chip, its memory map and its Compact Flash card */
  async getRc2014State(): Promise<Rc2014State> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  async getTec1IoState(): Promise<Tec1IoState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Enterprise 64/128's NICK state (ports, counters, current LPB, LPT).
   */
  async getEpNickState(): Promise<EpNickDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Enterprise 64/128's DAVE state (paging, interrupts, BFh, sound).
   */
  async getEpDaveState(): Promise<EpDaveDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the SAM Coupé's ASIC state (paging, video mode, CLUT, border, interrupts, the beam).
   */
  async getSamAsicState(): Promise<SamAsicDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the SAM Coupé's SAA 1099 state (its registers, decoded per channel).
   */
  async getSamSaaState(): Promise<SamSaaDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the C64's VIC-II state (the beam, the display logic, the mode and pointers, the sprites, the IRQ).
   */
  async getC64VicState(): Promise<C64VicDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets a C64 CIA's state (0 = CIA 1, 1 = CIA 2): ports, timers, interrupts, TOD, serial port.
   */
  async getC64CiaState(_index: number): Promise<C64CiaDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the C64's SID state: the three voices, the filter and the volume.
   */
  async getC64SidState(): Promise<C64SidDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the VIC-20's VIC state (the beam, the text window, the addresses, the colours, the voices, pen and paddles).
   */
  async getVic20VicState(): Promise<Vic20VicDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets one of the VIC-20's own VIAs (0 = VIA 1, $9110; 1 = VIA 2, $9120).
   */
  async getVic20ViaState(_index: number): Promise<CbmViaDebugState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets a Commodore machine's drive 8: the head, the disk, the mechanics, and VIA `viaIndex` (0 = VIA1, 1 = VIA2).
   */
  async getCbmDriveState(_viaIndex: number): Promise<CbmDrivePanelState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the current Blink device state.
   */
  async getBlinkState(): Promise<BlinkState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Erases all breakpoints in the emulator.
   */
  async eraseAllBreakpoints(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets a breakpoint in the emulator.
   * @param _breakpoint The breakpoint information.
   */
  async setBreakpoint(_breakpoint: BreakpointInfo): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Removes a breakpoint from the emulator.
   * @param _breakpoint The breakpoint information.
   */
  async removeBreakpoint(_breakpoint: BreakpointInfo): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Lists all breakpoints in the emulator.
   */
  async listBreakpoints(): Promise<BreakpointsInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Enables or disables a breakpoint.
   * @param _breakpoint The breakpoint information.
   * @param _enable True to enable, false to disable.
   */
  async enableBreakpoint(_breakpoint: BreakpointInfo, _enable: boolean): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the memory contents for the specified partition.
   * @param _partition Optional memory partition index.
   * @param _options `cpuIndex`: another of the machine's `cpus` (the C64's drive 8 is 1): its 64K as that CPU
   *   sees it, its PC and SP, and its breakpoints; no partitions, no history. Without it, the machine's own
   *   CPU's breakpoints only.
   */
  async getMemoryContents(_partition?: number, _options?: { cpuIndex?: number }): Promise<MemoryInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the system variables.
   */
  async getSysVars(): Promise<SysVar[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Injects code into the emulator.
   * @param _codeToInject The code to inject.
   */
  async injectCodeCommand(_codeToInject: CodeToInject): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Runs code in the emulator, optionally in debug mode.
   * @param _codeToInject The code to run.
   * @package _additionalInfo Additional information for code execution.
   * @param _debug True to run in debug mode.
   * @param _projectDebug True to use project debug mode.
   */
  async runCodeCommand(
    _codeToInject: CodeToInject,
    _additionalInfo: any,
    _debug: boolean,
    _projectDebug: boolean
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Resets the machine and starts the tape in its deck loading: types `LOAD ""` on a 48K, chooses
   * the Tape Loader on a 128K or +2/+3. The tape must already be inserted (`MainApi.setTapeFile`).
   * @param _debug Arm the breakpoints once the keystrokes are typed
   */
  async startDiskBoot(_debug: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Resets the machine and boots the cartridge in Microdrive 1 (`dev/plans/MICRODRIVE_PLAN.md` 4.3) */
  async startMicrodriveBoot(_debug: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  async startTapeLoad(_debug: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Puts a card application into the Z88's application slot and starts it: the machine soft-resets,
   * then □ + the application's key is pressed once OZ is ready (`z88AppFlow.ts`; a z88dk C program,
   * `dev/plans/Z88DK_INTEGRATION_PLAN.md` §7).
   * @param _file The card image (`.epr`)
   * @param _sizeKb Its size in KB (32, 128 or 256)
   * @param _appKey The application's key, a letter
   * @param _debug Arm the breakpoints once the keys are pressed
   */
  async startZ88Application(_file: string, _sizeKb: number, _appKey: string, _debug: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Resolves breakpoints in the emulator.
   * @param _breakpoints The breakpoints to resolve.
   */
  async resolveBreakpoints(_breakpoints: ResolvedBreakpoint[]): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Scrolls breakpoints by a shift value within bounds.
   * @param _addr The breakpoint address info.
   * @param _shift The shift value.
   * @param _lowerBound Optional lower bound.
   * @param _upperBound Optional upper bound.
   */
  async scrollBreakpoints(
    _addr: BreakpointInfo,
    _shift: number,
    _lowerBound?: number,
    _upperBound?: number
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Zeroes one breakpoint's hit counter, or every counter when no breakpoint is given.
   * @param _breakpoint The breakpoint whose counter to reset
   * @returns False when the breakpoint does not exist
   */
  async resetBreakpointHits(_breakpoint?: BreakpointInfo): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Replaces the program symbols breakpoint conditions bind their labels to (integer symbols of the
   * last successful build, keyed lower-case; NEX bank-local labels keyed `<bank>:<name>`).
   * @param _symbols The symbol table
   */
  async setConditionSymbols(_symbols: Record<string, number>): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Replaces the breakpoints owned by `_scope`, leaving every other owner's alone.
   * @param _bps The breakpoints to install for this scope.
   * @param _scope Which existing breakpoints this call may remove.
   */
  async resetBreakpointsTo(_bps: BreakpointInfo[], _scope: BreakpointScope): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Replaces the breakpoints owned by `_scope` atomically, preserving each breakpoint's disabled
   * state. Prefer this over erasing and re-adding breakpoints one by one, which lets concurrent
   * breakpoint edits be lost between the individual calls.
   * @param _bps The breakpoints to install for this scope.
   * @param _scope Which existing breakpoints this call may remove.
   */
  async restoreBreakpoints(_bps: BreakpointInfo[], _scope: BreakpointScope): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Normalizes breakpoints for a resource and line count.
   * @param _resource The resource (file) name.
   * @param _lineCount The number of lines in the resource.
   */
  async normalizeBreakpoints(_resource: string, _lineCount: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the state of the NEC UPD765 floppy controller.
   */
  async getNecUpd765State(): Promise<FloppyLogEntry[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts a script in the emulator.
   * @param _id The script ID.
   * @param _scriptFile The script file name.
   * @param _contents The script contents.
   */
  async startScript(_id: number, _scriptFile: string, _contents: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Stops a running script in the emulator.
   * @param _id The script ID.
   */
  async stopScript(_id: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Next register descriptors.
   */
  async getNextRegDescriptors(): Promise<NextRegDescriptors> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Next register state.
   */
  async getNextRegState(): Promise<NextRegState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * What the execution-history ring holds (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` §4.4), or
   * undefined when the machine does not record history.
   */
  async getHistoryInfo(): Promise<ExecutionHistoryInfo | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Up to `count` consecutive history records from `fromSequence` on, raw (`decodeHistoryPage`
   * reads them), or undefined when the machine does not record history.
   */
  async getHistoryRecords(_fromSequence: number, _count: number): Promise<ExecutionHistoryPage | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The outermost interrupt service spans of the held history records, for the viewer to fold
   * (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` D10), or undefined when the machine does not
   * record history.
   */
  async getHistoryServiceSpans(): Promise<HistoryServiceSpan[] | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Empties the execution-history ring.
   */
  async clearHistory(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  // --- The access profile: code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md`
  // --- §4.2). Undefined on a machine whose core does not profile, or with advanced debugging off.

  /** What the profile holds (`coverage status`) */
  async getProfileStatus(): Promise<ProfileStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Turns profiling on or off for the session (D6)
   * @param _counters Keep the counters too; omitted, the setting decides
   */
  async setProfiling(_enabled: boolean, _counters?: boolean): Promise<ProfileStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Clears the flags, the counters and the time */
  async resetProfile(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The flags (and counts) of the 64K the CPU sees now, or of one partition (the memory view's heat
   * map, D14)
   */
  async getProfileView(_partition?: number, _withCounts?: boolean): Promise<ProfileView | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The flags (and execution counts) at CPU addresses, each in its partition - or, where the
   * partition is null, in what is paged there now (the editor strip and the disassembly, D11-D13)
   */
  async getProfileSample(
    _addresses: number[],
    _partitions?: (number | null)[],
    _withCounts?: boolean
  ): Promise<ProfileSample | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Every touched byte with one of `mask`'s flags (exports, the SMC report) */
  async getProfileTouched(_mask?: number): Promise<ProfileTouched | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Merges a saved run into the profile (`coverage load`, D16) */
  async mergeProfile(
    _bytes: ProfileTouchedByte[],
    _totals: { instructions: number; timeTotal: number }
  ): Promise<ProfileStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  // --- The profiler (`dev/plans/PROFILER_PLAN.md` D1, D2, D9-D12)

  /**
   * Starts a profiling window: resets the profile, turns it on with counters and, with `calls`, the
   * call tracker; `at`/`until` are CPU addresses where counting starts and profiling stops (D2)
   */
  async startProfiling(_options?: { calls?: boolean; at?: number; until?: number }): Promise<ProfileStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Ends the window without a reset (D1): the data stays frozen */
  async stopProfiling(): Promise<ProfileStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** The call graph's edges, open frames folded in (D12); undefined without a profile */
  async getProfileEdges(): Promise<ProfileEdges | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The profile offset each 8K slot of the 64K maps to now, null where nothing backs it: how the
   * profiler places unbanked code, which runs in whatever is paged (D6)
   */
  async getProfileSlotOffsets(): Promise<(number | null)[] | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Moves the history cursor (`dev/plans/LITE_STEP_BACK_PLAN.md` D4): Step Back, Step Forward, Reverse
   * Step Over/Out, Reverse Continue, Return to Present, or to a record. Never changes the machine.
   */
  async navigateHistory(
    _op: HistoryNavigationOp,
    _options?: HistoryNavigationOptions
  ): Promise<HistoryNavigationResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Take over here (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D12): the point in the past the machine
   * stands at becomes the present. False when the machine is not in the past.
   */
  async takeOverHere(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * What Take over here would leave behind (`dev/plans/REVERSE_DEBUGGING_PLAN.md` T4): SD card sector
   * writes it reverts, files saved to tape that stay. Undefined without a timeline.
   */
  async getForkPreview(): Promise<{ sdWrites: number; hostFiles: string[] } | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reverse Continue (D15) with progress and cancel: resolves when the search ends; while it runs,
   * the emulator state's `reverseDebug.searchedIntervals` counts the keyframe intervals covered
   */
  async reverseContinue(): Promise<HistoryNavigationResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Stops a running Reverse Continue search; false when none runs */
  async cancelReverseContinue(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next Copper's state: its list RAM, mode, pointers and beam.
   */
  async getCopperState(): Promise<CopperState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next interrupt system: the daisy chain, the modes, the vector table words and
   * the NMI. Reading it never changes the machine.
   */
  async getInterruptState(): Promise<NextInterruptState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next DMA's state: its registers, working addresses, counter and sequencers.
   * Reading it never changes the machine.
   */
  async getDmaState(): Promise<NextDmaState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next DMA Port Log's records written since `since` (all held ones by default),
   * oldest first.
   */
  async getDmaLog(_since?: number): Promise<NextDmaLog> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the running machine's I/O log: the CPU's port accesses recorded since `since`, oldest first,
   * and its port map (`src/common/ioLog/ioLog.ts`).
   */
  async getIoLog(_since?: number): Promise<{ log: IoLog; portMap?: IoPortMap }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The Serial Terminal (`dev/plans/TEC1G_PLAN.md` §3.7, D14): the bytes the running machine sent on its serial line
   * since the last call. Here and below, `port` picks the line of a machine that has more than one, from 0 up.
   */
  async serialReceive(_port?: number): Promise<SerialByte[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Queues bytes for the running machine to receive on its serial line, at the line's pace; resolves to how many
   * the queue took.
   */
  async serialSend(_bytes: number[], _port?: number): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The running machine's serial line: its baud and the bytes still waiting to go out to it, and the names of the
   * machine's lines when it has more than one
   */
  async getSerialStatus(_port?: number): Promise<{ baud: number; pending: number; ports?: readonly string[] }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Forgets every byte still waiting to go out to the running machine */
  async serialClear(_port?: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Switches the running machine's I/O log recording on or off.
   */
  /** Logs every byte of a sector transfer instead of one row for it; nothing on a machine without them */
  async setIoLogEachByte(_on: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  async setIoLogRecording(_enabled: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Forgets every port access in the running machine's I/O log.
   */
  async clearIoLog(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Switches the ZX Spectrum Next DMA Port Log's recording on or off.
   */
  async setDmaLogRecording(_enabled: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA port access.
   */
  async clearDmaLog(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next DMA Bus Timeline's holds written since `since` (all held ones by
   * default), oldest first.
   */
  async getDmaBus(_since?: number): Promise<NextDmaBus> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Switches the ZX Spectrum Next DMA Bus Timeline's recording on or off.
   */
  async setDmaBusRecording(_enabled: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA bus hold.
   */
  async clearDmaBus(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next DMA Transfers written since `since` (all held ones by default), oldest first.
   */
  async getDmaTransfers(_since?: number): Promise<NextDmaTransfers> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Switches the ZX Spectrum Next DMA Transfers' recording on or off.
   */
  async setDmaTransfersRecording(_enabled: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA transfer.
   */
  async clearDmaTransfers(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Arms a ZX Spectrum Next DMA step (one byte, to the block's end, or until the DMA lets go of the bus)
   * and runs the machine in debug mode until it fires.
   */
  async stepDma(_mode: DmaStepMode): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next interrupt event ring's records written since `since` (all held ones by
   * default), oldest first.
   */
  async getInterruptEvents(_since?: number): Promise<NextInterruptEvents> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Switches the ZX Spectrum Next interrupt event ring's recording on or off.
   */
  async setInterruptRecording(_enabled: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Forgets the ZX Spectrum Next interrupt event ring's records.
   */
  async clearInterruptEvents(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Writes NextReg `$20` (request an interrupt) or `$C8`-`$CA` (clear status bits) as the CPU would.
   */
  async writeInterruptNextReg(_reg: number, _value: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next sprite state the Sprite Inspector shows: the raw attribute and pattern
   * memories, the core-resolved table and the global sprite registers. Reading it never changes the
   * machine.
   */
  async getNextSpriteState(): Promise<NextSpriteState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next tilemap state the Tilemap Inspector shows: the registers and copies of
   * banks 5 and 7. Reading it never changes the machine.
   */
  async getNextTilemapState(): Promise<NextTilemapState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next Layer 2 state the Layer 2 Inspector shows: the registers and a copy of
   * the five 16K banks from `$12`, and from `$13` when `shadow` is set. Reading it never changes the
   * machine.
   */
  async getNextLayer2State(_options?: { shadow?: boolean }): Promise<NextLayer2State> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ZX Spectrum Next layer state the Layers document shows
   * (`dev/plans/LAYER_COMPOSITION_PLAN.md` D9): the mixer registers, the clip windows, the debug view
   * and, with `thumbnails`, one picture per layer from the capture, in the screen's shape. Reading it never
   * changes the machine.
   */
  async getNextLayerState(_options?: { thumbnails?: boolean }): Promise<NextLayerState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The audio mixer's measures: every sound source's level,
   * spectrum and waveform, and the output's. Asking keeps the machine's taps on; a second without a
   * request switches them off. Null when the machine has no sound (or no machine is running).
   */
  async getAudioMixerFrame(): Promise<AudioMixerFrame | null> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The pixel probe (D7): which layer produced buffer pixel (x, y) of the paused picture, and why.
   */
  async probeNextPixel(_x: number, _y: number): Promise<NextPixelProbe> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * "Step Copper": runs the ZX Spectrum Next in debug mode until the Copper completes its next
   * instruction, then stops at the end of that Z80 instruction.
   */
  async stepCopper(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the Next memory mapping state.
   */
  async getNextMemoryMapping(): Promise<NextMemoryMapping> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Parses a partition label.
   * @param _label The partition label to parse.
   */
  async parsePartitionLabel(_label: string): Promise<any> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets all partition labels.
   */
  async getPartitionLabels(): Promise<Record<number, string>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets a human-readable name for each partition, keyed like `getPartitionLabels()`.
   *
   * Presentation only: the label identifies a partition, the description spells it out. May be
   * empty for a machine that supplies none.
   */
  async getPartitionDescriptions(): Promise<Record<number, string>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Where each ROM partition came from and what it is, keyed by partition (`-1`, `-2`, ...): its
   * CRC-32 and size, and the file and 16K page holding those bytes
   * (`dev/patterns/annotations.md`, "ROM Annotations"). A machine without partitions reports
   * its one ROM as `-1`. Empty for a machine whose ROMs carry no annotations.
   *
   * @param _addressSpace another CPU's address space (`CpuDescriptor.addressSpace`, the C64's `drive8`): that
   * CPU's ROMs instead of the machine's own
   */
  async getRomSources(_withBytes?: boolean, _addressSpace?: string): Promise<Record<number, RomSource>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the caption each partition sits under in a chooser, keyed like `getPartitionLabels()`.
   */
  async getPartitionGroups(): Promise<Record<number, string>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * What each partition is - kind, size, card, mirrors - and how the Bank map lays them out
   * (`@common/annotations/partitionInfo`). Undefined on a machine without partitions.
   */
  async getPartitionInfo(): Promise<PartitionInfoSet | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Searches the machine's memory for a byte pattern: every partition, or the 64K the CPU sees, without copying it to the renderer.
   * @param _pattern The bytes; `null` matches any byte
   * @param _scope `"64k"` or `"partitions"`
   * @param _limit At most this many matches (the result says whether there were more)
   */
  async findMemory(
    _pattern: (number | null)[],
    _scope: MemoryFindScope,
    _limit?: number
  ): Promise<MemoryFindResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the current call stack information.
   */
  async getCallStack(): Promise<CallStackInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Hands the emulator the injected program's source-level debug info (plan §10.2): with it, Step
   * Into/Over/Out step statements. Undefined for a program without it.
   */
  async setSourceDebugInfo(_info?: SourceLevelDebugInfo): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Selects source stepping (true) or Z80 instruction stepping (false) for a program with
   * source-level debug info.
   */
  async setSourceStepping(_source: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * A source-level step: into, over, out, over the line, to a call-stack frame (`targetFrame`), or
   * into a chosen call of the statement (`targetCallable`). Returns once the step has started.
   */
  async sourceStep(_kind: SourceStepKind, _options?: { targetFrame?: number; targetCallable?: number }): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Whether Step Into/Over/Out step source statements (true) or Z80 instructions (false). */
  async getSourceStepping(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Where the paused program stands at source level (undefined without source-level info). */
  async getSourceStopInfo(): Promise<SourceStopInfo | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** The symbolic call stack, innermost first (undefined without source-level info). */
  async getSourceCallStack(): Promise<SourceActivationInfo[] | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets the key status (pressed/released) for a key.
   * @param _key The key code.
   * @param _isDown True if the key is pressed.
   */
  async setKeyStatus(_key: number, _isDown: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets palette device information.
   */
  async getPalettedDeviceInfo(): Promise<PaletteDeviceInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The ZX Spectrum Next palette's version: it changes whenever an entry is written, a live bank
   * flips or the machine's state is restored, so a reader can skip `getPalettedDeviceInfo` (2048
   * entries) while it is unchanged.
   */
  async getPaletteVersion(): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets a register value in the emulator.
   * @param _register The register name.
   * @param _value The value to set.
   * @param _cpuIndex Another of the machine's `cpus` (the C64's drive 8 is 1); the machine's own when absent
   */
  async setRegisterValue(_register: string, _value: number, _cpuIndex?: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets memory content at a specific address.
   * @param _address The memory address.
   * @param _value The value to set.
   * @param _size The size in bytes.
   * @param _bigEndian True for big-endian byte order.
   */
  async setMemoryContent(
    _address: number,
    _value: number,
    _size: number,
    _bigEndian: boolean
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Writes bytes to memory: from `_address` in the CPU's current view, or from offset `_address`
   * of a partition (a ROM page or RAM bank) whatever is paged in
   * (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` T8).
   * @param _address The address, or the offset within the partition.
   * @param _bytes The bytes to write.
   * @param _partition The partition, or undefined for the CPU's view.
   */
  async setMemoryBytes(_address: number, _bytes: Uint8Array, _partition?: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The emulated picture as it was last rendered, as RGBA bytes (automation's `screen.capture`).
   */
  async getScreenImage(): Promise<ScreenImage> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * What stopped the machine at its last stop: the PC, and the breakpoints that fired (none for a
   * pause, a step or a stop).
   */
  async getStopInfo(): Promise<MachineStopInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the ROM flags array.
   */
  async getRomFlags(): Promise<boolean[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets a chunk of the CPU state.
   */
  async getCpuStateChunk(): Promise<CpuStateChunk> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Renames breakpoints for a resource.
   * @param _oldResource The old resource name.
   * @param _newResource The new resource name.
   */
  async renameBreakpoints(_oldResource: string, _newResource: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets a disassembly section of the machine with the specified options.
   * @param _options The options for the disassembly section.
   * @returns The disassembly section.
   */
  async getDisassemblySections(_options: Record<string, any>): Promise<IMemorySection[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Issues a recording command to the emu renderer's RecordingManager.
   * @param _command The recording command to execute.
   */
  async issueRecordingCommand(
    _command:
      | "set-fps-native"
      | "set-fps-half"
      | "set-quality-lossless"
      | "set-quality-high"
      | "set-quality-good"
      | "set-format-mp4"
      | "set-format-webm"
      | "set-format-mkv"
      | "start-recording"
      | "disarm"
      | "pause-recording"
      | "resume-recording"
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }
}

// --- The response with the CPU state chunk
export type CpuStateChunk = {
  state: MachineControllerState;
  /** The PC at the history cursor while it is in the past (D3) */
  pcValue: number;
  tacts: number;
  /** The history cursor's steps back from the present; 0 or absent at the present */
  historyPosition?: number;
  /**
   * A ZX Spectrum Next's palette version (`getPaletteVersion`), so the state listener refreshes the
   * panels when a palette changes while nothing else moved; absent on other machines
   */
  paletteVersion?: number;
};

// --- The response with the CPU state information
export type Z80CpuState = {
  af: number;
  bc: number;
  de: number;
  hl: number;
  af_: number;
  bc_: number;
  de_: number;
  hl_: number;
  pc: number;
  sp: number;
  ix: number;
  iy: number;
  ir: number;
  wz: number;
  tacts: number;
  tactsAtLastStart: number;
  interruptMode: number;
  iff1: boolean;
  iff2: boolean;
  sigINT: boolean;
  halted: boolean;
  snoozed: boolean;
  opStartAddress: number;
  lastMemoryReads: Uint16Array;
  lastMemoryReadValue: number;
  lastMemoryWrites: Uint16Array;
  lastMemoryWriteValue: number;
  lastIoReadPort: number;
  lastIoReadValue: number;
  lastIoWritePort: number;
  lastIoWriteValue: number;
  /**
   * The memory partition PC is in (a paged bank or ROM), or `undefined` on a machine without
   * partitions: which of several sources sharing an address is executing (plan §10.4).
   */
  pcPartition?: number;
  /** The board holds the CPU in reset (the Z80-MBC2 while its firmware boots): the registers say nothing */
  inReset?: boolean;
  /**
   * The NextReg write the machine last stopped on. ZX Spectrum Next only, and absent until a
   * NextReg write breakpoint fires.
   *
   * Carries the value the register held *before* the write as well as the one written: the machine
   * stops at the end of the instruction that performed it, so showing both is what makes a NextReg
   * breakpoint read as "before" without the core having to withhold the write.
   */
  lastNextRegWrite?: NextRegWriteEvent;
  /**
   * The Copper instruction the machine last stopped on. ZX Spectrum Next only, and absent until a
   * Copper breakpoint (`cu:`) or a Copper step fires.
   */
  lastCopperHit?: CopperHitEvent;
  /**
   * The sprite attribute write the machine last stopped on. ZX Spectrum Next only, and absent until
   * a sprite-attribute breakpoint (`sp:`) fires.
   */
  lastSpriteWrite?: SpriteWriteEvent;
  /**
   * The palette write or live-bank flip the machine last stopped on. ZX Spectrum Next only, and
   * absent until a palette breakpoint (`pal:`) fires.
   */
  lastPaletteWrite?: PaletteWriteEvent;
  /**
   * The interrupt event the machine last stopped on. ZX Spectrum Next only, and absent until an
   * interrupt stop (`int:`) fires.
   */
  lastInterruptStop?: InterruptStopEvent;
  /**
   * The DMA event the machine last stopped on. ZX Spectrum Next only, and absent until a DMA stop
   * (`dma:`) or a DMA step fires.
   */
  lastDmaStop?: DmaHit & { partition?: number };
  /**
   * Set while the history cursor is in the past (`dev/plans/LITE_STEP_BACK_PLAN.md` D2, T9): the
   * registers, flags, interrupt state and PC partition are the record's; `tacts`, the last memory
   * and I/O accesses and `opStartAddress` are not in a record and must be shown as unknown.
   */
  history?: HistoricalCpuInfo;
};

/**
 * A Copper instruction a breakpoint stopped on; see `Z80CpuState.lastCopperHit`.
 *
 * The Copper keeps running to the end of the Z80 instruction during which the hit happened, so the
 * Copper's PC at the stop may be well past `index` (COPPER_DEBUGGING_PLAN trap T1). The event
 * therefore carries the beam position of the hit itself.
 */
export type CopperHitEvent = {
  /** The list index of the instruction that completed (0..$3FF) */
  index: number;
  kind: "wait" | "move" | "nop";
  /** The instruction word at the time of the hit */
  word: number;
  /** `cvc` at the hit */
  line: number;
  /** `hc_ula` at the hit */
  hc: number;
  /** The first byte of the Z80 instruction during which the hit happened */
  pc: number;
  /** The memory partition `pc` was in, if the machine has partitions */
  partition?: number;
};

/**
 * The ZX Spectrum Next sprites, as the Sprite Inspector reads them in one call
 * (`dev/plans/SPRITE_INSPECTOR_PLAN.md` §4.3, D2).
 */
export type NextSpriteState = {
  /** 128 slots x 5 attribute bytes, a copy */
  attributes: Uint8Array;
  /** The 16K pattern RAM in its raw layout: 8-bit pattern N at N * 256 (trap T2) */
  patterns: Uint8Array;
  /** 128 x 8 bytes: the core's effective values, relatives composed (D4); `decodeResolvedSprites` */
  resolved: Uint8Array;
  /** The highest slot with its visible bit set, -1 when none */
  lastVisible: number;
  /** `$15` */
  control: number;
  /** `$19`: x1, x2, y1, y2 */
  clip: [number, number, number, number];
  /** The `$1C` sprite clip index: which `$19` value the next write sets */
  clipIndex: number;
  /** `$4B` */
  transparencyIndex: number;
  /** `$303B`, peeked without clearing it (trap T1) */
  status: { tooMany: boolean; collision: boolean };
  /** Where the next port write goes (trap T12) */
  upload: {
    /** Port `$57`'s sprite and attribute byte */
    spriteIndex: number;
    spriteSub: number;
    /** Port `$5B`'s 256-byte slot and byte within it */
    patternIndex: number;
    patternSub: number;
    /** `$34`, the NextReg attribute mirror's sprite (bit 7 included) */
    mirrorIndex: number;
    /** `$09` bit 4: the mirror and the upload index are tied */
    tied: boolean;
  };
  /** `$43` bit 3: the sprite palette in use (0: first, 1: second) */
  spritePaletteBank: 0 | 1;
};

/**
 * The ZX Spectrum Next tilemap, as the Tilemap Inspector reads it in one call
 * (`dev/plans/TILEMAP_INSPECTOR_PLAN.md` §4.3, D2).
 */
export type NextTilemapState = {
  regs: TilemapRegs;
  /** A 16K copy of bank 5 (physical $054000) */
  bank5: Uint8Array;
  /** A 16K copy of bank 7 (physical $05C000); the tilemap reads only its first 8K (T1) */
  bank7: Uint8Array;
  /**
   * The physical read offset of each 8K Z80 slot, so the inspector can show an entry's Z80 address
   * only when its page is mapped (T1), whatever pages it (ROM, DivMMC, MMU)
   */
  slotOffsets: number[];
  /** `$62` bits 7-6 are non-zero: register values may change per line (T10) */
  copperRunning: boolean;
};

/**
 * The ZX Spectrum Next's Layer 2, as the Layer 2 Inspector reads it in one call
 * (`dev/plans/LAYER2_INSPECTOR_PLAN.md` §4.3, D2).
 */
/**
 * The ZX Spectrum Next's layer mixer as the Layers document and strip read it
 * (`dev/plans/LAYER_COMPOSITION_PLAN.md` §4.4, D9).
 */
export type NextLayerState = {
  regs: NextLayerRegs;
  /** The debug view in force in the core */
  debug: NextLayerDebug;
  /** Capture is on (§4.3) */
  capture: boolean;
  /** The buffer row of the ULA paper's top line (48 at 50 Hz, 24 at 60 Hz) */
  paperBufferY: number;
  /**
   * One picture per layer and the composite, when asked: 360 x 288 RGBA, every other buffer column and
   * every row, so square pixels give the screen's shape (a buffer pixel is 0.5:1)
   */
  thumbnails?: NextLayerThumbnails;
};

/** The registers the mixer and the four clip windows read */
export type NextLayerRegs = {
  /** `$15` bits 4-2 */
  priorities: number;
  /** `$68` bits 6-5 */
  blendMode: number;
  /** `$68` bit 0 */
  stencil: boolean;
  /** Not `$68` bit 7 */
  ulaEnabled: boolean;
  /** `$15` bit 7 */
  loRes: boolean;
  /** `$6B` bit 7 */
  tilemapEnabled: boolean;
  /** `$6B` bit 0: the tilemap on top of the ULA everywhere */
  tilemapOnTop: boolean;
  layer2Enabled: boolean;
  /** `$70` bits 5-4 */
  layer2Resolution: number;
  /** `$15` bit 0 */
  spritesEnabled: boolean;
  /** `$15` bit 1 */
  spritesOverBorder: boolean;
  /** `$15` bit 5 */
  spritesClipping: boolean;
  /** `$14` */
  globalTransparency: number;
  /** `$4A` */
  fallback: number;
  /** `$1A`, `$18`, `$19`, `$1B`: x1, x2, y1, y2 */
  ulaClip: [number, number, number, number];
  layer2Clip: [number, number, number, number];
  spriteClip: [number, number, number, number];
  tilemapClip: [number, number, number, number];
  /** `$62` bits 7-6 are non-zero: registers may change per line */
  copperRunning: boolean;
};

export type NextLayerThumbnails = {
  width: number;
  height: number;
  ula: Uint8ClampedArray;
  tm: Uint8ClampedArray;
  l2: Uint8ClampedArray;
  spr: Uint8ClampedArray;
  /** The machine's own picture, composed with no debug view in force */
  composite: Uint8ClampedArray;
};

export type NextLayer2State = {
  regs: Layer2Regs;
  /**
   * 128K from `$12` (`LAYER2_READ_BYTES`): the widest layer's 80K, so a resolution switch needs no
   * re-read, and the three banks after it, which a scroll can make the display read (T4); zero past 2 MB
   */
  displayed: Uint8Array;
  /** 128K from `$13`, only when requested (T9); zero past 2 MB */
  shadow?: Uint8Array;
  /** The physical read offset of each 8K Z80 slot, for a pixel's Z80 address (D6) */
  slotOffsets: number[];
  /** `$62` bits 7-6 are non-zero: register values may change per line (T10) */
  copperRunning: boolean;
};

/** The ZX Spectrum Next Copper, as the IDE's Copper views read it (COPPER_DEBUGGING_PLAN §4.3). */
export type CopperState = {
  /** The 2K list RAM, a copy: 1024 big-endian words */
  ram: Uint8Array;
  /** `$62` bits 7-6 */
  startMode: number;
  /** The list address (the Copper's PC), 0..$3FF */
  pc: number;
  /** The CPU's `$60`/`$63` write pointer, in bytes, 0..$7FF */
  writeAddress: number;
  /** `$64`, the vertical line offset */
  lineOffset: number;
  /** The Copper beam at the CPU's current tact, and whether the Copper is in a WAIT */
  beam: { line: number; hc: number; waiting: boolean };
  /**
   * The live timing: `cvc` lines in a frame, `hc_ula` positions in a line, and how many of the
   * frame's last `cvc` lines are the visible upper border (the paper is `cvc` 0-191)
   */
  timing: { lines: number; hcs: number; upperBorder?: number };
  /** The stop's hit, when the last stop was a Copper breakpoint */
  lastHit?: CopperHitEvent;
};

/**
 * Who wrote a palette entry or flipped a live bank: the CPU through a NextReg (`$253B` or NEXTREG),
 * the Copper, the DMA (through `$253B` or port `$FF3B`), or the CPU through port `$FF3B` (ULA+).
 */
export type PaletteWriteOrigin = "nextreg" | "copper" | "dma" | "port";

/** The register or port a palette write went through */
export type PaletteWritePath = "$41" | "$44" | "$FF3B" | "$43" | "$6B";

/**
 * A palette entry write or live-bank flip a breakpoint stopped on; see
 * `Z80CpuState.lastPaletteWrite`. The machine stops
 * at the end of the instruction during which it happened.
 */
export type PaletteWriteEvent = {
  /** An entry write, or a live-bank flip (`$43` bits 1-3, `$6B` bit 4) */
  kind: "entry" | "live";
  /** The core slot, 0-7 (`$43` bits 6-4 order); for a flip, the device's slot now live */
  slot: number;
  /** The entry, 0-255; 0 for a flip */
  index: number;
  /** The stored value before and after: 9-bit colour, priority bits 9-10; for a flip, the banks 0/1 */
  oldValue: number;
  newValue: number;
  origin: PaletteWriteOrigin;
  path: PaletteWritePath;
  /** The first byte of the Z80 instruction during which it happened */
  pc: number;
  /** The memory partition `pc` was in, if the machine has partitions */
  partition?: number;
};

/**
 * Who wrote a sprite attribute byte: port `$57` by the CPU, the DMA (port `$57` or a NextReg
 * mirror), a `$35`-`$39`/`$75`-`$79` NextReg mirror by the CPU, or one by the Copper.
 */
export type SpriteWriteOrigin = "port" | "dma" | "nextreg" | "copper";

/**
 * A sprite attribute write a breakpoint stopped on; see `Z80CpuState.lastSpriteWrite`
 * (`dev/plans/SPRITE_ATTRIBUTE_BREAKPOINTS_PLAN.md`). The machine stops at the end of the instruction
 * during which the write happened, so the event carries the byte it replaced as well.
 */
export type SpriteWriteEvent = {
  /** The sprite, 0..127 */
  sprite: number;
  /** The attribute byte, 0..4 */
  attribute: number;
  oldValue: number;
  newValue: number;
  origin: SpriteWriteOrigin;
  /** The first byte of the Z80 instruction during which the write happened */
  pc: number;
  /** The memory partition `pc` was in, if the machine has partitions */
  partition?: number;
};

/** A NextReg write a breakpoint stopped on; see `Z80CpuState.lastNextRegWrite`. */
export type NextRegWriteEvent = {
  reg: number;
  oldValue: number;
  newValue: number;
  origin: "cpu" | "copper";
  /**
   * The first byte of the instruction that performed the write.
   *
   * Carried on the event rather than left to be read off the paused machine, because for the one
   * register where it matters most it cannot be: writing `$02` asks the machine to reset, and the
   * reset discards both the program counter and the paging. The breakpoint stops before the reset
   * is applied and records this then.
   *
   * For a copper write there is no writing instruction; this is where the CPU happened to be.
   */
  pc: number;
  /**
   * The memory partition `pc` was in when the write happened, or `undefined` on a machine with no
   * partitions.
   *
   * The other half of "who wrote this": on a Next, the same address means different code depending
   * on what is paged there, so an address alone does not identify the instruction.
   */
  partition?: number;
};

/**
 * A 6502-family CPU's state (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): its registers, the
 * time, and the debugger's view of the last instruction, as `Z80CpuState` carries the Z80's.
 */
export type M6502CpuState = {
  cpuKind: "m6502";
  /** The family member (`m6502.h`: 0 NMOS, 1 6510, 2 8500, 3 8502, 4 7501) */
  variant: number;
  pc: number;
  a: number;
  x: number;
  y: number;
  /** The stack pointer register (the stack is $0100 + s) */
  s: number;
  /** The status register NV-BDIZC */
  p: number;
  /** The CPU's cycles since it was created */
  tacts: number;
  tactsAtLastStart: number;
  /** A JAM opcode stopped the CPU */
  jammed: boolean;
  /** The interrupt inputs, as the machine drives them */
  irqLine: boolean;
  nmiLine: boolean;
  /** The processor port ($00 direction, $01 data); 0 on a CPU without one */
  portDdr: number;
  portData: number;
  opStartAddress: number;
  lastMemoryReads: Uint16Array;
  lastMemoryReadValue: number;
  lastMemoryWrites: Uint16Array;
  lastMemoryWriteValue: number;
};

// --- The response with the CPU state information: the Z80's (no `cpuKind`) or another CPU's
export type CpuState = Z80CpuState | M6502CpuState;

/** Whether a CPU state is the Z80's */
export function isZ80CpuState(state: CpuState | undefined): state is Z80CpuState {
  return !!state && (state as M6502CpuState).cpuKind !== "m6502";
}

/**
 * Border colour names, indexed by the 3-bit ULA border value.
 *
 * Beside `UlaState` because `bor` is declared a *name*, not an index, and two different producers
 * fill this type — `MainToEmuProcessor` for the interpreted machines and `ZxNextWasmV2Machine` for
 * the WASM core. The WASM one was putting the raw index in, so the ULA panel showed a bare digit
 * where the other showed "Cyan". A table each is how that happened; one table is how it stops.
 */
/**
 * The error the emulator answers a machine request with while it has no machine controller: the
 * moment between tearing a machine down and finishing the setup of the next one, when the machine
 * type, model or a configuration that rebuilds the machine (a Z88 LCD size) changes. It is expected,
 * not a fault: the IDE's pollers skip that round and ask again (`isMachineNotAvailableError`).
 */
export const MACHINE_NOT_AVAILABLE_MESSAGE = "Machine controller not available";

/**
 * Whether an error is the emulator's "no machine yet" answer. The message crosses the process
 * boundary as text (`MessageProxy` rethrows an error response as `new Error(message)`), so it is
 * recognised by its message.
 * @param error A caught error
 */
export function isMachineNotAvailableError(error: unknown): boolean {
  return error instanceof Error && error.message.includes(MACHINE_NOT_AVAILABLE_MESSAGE);
}

export const ULA_BORDER_COLOR_NAMES = [
  "Black",
  "Blue",
  "Red",
  "Magenta",
  "Green",
  "Cyan",
  "Yellow",
  "White"
] as const;

export type UlaState = {
  fcl: number;
  frm: number;
  ras: number;
  pos: number;
  pix: string;
  bor: string;
  flo: number;
  con: number;
  lco: number;
  ear: boolean;
  mic: boolean;
  keyLines: number[];
  romP: number;
  ramB: number;
};

/** The Videoton TVC's video circuit, for the TVC Video panel (`dev/ai/videoton-tvc.md`, "IDE
 * integration") */
/** The TEC-1's ports and keypad NMI as the I/O panel shows them (`Tec1WasmV2Machine.getTec1IoState`) */
export type Tec1IoState = {
  /** Port 1: the digit and speaker latch */
  digits: number;
  /** Port 2: the segment latch */
  segments: number;
  /** Port 0 as the CPU would read it now */
  keys: number;
  /** The 74C923's DA */
  da: boolean;
  /** When each latch was last strobed: the frame and the T-state in it */
  digitsWriteFrame: number;
  digitsWriteTact: number;
  segmentsWriteFrame: number;
  segmentsWriteTact: number;
  /** The NMIs the keypad raised since the last reset, and where the last one was taken */
  nmiCount: number;
  lastNmiFrame: number;
  lastNmiTact: number;
  lastNmiPc: number;
  /** The 2732's MON SELECT switch (true: MON-1B) */
  monSelect: boolean;
  /** The port decoder's mask (07h or 0Fh) */
  portMask: number;
  clockHz: number;
};

/** The Z80-MBC2's firmware as the IOS panel shows it (`Mbc2WasmV2Machine.getMbc2IosState`) */
export type Mbc2IosState = {
  /** IOS boots and holds the Z80 in reset */
  held: boolean;
  /** The stored operation, or none: IOS waits for one. No name: a code IOS does not know */
  operation?: { code: number; name?: string };
  /** Bytes the stored operation has taken or given */
  bytesDone: number;
  /** The OS bank at 0000h-7FFFh */
  bank: number;
  cardMounted: boolean;
  /** The open file */
  disk?: { name: string; size: number };
  track: number;
  sector: number;
  /** ERRDISK's number (`IOS_DISK_ERRORS`) */
  diskError: number;
  /** Bit 0 the serial Rx interrupt, bit 1 the Systick: turned on, SYSIRQ's causes, and the /INT line */
  irqEnabled: number;
  irqCauses: number;
  irqLine: boolean;
  tickPeriod: number;
  baud: number;
  rxWaiting: number;
  rxLost: number;
  txFree: number;
  sysFlags: number;
  userLed: boolean;
  /** The clock module's time in seconds since 2000-01-01, local; absent without the module */
  rtc?: number;
  /** The port expander's ports A and B; absent without the module. A 1 in `inputs` is an input pin */
  gpio?: { pins: number; inputs: number }[];
  clockHz: number;
};

/** One serial line of the RC2014 as its panel shows it */
export type Rc2014SerialPort = {
  baud: number;
  /** RTS asks the terminal to stop */
  rtsHigh: boolean;
  /** Characters in the chip's receive buffer, and those the terminal has not sent yet */
  received: number;
  waiting: number;
  lost: number;
};

/** The RC2014 as its Serial and Memory panels show it (`Rc2014WasmV2Machine.getRc2014State`) */
export type Rc2014State = {
  irqLine: boolean;
  ports: Rc2014SerialPort[];
  /** The 68B50's registers; absent with another chip */
  acia?: { control: number; status: number };
  /** The SIO's: the write registers 0-7 and the read registers 0-2 of each channel */
  sio?: {
    channels: { write: number[]; read: number[] }[];
    vector: number;
    /** `SIO_CAUSES`, a bit each */
    underService: number;
    /** How often a program chose a synchronous mode, which Klive does not have */
    syncModes: number;
  };
  /** The 16C550s, one or two: the registers as a read gives them, without its effect */
  uarts?: {
    /** IER, IIR, the byte written to FCR, LCR, MCR, LSR and MSR */
    interrupts: number;
    cause: number;
    fifo: number;
    line: number;
    modem: number;
    lineStatus: number;
    modemStatus: number;
    divisor: number;
    /** Characters the program wrote that have not left yet */
    sending: number;
  }[];
  memory: {
    /** The ROM is out for RAM, or the Zed's paging is on; absent on a kit without paging */
    page?: boolean;
    /** The Zed's page numbers, a window each */
    windows?: number[];
    romBank: number;
    romPages: number;
    /** The 64K in parts; no label: nothing answers there */
    map: { start: number; end: number; label?: string }[];
  };
  /** The Compact Flash module; absent on a kit without one. `sectors` is 0 without a card */
  card?: {
    sectors: number;
    isProtected: boolean;
    lba: number;
    count: number;
    /** The byte of the sector the next transfer takes */
    position: number;
    eightBit: boolean;
    status: number;
    error: number;
  };
};

/** The TEC-1G's ports, LCD, serial line and NMI as its Ports panel shows them (`Tec1gWasmV2Machine.getTec1gIoState`) */
export type Tec1gIoState = {
  /** 01h: the digit, speaker and TX latch; 02h: the segment latch; FFh: the system latch */
  digits: number;
  segments: number;
  systemLatch: number;
  /** 00h and 03h as the CPU would read them now */
  keys: number;
  systemInput: number;
  /** When the digit latch was last strobed */
  digitsWriteFrame: number;
  digitsWriteTact: number;
  /** The LCD: its address counter, entry mode, the flags of `LcdRefresh` (bit 0 on, 1 cursor, 2 blink, 3 8-bit,
   * 4 two lines, 6 busy), the T-states it stays busy, the writes it ignored while busy */
  lcdAc: number;
  lcdEntryMode: number;
  lcdFlags: number;
  lcdBusyTacts: number;
  lcdWritesWhileBusy: number;
  /** The serial line: TX and RX levels, its baud, bytes waiting for RX, framing errors on TX */
  serialTx: boolean;
  serialRx: boolean;
  serialBaud: number;
  serialPending: number;
  serialFramingErrors: number;
  /** JP1 (keypad, halt or none), the NMIs taken since reset and where the last was */
  nmiSource: string;
  nmiCount: number;
  lastNmiPc: number;
  /** SW3/SW4 now and from the next RESET, the ROM chip's size */
  romA14: boolean;
  romA15: boolean;
  pendingRomA14: boolean;
  pendingRomA15: boolean;
  chipSize: number;
  clockHz: number;
  /** The ROM choice wants MON3 but no image is loaded, so the chip holds DIAGs alone (D2) */
  mon3Missing: boolean;
};

/** The Southern Cross's ports as the I/O panel shows them (`ScWasmV2Machine.getScIoState`) */
export type ScIoState = {
  /** 84h: the segment latch */
  segments: number;
  /** 85h: the digit, TX and speaker latch */
  scan: number;
  /** 86h as the CPU would read it now */
  keys: number;
  /** When each latch was last strobed: the frame and the T-state in it */
  segmentsWriteFrame: number;
  segmentsWriteTact: number;
  scanWriteFrame: number;
  scanWriteTact: number;
  /** The SLOW clock is on */
  slowClock: boolean;
  /** The CPU's clock, Hz */
  clockHz: number;
};

export type TvcVideoState = {
  /** The 6845's R0-R17 and its address register */
  crtc: number[];
  crtcAddress: number;
  /** The counters: the character in the line, the raster in the row, the row, and the MA */
  h: number;
  raster: number;
  row: number;
  ma: number;
  /** In the vertical total adjust lines */
  inAdjust: boolean;
  /** Port 06h bits 1-0: 0 two colours, 1 four, 2-3 sixteen */
  mode: number;
  /** The four palette registers and the border (IGRB bits 6/4/2/0) */
  palette: number[];
  border: number;
  /** The vertical blank latch, and the interrupt flip-flop (the cursor or sound IT) */
  verticalBlank: boolean;
  itPending: boolean;
  /** The paging ports, and the bank the video circuit shows (0 on the 64K) */
  plus: boolean;
  port02: number;
  port0c: number;
  displayBank: number;
};

export type BlinkState = {
  SR0: number;
  SR1: number;
  SR2: number;
  SR3: number;
  TIM0: number;
  TIM1: number;
  TIM2: number;
  TIM3: number;
  TIM4: number;
  TSTA: number;
  TMK: number;
  INT: number;
  STA: number;
  COM: number;
  EPR: number;
  keyLines: number[];
  oscBit: boolean;
  earBit: boolean;
  PB0: number;
  PB1: number;
  PB2: number;
  PB3: number;
  /** Screen Base File: the 16-bit register value */
  SBF: number;
  SCW: number;
  SCH: number;
};

// --- The response with the breakpoints set in the emulator
export type BreakpointsInfo = {
  breakpoints: BreakpointInfo[];
  memorySegments?: number[][];
};

// --- The response with the memory contents
/** Where `findMemory` searches */
export type MemoryFindScope = "64k" | "partitions";

/** One `findMemory` match: a partition and offset, or an address in the 64K */
export type MemoryFindMatch = { partition?: number; offset: number };

export type MemoryFindResult = {
  matches: MemoryFindMatch[];
  /** More matches were found than the limit let through */
  truncated: boolean;
};

export type MemoryInfo = {
  memory: Uint8Array;
  pc: number;
  af: number;
  bc: number;
  de: number;
  hl: number;
  af_: number;
  bc_: number;
  de_: number;
  hl_: number;
  sp: number;
  ix: number;
  iy: number;
  ir: number;
  wz: number;
  partitionLabels: string[];
  /**
   * The partition at each 8K slot, as `getPartition` answers for the slot's first address — the
   * paging a bank space reads (`@common/annotations/bankSpace`). Entries are `undefined` on a
   * machine without partitions.
   */
  slotPartitions?: (number | undefined)[];
  selectedRom?: number;
  selectedBank?: number;
  osInitialized: boolean;
  memBreakpoints: BreakpointInfo[];
  /**
   * Which partitions hold the screens, Layer 2 and the tilemap now (`getPartitionRoles`), on a
   * machine that knows; recomputed on every refresh (plan D8)
   */
  partitionRoles?: Record<number, PartitionRole[]>;
  /** The machine's tact counter, which tells one stop from the next (the changed-byte baseline) */
  tacts?: number;
  /**
   * Set while the history cursor is in the past (`dev/plans/LITE_STEP_BACK_PLAN.md` T2): the
   * registers above are the present's, these are the cursor's, and `bytes` are the bytes the CPU
   * decoded at `pc` then - the disassembly marks the row when memory there has changed since.
   */
  history?: { position: number; pc: number; regs: HistoryRegisters; bytes: number[]; partition?: number };
};

// --- The response with the Next register descriptors
export type NextRegDescriptors = {
  descriptors: {
    id: number;
    description: string;
    isReadOnly?: boolean;
    isWriteOnly?: boolean;
    slices?: {
      mask?: number;
      shift?: number;
      description?: string;
      valueSet?: Record<number, string>;
      view?: "flag" | "number";
    }[];
  }[];
};

// --- The response with the Next register device state
export type NextRegState = {
  lastRegisterIndex: number;
  regs: {
    id: number;
    lastWrite?: number;
    value?: number;
  }[];
};

// --- The response with the Next register device state
export type NextMemoryMapping = {
  /**
   * The four 16K banks visible in all-RAM mode, or absent when the machine is not in it.
   *
   * Spelled `allRamsBanks` until now, while both producers wrote `allRamBanks` — so the Memory
   * Mapping panel's "All RAM" row read `Off` unconditionally. A silent mismatch rather than a type
   * error because the producers build this object as a literal for a structurally-typed target,
   * where an unknown extra property is only rejected on a *direct* literal assignment.
   */
  allRamBanks?: number[];
  selectedRom: number;
  selectedBank: number;
  port7ffd: number;
  port1ffd: number;
  portDffd: number;
  portEff7: number;
  portLayer2: number;
  portTimex: number;
  divMmc: number;
  divMmcIn: boolean;
  pageInfo: MemoryPageInfo[];
};

// --- The response with the Next palette device state
export type PaletteDeviceInfo = {
  ulaFirst: number[];
  ulaSecond: number[];
  layer2First: number[];
  layer2Second: number[];
  spriteFirst: number[];
  spriteSecond: number[];
  tilemapFirst: number[];
  tilemapSecond: number[];
  storedPaletteValue: number;
  /**
   * The sprite palette index the sprite engine treats as transparent (Next Reg $4B).
   *
   * An *index*, unlike the ULA/Layer 2 case: Next Reg $14 is a global transparency **colour**,
   * matched against a pixel's 8-bit value rather than naming a palette slot, so there is no single
   * entry to mark for those two devices and none is reported here.
   */
  spriteTransparencyIndex: number;
  /** The tilemap palette index treated as transparent (Next Reg $4C). */
  tilemapTransparencyIndex: number;
  reg43Value: number;
  reg6bValue: number;
  ulaNextFormat: number;
  /**
   * The palette's version (`getPaletteVersion`) when this was read; absent from an older reader.
   */
  version?: number;
  /**
   * The entries written since the last stop: 256 bytes, one bit per entry - byte `slot * 32 + index
   * / 8`, bit `index % 8`, the slots in the `$43` order (0-3 the first ULA / Layer 2 / sprite /
   * tilemap banks, 4-7 the second ones).
   */
  written?: number[];
  /**
   * Next Reg $14, the global transparency colour: a ULA or Layer 2 pixel whose `$41` byte (the
   * colour's top eight bits) equals it is transparent. Absent from an older reader.
   */
  globalTransparency?: number;
};

/** The emulated picture: `width` × `height` pixels, four bytes each (R, G, B, A) */
export type ScreenImage = {
  width: number;
  height: number;
  pixels: Uint8Array;
};

/** What stopped the machine (`getStopInfo`) */
export type MachineStopInfo = {
  pc: number;
  breakpoints: BreakpointHit[];
};

export type EmuApi = EmuApiImpl;

/**
 * Emulator-process methods whose duration is genuinely unbounded, and which therefore opt out of
 * the default request timeout. Everything else - including `setMachineType`, whose WASM setup is
 * slow but bounded - stays covered, so a lost response surfaces as an error instead of hanging.
 */
const UNBOUNDED_EMU_METHODS = [
  // --- Blocks until the user responds
  "displayDialog",
  // --- Project startup can wait on emulated ROM/OS execution; a later stop command cancels it
  "runCodeCommand",
  // --- Reaches the editor or the start-up menu by running the ROM, like `runCodeCommand`
  "startTapeLoad",
  "startDiskBoot",
  "startZ88Application",
  // --- Script lifetime is controlled by the script/user, not by this call
  "startScript",
  "stopScript",
  // --- Scale with the recording: deflating or replaying hundreds of MB (DEBUG_SESSION_RECORDING T9)
  "saveDebugRecording",
  "loadDebugRecording"
] as const;

export function createEmuApi(messenger: MessengerBase): EmuApiImpl {
  return buildMessagingProxy(new EmuApiImpl(), messenger, "emu", {
    unboundedMethods: UNBOUNDED_EMU_METHODS
  });
}
