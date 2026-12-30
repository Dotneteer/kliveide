import type { DmaStepMode } from "@common/zxnext/dma/dmaStops";
import type { RomSource } from "@common/roms/romIdentity";
import { AppServices } from "@renderer/abstractions/AppServices";
import type { IAnyMachine } from "@renderer/abstractions/IAnyMachine";
import { IZxSpectrumMachine } from "@renderer/abstractions/IZxSpectrumMachine";
import { RenderingPhase } from "@renderer/abstractions/RenderingPhase";
import { DISK_A_WP, MICRODRIVE_1_WP, MICRODRIVE_2_WP, DISK_B_WP, REWIND_REQUESTED } from "@emu/machines/machine-props";
import { ZxSpectrumBase } from "@emu/machines/ZxSpectrumBase";
import {
  RequestMessage,
  ResponseMessage,
  defaultResponse,
  errorResponse
} from "@messaging/messages-core";
import { MessengerBase } from "@messaging/MessengerBase";
import { AppState } from "@state/AppState";
import { Store } from "@state/redux-light";
import { TapeDataBlock } from "@common/structs/TapeDataBlock";
import type { ISpectrumPsgDevice } from "@emu/machines/zxSpectrum/ISpectrumPsgDevice";
import { isZ88IdeMachine } from "@emu/machines/z88/IZ88IdeMachine";
import { MEDIA_DISK_A, MEDIA_MICRODRIVES, MEDIA_MICRODRIVE_1, MEDIA_MICRODRIVE_2, MEDIA_DISK_B, MEDIA_DOCK, MEDIA_SD_CARD, MEDIA_TAPE, MEDIA_C64_CARTRIDGE, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { dockBankOf, parseDckFile } from "@common/timex/dckFile";
import { isZx8081ProgramFileName, parseZxProgramFile } from "@emu/machines/zx8081/ZxPFile";
import { ht1080zTapeErrorKey, isHt1080zTapeFor, parseHt1080zTapeFile } from "@emu/machines/ht1080z/Ht1080zTapeFile";
import { isTvcCasFileName, parseTvcCasFile } from "@emu/machines/tvc/TvcCasFile";
import {
  MI_ENTERPRISE,
  MI_HT1080Z,
  MI_SCORPION,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_TVC
} from "@common/machines/constants";
import {
  genericPartitionInfo,
  spectrumPartitionInfo,
  spectrumPartitionRoles,
  type PartitionInfoSet,
  type PartitionRole
} from "@common/annotations/partitionInfo";
import { findPattern, MEMORY_FIND_LIMIT, type FindPattern } from "@common/utils/memoryFind";
import type { MemoryFindMatch, MemoryFindResult, MemoryFindScope } from "@common/messaging/EmuApi";
import { detectCasFormat, type CasFormat } from "@emu/machines/casFormat";
import { getMachineName, machineRegistry } from "@common/machines/machine-registry";
import { isEpTapeFileName, parseEpTapeFile } from "@emu/machines/enterprise/EpTapeFile";
import { isTapProblem, readTap } from "@emu/machines/commodore/TapFile";
import { isVic20CartProblem, readVic20Cartridge } from "@emu/machines/commodore/vic20/Vic20CartFile";
import { describeVic20CartProblem } from "@common/commodore/vic20CartProblems";
import { describeTapProblem, tapPlatformOf } from "@common/commodore/tapProblems";
import { describeCrtProblem } from "@common/commodore/crtProblems";
import {
  CART_ROMH_BANKS,
  CART_ROML_BANKS,
  isCrtProblem,
  placeCartridge,
  rawCartridge,
  readCrt
} from "@emu/machines/commodore/CrtFile";
import { mediaStore } from "@emu/machines/media/media-info";
import { screenImageOf } from "@common/headless/screenImage";
import { tapeBlocksOf } from "@common/headless/tapeBlocks";
import { EmuScriptRunner } from "./ksx/EmuScriptRunner";
import { getCachedMessenger, getCachedStore } from "@renderer/CachedServices";
import { applyZ88LcdSize } from "./machines/z88Lcd";
import { isZxNextIdeMachine, type IZxNextIdeMachine } from "@emu/machines/zxNext/IZxNextIdeMachine";
import { isExecutionHistorySource } from "@emu/abstractions/IExecutionHistorySource";
import { isAccessProfileSource } from "@emu/abstractions/IAccessProfileSource";
import { profileLayoutOf } from "@common/profile/layouts";
import { buildProfileView, resolveProfileOffsets, sampleProfile } from "@emu/machines/profile/profileViews";
import type { ProfileTouchedByte } from "@common/profile/profileTypes";
import type { CallStackInfo } from "@emu/abstractions/CallStack";
import { historyContextDecoder } from "@common/history/contexts";
import { HistoryKind } from "@common/history/historyRecord";
import type {
  HistoryNavigationOp,
  HistoryNavigationOptions,
  HistoryNavigationResult
} from "@common/history/historyNavigation";
import type { HistoricalState } from "@emu/machines/history/HistoryCursor";
import { createMainApi } from "@common/messaging/MainApi";
import { IMachineService } from "@renderer/abstractions/IMachineService";
import { CodeToInject } from "@abstractions/CodeToInject";
import { CardIds } from "@emu/machines/z88/CardIds";
import { Z88_APP_SLOT, z88AppStartFlow } from "@emu/machines/z88/z88AppFlow";
import { applyCardStateChange, type Z88SlotKey } from "./machines/z88Cards";
import { ResolvedBreakpoint } from "@emu/abstractions/ResolvedBreakpoint";
import { BreakpointInfo, type BreakpointScope } from "@abstractions/BreakpointInfo";
import { MachineCommand } from "@abstractions/MachineCommand";
import type { SourceLevelDebugInfo } from "@abstractions/CompilerInfo";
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
import {
  CpuState,
  CpuStateChunk,
  type Z80CpuState,
  isMachineNotAvailableError,
  MACHINE_NOT_AVAILABLE_MESSAGE,
  type MachineStopInfo,
  type ScreenImage,
  type TvcVideoState,
  type ScIoState,
  type Tec1IoState,
  type Mbc2IosState,
  type Rc2014State,
  type Tec1gIoState,
  ULA_BORDER_COLOR_NAMES
} from "@common/messaging/EmuApi";
import type { BreakpointHit } from "@common/automation/protocol";
import { breakpointKind } from "@common/utils/breakpoint-spec";
import { IMemorySection } from "@abstractions/MemorySection";
import type { RecordingManager } from "./recording/RecordingManager";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { openRendererDialog } from "@renderer/controls/overlay/dialogRequestBridge";
import { setMachineConfigAction, setMediaAction, setQuickStateAvailableAction } from "@state/actions";
import { mdrShape } from "@emu/machines/microdrive/mdrImage";
import { loadZ88Snapshot } from "./machines/z88SnapshotLoad";
import { loadSpectrumSnapshot } from "./machines/spectrumSnapshotLoad";
import { saveSpectrumSnapshot } from "./machines/spectrumSnapshotSave";
import { playRzxRecording, renderRzxToVideo, type RzxPlaybackPorts } from "./machines/rzxPlayback";
import {
  discardRzxRecording,
  insertRzxRollbackPoint,
  rollbackRzxRecording,
  startRzxRecording,
  stopRzxRecording
} from "./machines/rzxRecording";
import type {
  RzxPlayMode,
  RzxPlayOptions,
  RzxPlayResult,
  RzxRecordResult,
  RzxRollbackResult,
  RzxStopRecordingResult,
  RzxVideoOptions
} from "@common/spectrum/rzx/rzxCommandTypes";
import {
  coreIdOfMachine,
  loadMachineStateFile,
  quickRestoreMachineState,
  quickSaveMachineState,
  saveMachineStateFile,
  type MachineStatePorts
} from "./machines/machineStateFile";
import { coreIdentity, loadDebugRecording, recordingMismatch, saveDebugRecording } from "./machines/debugRecordingFile";
import type {
  DebugRecordingCompatibility,
  DebugRecordingLoadOptions,
  DebugRecordingLoadResult,
  DebugRecordingSaveOptions,
  DebugRecordingSaveResult
} from "@common/debugRecording/debugRecordingTypes";
import type {
  MachineStateLoadMode,
  MachineStateLoadResult,
  MachineStateSaveResult,
  SdCardFingerprint
} from "@common/machineState/machineStateTypes";
import type { SpectrumSnapshotSaveResult } from "@common/spectrum/snapshot/spectrumSnapshotSaveTypes";
import type { SpectrumSnapshotFormat } from "@common/spectrum/snapshot/spectrumSnapshot";
import type { SzxCreator } from "@common/spectrum/snapshot/szxWriter";
import type {
  SpectrumSnapshotLoadMode,
  SpectrumSnapshotLoadOptions,
  SpectrumSnapshotLoadResult
} from "@common/spectrum/snapshot/spectrumSnapshotLoadTypes";
import type { Z88SnapshotLoadMode, Z88SnapshotLoadResult } from "@common/z88/z88SnapshotLoadTypes";
import { t } from "@common/i18n/i18n";
import type { PiI2sSourceSpec, PiI2sStatus } from "@common/zxnext/piI2s";
import { isPiI2sMachine } from "@emu/machines/zxNext/piI2s/PiI2sSource";
import { piI2sSourceFromSpec } from "@emu/machines/zxNext/piI2s/piI2sSourceFromSpec";
import { WavDecodeError, type WavDecodeFailure } from "@emu/machines/zxNext/piI2s/wavDecoder";
import { audioMixerMonitor } from "@renderer/features/emulator/audioMixerMonitor";

const borderColors = ULA_BORDER_COLOR_NAMES;

// Module-level ref so menu commands can reach the renderer RecordingManager.
let _emuRecordingManager: RecordingManager | null = null;

/** Called from EmuApp after the RecordingManager is created. */
export function setEmuRecordingManager(mgr: RecordingManager | null): void {
  _emuRecordingManager = mgr;
}

/**
 * The CPU state at the history cursor (`dev/plans/LITE_STEP_BACK_PLAN.md` D2, T9): the record's
 * registers, interrupt state and partition over the live state's shape. What a record does not hold
 * - the T-state counter, the last memory and I/O accesses, the stop events - must not pass for
 * historical, so `history` tells the views to show it as unknown and the stop events are dropped.
 */
export function historicalCpuState(live: Z80CpuState, historical: HistoricalState): Z80CpuState {
  const { record, info, pcPartition } = historical;
  const {
    lastNextRegWrite: _w,
    lastCopperHit: _c,
    lastSpriteWrite: _s,
    lastPaletteWrite: _p,
    lastInterruptStop: _i,
    lastDmaStop: _dma,
    ...rest
  } = live;
  return {
    ...rest,
    ...record.regs,
    halted: record.kind === HistoryKind.Halt,
    snoozed: false,
    sigINT: record.intPending,
    opStartAddress: record.regs.pc,
    ...(pcPartition === undefined ? { pcPartition: undefined } : { pcPartition }),
    history: info
  };
}

// --- There is no machine controller: a machine is being rebuilt (see MACHINE_NOT_AVAILABLE_MESSAGE)
function noController(): never {
  throw new Error(MACHINE_NOT_AVAILABLE_MESSAGE);
}

/** The machine whose tape each `.cas` format is */
const CAS_MACHINES: Readonly<Record<CasFormat, string>> = { ht1080z: MI_HT1080Z, tvc: MI_TVC };

/**
 * A `.cas` set while another machine ran - or none: at startup the remembered tape is set while the
 * machine of the last session and the one of the project opened at startup race to be set up. It goes
 * into the deck when its own machine is set (`setMachineType`). Module state, as a processor is
 * created for every message.
 */
let pendingCasTape: { file: string; contents: Uint8Array; format: CasFormat } | undefined;

/** Forgets a `.cas` waiting for its machine (tests) */
export function clearPendingCasTape(): void {
  pendingCasTape = undefined;
}

class EmuMessageProcessor {
  /**
   * Constructs the EmuMessageProcessor.
   * @param mainMessenger Messenger for main process communication.
   * @param machineService Service for machine operations.
   */
  constructor(
    private readonly mainMessenger: MessengerBase,
    private readonly machineService: IMachineService
  ) {}

  /**
   * Sets the machine type and optional model/configuration.
   * @param machineId The machine type ID.
   * @param modelId Optional model ID.
   * @param config Optional configuration object.
   */
  async setMachineType(machineId: string, modelId?: string, config?: Record<string, any>) {
    // --- Report whether this call's machine actually became the live one, so the caller can tell
    // --- a real success from being superseded by a later, concurrent machine change.
    const applied = await this.machineService.setMachineType(machineId, modelId, config);
    // --- A .cas set while another machine ran is this machine's tape: into the deck it goes
    const pending = pendingCasTape;
    if (applied !== false && pending && CAS_MACHINES[pending.format] === machineId) {
      await this.setTapeFile(pending.file, pending.contents, false, true);
    }
    return applied;
  }

  /**
   * Issues a machine command, optionally with a custom command string.
   * @param command The machine command to issue.
   * @param customCommand Optional custom command string.
   */
  issueMachineCommand(command: MachineCommand, customCommand?: string): Promise<any> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    switch (command) {
      case "start":
        return controller.start();
      case "pause":
        return controller.pause();
      case "stop":
        return this.unlessKeepingRecording("stop", () => controller.stop());
      case "reset":
        return this.unlessKeepingRecording("reset", () => controller.cpuReset());
      case "restart":
        return this.unlessKeepingRecording("restart", () => controller.restart());
      case "debug":
        return controller.startDebug();
      case "stepInto":
        return controller.stepInto();
      case "stepOver":
        return controller.stepOver();
      case "stepOut":
        return controller.stepOut();
      case "rewind":
        controller.machine.setMachineProperty(REWIND_REQUESTED, true);
        return Promise.resolve();
      case "custom":
        return controller.customCommand(customCommand);
    }
  }

  /**
   * Displays a registered EMU dialog.
   */
  async displayDialog(dialogId: number, dialogData?: any): Promise<unknown | undefined> {
    if (typeof dialogId !== "number") return undefined;
    return await openRendererDialog("emu", dialogId, dialogData);
  }

  /**
   * Sets the tape file for the emulator.
   * @param file The tape file name.
   * @param contents The tape file contents as Uint8Array.
   * @param confirm Optional flag to show confirmation.
   * @param suppressError Optional flag to suppress errors.
   */
  /**
   * Inserts a `.dck` cartridge (the Timex 2068s): the media store keeps it for the next machine, and a
   * live machine gets it and restarts, so its ROM finds the cartridge
   */
  async setDockFile(file: string, contents: Uint8Array): Promise<string | undefined> {
    let image;
    try {
      image = parseDckFile(contents);
    } catch (err) {
      return `${(err as Error).message}`;
    }
    if (!dockBankOf(image)) return t("emu.media.dock.noBank");
    mediaStore.addMedia({ id: MEDIA_DOCK, mediaFile: file, mediaContents: image });
    await this.restartWithDock(image);
    return undefined;
  }

  /** Removes the cartridge, from the media store and from a live machine, which restarts */
  async ejectDock(): Promise<void> {
    mediaStore.addMedia({ id: MEDIA_DOCK, mediaFile: undefined, mediaContents: undefined });
    await this.restartWithDock(undefined);
  }

  /**
   * Inserts a C64 cartridge (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.17): a `.crt` file, or a raw
   * 8K/16K binary. The media store keeps it for the next machine; a live machine gets it and power-cycles.
   */
  async setC64CartridgeFile(file: string, contents: Uint8Array): Promise<string | undefined> {
    const name = file.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
    const image = /\.crt$/i.test(file) ? readCrt(contents) : rawCartridge(contents, name);
    if (isCrtProblem(image)) return describeCrtProblem(image, file);
    const placed = placeCartridge(image, CART_ROML_BANKS, CART_ROMH_BANKS);
    if (isCrtProblem(placed)) return describeCrtProblem(placed, file);
    mediaStore.addMedia({ id: MEDIA_C64_CARTRIDGE, mediaFile: file, mediaContents: image });
    await this.restartWithMedia(MEDIA_C64_CARTRIDGE, image);
    return undefined;
  }

  /** Removes the C64's cartridge, from the media store and from a live machine, which power-cycles */
  async ejectC64Cartridge(): Promise<void> {
    mediaStore.addMedia({ id: MEDIA_C64_CARTRIDGE, mediaFile: undefined, mediaContents: undefined });
    await this.restartWithMedia(MEDIA_C64_CARTRIDGE, undefined);
  }

  /** Inserts a VIC-20 cartridge (`dev/plans/commodore/VIC20.md` step 9i), as the C64's: the machine power-cycles with it */
  async setVic20CartridgeFile(file: string, contents: Uint8Array): Promise<string | undefined> {
    const image = readVic20Cartridge(contents, file);
    if (isVic20CartProblem(image)) return describeVic20CartProblem(image, file);
    mediaStore.addMedia({ id: MEDIA_VIC20_CARTRIDGE, mediaFile: file, mediaContents: image });
    await this.restartWithMedia(MEDIA_VIC20_CARTRIDGE, image);
    return undefined;
  }

  /** Removes the VIC-20's cartridge, from the media store and from a live machine, which power-cycles */
  async ejectVic20Cartridge(): Promise<void> {
    mediaStore.addMedia({ id: MEDIA_VIC20_CARTRIDGE, mediaFile: undefined, mediaContents: undefined });
    await this.restartWithMedia(MEDIA_VIC20_CARTRIDGE, undefined);
  }

  private async restartWithDock(image: unknown): Promise<void> {
    await this.restartWithMedia(MEDIA_DOCK, image);
  }

  /** A medium the machine takes only when it starts: set on a live machine, which then restarts if it runs */
  private async restartWithMedia(id: string, image: unknown): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller?.machine) return;
    controller.machine.setMachineProperty(id, image);
    const state = controller.state;
    if (state === MachineControllerState.Running || state === MachineControllerState.Paused) {
      await controller.restart();
    }
  }

  async setTapeFile(
    file: string,
    contents: Uint8Array,
    confirm?: boolean,
    suppressError?: boolean,
    restoring?: boolean
  ) {
    // --- New media act on the present: a muted journal in the past would drop them (REVERSE_DEBUGGING_PLAN D12)
    this.machineService.getMachineController()?.clearHistoryCursor?.();
    await this.machineService.getMachineController()?.interruptRzx?.("tapeChanged");
    // --- A ZX80/ZX81 program file (.p, .81, .o, .80) is its own tape: the machine plays its bytes
    if (file && isZx8081ProgramFileName(file)) {
      const program = parseZxProgramFile(contents, file);
      if (!program) {
        if (!suppressError) {
          await createMainApi(this.mainMessenger).displayMessageBox(
            "error",
            t("emu.media.tape.errorTitle"),
            t("emu.media.tape.notZx8081Program", { file })
          );
        }
        return;
      }
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: program });
      this.machineService.getMachineController()?.machine?.setMachineProperty(MEDIA_TAPE, program);
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.setMessage", { file })
        );
      }
      return;
    }

    // --- A Commodore tape (.tap on the C64 and the VIC-20, `dev/plans/commodore/IDE_INTEGRATION.md` step 7m): the TAP's pulses go into
    // --- the Datasette with PLAY held (`CbmTape.ts`); before the Spectrum's .tap handling
    const cbmPlatform = tapPlatformOf(this.machineService.getMachineController()?.machine?.machineId);
    if (cbmPlatform !== undefined && /\.tap$/i.test(file)) {
      const tap = readTap(contents, cbmPlatform);
      if (isTapProblem(tap)) {
        if (!suppressError) {
          await createMainApi(this.mainMessenger).displayMessageBox(
            "error",
            t("emu.media.tape.errorTitle"),
            describeTapProblem(tap, file, cbmPlatform)
          );
        }
        return;
      }
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: tap });
      this.machineService.getMachineController()?.machine?.setMachineProperty(MEDIA_TAPE, tap);
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.setMessage", { file })
        );
      }
      return;
    }

    // --- An Enterprise tape (.tap or .wav on the Enterprise): decoded into the tape program its core
    // --- plays; before the Spectrum's .tap handling
    if (this.machineService.getMachineController()?.machine?.machineId === MI_ENTERPRISE && isEpTapeFileName(file)) {
      let epTape;
      try {
        epTape = parseEpTapeFile(contents);
      } catch {
        if (!suppressError) {
          await createMainApi(this.mainMessenger).displayMessageBox(
            "error",
            t("emu.media.tape.errorTitle"),
            t("emu.media.tape.epNotTape", { file })
          );
        }
        return;
      }
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: epTape });
      this.machineService.getMachineController()?.machine?.setMachineProperty(MEDIA_TAPE, epTape);
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.setMessage", { file })
        );
      }
      return;
    }

    // --- A .cas is the HT-1080Z's or the TVC's tape, in two formats: its bytes say whose. Set while
    // --- another machine runs (or none yet, at startup), it waits for its own machine.
    const runningMachineId = this.machineService.getMachineController()?.machine?.machineId;
    const casFormat = file && /\.cas$/i.test(file) ? detectCasFormat(contents) : undefined;
    pendingCasTape = undefined;
    if (casFormat && CAS_MACHINES[casFormat] !== runningMachineId) {
      pendingCasTape = { file, contents, format: casFormat };
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: undefined });
      // --- With no machine yet, a machine is being set up, and a tape restored from the last session
      // --- was not set by the user now: no reason to tell
      if (runningMachineId && !suppressError && !restoring) {
        const owner = CAS_MACHINES[casFormat];
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.casForOtherMachine", {
            file,
            machine: machineRegistry.find((m) => m.machineId === owner)?.displayName ?? owner
          })
        );
      }
      return;
    }

    // --- A Videoton TVC tape (.cas on the TVC): turned into the tape program its core plays
    // --- (`dev/ai/videoton-tvc.md`, "Tape, disks and files")
    if (this.machineService.getMachineController()?.machine?.machineId === MI_TVC && isTvcCasFileName(file)) {
      let tvcTape;
      try {
        tvcTape = parseTvcCasFile(contents, file);
      } catch {
        if (!suppressError) {
          await createMainApi(this.mainMessenger).displayMessageBox(
            "error",
            t("emu.media.tape.errorTitle"),
            t("emu.media.tape.tvcNotCas", { file })
          );
        }
        return;
      }
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: tvcTape });
      this.machineService.getMachineController()?.machine?.setMachineProperty(MEDIA_TAPE, tvcTape);
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.setMessage", { file })
        );
      }
      return;
    }

    // --- An HT-1080Z tape (.cas, .cmd, or a tokenised .bas): turned into the bit stream its core plays.
    // --- A .bas is a tape by its content; on the HT a text one is refused with the reason.
    if (isHt1080zTapeFor(file, this.machineService.getMachineController()?.machine?.machineId, contents)) {
      let htTape;
      try {
        htTape = parseHt1080zTapeFile(contents, file);
      } catch (err) {
        if (!suppressError) {
          await createMainApi(this.mainMessenger).displayMessageBox(
            "error",
            t("emu.media.tape.errorTitle"),
            t(ht1080zTapeErrorKey(err), { file })
          );
        }
        return;
      }
      mediaStore.addMedia({ id: MEDIA_TAPE, mediaFile: file, mediaContents: htTape });
      this.machineService.getMachineController()?.machine?.setMachineProperty(MEDIA_TAPE, htTape);
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          t("emu.media.tape.setTitle"),
          t("emu.media.tape.setMessage", { file })
        );
      }
      return;
    }

    // --- The same reading `klive run` does (TZX first, then TAP)
    const tape = tapeBlocksOf(contents);
    if ("error" in tape) {
      if (!suppressError) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "error",
          t("emu.media.tape.errorTitle"),
          t("emu.media.tape.errorMessage", { file, error: tape.error })
        );
      }
      return;
    }
    const dataBlocks: TapeDataBlock[] = tape.blocks;

    // --- Store the tape file in the media store. This is the durable record: whenever a machine
    // --- starts, the controller re-attaches every stored medium to it, so the tape survives a
    // --- machine change and does not depend on a machine being live right now.
    mediaStore.addMedia({
      id: MEDIA_TAPE,
      mediaFile: file,
      mediaContents: dataBlocks
    });

    // --- Pass the tape file data blocks to the machine, if one is already live. There may be none
    // --- yet during startup, while a machine is still being set up - the stored medium above is
    // --- attached when that machine starts, so this is not an error.
    const controller = this.machineService.getMachineController();
    controller?.machine?.setMachineProperty(MEDIA_TAPE, dataBlocks);

    // --- Done.
    if (confirm) {
      await createMainApi(this.mainMessenger).displayMessageBox(
        "info",
        t("emu.media.tape.setTitle"),
        t("emu.media.tape.setMessage", { file })
      );
    }
  }

  /** Changes the live Z88's LCD resolution (see `EmuApi.setZ88LcdSize`) */
  setZ88LcdSize(screenSize: string): Promise<boolean> {
    return applyZ88LcdSize(getCachedStore(), this.machineService.getMachineController(), screenSize);
  }

  /**
   * Loads a `.z88` snapshot (see `EmuApi.loadZ88Snapshot`).
   * @param contents The `.z88` file
   * @param mode What to do once the state is restored
   */
  loadZ88Snapshot(contents: Uint8Array, mode: Z88SnapshotLoadMode): Promise<Z88SnapshotLoadResult> {
    const store = getCachedStore();
    return loadZ88Snapshot(
      {
        getMachineController: () => this.machineService.getMachineController(),
        getEmulatorState: () => store.getState()?.emulatorState ?? {},
        setMachineType: (machineId, modelId, config) =>
          this.machineService.setMachineType(machineId, modelId, config),
        setMachineConfig: (config) => store.dispatch(setMachineConfigAction(config), "emu")
      },
      contents,
      mode,
      Date.now()
    );
  }

  /**
   * Loads a ZX Spectrum snapshot (see `EmuApi.loadSpectrumSnapshot`).
   * @param fileName The snapshot's file name
   * @param contents The snapshot file
   * @param mode What to do once the state is restored
   * @param options Keep the model; disks the IDE read
   */
  loadSpectrumSnapshot(
    fileName: string,
    contents: Uint8Array,
    mode: SpectrumSnapshotLoadMode,
    options: SpectrumSnapshotLoadOptions & {
      disks?: { drive: number; fileName: string; contents: Uint8Array }[];
      microdrives?: { drive: number; fileName: string; contents: Uint8Array }[];
    } = {}
  ): Promise<SpectrumSnapshotLoadResult> {
    const store = getCachedStore();
    return loadSpectrumSnapshot(
      {
        getMachineController: () => this.machineService.getMachineController(),
        getEmulatorState: () => store.getState()?.emulatorState ?? {},
        setMachineType: (machineId, modelId, config) =>
          this.machineService.setMachineType(machineId, modelId, config),
        setTape: (file, bytes) => this.setTapeFile(file, bytes, false, true),
        setDisk: (drive, file, bytes) => this.setDiskFile(drive, file, bytes, false, true),
        setMicrodrive: (drive, file, bytes) => this.insertLinkedMicrodrive(drive, file, bytes)
      },
      fileName,
      contents,
      mode,
      options
    );
  }

  // --- RZX (`dev/plans/RZX_PLAN.md` §4.5-4.7)

  /** The services the RZX calls use */
  private rzxPorts(): RzxPlaybackPorts {
    const store = getCachedStore();
    return {
      getMachineController: () => this.machineService.getMachineController(),
      getEmulatorState: () => store.getState()?.emulatorState ?? {},
      setMachineType: (machineId, modelId, config) =>
        this.machineService.setMachineType(machineId, modelId, config)
    };
  }

  /** Plays an RZX recording (see `EmuApi.playRzx`) */
  playRzx(
    fileName: string,
    contents: Uint8Array,
    mode: RzxPlayMode,
    options: RzxPlayOptions = {}
  ): Promise<RzxPlayResult> {
    return playRzxRecording(this.rzxPorts(), fileName, contents, mode, options);
  }

  /** Renders an RZX recording to video (see `EmuApi.renderRzxToVideo`) */
  renderRzxToVideo(
    fileName: string,
    contents: Uint8Array,
    options: RzxVideoOptions = {}
  ): Promise<RzxPlayResult> {
    const store = getCachedStore();
    return renderRzxToVideo(
      {
        ...this.rzxPorts(),
        getRecorder: () => _emuRecordingManager ?? undefined,
        getVideoFile: () => store.getState()?.emulatorState?.screenRecordingFile
      },
      fileName,
      contents,
      options,
      (stop, videoFile) => {
        const controller = this.machineService.getMachineController();
        const how = stop?.kind === "desync" ? "desync" : stop?.kind === "ended" ? "ended" : "stopped";
        void controller?.sendOutput(
          videoFile ? t("emu.rzx.video.doneWithFile", { how, file: videoFile }) : t("emu.rzx.video.done", { how }),
          stop?.kind === "ended" ? "green" : "yellow"
        );
      }
    );
  }

  /** Starts an RZX recording (see `EmuApi.startRzxRecording`) */
  startRzxRecording(creator: { name: string; major: number; minor: number }): Promise<RzxRecordResult> {
    return startRzxRecording(this.rzxPorts(), creator);
  }

  /** Stops the RZX recording (see `EmuApi.stopRzxRecording`) */
  stopRzxRecording(): Promise<RzxStopRecordingResult> {
    return stopRzxRecording(this.rzxPorts());
  }

  /** Throws the RZX recording away (see `EmuApi.discardRzxRecording`) */
  discardRzxRecording(): Promise<void> {
    return discardRzxRecording(this.rzxPorts());
  }

  /** Rolls the RZX recording back (see `EmuApi.rollbackRzxRecording`) */
  rollbackRzxRecording(back = 1): Promise<RzxRollbackResult> {
    return rollbackRzxRecording(this.rzxPorts(), back);
  }

  /** Inserts a rollback point (see `EmuApi.insertRzxRollbackPoint`) */
  insertRzxRollbackPoint(): Promise<{ frame: number }> {
    return insertRzxRollbackPoint(this.rzxPorts());
  }

  /**
   * Saves the ZX Spectrum as a snapshot (see `EmuApi.saveSpectrumSnapshot`).
   * @param format The file format
   * @param creator The program a `.szx` file names as its creator
   */
  saveSpectrumSnapshot(
    format: SpectrumSnapshotFormat,
    creator?: SzxCreator
  ): Promise<SpectrumSnapshotSaveResult> {
    const store = getCachedStore();
    return saveSpectrumSnapshot(
      {
        getMachineController: () => this.machineService.getMachineController(),
        getMediaFiles: () => ({
          tapeFile: mediaStore.getMedia(MEDIA_TAPE)?.mediaFile,
          diskFiles: [
            mediaStore.getMedia(MEDIA_DISK_A)?.mediaFile,
            mediaStore.getMedia(MEDIA_DISK_B)?.mediaFile
          ],
          microdriveFiles: [
            mediaStore.getMedia(MEDIA_MICRODRIVE_1)?.mediaFile,
            mediaStore.getMedia(MEDIA_MICRODRIVE_2)?.mediaFile
          ]
        }),
        getEmulatorState: () => store.getState()?.emulatorState ?? {}
      },
      format,
      creator
    );
  }

  /** The services the Klive state calls use */
  private machineStatePorts(): MachineStatePorts {
    const store = getCachedStore();
    return {
      getMachineController: () => this.machineService.getMachineController(),
      getEmulatorState: () => store.getState()?.emulatorState ?? {},
      setMachineType: async (machineId, modelId, config) => {
        // --- The machine's own setup first, as every other way to a machine (a Next's SD card gate):
        // --- a state or a recording of a Next needs its card
        if (!(await createMainApi(this.mainMessenger).prepareMachine(machineId, modelId))) {
          throw new Error(t("emu.machine.notReady", { machine: getMachineName(machineId, modelId) }));
        }
        return this.machineService.setMachineType(machineId, modelId, config);
      },
      setTape: (file, bytes) => this.setTapeFile(file, bytes, false, true),
      setDisk: (drive, file, bytes) => this.setDiskFile(drive, file, bytes, false, true),
      getMediaFiles: () => ({
        [MEDIA_TAPE]: mediaStore.getMedia(MEDIA_TAPE)?.mediaFile,
        [MEDIA_DISK_A]: mediaStore.getMedia(MEDIA_DISK_A)?.mediaFile,
        [MEDIA_DISK_B]: mediaStore.getMedia(MEDIA_DISK_B)?.mediaFile,
        [MEDIA_MICRODRIVE_1]: mediaStore.getMedia(MEDIA_MICRODRIVE_1)?.mediaFile,
        [MEDIA_MICRODRIVE_2]: mediaStore.getMedia(MEDIA_MICRODRIVE_2)?.mediaFile
      })
    };
  }

  /**
   * Saves a Klive state file (see `EmuApi.saveMachineStateFile`).
   */
  saveMachineStateFile(options: {
    kliveVersion: string;
    sdCard?: SdCardFingerprint;
  }): Promise<MachineStateSaveResult> {
    return saveMachineStateFile(this.machineStatePorts(), {
      kliveVersion: options.kliveVersion,
      sdCard: options.sdCard ? { ...options.sdCard, id: MEDIA_SD_CARD } : undefined
    });
  }

  /**
   * Loads a Klive state file (see `EmuApi.loadMachineStateFile`).
   */
  loadMachineStateFile(
    fileName: string,
    contents: Uint8Array,
    mode: MachineStateLoadMode,
    options: { currentSdCard?: SdCardFingerprint; acceptChangedSdCard?: boolean } = {}
  ): Promise<MachineStateLoadResult> {
    return loadMachineStateFile(this.machineStatePorts(), fileName, contents, mode, {
      currentSdCard: options.currentSdCard
        ? { ...options.currentSdCard, id: MEDIA_SD_CARD }
        : undefined,
      acceptChangedSdCard: options.acceptChangedSdCard
    });
  }

  /**
   * Runs a command that ends the timeline - unless the timeline came from a debug recording, was run
   * on past its end, and the user keeps it (`dev/plans/DEBUG_SESSION_RECORDING_PLAN.md` Q7, T12)
   */
  private async unlessKeepingRecording(
    action: "stop" | "reset" | "restart",
    command: () => Promise<unknown>
  ): Promise<unknown> {
    const timeline = this.machineService.getMachineController()?.timeline;
    if (timeline?.hasUnsavedExtension) {
      const confirmLabel =
        action === "stop"
          ? t("emu.debugRecording.discard.stop")
          : action === "reset"
            ? t("emu.debugRecording.discard.reset")
            : t("emu.debugRecording.discard.restart");
      const discard = await createMainApi(this.mainMessenger).confirmAction(
        t("emu.debugRecording.discard.title"),
        t("emu.debugRecording.discard.message", { action, recording: timeline.recording!.name }),
        t("emu.debugRecording.discard.detail"),
        confirmLabel
      );
      if (!discard) return undefined;
    }
    return command();
  }

  /**
   * Saves a debug recording (see `EmuApi.saveDebugRecording`).
   */
  saveDebugRecording(options: DebugRecordingSaveOptions): Promise<DebugRecordingSaveResult> {
    return saveDebugRecording(this.machineStatePorts(), options);
  }

  /**
   * Opens a debug recording (see `EmuApi.loadDebugRecording`).
   */
  loadDebugRecording(
    fileName: string,
    contents: Uint8Array,
    kliveVersion: string,
    options: DebugRecordingLoadOptions = {}
  ): Promise<DebugRecordingLoadResult> {
    return loadDebugRecording(this.machineStatePorts(), fileName, contents, kliveVersion, options);
  }

  /**
   * Whether this build can replay a debug recording (see `EmuApi.checkDebugRecording`).
   */
  async checkDebugRecording(
    header: { kliveVersion: string; coreId: string; fingerprint: string; codeHash: string; contractHash: string; memorySize: number },
    kliveVersion: string
  ): Promise<DebugRecordingCompatibility> {
    const machine = this.machineService.getMachineController()?.machine as
      | { machineId: string; wasmV2Runtime?: { module?: WebAssembly.Module } }
      | undefined;
    const liveCoreId = machine ? coreIdOfMachine(machine.machineId) : undefined;
    if (!machine || liveCoreId !== header.coreId) return { known: false, liveCoreId };
    try {
      const live = await coreIdentity(header.coreId, machine.wasmV2Runtime?.module);
      return { known: true, refusal: recordingMismatch(header, header.coreId, live, kliveVersion) };
    } catch (err) {
      return { known: true, refusal: (err as Error).message };
    }
  }

  /**
   * Quick-saves the machine (see `EmuApi.quickSaveMachineState`).
   */
  async quickSaveMachineState(): Promise<{ machineName: string; pc: number }> {
    const result = await quickSaveMachineState(this.machineStatePorts());
    getCachedStore().dispatch(setQuickStateAvailableAction(true), "emu");
    return result;
  }

  /**
   * Restores the quick-saved state (see `EmuApi.quickRestoreMachineState`).
   */
  quickRestoreMachineState(): Promise<{ pc: number }> {
    return quickRestoreMachineState(this.machineStatePorts());
  }

  /**
   * Sets the disk file for the specified drive.
   * @param diskIndex The disk drive index.
   * @param file Optional disk file name.
   * @param contents Optional disk file contents.
   * @param confirm Optional flag to show confirmation.
   * @param suppressError Optional flag to suppress errors.
   */
  async setDiskFile(
    diskIndex: number,
    file?: string,
    contents?: Uint8Array,
    confirm?: boolean,
    suppressError?: boolean
  ) {
    // --- Get disk information
    const controller = this.machineService.getMachineController();
    // --- New media act on the present (REVERSE_DEBUGGING_PLAN D12)
    controller?.clearHistoryCursor?.();
    await controller?.interruptRzx?.("diskChanged");
    const mediaId = diskIndex ? MEDIA_DISK_B : MEDIA_DISK_A;
    // --- `diskIndex` is a number, so indexing it always yielded `undefined` and every message
    // --- claimed drive A regardless of which drive was actually used.
    const drive = diskIndex ? "B" : "A";
    // --- Try to parse the disk file
    try {
      // --- Store the disk file in the media store. This is the durable record: whenever a machine
      // --- starts, the controller re-attaches every stored medium to it.
      mediaStore.addMedia({
        id: mediaId,
        mediaFile: file,
        mediaContents: contents
      });

      // --- Pass the disk contents to the machine, if one is already live. There may be none yet
      // --- during startup, while a machine is still being set up - the stored medium above is
      // --- attached when that machine starts, so this is not an error.
      controller?.machine?.setMachineProperty(mediaId, contents ?? null);

      // --- Done.
      if (confirm) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "info",
          contents ? t("emu.media.disk.insertedTitle") : t("emu.media.disk.ejectedTitle"),
          contents
            ? t("emu.media.disk.insertedMessage", { file, drive })
            : t("emu.media.disk.ejectedMessage", { drive })
        );
      }
    } catch (err) {
      if (!suppressError) {
        await createMainApi(this.mainMessenger).displayMessageBox(
          "error",
          t("emu.media.disk.errorTitle"),
          t("emu.media.disk.errorMessage", { file, error: String(err) })
        );
      }
    }
  }

  /**
   * Sets write protection for a disk drive.
   * @param index The disk drive index.
   * @param protect True to enable write protection.
   */
  getTrdosDiskImage(index: number): Uint8Array | undefined {
    const machine = this.machineService.getMachineController()?.machine as
      | { exportBetaDiskAsTrd?: (drive: number) => Uint8Array | undefined }
      | undefined;
    return machine?.exportBetaDiskAsTrd?.(index);
  }

  takeCbmDiskImage(): Uint8Array | undefined {
    const machine = this.machineService.getMachineController()?.machine as
      | { takeDiskImage?: () => Uint8Array | undefined }
      | undefined;
    return machine?.takeDiskImage?.();
  }

  takeC64CartridgeChanges(): Map<number, Uint8Array> | undefined {
    const machine = this.machineService.getMachineController()?.machine as
      | { takeCartridgeChanges?: () => Map<number, Uint8Array> | undefined }
      | undefined;
    return machine?.takeCartridgeChanges?.();
  }

  /** A Microdrive cartridge in or out (`dev/plans/MICRODRIVE_PLAN.md`): as a disk, through the media store */
  /**
   * A cartridge a snapshot links (`.szx` MDRV): the main process records it as the drive's file, so
   * the guest's writes reach it, as a cartridge the user inserts does
   */
  private async insertLinkedMicrodrive(drive: number, file: string, contents: Uint8Array): Promise<void> {
    let writeProtected = false;
    try {
      writeProtected = mdrShape(contents).writeProtected;
    } catch {
      // --- Not a cartridge: the machine ejects it, and the media strip says so
    }
    getCachedStore().dispatch(setMediaAction(MEDIA_MICRODRIVES[drive], { diskFile: file, writeProtected }), "emu");
    this.setMicrodriveWriteProtection(drive, writeProtected);
    await this.setMicrodriveFile(drive, file, contents);
  }

  async setPiI2sSource(spec: PiI2sSourceSpec): Promise<PiI2sStatus | undefined> {
    const controller = this.machineService.getMachineController();
    const machine = controller?.machine;
    if (!isPiI2sMachine(machine)) {
      throw new Error(t("emu.piI2s.notNext"));
    }
    let source;
    try {
      source = piI2sSourceFromSpec(spec);
    } catch (err) {
      throw new Error(err instanceof WavDecodeError ? wavFailureText(err.reason) : String(err));
    }
    // --- A new stream acts on the present (REVERSE_DEBUGGING_PLAN D12)
    controller?.clearHistoryCursor?.();
    machine.connectPiI2sSource(source);
    return machine.getPiI2sStatus();
  }

  async getPiI2sStatus(): Promise<PiI2sStatus | undefined> {
    const machine = this.machineService.getMachineController()?.machine;
    return isPiI2sMachine(machine) ? machine.getPiI2sStatus() : undefined;
  }

  async setMicrodriveFile(drive: number, file?: string, contents?: Uint8Array) {
    const controller = this.machineService.getMachineController();
    // --- New media act on the present (REVERSE_DEBUGGING_PLAN D12)
    controller?.clearHistoryCursor?.();
    await controller?.interruptRzx?.("diskChanged");
    const mediaId = MEDIA_MICRODRIVES[drive];
    mediaStore.addMedia({ id: mediaId, mediaFile: file, mediaContents: contents });
    controller?.machine?.setMachineProperty(mediaId, contents ?? null);
  }

  setMicrodriveWriteProtection(drive: number, protect: boolean) {
    mediaStore.addMedia({ id: MEDIA_MICRODRIVES[drive], writeProtected: protect });
    this.machineService.getMachineController()?.machine?.setMachineProperty(drive ? MICRODRIVE_2_WP : MICRODRIVE_1_WP, protect);
  }

  getMicrodriveImage(drive: number): Uint8Array | undefined {
    const machine = this.machineService.getMachineController()?.machine as
      | { if1?: { cartridge(drive: number): Uint8Array | undefined } }
      | undefined;
    return machine?.if1?.cartridge(drive);
  }

  setDiskWriteProtection(index: number, protect: boolean) {
    const controller = this.machineService.getMachineController();
    const propName = index ? DISK_B_WP : DISK_A_WP;

    // --- Record it alongside the medium. Machine properties are lost whenever the machine is
    // --- replaced, so without this a machine change would quietly remount a write-protected disk
    // --- as writable; the controller re-applies this flag every time it re-attaches the medium.
    mediaStore.addMedia({
      id: index ? MEDIA_DISK_B : MEDIA_DISK_A,
      writeProtected: protect
    });

    // --- There may be no live machine yet during startup, while one is still being set up.
    // --- Crashing here would abort the whole disk restore and eject the disk.
    controller?.machine?.setMachineProperty(propName, protect);
  }

  /**
   * Gets the current CPU state: the state at the history cursor while it is in the past
   * (`dev/plans/LITE_STEP_BACK_PLAN.md` D2), unless `present` asks for the live one.
   */
  getCpuState(options?: { present?: boolean; cpuIndex?: number }): CpuState {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    // --- Another CPU's live state (the C64's drive 8): no history records it
    if (options?.cpuIndex) {
      const other = machine.getCpuStateOf?.(options.cpuIndex);
      if (!other) throw new Error(`The machine has no CPU ${options.cpuIndex}`);
      return other;
    }
    const state = machine.getCpuState();
    const historical = options?.present ? undefined : controller.historyCursor?.state();
    if (historical) return historicalCpuState(state as Z80CpuState, historical);
    const pcPartition = machine.getPartition?.(state.pc);
    return pcPartition === undefined ? state : { ...state, pcPartition };
  }

  /**
   * Gets the current ULA state.
   */
  getUlaState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    // --- The Next answers from its own state on either core (see IZxNextIdeMachine)
    if (isZxNextIdeMachine(machine)) {
      return machine.getNextUlaState();
    }
    const screenDevice = (machine as ZxSpectrumBase).screenDevice;
    const kbDevice = (machine as ZxSpectrumBase).keyboardDevice;
    let romP = 0;
    let ramB = 0;
    if (machine.machineId === "sp128" || machine.machineId === "spp3e") {
      const pagingMachine = machine as Partial<{
        getSelectedRomPage(): number;
        getSelectedRamBank(): number;
        selectedRom: number;
        selectedBank: number;
      }>;
      romP = pagingMachine.getSelectedRomPage?.() ?? pagingMachine.selectedRom ?? 0;
      ramB = pagingMachine.getSelectedRamBank?.() ?? pagingMachine.selectedBank ?? 0;
    }
    // --- RAS/POS: the raster line and the tact in it, from the machine's own raster timing
    // --- (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` T6). Neither `screenWidthInPixels` nor
    // --- `tactsInDisplayLine` is the length of a raster line: dividing by them was wrong everywhere.
    const { ras, pos } = ulaRasterPosition(machine);
    return {
      fcl: machine.currentFrameTact ?? 0,
      frm: machine.frames,
      ras,
      pos,
      pix: RenderingPhase[screenDevice.renderingTactTable[machine.currentFrameTact]?.phase],
      bor: borderColors[screenDevice.borderColor & 0x07],
      flo: (machine as ZxSpectrumBase).floatingBusDevice?.readFloatingBus(),
      con: machine.totalContentionDelaySinceStart,
      lco: machine.contentionDelaySincePause,
      ear: (machine as ZxSpectrumBase).beeperDevice.earBit,
      mic: (machine as ZxSpectrumBase).tapeDevice?.micBit,
      keyLines: [
        kbDevice.getKeyLineValue(0),
        kbDevice.getKeyLineValue(1),
        kbDevice.getKeyLineValue(2),
        kbDevice.getKeyLineValue(3),
        kbDevice.getKeyLineValue(4),
        kbDevice.getKeyLineValue(5),
        kbDevice.getKeyLineValue(6),
        kbDevice.getKeyLineValue(7)
      ],
      romP,
      ramB
    };
  }

  /**
   * Gets the current PSG chip state.
   */
  getPsgState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ psgDevice: ISpectrumPsgDevice }>;
    const psgDevice = machine.psgDevice;
    if (!psgDevice) {
      throw new Error("PSG device is not available");
    }
    return psgDevice.getPsgState();
  }

  /**
   * Gets the Videoton TVC's video circuit state.
   */
  getTvcVideoState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getTvcVideoState(): TvcVideoState }>;
    if (typeof machine.getTvcVideoState !== "function") {
      throw new Error("The TVC video circuit is not available");
    }
    return machine.getTvcVideoState();
  }

  /**
   * Gets the Southern Cross's port state.
   */
  getScIoState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getScIoState(): ScIoState }>;
    if (typeof machine.getScIoState !== "function") {
      throw new Error("The Southern Cross ports are not available");
    }
    return machine.getScIoState();
  }

  /**
   * Gets the TEC-1's port state.
   */
  getTec1gIoState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getTec1gIoState(): Tec1gIoState }>;
    if (typeof machine.getTec1gIoState !== "function") {
      throw new Error("The running machine is not a TEC-1G.");
    }
    return machine.getTec1gIoState();
  }

  /**
   * Gets what the Z80-MBC2's firmware, IOS, stands at.
   */
  getMbc2IosState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getMbc2IosState(): Mbc2IosState }>;
    if (typeof machine.getMbc2IosState !== "function") {
      throw new Error("The running machine is not a Z80-MBC2.");
    }
    return machine.getMbc2IosState();
  }

  /**
   * Gets the RC2014's serial chip, its memory map and its card.
   */
  getRc2014State() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getRc2014State(): Rc2014State }>;
    if (typeof machine.getRc2014State !== "function") {
      throw new Error("The running machine is not an RC2014.");
    }
    return machine.getRc2014State();
  }

  getTec1IoState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getTec1IoState(): Tec1IoState }>;
    if (typeof machine.getTec1IoState !== "function") {
      throw new Error("The TEC-1 ports are not available");
    }
    return machine.getTec1IoState();
  }

  /**
   * Gets the Enterprise 64/128's NICK state.
   */
  getEpNickState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getEpNickState(): EpNickDebugState }>;
    if (typeof machine.getEpNickState !== "function") {
      throw new Error("The Enterprise NICK chip is not available");
    }
    return machine.getEpNickState();
  }

  /**
   * Gets the Enterprise 64/128's DAVE state.
   */
  getEpDaveState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getEpDaveState(): EpDaveDebugState }>;
    if (typeof machine.getEpDaveState !== "function") {
      throw new Error("The Enterprise DAVE chip is not available");
    }
    return machine.getEpDaveState();
  }

  /**
   * Gets the SAM Coupé's ASIC state.
   */
  getSamAsicState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getSamAsicState(): SamAsicDebugState }>;
    if (typeof machine.getSamAsicState !== "function") {
      throw new Error("The SAM Coupé ASIC is not available");
    }
    return machine.getSamAsicState();
  }

  /**
   * Gets the SAM Coupé's SAA 1099 state.
   */
  getSamSaaState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getSamSaaState(): SamSaaDebugState }>;
    if (typeof machine.getSamSaaState !== "function") {
      throw new Error("The SAM Coupé SAA 1099 is not available");
    }
    return machine.getSamSaaState();
  }

  /**
   * Gets the C64's VIC-II state.
   */
  getC64VicState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getC64VicState(): C64VicDebugState }>;
    if (typeof machine.getC64VicState !== "function") {
      throw new Error("The C64's VIC-II is not available");
    }
    return machine.getC64VicState();
  }

  /**
   * Gets a C64 CIA's state.
   */
  getC64CiaState(index: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getC64CiaState(index: number): C64CiaDebugState }>;
    if (typeof machine.getC64CiaState !== "function") {
      throw new Error("The C64's CIAs are not available");
    }
    return machine.getC64CiaState(index);
  }

  /**
   * Gets the C64's SID state.
   */
  getC64SidState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getC64SidState(): C64SidDebugState }>;
    if (typeof machine.getC64SidState !== "function") {
      throw new Error("The C64's SID is not available");
    }
    return machine.getC64SidState();
  }

  /**
   * Gets the VIC-20's VIC state.
   */
  getVic20VicState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getVic20VicState(): Vic20VicDebugState }>;
    if (typeof machine.getVic20VicState !== "function") {
      throw new Error("The VIC-20's VIC is not available");
    }
    return machine.getVic20VicState();
  }

  /**
   * Gets one of the VIC-20's own VIAs.
   */
  getVic20ViaState(index: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getVic20ViaState(index: number): CbmViaDebugState }>;
    if (typeof machine.getVic20ViaState !== "function") {
      throw new Error("The VIC-20's VIAs are not available");
    }
    return machine.getVic20ViaState(index);
  }

  /**
   * Gets a Commodore machine's drive 8 and one of its VIAs.
   */
  getCbmDriveState(viaIndex: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as Partial<{ getCbmDriveState(viaIndex: number): CbmDrivePanelState }>;
    if (typeof machine.getCbmDriveState !== "function") {
      throw new Error("Drive 8 is not available");
    }
    return machine.getCbmDriveState(viaIndex);
  }

  /**
   * Gets the current Blink device state.
   */
  getBlinkState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    // --- Either Z88 core answers from its own state (see IZ88IdeMachine)
    const machine = controller.machine;
    if (!isZ88IdeMachine(machine)) {
      throw new Error("BLINK device is not available");
    }
    return machine.getBlinkState();
  }

  /**
   * Erases all breakpoints in the emulator.
   */
  eraseAllBreakpoints() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.eraseAllBreakpoints();
  }

  /**
   * Sets a breakpoint in the emulator.
   * @param breakpoint The breakpoint information.
   */
  setBreakpoint(breakpoint: BreakpointInfo) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.debugSupport.addBreakpoint(breakpoint);
  }

  /**
   * Removes a breakpoint from the emulator.
   * @param breakpoint The breakpoint information.
   */
  removeBreakpoint(breakpoint: BreakpointInfo) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.debugSupport.removeBreakpoint(breakpoint);
  }

  /**
   * Lists all breakpoints in the emulator.
   */
  listBreakpoints() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }

    const lastOpStart = controller.machine.opStartAddress;
    // --- With the runtime state (live hit count, condition error/inactive); copies already
    const execBreakpoints = controller.debugSupport
      .listBreakpointsWithState()
      // --- A unit-test run's own stops are not the user's (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D9)
      .filter((bp) => bp.owner?.kind !== "unitTest")
      .sort((a, b) => {
        if (a.address !== undefined) {
          if (b.address != undefined) {
            return a.address - b.address;
          } else {
            return -1;
          }
        }
        if (b.address != undefined) {
          if (a.address != undefined) {
            return a.address - b.address;
          } else {
            return 1;
          }
        }
        if (a.resource > b.resource) {
          return -1;
        } else if (a.resource < b.resource) {
          return 1;
        }
        return (a.line ?? 0) - (b.line ?? 0);
      });
    const segments: number[][] = [];
    // --- Another CPU's breakpoint (the C64's `drive8:`) reads that CPU's address space, read once per CPU
    const otherMemories = new Map<number, Uint8Array | undefined>();
    const otherMemory = (cpuIndex: number) => {
      if (!otherMemories.has(cpuIndex)) otherMemories.set(cpuIndex, controller.machine.getCpuMemoryOf?.(cpuIndex));
      return otherMemories.get(cpuIndex);
    };
    for (let i = 0; i < execBreakpoints.length; i++) {
      const bp = execBreakpoints[i];
      const cpuIndex = bp.cpuIndex ?? 0;
      // --- `lastOpStart` is the machine CPU's: another CPU's access breakpoint shows no instruction
      const addr = bp.exec ? bp.address : cpuIndex ? undefined : lastOpStart;
      segments[i] = [];
      if (!addr) continue;
      const memory = cpuIndex ? otherMemory(cpuIndex) : undefined;
      if (cpuIndex && !memory) continue;
      for (let j = 0; j < 8; j++) {
        const at = (addr + j) & 0xffff;
        segments[i][j] = memory ? memory[at] : controller.machine.doReadMemory(at);
      }
    }

    return {
      breakpoints: execBreakpoints,
      memorySegments: segments
    };
  }

  /**
   * Enables or disables a breakpoint.
   * @param breakpoint The breakpoint information.
   * @param enable True to enable, false to disable.
   */
  enableBreakpoint(breakpoint: BreakpointInfo, enable: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.debugSupport.enableBreakpoint(breakpoint, enable);
  }

  /**
   * Gets the memory contents for the specified partition.
   * @param partition Optional memory partition index.
   */
  getMemoryContents(partition?: number, options?: { cpuIndex?: number }) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const m = controller.machine as any;
    const cpuIndex = options?.cpuIndex ?? 0;
    // --- A breakpoint shows in the view of its own CPU's address space (`BreakpointInfo.cpuIndex`)
    const cpuBreakpoints = (controller.debugSupport?.breakpoints ?? []).filter((bp) => (bp.cpuIndex ?? 0) === cpuIndex);
    if (cpuIndex) {
      // --- Another CPU (the C64's drive 8): its address space, registers and breakpoints
      const memory = controller.machine.getCpuMemoryOf?.(cpuIndex);
      const state = controller.machine.getCpuStateOf?.(cpuIndex);
      if (!memory || !state) throw new Error(`The machine has no CPU ${cpuIndex}`);
      const sp = "s" in state ? 0x0100 | state.s : 0;
      // --- No Z80 registers, as on the computer's own 6502 (whose machine has none): no register hints
      const none = undefined as unknown as number;
      return {
        memory,
        pc: state.pc,
        af: none,
        bc: none,
        de: none,
        hl: none,
        af_: none,
        bc_: none,
        de_: none,
        hl_: none,
        sp,
        ix: none,
        iy: none,
        ir: none,
        wz: none,
        partitionLabels: [] as string[],
        slotPartitions: Array.from({ length: 8 }, () => undefined as number | undefined),
        memBreakpoints: cpuBreakpoints,
        tacts: state.tacts,
        osInitialized: true
      };
    }
    let memory: Uint8Array;
    if (partition === undefined) {
      memory = (controller.machine as IZxSpectrumMachine).get64KFlatMemory();
    } else {
      memory = (controller.machine as IZxSpectrumMachine).getMemoryPartition(partition);
    }
    return {
      memory,
      pc: m.pc,
      af: m.af,
      bc: m.bc,
      de: m.de,
      hl: m.hl,
      af_: m.af_,
      bc_: m.bc_,
      de_: m.de_,
      hl_: m.hl_,
      sp: m.sp,
      ix: m.ix,
      iy: m.iy,
      ir: m.ir,
      wz: m.wz,
      partitionLabels: controller.machine.getCurrentPartitionLabels(),
      // --- What the breakpoint engine matches against, slot by slot: the bank space's input
      // --- (`@common/annotations/bankSpace`). Undefined entries on a machine without partitions.
      slotPartitions: Array.from({ length: 8 }, (_, slot) =>
        controller.machine.getPartition?.(slot * 0x2000)
      ),
      selectedRom: controller.machine.getSelectedRomPage?.(),
      selectedBank: controller.machine.getSelectedRamBank?.(),
      memBreakpoints: cpuBreakpoints,
      partitionRoles: this.partitionRolesOf(controller.machine),
      tacts: m.tacts,
      osInitialized: controller.machine?.isOsInitialized ?? false,
      ...this.historyOfMemoryView(controller)
    };
  }

  /** The machine families whose partitions are the Spectrum's (16K ROM pages and RAM banks) */
  private static readonly SPECTRUM_PARTITION_MACHINES = [MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SCORPION];

  /** Which partitions hold the screens now (plan D8); undefined on a machine that does not say */
  private partitionRolesOf(machine: {
    machineId: string;
    getPartitionRoles?: () => Record<number, PartitionRole[]>;
  }): Record<number, PartitionRole[]> | undefined {
    try {
      if (machine.getPartitionRoles) return machine.getPartitionRoles();
      if (EmuMessageProcessor.SPECTRUM_PARTITION_MACHINES.includes(machine.machineId)) {
        return spectrumPartitionRoles();
      }
    } catch {
      // --- A core without the getters: no roles
    }
    return undefined;
  }

  /**
   * What each partition is (`@common/annotations/partitionInfo`): the machine's own model when it has
   * one (the Z88's cards, the Next's pages), the Spectrum family's, or the generic one built from the
   * label maps. Undefined on a machine without partitions.
   */
  getPartitionInfo(): PartitionInfoSet | undefined {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    const own = machine.getPartitionInfo?.();
    if (own) return own;
    const labels = machine.getPartitionLabels();
    if (!labels || Object.keys(labels).length === 0) return undefined;
    const maps = {
      labels,
      descriptions: machine.getPartitionDescriptions(),
      groups: machine.getPartitionGroups()
    };
    return EmuMessageProcessor.SPECTRUM_PARTITION_MACHINES.includes(machine.machineId)
      ? spectrumPartitionInfo(maps)
      : genericPartitionInfo(maps);
  }

  /**
   * Searches memory for a byte pattern without copying it to the renderer (plan phase 4): the 64K the
   * CPU sees, or every partition of the machine, each from its offset 0.
   */
  findMemory(pattern: FindPattern, scope: MemoryFindScope, limit = MEMORY_FIND_LIMIT): MemoryFindResult {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as IZxSpectrumMachine;
    if (scope === "64k") {
      const { offsets, truncated } = findPattern(machine.get64KFlatMemory(), pattern, limit);
      return { matches: offsets.map((offset) => ({ offset })), truncated };
    }
    const matches: MemoryFindMatch[] = [];
    const info = this.getPartitionInfo();
    const ids = info
      ? info.partitions.filter((p) => p.kind !== "empty" && p.kind !== "mirror").map((p) => p.id)
      : [];
    for (const id of ids) {
      let bytes: Uint8Array;
      try {
        bytes = machine.getMemoryPartition(id);
      } catch {
        continue;
      }
      if (!bytes?.length) continue;
      const found = findPattern(bytes, pattern, limit - matches.length);
      for (const offset of found.offsets) matches.push({ partition: id, offset });
      if (found.truncated || matches.length >= limit) {
        return { matches, truncated: true };
      }
    }
    return { matches, truncated: false };
  }

  /** The history cursor's PC, registers and decoded bytes, for the disassembly (T2) */
  private historyOfMemoryView(controller: { historyCursor?: { state(): HistoricalState | undefined } }) {
    const state = controller.historyCursor?.state();
    if (!state) return {};
    const { record, info, pcPartition } = state;
    return {
      history: {
        position: info.position,
        pc: record.regs.pc,
        regs: record.regs,
        bytes: record.bytes,
        ...(pcPartition === undefined ? {} : { partition: pcPartition })
      }
    };
  }

  /**
   * Gets the system variables.
   */
  getSysVars() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const m = controller.machine;
    return (m as ZxSpectrumBase).sysVars;
  }

  /**
   * Injects code into the emulator.
   * @param codeToInject The code to inject.
   */
  injectCodeCommand(codeToInject: CodeToInject) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    void controller.interruptRzx?.("codeInjected");
    // --- Injection waits on wall time, so where it continues is not reproducible (T10)
    controller.endTimeline?.();
    // --- Where preparing code to run restarts the board, putting it into memory is another thing
    const machine = controller.machine;
    if (machine.injectCode) machine.injectCode(codeToInject);
    else machine.injectCodeToRun(codeToInject);
  }

  /**
   * Runs code in the emulator, optionally in debug mode.
   * @param codeToInject The code to run.
   * @param additionalInfo: any,
   * @param debug True to run in debug mode.
   * @param projectDebug True to use project debug mode.
   */
  runCodeCommand(
    codeToInject: CodeToInject,
    additionalInfo: any,
    debug: boolean,
    projectDebug: boolean
  ) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.runCode(codeToInject, additionalInfo, debug, projectDebug);
  }

  /**
   * Resets the machine and starts the inserted tape loading (`MachineController.runTapeLoad`).
   * @param debug True to arm the breakpoints once the keystrokes are typed.
   */
  startTapeLoad(debug: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.runTapeLoad(debug);
  }

  /**
   * Inserts a card application into the Z88's application slot and starts it (`z88AppFlow.ts`).
   * @param file The card image
   * @param sizeKb Its size in KB
   * @param appKey The application's key
   * @param debug Arm the breakpoints once the keys are pressed
   */
  async startZ88Application(file: string, sizeKb: number, appKey: string, debug: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const cardType = sizeKb <= 32 ? CardIds.EPROMUV32 : sizeKb <= 128 ? CardIds.EPROMUV128 : CardIds.EPROMUV256;
    await applyCardStateChange(getCachedStore(), controller, `slot${Z88_APP_SLOT}` as Z88SlotKey, {
      cardType,
      size: sizeKb <= 32 ? 32 : sizeKb <= 128 ? 128 : 256,
      file
    });
    return controller.runFlow(z88AppStartFlow(appKey), debug);
  }

  /**
   * Resets the machine and boots the disk in drive A (`MachineController.runDiskBoot`).
   * @param debug True to arm the breakpoints once the keystrokes are typed.
   */
  startDiskBoot(debug: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.runDiskBoot(debug);
  }

  startMicrodriveBoot(debug: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.runMicrodriveBoot(debug);
  }

  /**
   * Resolves breakpoints in the emulator.
   * @param breakpoints The breakpoints to resolve.
   */
  resolveBreakpoints(breakpoints: ResolvedBreakpoint[]) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.resolveBreakpoints(breakpoints);
  }

  /**
   * Scrolls breakpoints by a shift value within bounds.
   * @param addr The breakpoint address info.
   * @param shift The shift value.
   * @param lowerBound Optional lower bound.
   * @param upperBound Optional upper bound.
   */
  scrollBreakpoints(addr: BreakpointInfo, shift: number, lowerBound?: number, upperBound?: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.scrollBreakpoints(addr, shift, lowerBound, upperBound);
  }

  /**
   * Zeroes one breakpoint's hit counter, or all of them.
   * @param breakpoint The breakpoint; all counters when absent
   */
  resetBreakpointHits(breakpoint?: BreakpointInfo) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.debugSupport.resetHitCounts(breakpoint);
  }

  /**
   * Replaces the symbols breakpoint conditions bind to.
   * @param symbols Integer symbols, keyed lower-case
   */
  setConditionSymbols(symbols: Record<string, number>) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.setConditionSymbols(symbols ?? {});
  }

  /**
   * Resets breakpoints to the provided set.
   * @param bps The new set of breakpoints.
   */
  resetBreakpointsTo(bps: BreakpointInfo[], scope: BreakpointScope) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.resetBreakpointsTo(bps, scope);
  }

  /**
   * Replaces the whole breakpoint set in a single, atomic step, preserving each breakpoint's
   * enabled/disabled state.
   *
   * Restoring breakpoints as "erase all, then add them back one at a time" spans many separate
   * IPC round trips, and any breakpoint edit made from the IDE in between (a gutter toggle, a
   * script) is either wiped by the erase or overwritten by the replay. Doing the whole swap inside
   * one synchronous handler closes that window completely.
   * @param bps The breakpoints to install
   */
  restoreBreakpoints(bps: BreakpointInfo[], scope: BreakpointScope) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const debugSupport = controller.debugSupport;
    // --- `resetBreakpointsTo` re-applies `disabled` itself now, so this is a single call.
    debugSupport.resetBreakpointsTo(bps ?? [], scope);
  }

  /**
   * Normalizes breakpoints for a resource and line count.
   * @param resource The resource (file) name.
   * @param lineCount The number of lines in the resource.
   */
  normalizeBreakpoints(resource: string, lineCount: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.normalizeBreakpoints(resource, lineCount);
  }

  /**
   * Gets the state of the NEC UPD765 floppy controller.
   */
  getNecUpd765State() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    if (machine.machineId.startsWith("spp3e")) {
      return (machine as Partial<{ floppyDevice: { getLogEntries(): unknown[] } }>).floppyDevice?.getLogEntries() ?? [];
    }
    return [];
  }

  /**
   * Starts a script in the emulator.
   * @param id The script ID.
   * @param scriptFile The script file name.
   * @param contents The script contents.
   */
  startScript(id: number, scriptFile: string, contents: string) {
    const runner = getEmuScriptRunner();
    return runner.runScript(id, scriptFile, contents);
  }

  /**
   * Stops a running script in the emulator.
   * @param id The script ID.
   */
  stopScript(id: number) {
    const runner = getEmuScriptRunner();
    return runner.stopScript(id);
  }

  /**
   * Gets the Next register descriptors.
   */
  getNextRegDescriptors() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    return {
      descriptors: isZxNextIdeMachine(machine) ? machine.getNextRegDescriptors() : undefined
    };
  }

  /**
   * Gets the Next register state.
   */
  getNextRegState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    const devState = isZxNextIdeMachine(machine) ? machine.getNextRegState() : undefined;
    return {
      lastRegisterIndex: devState?.lastRegisterIndex,
      regs: devState?.regs
    };
  }

  /**
   * What the execution-history ring holds; undefined on a machine that does not record history. The
   * guard is the capability, not the Next, so every core that records needs no handler of its own.
   */
  getHistoryInfo() {
    const machine = this.machineService.getMachineController()?.machine;
    return isExecutionHistorySource(machine) ? machine.getHistoryInfo() : undefined;
  }

  /**
   * Consecutive raw history records from a sequence number on.
   */
  getHistoryRecords(fromSequence: number, count: number) {
    const machine = this.machineService.getMachineController()?.machine;
    return isExecutionHistorySource(machine) ? machine.readHistory(fromSequence, count) : undefined;
  }

  /**
   * The outermost interrupt service spans of the held history records (the viewer folds them).
   */
  getHistoryServiceSpans() {
    const machine = this.machineService.getMachineController()?.machine;
    return isExecutionHistorySource(machine) ? machine.getHistoryServiceSpans() : undefined;
  }

  /**
   * Empties the execution-history ring; a history cursor goes with it (T6).
   */
  clearHistory() {
    const controller = this.machineService.getMachineController();
    controller?.clearHistoryCursor?.();
    const machine = controller?.machine;
    if (isExecutionHistorySource(machine)) machine.clearHistory();
  }

  // --- The access profile (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` §4.2): the controller owns
  // --- the switch and the status, the machine's profile source the data

  /** The controller and its machine's profile source, when the machine profiles */
  private profileTarget() {
    const controller = this.machineService.getMachineController();
    const status = controller?.getProfileStatus?.();
    const machine = controller?.machine;
    if (!controller || !status || !isAccessProfileSource(machine)) return undefined;
    return { controller, status, source: machine };
  }

  getProfileStatus() {
    return this.machineService.getMachineController()?.getProfileStatus?.();
  }

  setProfiling(enabled: boolean, counters?: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller?.setProfiling?.(enabled, counters)) return undefined;
    return controller.getProfileStatus?.();
  }

  resetProfile() {
    this.machineService.getMachineController()?.resetProfile?.();
  }

  getProfileView(partition?: number, withCounts = true) {
    const target = this.profileTarget();
    if (!target) return undefined;
    const layout = profileLayoutOf(target.source.profileMachineId);
    if (!layout) return undefined;
    const machine = target.controller.machine;
    return buildProfileView(
      target.source,
      layout,
      target.status,
      (address) => machine.getPartition?.(address),
      partition,
      withCounts
    );
  }

  getProfileSample(addresses: number[], partitions?: (number | null)[], withCounts = false) {
    const target = this.profileTarget();
    if (!target) return undefined;
    const layout = profileLayoutOf(target.source.profileMachineId);
    if (!layout) return undefined;
    const machine = target.controller.machine;
    const source = target.source;
    const offsets = resolveProfileOffsets(
      layout,
      (address) => machine.getPartition?.(address),
      addresses,
      partitions,
      source.currentProfileOffset ? (address) => source.currentProfileOffset!(address) : undefined
    );
    return sampleProfile(target.source, target.status, offsets, withCounts);
  }

  getProfileTouched(mask?: number) {
    const target = this.profileTarget();
    if (!target) return undefined;
    return { info: target.status, bytes: target.source.readProfileTouched(mask) ?? [] };
  }

  mergeProfile(bytes: ProfileTouchedByte[], totals: { instructions: number; timeTotal: number }) {
    const target = this.profileTarget();
    if (!target) return undefined;
    target.source.mergeProfile(bytes, totals);
    return target.controller.getProfileStatus?.();
  }

  // --- The profiler (`dev/plans/PROFILER_PLAN.md` D1, D2, D12)

  startProfiling(options?: { calls?: boolean; at?: number; until?: number }) {
    const controller = this.machineService.getMachineController();
    if (!controller?.startProfiling?.(options)) return undefined;
    return controller.getProfileStatus?.();
  }

  stopProfiling() {
    const controller = this.machineService.getMachineController();
    if (!controller?.stopProfiling?.()) return undefined;
    return controller.getProfileStatus?.();
  }

  getProfileEdges() {
    const target = this.profileTarget();
    if (!target) return undefined;
    return { info: target.status, edges: target.source.readProfileEdges?.() ?? [] };
  }

  getProfileSlotOffsets() {
    const target = this.profileTarget();
    if (!target) return undefined;
    const layout = profileLayoutOf(target.source.profileMachineId);
    if (!layout) return undefined;
    const machine = target.controller.machine;
    const addresses = Array.from({ length: 8 }, (_, slot) => slot * 0x2000);
    const source = target.source;
    return resolveProfileOffsets(
      layout,
      (address) => machine.getPartition?.(address),
      addresses,
      undefined,
      source.currentProfileOffset ? (address) => source.currentProfileOffset!(address) : undefined
    ).map((offset) => (offset < 0 ? null : offset));
  }

  /**
   * Moves the history cursor (`dev/plans/LITE_STEP_BACK_PLAN.md` D4).
   */
  navigateHistory(op: HistoryNavigationOp, options?: HistoryNavigationOptions): HistoryNavigationResult {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.navigateHistory?.(op, options) ?? { position: 0, moved: false, reason: "noHistory" };
  }

  /**
   * Take over here (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D12).
   */
  async takeOverHere(): Promise<boolean> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return (await controller.takeOverHere?.()) ?? false;
  }

  /** What Take over here would leave behind (T4) */
  getForkPreview(): { sdWrites: number; hostFiles: string[] } | undefined {
    return this.machineService.getMachineController()?.forkPreview?.();
  }

  /** Reverse Continue with progress and cancel (D15, §4.4) */
  async reverseContinue(): Promise<HistoryNavigationResult> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    if (controller.reverseContinue) return await controller.reverseContinue();
    return controller.navigateHistory?.("reverseContinue") ?? { position: 0, moved: false, reason: "noHistory" };
  }

  /** Stops a running Reverse Continue search */
  cancelReverseContinue(): boolean {
    return this.machineService.getMachineController()?.cancelReverseContinue?.() ?? false;
  }

  /**
   * Gets the ZX Spectrum Next Copper's state.
   */
  getCopperState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getCopperState();
  }

  /**
   * Gets the ZX Spectrum Next interrupt system's state (the Interrupts panel's snapshot).
   */
  getInterruptState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getInterruptState();
  }

  /**
   * Gets the ZX Spectrum Next DMA's state (the DMA panel's snapshot).
   */
  getDmaState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getDmaState();
  }

  /**
   * Gets the ZX Spectrum Next DMA Port Log's records written since `since`.
   */
  getDmaLog(since?: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getDmaLog(since);
  }

  /**
   * The running machine's I/O log since `since`, with its port map (`src/common/ioLog/ioLog.ts`).
   */
  getIoLog(since?: number) {
    const machine = this.requireIoLogMachine();
    return { log: machine.getIoLog!(since), portMap: machine.getIoPortMap?.() };
  }

  /**
   * Switches the running machine's I/O log recording on or off.
   */
  setIoLogEachByte(on: boolean) {
    this.requireIoLogMachine().setIoLogEachByte?.(on);
  }

  setIoLogRecording(enabled: boolean) {
    this.requireIoLogMachine().setIoLogRecording!(enabled);
  }

  /**
   * Forgets the running machine's I/O log.
   */
  clearIoLog() {
    this.requireIoLogMachine().clearIoLog!();
  }

  /** The bytes the running machine sent on its serial line since the last call (the Serial Terminal) */
  serialReceive(port = 0) {
    return this.requireSerialMachine().serialReceive!(port);
  }

  /** Queues bytes for the running machine's serial line; returns how many the queue took */
  serialSend(bytes: number[], port = 0) {
    return this.requireSerialMachine().serialSend!(bytes, port);
  }

  /** The running machine's serial line: its baud and the bytes still to go out to it */
  getSerialStatus(port = 0) {
    const machine = this.requireSerialMachine();
    return {
      baud: machine.getSerialBaud?.(port) ?? 0,
      pending: machine.serialPending?.(port) ?? 0,
      ports: machine.serialPorts
    };
  }

  /** Forgets the bytes still to go out to the running machine */
  serialClear(port = 0) {
    this.requireSerialMachine().serialClear?.(port);
  }

  /** The running machine, if it has a serial line */
  private requireSerialMachine() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    if (!machine?.serialReceive || !machine.serialSend) {
      throw new Error("This machine has no serial line.");
    }
    return machine;
  }

  /** The running machine, if it keeps an I/O log */
  private requireIoLogMachine() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    if (!machine?.getIoLog || !machine.setIoLogRecording || !machine.clearIoLog) {
      throw new Error("This machine keeps no I/O log.");
    }
    return machine;
  }

  /**
   * Switches the ZX Spectrum Next DMA Port Log's recording on or off.
   */
  setDmaLogRecording(enabled: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).setDmaLogRecording(enabled);
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA port access.
   */
  clearDmaLog() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).clearDmaLog();
  }

  /**
   * Gets the ZX Spectrum Next interrupt event ring's records written since `since`.
   */
  getInterruptEvents(since?: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getInterruptEvents(since);
  }

  /**
   * Switches the ZX Spectrum Next interrupt event ring's recording on or off.
   */
  setInterruptRecording(enabled: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).setInterruptRecording(enabled);
  }

  /**
   * Forgets the ZX Spectrum Next interrupt event ring's records.
   */
  clearInterruptEvents() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).clearInterruptEvents();
  }

  /**
   * The Interrupts panel's Ring / Clear status write (NextReg `$20`, `$C8`-`$CA` only).
   */
  writeInterruptNextReg(reg: number, value: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).writeInterruptNextReg(reg, value);
  }

  /**
   * Gets the ZX Spectrum Next sprite state (the Sprite Inspector's snapshot).
   */
  getNextSpriteState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getNextSpriteState();
  }

  /**
   * Gets the ZX Spectrum Next tilemap state (the Tilemap Inspector's snapshot).
   */
  getNextTilemapState() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getNextTilemapState();
  }

  /**
   * Gets the ZX Spectrum Next Layer 2 state (the Layer 2 Inspector's snapshot).
   */
  getNextLayer2State(options?: { shadow?: boolean }) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getNextLayer2State(options);
  }

  /**
   * Gets the ZX Spectrum Next layer state (the Layers document's snapshot, LAYER_COMPOSITION_PLAN D9).
   */
  /**
   * The audio mixer's measures (`audioMixerMonitor.ts`): null when the machine has no sound
   */
  getAudioMixerFrame() {
    return audioMixerMonitor.requestFrame() ?? null;
  }

  getNextLayerState(options?: { thumbnails?: boolean }) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getNextLayerState(options);
  }

  /**
   * The pixel probe (LAYER_COMPOSITION_PLAN D7) at screen pixel (x, y).
   */
  probeNextPixel(x: number, y: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).probePixel(x, y);
  }

  /**
   * Gets the ZX Spectrum Next DMA Bus Timeline's holds written since `since`.
   */
  getDmaBus(since?: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getDmaBus(since);
  }

  /**
   * Switches the ZX Spectrum Next DMA Bus Timeline's recording on or off.
   */
  setDmaBusRecording(enabled: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).setDmaBusRecording(enabled);
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA bus hold.
   */
  clearDmaBus() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).clearDmaBus();
  }

  /**
   * Gets the ZX Spectrum Next DMA Transfers written since `since`.
   */
  getDmaTransfers(since?: number) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getDmaTransfers(since);
  }

  /**
   * Switches the ZX Spectrum Next DMA Transfers' recording on or off.
   */
  setDmaTransfersRecording(enabled: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).setDmaTransfersRecording(enabled);
  }

  /**
   * Forgets every recorded ZX Spectrum Next DMA transfer.
   */
  clearDmaTransfers() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).clearDmaTransfers();
  }

  /**
   * Arms a DMA step and runs the machine in debug mode until it fires.
   */
  async stepDma(mode: DmaStepMode) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).requestDmaStep(mode);
    if (controller.state !== MachineControllerState.Running) {
      await controller.startDebug();
    }
  }

  /**
   * Arms a Copper step and runs the machine in debug mode until it fires.
   */
  async stepCopper() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    requireZxNextIdeMachine(controller.machine).requestCopperStep(true);
    if (controller.state !== MachineControllerState.Running) {
      await controller.startDebug();
    }
  }

  /**
   * Gets the Next memory mapping state.
   */
  getNextMemoryMapping() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getNextMemoryMapping();
  }

  /**
   * Parses a partition label.
   * @param label The partition label to parse.
   */
  parsePartitionLabel(label: string) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.parsePartitionLabel(label);
  }

  /**
   * Gets all partition labels.
   */
  getPartitionLabels() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.getPartitionLabels();
  }

  /**
   * Gets a human-readable name for each partition. Presentation only; the label is the identity.
   */
  /** Where each ROM partition came from (`IAnyMachine.getRomSources`); none for other machines */
  getRomSources(withBytes?: boolean, addressSpace?: string) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine as {
      getRomSources?: (withBytes?: boolean, addressSpace?: string) => Record<number, RomSource>;
    };
    return machine.getRomSources?.(withBytes, addressSpace) ?? {};
  }

  getPartitionDescriptions() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.getPartitionDescriptions();
  }

  /**
   * Gets the caption each partition sits under in a chooser.
   */
  getPartitionGroups() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.getPartitionGroups();
  }

  /**
   * Gets the current call stack information.
   */
  getCallStack(): CallStackInfo {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    // --- In the past the memory above SP is the present's: reconstruct from history (D6, D10)
    const cursor = controller.historyCursor;
    const historical = cursor?.callStack();
    if (cursor && historical) {
      const machine = controller.machine;
      const decoder = historyContextDecoder(isExecutionHistorySource(machine) ? machine.historyMachineId : undefined);
      return {
        sp: cursor.state()?.record.regs.sp ?? machine.sp,
        frames: [],
        historical: {
          incomplete: historical.incomplete,
          frames: historical.frames.map((f) => ({
            callSite: f.callSite,
            returnAddress: f.returnAddress,
            kind: f.kind,
            sp: f.sp,
            sequence: f.sequence,
            partition: decoder?.partitionFor(f.context, f.callSite)
          }))
        }
      };
    }
    const machine = controller.machine;
    return {
      ...machine.getCallStack(),
      slotPartitions: Array.from({ length: 8 }, (_, slot) => machine.getPartition?.(slot * 0x2000))
    };
  }

  setSourceDebugInfo(info?: SourceLevelDebugInfo) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.setSourceDebugInfo(info);
  }

  setSourceStepping(source: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.sourceStepping = source;
  }

  getSourceStepping() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.sourceStepping;
  }

  sourceStep(kind: SourceStepKind, options?: { targetFrame?: number; targetCallable?: number }) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.sourceStep(kind, options ?? {});
  }

  getSourceStopInfo() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.getSourceStopInfo();
  }

  getSourceCallStack() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.getSourceCallStack();
  }

  /**
   * Sets the key status (pressed/released) for a key.
   * @param key The key code.
   * @param isDown True if the key is pressed.
   */
  setKeyStatus(key: number, isDown: boolean) {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.machine.setKeyStatus(key, isDown);
  }

  /**
   * Gets palette device information.
   */
  getPalettedDeviceInfo() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getPaletteDeviceInfo();
  }

  /**
   * Gets the palette's version.
   */
  getPaletteVersion() {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return requireZxNextIdeMachine(controller.machine).getPaletteVersion();
  }

  /** The CPU the debugger steps (`IAnyMachine.getDebugTarget`) */
  async getDebugTarget(): Promise<number> {
    return this.machineService.getMachineController()?.machine.getDebugTarget?.() ?? 0;
  }

  /** Makes another of the machine's CPUs the one the debugger steps (`IAnyMachine.setDebugTarget`) */
  async setDebugTarget(cpuIndex: number): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.machine.setDebugTarget?.(cpuIndex);
  }

  /**
   * Sets a register value in the emulator.
   * @param register The register name.
   * @param value The value to set.
   * @param cpuIndex Another of the machine's `cpus`; the machine's own when absent
   */
  async setRegisterValue(register: string, value: number, cpuIndex?: number): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    // --- An edit acts on the present: no register edits in the past (LITE_STEP_BACK_PLAN D5)
    controller.clearHistoryCursor?.();
    await controller.interruptRzx?.("registerEdited", register);
    // --- Another CPU's register (the C64's drive 8)
    if (cpuIndex) {
      if (!controller.machine.setCpuRegisterOf?.(cpuIndex, register, value)) {
        throw new Error(`Cannot set register ${register} of CPU ${cpuIndex}`);
      }
      return;
    }
    const machine = controller.machine as any;
    switch (register.toUpperCase()) {
      case "A":
        machine.a = value;
        break;
      case "F":
        machine.f = value;
        break;
      case "B":
        machine.b = value;
        break;
      case "C":
        machine.c = value;
        break;
      case "D":
        machine.d = value;
        break;
      case "E":
        machine.e = value;
        break;
      case "H":
        machine.h = value;
        break;
      case "L":
        machine.l = value;
        break;
      case "AF":
        machine.af = value;
        break;
      case "BC":
        machine.bc = value;
        break;
      case "DE":
        machine.de = value;
        break;
      case "HL":
        machine.hl = value;
        break;
      case "AF'":
        machine.af_ = value;
        break;
      case "BC'":
        machine.bc_ = value;
        break;
      case "DE'":
        machine.de_ = value;
        break;
      case "HL'":
        machine.hl_ = value;
        break;
      case "IX":
        machine.ix = value;
        break;
      case "IY":
        machine.iy = value;
        break;
      case "SP":
        machine.sp = value;
        break;
      case "PC":
        machine.pc = value;
        break;
      case "I":
        machine.i = value;
        break;
      case "R":
        machine.r = value;
        break;
      case "XL":
        machine.xl = value;
        break;
      case "XH":
        machine.xh = value;
        break;
      case "YL":
        machine.yl = value;
        break;
      case "YH":
        machine.yh = value;
        break;
      case "WZ":
        machine.wz = value;
        break;
    }
  }

  /**
   * Sets memory content at a specific address.
   * @param address The memory address.
   * @param value The value to set.
   * @param size The size in bytes.
   * @param bigEndian True for big-endian byte order.
   */
  async setMemoryContent(
    address: number,
    value: number,
    size: number,
    bigEndian: boolean
  ): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.clearHistoryCursor?.();
    await controller.interruptRzx?.("memoryEdited");
    const machine = controller.machine;
    switch (size) {
      case 8:
        machine.doWriteMemory(address, value);
        break;
      case 16:
        if (bigEndian) {
          machine.doWriteMemory((address + 1) & 0xffff, value & 0xff);
          machine.doWriteMemory(address, (value >> 8) & 0xff);
        } else {
          machine.doWriteMemory(address, value & 0xff);
          machine.doWriteMemory((address + 1) & 0xffff, (value >> 8) & 0xff);
        }
        break;
      case 24:
        if (bigEndian) {
          machine.doWriteMemory((address + 2) & 0xffff, value & 0xff);
          machine.doWriteMemory((address + 1) & 0xffff, (value >> 8) & 0xff);
          machine.doWriteMemory(address, (value >> 16) & 0xff);
        } else {
          machine.doWriteMemory(address, value & 0xff);
          machine.doWriteMemory((address + 1) & 0xffff, (value >> 8) & 0xff);
          machine.doWriteMemory((address + 2) & 0xffff, (value >> 16) & 0xff);
        }
        break;
      case 32:
        if (bigEndian) {
          machine.doWriteMemory((address + 3) & 0xffff, value & 0xff);
          machine.doWriteMemory((address + 2) & 0xffff, (value >> 8) & 0xff);
          machine.doWriteMemory((address + 1) & 0xffff, (value >> 16) & 0xff);
          machine.doWriteMemory(address, (value >> 24) & 0xff);
        } else {
          machine.doWriteMemory(address, value & 0xff);
          machine.doWriteMemory((address + 1) & 0xffff, (value >> 8) & 0xff);
          machine.doWriteMemory((address + 2) & 0xffff, (value >> 16) & 0xff);
          machine.doWriteMemory((address + 3) & 0xffff, (value >> 24) & 0xff);
        }
        break;
    }
  }

  /**
   * Writes bytes to memory: the CPU's current view, or one partition whatever is paged in
   * (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` T8).
   * @param address The address, or the offset within the partition.
   * @param bytes The bytes to write.
   * @param partition The partition, or undefined for the CPU's view.
   */
  async setMemoryBytes(address: number, bytes: Uint8Array, partition?: number): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    if (!(bytes instanceof Uint8Array)) throw new Error("The bytes must be a Uint8Array.");
    // --- An edit acts on the present (LITE_STEP_BACK_PLAN D5)
    controller.clearHistoryCursor?.();
    await controller.interruptRzx?.("memoryEdited");
    const machine = controller.machine;
    if (partition === undefined) {
      for (let i = 0; i < bytes.length; i++) {
        machine.doWriteMemory((address + i) & 0xffff, bytes[i]);
      }
      return;
    }
    const memory = (machine as IZxSpectrumMachine).getMemoryPartition(partition);
    if (!memory || address < 0 || address + bytes.length > memory.length) {
      throw new Error(t("emu.memory.writeDoesNotFit", { partition, size: memory?.length ?? 0 }));
    }
    // --- A partition that is paged in is written through the CPU's view: some cores (the 128K's)
    // --- keep a flat copy of the paged-in memory that the CPU reads, which a write into the
    // --- partition's own array would leave stale. Elsewhere the array is the memory.
    const pages = machine.getCurrentPartitions?.() ?? [];
    const romFlags = machine.getRomFlags?.() ?? [];
    const visible = (offset: number): number | undefined => {
      for (let page = 0; page < pages.length; page++) {
        if (pages[page] !== partition) continue;
        const base = (page * 0x2000) % memory.length;
        if (offset >= base && offset < base + 0x2000) {
          if (romFlags[page]) {
            throw new Error(t("emu.memory.romPagedIn"));
          }
          return page * 0x2000 + (offset - base);
        }
      }
      return undefined;
    };
    // --- Every target first, so a refused write changes nothing
    const targets = Array.from(bytes, (_, i) => visible(address + i));
    for (let i = 0; i < bytes.length; i++) {
      const cpuAddress = targets[i];
      if (cpuAddress === undefined) memory[address + i] = bytes[i];
      else machine.doWriteMemory(cpuAddress, bytes[i]);
    }
  }

  /**
   * The emulated picture as it was last rendered, as RGBA bytes: the visible part of the pixel
   * buffer, exactly what the emulator panel draws (before its scan-line effect).
   */
  getScreenImage(): ScreenImage {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    // --- The same bytes `klive run --screenshot` writes (a copy: a running machine keeps drawing)
    return screenImageOf(controller.machine);
  }

  /**
   * What stopped the machine at its last stop: the breakpoints that fired, or - for a breakpoint
   * on the fast path, which records only its address - the execution breakpoint at the PC.
   */
  getStopInfo(): MachineStopInfo {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    const pc = machine.pc;
    const ds = controller.debugSupport;
    const fired = ds?.lastStopBreakpoints ?? [];
    const breakpoints: BreakpointHit[] = fired.map((bp, i) => ({
      address: ds?.lastStopAccesses?.[i]?.address ?? bp.address ?? pc,
      ...(bp.partition !== undefined ? { partition: bp.partition } : {}),
      kind: bp.owner?.kind === "annotation" ? "annotation" : breakpointKind(bp)
    }));
    if (!breakpoints.length && ds?.lastBreakpoint !== undefined && ds.lastBreakpoint === pc) {
      const partition = machine.getPartition?.(pc);
      breakpoints.push({ address: pc, ...(partition !== undefined ? { partition } : {}), kind: "exec" });
    }
    return { pc, breakpoints };
  }

  /**
   * Gets the ROM flags array.
   */
  async getRomFlags(): Promise<boolean[]> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.getRomFlags();
  }

  /**
   * Gets a chunk of the CPU state.
   */
  async getCpuStateChunk(): Promise<CpuStateChunk> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    const machine = controller.machine;
    // --- The cursor's PC and position, so the state listener refreshes on a cursor move (D3)
    const cursor = controller.historyCursor;
    const position = cursor?.position ?? 0;
    return {
      state: controller.state,
      pcValue: position ? (cursor!.state()?.record.regs.pc ?? machine.pc) : machine.pc,
      tacts: machine.tacts,
      ...(position ? { historyPosition: position } : {}),
      ...(isZxNextIdeMachine(machine) ? { paletteVersion: machine.getPaletteVersion() } : {})
    };
  }

  /**
   * Renames breakpoints for a resource.
   * @param oldResource The old resource name.
   * @param newResource The new resource name.
   */
  async renameBreakpoints(oldResource: string, newResource: string): Promise<void> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    controller.debugSupport.renameBreakpoints(oldResource, newResource);
  }

  /**
   * Gets a disassembly section of the machine with the specified options.
   * @param _options The options for the disassembly section.
   * @returns The disassembly section.
   */
  async getDisassemblySections(_options: Record<string, any>): Promise<IMemorySection[]> {
    const controller = this.machineService.getMachineController();
    if (!controller) {
      noController();
    }
    return controller.machine.getDisassemblySections(_options);
  }

  /**
   * Routes a recording command issued from the main-process menu to the
   * RecordingManager that lives in this renderer process.
   */
  async issueRecordingCommand(
    command:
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
    if (!_emuRecordingManager) return;
    const machineState = getCachedStore()?.getState()?.emulatorState?.machineState;
    const isRunning = machineState === MachineControllerState.Running;
    switch (command) {
      case "set-fps-native":
        _emuRecordingManager.setFpsPreference("native");
        break;
      case "set-fps-half":
        _emuRecordingManager.setFpsPreference("half");
        break;
      case "set-quality-lossless":
        _emuRecordingManager.setQualityPreference("lossless");
        break;
      case "set-quality-high":
        _emuRecordingManager.setQualityPreference("high");
        break;
      case "set-quality-good":
        _emuRecordingManager.setQualityPreference("good");
        break;
      case "set-format-mp4":
        _emuRecordingManager.setFormatPreference("mp4");
        break;
      case "set-format-webm":
        _emuRecordingManager.setFormatPreference("webm");
        break;
      case "set-format-mkv":
        _emuRecordingManager.setFormatPreference("mkv");
        break;
      case "start-recording":
        _emuRecordingManager.arm(undefined, isRunning);
        break;
      case "disarm":
        await _emuRecordingManager.disarm();
        break;
      case "pause-recording":
        _emuRecordingManager.pauseRecording();
        break;
      case "resume-recording":
        _emuRecordingManager.resumeRecording();
        break;
    }
  }
}

