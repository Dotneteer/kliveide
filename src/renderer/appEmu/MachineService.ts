import { bankSpaceFor } from "@common/annotations/bankSpace";
import { FileProvider } from "@renderer/core/FileProvider";
import { MachineController } from "@emu/machines/MachineController";
import { DebugSupport } from "@emu/machines/DebugSupport";
import {
  FILE_PROVIDER,
  AUDIO_SAMPLE_RATE,
  TC2068_ROM_FILE,
  TIMEX_ROM_FILE,
  SCORPION_ROM_FILE,
  TRDOS_ROM_FILE,
  TS2068_ROM_FILE,
  ESXDOS_ROM_FILE,
  IF1_ROM_FILE,
  NEXT_RTC_CLOCK,
  NEXT_RTC_KEEP,
  NEXT_RTC_STORE
} from "@emu/machines/machine-props";
import { createMainApi } from "@messaging/MainApi";
import type { NextRtcStore } from "@emu/machines/zxNext/nextRtcHost";
import { normalizeNextRtcClock } from "@common/settings/next-rtc-clock";
import { getGlobalSetting } from "@renderer/core/RendererProvider";
import {
  SETTING_EMU_TC2048_ROM,
  SETTING_EMU_TC2068_ROM,
  SETTING_EMU_TRDOS_ROM,
  SETTING_EMU_ESXDOS_ROM,
  SETTING_EMU_IF1_ROM,
  SETTING_EMU_TS2068_ROM,
  SETTING_EMU_SCORPION_ROM,
  SETTING_EMU_NEXT_RTC_CLOCK,
  SETTING_EMU_NEXT_RTC_KEEP
} from "@common/settings/setting-const";
import { LiteEvent } from "@emu/utils/lite-event";
import { MessageSource } from "@messaging/messages-core";
import { MessengerBase } from "@messaging/MessengerBase";
import { setMachineConfigAction, setMachineTypeAction, setModelTypeAction } from "@state/actions";
import { AppState } from "@state/AppState";
import { Store, Unsubscribe } from "@state/redux-light";
import {
  IMachineService,
  MachineTypeEventHandler,
  MachineInstanceEventHandler
} from "../abstractions/IMachineService";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import type { ConditionSymbols } from "@common/utils/breakpoint-condition/condition-types";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { machineRendererRegistry } from "@common/machines/machine-renderer-registry";
import { machineRegistry, resolveModelId } from "@common/machines/machine-registry";
import { MachineConfigSet, MachineInfo, MachineModel } from "@common/machines/info-types";
import { IAnyMachine } from "@renderer/abstractions/IAnyMachine";
import { defaultIoMaskOf } from "@common/ioLog/ioLog";

class MachineService implements IMachineService {
  private _oldDisposing = new LiteEvent<string>();
  private _oldDisposed = new LiteEvent<string>();
  private _newInitializing = new LiteEvent<IAnyMachine>();
  private _newInitialized = new LiteEvent<IAnyMachine>();
  private _controller?: MachineController;
  private _initGeneration = 0;

  /**
   * Initializes the machine service to use the specified store
   * @param store Store to use for managing the state
   */
  constructor(
    private readonly store: Store<AppState>,
    private readonly messenger: MessengerBase,
    private readonly messageSource: MessageSource
  ) {}