/**
 * Process the messages coming from the emulator to the main process
 * @param message Emulator message
 * @returns Message response
 */
export async function processMainToEmuMessages(
  message: RequestMessage,
  store: Store<AppState>,
  emuToMain: MessengerBase,
  appServices: AppServices
): Promise<ResponseMessage> {
  switch (message.type) {
    case "ForwardAction":
      // --- The emu sent a state change action. Replay it in the main store without formarding it.
      // --- This deliberately needs nothing but the store, so state broadcast from the main
      // --- process still lands while this window is still starting up and its app services do
      // --- not exist yet.
      store.dispatch(message.action, message.sourceId);
      break;

    case "ApiMethodRequest":
      const emuMessageProcessor = new EmuMessageProcessor(emuToMain, appServices.machineService);

      // --- We accept only methods defined in the MainMessageProcessor
      const processingMethod = emuMessageProcessor[message.method];
      if (typeof processingMethod === "function") {
        try {
          // --- Call the method with the given arguments. We do not call the
          // --- function through the mainMessageProcessor instance, so we need
          // --- to pass it as the "this" parameter.
          return {
            type: "ApiMethodResponse",
            result: await (processingMethod as Function).call(emuMessageProcessor, ...message.args)
          };
        } catch (err) {
          // --- Report the error. "No machine" while one is being rebuilt is expected - the IDE's
          // --- pollers ask again - so it is answered, not logged as a fault.
          if (!isMachineNotAvailableError(err)) {
            console.error(`Error processing message: ${err}`, err);
          }
          return errorResponse(err.toString());
        }
      }
      return errorResponse(`Unknown method ${message.method}`);
  }
  return defaultResponse();
}