  /**
   * Sets the machine to to the specified one
   * @param machineId ID of the machine type to set
   * @param modelId ID of the machine model
   * @param config Optional machine configuration
   */
  async setMachineType(
    machineId: string,
    modelId?: string,
    config?: MachineConfigSet
  ): Promise<boolean> {
    // --- Two independent startup paths can each call this method with no ordering guarantee
    // --- between them (the app's default-machine initialization in main/index.ts, and opening a
    // --- project - including "open last project at startup" - in main/projects.ts). If a second
    // --- call arrives while an earlier call's async `machine.setup()` is still in flight, only the
    // --- call that is still current when ITS setup finishes is allowed to publish its controller;
    // --- otherwise `this._controller` could end up pointing at a machine whose WASM runtime never
    // --- finished loading, which crashes any code that reads machine state (e.g. EmulatorPanel).
    const generation = ++this._initGeneration;

    // --- A model id that is gone (a saved project, the last session) names its replacement
    modelId = resolveModelId(machineId, modelId);

    // --- Check if machine type is available
    const machineInfo = machineRegistry.find(
      (m) =>
        m.machineId === machineId &&
        (!modelId || !m.models || m.models.find((m) => m.modelId === modelId))
    );
    if (!machineInfo) {
      throw new Error(`Cannot find machine type '${machineId}' in the registry.`);
    }

    // --- Get the model instance
    const modelInfo = machineInfo.models?.find((m) => m.modelId === modelId);

    // --- Ok, dismount the old machine type
    let oldBps: BreakpointInfo[] | undefined;
    // --- The program's symbols outlive the machine, like its breakpoints: they come from the last
    // --- build, which a machine switch does not undo.
    let oldSymbols: ConditionSymbols | undefined;
    if (this._controller) {
      oldSymbols = this._controller.debugSupport?.conditionSymbolTable;
      if (this._controller.debugSupport) {
        // --- We keep the old source code breakpoints, as we want to use them in the new machine.
        // --- Session-owned ones are dropped: they belong to a debug session on the machine being
        // --- torn down (a run-to-cursor target, a NEX entry-point stop) and mean nothing on the
        // --- next one. Annotation-owned logpoints (DeZog `LOGPOINT` comments) go too: they belong
        // --- to a build for the machine being torn down, and the next build installs its own
        // --- (`dev/plans/LOGPOINTS_PLAN.md` L10).
        oldBps = this._controller.debugSupport.breakpoints.filter(
          (bp) => bp.owner?.kind !== "session" && bp.owner?.kind !== "annotation"
        );
      }
      this._oldDisposing.fire(this._controller.machine.machineId);
      await this._controller.stop();
      this._controller.dispose();
      this._oldDisposed.fire(machineId);
      this._controller = undefined;
    }

    // --- Initialize the new machine. Deliberately NOT assigned to `this._controller` yet - it
    // --- must not become observable (via getMachineController()) until setup below has actually
    // --- completed for the still-current generation.
    const rendererInfo = machineRendererRegistry.find((r) => r.machineId === machineId);
    const machine = rendererInfo.factory(this.store, modelInfo, config, this.messenger);
    const newController = new MachineController(this.store, this.messenger, machine);

    // --- Restore the breakpoints from the old machine
    // --- ...in the new machine's bank space: a `5:+$0100` breakpoint is an 8K page on the Next, the
    // --- bank itself on a 128K, and a fixed address on a 48K.
    newController.debugSupport = new DebugSupport(
      this.store,
      oldBps,
      bankSpaceFor(machineId, { ...modelInfo?.config, ...config }),
      // --- A port breakpoint catches every mirror the machine's decoder answers (the Southern Cross: C7h)
      defaultIoMaskOf(machine.getIoPortMap?.())
    );
    // --- Conditional breakpoints (`dev/plans/CONDITIONAL_BREAKPOINTS_PLAN.md` §4.6): what a condition
    // --- reads, and the machine facts it compiles against - built with the same helper the IDE
    // --- validates with, so both sides agree on what a condition means.
    connectConditionSupport(newController.debugSupport, machine);
    if (oldSymbols) newController.debugSupport.setConditionSymbols(oldSymbols);
    this._newInitializing.fire(machine);

    // --- Seup the machine
    machine.setMachineProperty(FILE_PROVIDER, new FileProvider(this.messenger));
    machine.setMachineProperty(
      AUDIO_SAMPLE_RATE,
      this.store.getState()?.emulatorState?.audioSampleRate
    );
    machine.setMachineProperty(TRDOS_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_TRDOS_ROM) || undefined);
    machine.setMachineProperty(ESXDOS_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_ESXDOS_ROM) || undefined);
    machine.setMachineProperty(IF1_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_IF1_ROM) || undefined);
    machine.setMachineProperty(TIMEX_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_TC2048_ROM) || undefined);
    machine.setMachineProperty(TC2068_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_TC2068_ROM) || undefined);
    machine.setMachineProperty(TS2068_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_TS2068_ROM) || undefined);
    machine.setMachineProperty(SCORPION_ROM_FILE, getGlobalSetting(this.store, SETTING_EMU_SCORPION_ROM) || undefined);
    // --- The ZX Spectrum Next's real-time clock seeds at setup: its options and its store come first
    // --- (the emulator panel keeps them current afterwards; other machines ignore them)
    machine.setMachineProperty(NEXT_RTC_STORE, this.nextRtcStore());
    machine.setMachineProperty(NEXT_RTC_CLOCK, normalizeNextRtcClock(getGlobalSetting(this.store, SETTING_EMU_NEXT_RTC_CLOCK)));
    machine.setMachineProperty(NEXT_RTC_KEEP, getGlobalSetting(this.store, SETTING_EMU_NEXT_RTC_KEEP) !== false);
    await machine.setup();
    await machine.hardReset();

    if (generation !== this._initGeneration) {
      // --- A newer setMachineType call superseded this one while setup/reset were in flight.
      // --- Discard this now-stale machine instead of publishing it, and report the outcome so
      // --- the caller does not go on to configure a machine that is not the live one.
      newController.dispose();
      return false;
    }

    this._controller = newController;
    // --- Coverage is switched on for the session, not per machine (CODE_COVERAGE_AND_HEAT_MAP_PLAN D6)
    newController.applyProfilingState();
    this._newInitialized.fire(machine);

    // --- Ready, sign the machine type state change
    this.store.dispatch(setMachineTypeAction(machineId), this.messageSource);
    this.store.dispatch(setModelTypeAction(modelId), this.messageSource);
    this.store.dispatch(setMachineConfigAction(config || modelInfo?.config), this.messageSource);
    return true;
  }

  /** Where a kept ZX Spectrum Next clock lives: the main process's `zxnext-rtc.json` */
  private nextRtcStore(): NextRtcStore {
    const api = () => createMainApi(this.messenger);
    return {
      load: (profileId) => api().getNextRtcState(profileId),
      save: (profileId, entry) => api().saveNextRtcState(profileId, entry)
    };
  }

  /**
   * Gets the current machine type
   */
  getMachineType(): string | undefined {
    return this.store.getState()?.emulatorState?.machineId;
  }

  /**
   * Gets descriptive information about the current machine
   */
  getMachineInfo(): { machine: MachineInfo; model: MachineModel } | undefined {
    const currentType = this.store.getState()?.emulatorState?.machineId;
    const currentModel = this.store.getState()?.emulatorState?.modelId;
    const machine = machineRegistry.find(
      (m) =>
        m.machineId === currentType &&
        (!m.models || !currentModel || m.models?.find((m) => m.modelId === currentModel))
    );
    if (!machine) {
      return undefined;
    }
    const model = machine.models?.find((m) => m.modelId === currentModel);
    return { machine, model };
  }

  /**
   * Gets the current machine controller instance
   */
  getMachineController(): MachineController | undefined {
    return this._controller;
  }

  /**
   * Subscribes to an event when the old machine type is about to being disposed
   * @param handler Function handling machine type change
   * @returns An unsubscribe function
   */
  oldMachineTypeDisposing(handler: MachineTypeEventHandler): Unsubscribe {
    this._oldDisposing.on(handler);
    return () => this._oldDisposing.off(handler);
  }

  /**
   * Subscribes to an event when the old machine type has been disposed
   * @param handler Function handling machine type change
   * @returns An unsubscribe function
   */
  oldMachineTypeDisposed(handler: MachineTypeEventHandler): Unsubscribe {
    this._oldDisposed.on(handler);
    return () => this._oldDisposed.off(handler);
  }

  /**
   * Subscribes to an event when the new machine type is about to being initialized
   * @param handler Function handling machine type change
   * @returns An unsubscribe function
   */
  newMachineTypeInitializing(handler: MachineInstanceEventHandler): Unsubscribe {
    this._newInitializing.on(handler);
    return () => this._newInitializing.off(handler);
  }

  /**
   * Subscribes to an event when the new machine type have been initialized
   * @param handler Function handling machine type change
   * @returns An unsubscribe function
   */
  newMachineTypeInitialized(handler: MachineInstanceEventHandler): Unsubscribe {
    this._newInitialized.on(handler);
    return () => this._newInitialized.off(handler);
  }
}

/**
 * Creates a machine service instance
 * @param store State store instance
 * @param messenger Messenger instance
 * @returns Machine service instance
 */
export function createMachineService(
  store: Store<AppState>,
  messenger: MessengerBase,
  messageSource: MessageSource
) {
  return new MachineService(store, messenger, messageSource);
}