let emuScriptRunner: EmuScriptRunner | undefined;

/**
 * Get the EmuScriptRunner instance
 */
function getEmuScriptRunner(): EmuScriptRunner {
  if (!emuScriptRunner) {
    emuScriptRunner = new EmuScriptRunner(getCachedStore(), getCachedMessenger());
  }
  return emuScriptRunner;
}

/** Why a WAV file cannot be played on the Pi I2S input */
function wavFailureText(reason: WavDecodeFailure): string {
  switch (reason) {
    case "notWav":
      return t("emu.piI2s.wav.notWav");
    case "noFormat":
      return t("emu.piI2s.wav.noFormat");
    case "noData":
      return t("emu.piI2s.wav.noData");
    case "unsupportedFormat":
      return t("emu.piI2s.wav.unsupportedFormat");
    case "badRate":
      return t("emu.piI2s.wav.badRate");
  }
}

/**
 * The running machine as a ZX Spectrum Next, for a request only the Next panels make.
 * @param machine The running machine
 */
function requireZxNextIdeMachine(machine: unknown): IZxNextIdeMachine {
  if (!isZxNextIdeMachine(machine)) {
    throw new Error("This request needs a ZX Spectrum Next machine.");
  }
  return machine;
}

/**
 * The ULA panel's RAS and POS (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` T6): the beam's raster line and
 * its tact within the line, as the machine reports them; 0 and 0 for a machine without a beam.
 */
export function ulaRasterPosition(machine: Pick<IAnyMachine, "getBeamPosition">): { ras: number; pos: number } {
  const beam = machine.getBeamPosition?.();
  return beam ? { ras: beam.line, pos: beam.lineTact } : { ras: 0, pos: 0 };
}
