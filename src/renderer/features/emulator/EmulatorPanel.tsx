import styles from "./EmulatorPanel.module.scss";
import { useMachineController } from "@renderer/core/useMachineController";
import { getGlobalSetting, useGlobalSetting, useSelector, useStore } from "@renderer/core/RendererProvider";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { EmulatorOverlay } from "./EmulatorOverlay";
import {
  FAST_LOAD,
  HT_VIDEO_CUT,
  SC_LATCH_VIEW,
  SC_SLOW_CLOCK,
  TEC1_LATCH_VIEW,
  TEC1G_LATCH_VIEW,
  HT_VIDEO_DASH,
  NEXT_AUDIO_OUTPUT,
  NEXT_RTC_CLOCK,
  NEXT_RTC_KEEP,
  ULA_LATE_TIMING,
  ULA_SNOW
} from "@emu/machines/machine-props";
import { normalizeNextRtcClock } from "@common/settings/next-rtc-clock";
import { FrameCompletedArgs, IMachineController } from "../../abstractions/IMachineController";
import { reportMessagingError } from "@renderer/reportError";
import { toHexa4 } from "@renderer/appIde/services/ide-commands";
import { SectorChanges } from "@emu/abstractions/SectorChanges";
import { machineEmuToolRegistry } from "@renderer/appEmu/tool-registry";
import { setClockMultiplierAction } from "@common/state/actions";
import { useMainApi } from "@renderer/core/MainApi";
import {
  SETTING_EMU_FAST_LOAD,
  SETTING_EMU_HT_CPU_DASH,
  SETTING_EMU_HT_VIDEO_CUT,
  SETTING_EMU_SC_LATCH_VIEW,
  SETTING_EMU_SC_SLOW_CLOCK,
  SETTING_EMU_TEC1_LATCH_VIEW,
  SETTING_EMU_ULA_LATE_TIMING,
  SETTING_EMU_ULA_SNOW,
  SETTING_EMU_AUDIO_MIXER,
  SETTING_EMU_NEXT_AUDIO_OUTPUT,
  SETTING_EMU_NEXT_RTC_CLOCK,
  SETTING_EMU_NEXT_RTC_KEEP,
  SETTING_EMU_MOUSE_SHOW_POINTER,
  SETTING_EMU_SHOW_BEAM_POSITION,
  SETTING_EMU_SHOW_INSTANT_SCREEN
} from "@common/settings/setting-const";
import { useRecordingManager } from "@renderer/appEmu/recording/RecordingContext";
import { useEmulatorScreen } from "./useEmulatorScreen";
import type { EmuContentSizeHints } from "@common/utils/emu-window-size";
import { useEmulatorAudio } from "./useEmulatorAudio";
import { useEmulatorKeyboard } from "./useEmulatorKeyboard";
import { useEmulatorLightPen } from "./useEmulatorLightPen";
import { useEmulatorMouse } from "./useEmulatorMouse";
import { useEmulatorJoystick } from "./useEmulatorJoystick";
import { CapturedPointer } from "./CapturedPointer";
import { useNextLayerRegs, useNextLayerView } from "./useNextLayerView";
import { NextLayersScreenOverlay } from "./NextLayersScreenOverlay";
import { BeamPositionOverlay } from "./BeamPositionOverlay";
import { useBeamOverlay } from "./useBeamOverlay";
import { beamOverlayPill } from "./beamOverlayModel";
import { normalizeMousePointerDisplay } from "@common/settings/mouse-capture";
import { renderMachineAudioFrame } from "./audioFrameRendering";
import { applyCartChanges, type CartBankChanges, type CrtImage } from "@emu/machines/commodore/CrtFile";
import { MEDIA_C64_CARTRIDGE, MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_MICRODRIVES } from "@common/structs/project-const";
import { MDR_SLOT_SIZE } from "@emu/machines/microdrive/mdrImage";
import { applySectorChangesToDiskContents, DSK_WHOLE_IMAGE_KEY } from "@emu/machines/disk/disk-changes";
import { mediaStore } from "@emu/machines/media/media-info";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import type { MessageArgs } from "@common/i18n/i18n";
import { audioMixerMonitor } from "./audioMixerMonitor";
import { FrontPanelView, type FrontPanelApi } from "./frontPanel/FrontPanelView";
import { getFrontPanel } from "@common/frontPanel/frontPanelRegistry";
import { machineRegistry } from "@common/machines/machine-registry";

type Props = {
  keyStatusSet?: (code: number, down: boolean) => void;
};

/** The execution-state overlay's text: a message key and its arguments, formatted at display */
type OverlayText = { key: MessageKey; args?: MessageArgs } | "" | null;

/*
 * One object per distinct text: the overlay used to be a string, which React compared by value, and
 * a repeated state report must still be a no-op update rather than a fresh object and a re-render.
 */
const overlayTexts = new Map<string, OverlayText>();
function overlayText(key: MessageKey, args?: MessageArgs): OverlayText {
  const id = `${key}|${JSON.stringify(args ?? {})}`;
  let text = overlayTexts.get(id);
  if (!text) {
    text = { key, args };
    overlayTexts.set(id, text);
  }
  return text;
}

export const EmulatorPanel = ({ keyStatusSet }: Props) => {
  const t = useT();
  const store = useStore();
  const mainApi = useMainApi();

  const hostElement = useRef<HTMLDivElement>(null);

  /*
   * The box the screen is allowed to fill.
   *
   * This is deliberately *not* the panel root. The panel is a column that also carries the
   * machine-specific tool strip (the Z88 slot cards), so the room left for the canvas is the panel
   * minus that strip. Measuring the root would hand the canvas height the strip is already using
   * and push the strip back out of view.
   */
  const screenArea = useRef<HTMLDivElement>(null);

  /*
   * The tool strip's own box, so the screen can be sized around it.
   *
   * The strip sits in the same centred stack as the screen, which keeps the two adjacent and their
   * left edges flush. That also means its height is inside the area being measured, so the screen
   * hook has to hold that much back — see the `reservedElement` argument below.
   */
  const toolArea = useRef<HTMLDivElement>(null);

  const machineState = useSelector((s) => s.emulatorState?.machineState);
  const audioSampleRate = useSelector((s) => s.emulatorState?.audioSampleRate);
  const emuViewVersion = useSelector((s) => s.emulatorState?.emuViewVersion);
  const isDebugging = useSelector((s) => s.emulatorState?.isDebugging ?? false);
  // --- Where reverse debugging stands: how far behind the present, and the history cursor
  const reverseBehind = useSelector((s) => s.emulatorState?.reverseDebug?.behindSeconds);
  const historyPosition = useSelector((s) => s.emulatorState?.historyPosition);

  const fastLoad = useGlobalSetting(SETTING_EMU_FAST_LOAD);
  const htVideoCut = useGlobalSetting(SETTING_EMU_HT_VIDEO_CUT);
  const scSlowClock = useGlobalSetting(SETTING_EMU_SC_SLOW_CLOCK);
  const scLatchView = useGlobalSetting(SETTING_EMU_SC_LATCH_VIEW);
  const tec1LatchView = useGlobalSetting(SETTING_EMU_TEC1_LATCH_VIEW);
  const htCpuDash = useGlobalSetting(SETTING_EMU_HT_CPU_DASH);
  const ulaLateTiming = useGlobalSetting(SETTING_EMU_ULA_LATE_TIMING);
  const ulaSnow = useGlobalSetting(SETTING_EMU_ULA_SNOW);
  const nextAudioOutput = useGlobalSetting(SETTING_EMU_NEXT_AUDIO_OUTPUT);
  const audioMixerSettings = useGlobalSetting(SETTING_EMU_AUDIO_MIXER);
  const nextRtcClock = useGlobalSetting(SETTING_EMU_NEXT_RTC_CLOCK);
  const nextRtcKeep = useGlobalSetting(SETTING_EMU_NEXT_RTC_KEEP);
  const showInstantScreen = useGlobalSetting(SETTING_EMU_SHOW_INSTANT_SCREEN);
  const showBeamPosition = !!useGlobalSetting(SETTING_EMU_SHOW_BEAM_POSITION);
  // --- Counts the stops, so the beam overlay redraws at each one, stepping included (T9)
  const [stopCount, setStopCount] = useState(0);

  const [overlay, setOverlay] = useState<OverlayText>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  const componentStateRef = useRef({
    machineStateHandlerQueue: [] as {
      oldState: MachineControllerState;
      newState: MachineControllerState;
    }[],
    machineStateProcessing: false,
    /*
     * The machine's own picture from just before Instant Screen replaced it while paused, put back
     * when Instant Screen is switched off again. Taken only then: restoring a saved picture at every
     * pause wrote the previous frame over the part of the buffer the raster had already drawn, inside
     * the machine (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` T1).
     */
    instantSnapshot: null as Uint32Array | null,
    /** Instant Screen's value when the effect that applies it last ran */
    lastShowInstant: undefined as boolean | undefined
  });

  const controllerRef = useRef<IMachineController>(null);

  // --- A machine with no screen shows its front panel in place of the canvas (`dev/ai/front-panel-machines.md`)
  const machineId = useSelector((s) => s.emulatorState?.machineId);
  const modelId = useSelector((s) => s.emulatorState?.modelId);
  const frontPanel = getFrontPanel(machineRegistry.find((m) => m.machineId === machineId)?.frontPanel, modelId);
  const frontPanelApi = useRef<FrontPanelApi>(null);
  const refreshFrontPanel = useCallback(() => {
    const machine = controllerRef.current?.machine;
    const lights = machine?.getIndicatorBuffer?.();
    if (lights) frontPanelApi.current?.update(lights, machine?.getCharacterLcdState?.());
  }, []);
  const frontPanelLoaded = useCallback(
    (api: FrontPanelApi) => {
      frontPanelApi.current = api;
      refreshFrontPanel();
    },
    [refreshFrontPanel]
  );
  const [machineTools, setMachineTools] = useState<ReactNode>();
  // --- The setting that switches the strip on and off; none means always shown (the Z88 slots)
  const [machineToolsSetting, setMachineToolsSetting] = useState<string | undefined>();
  const machineToolsSettingValue = useGlobalSetting(machineToolsSetting ?? "");
  // --- The full screen mode shows the picture only: no strip, whatever its setting
  // ---
  const fullScreenMode = useSelector((s) => s.emuFullScreenMode ?? false);
  const showMachineTools =
    !!machineTools && !fullScreenMode && (!machineToolsSetting || !!machineToolsSettingValue);
  const recordingManagerRef = useRecordingManager();

  // --- The window's minimum size, Fit Window to Screen and per-machine sizes (issue #1377)
  const onContentSizeHintsChanged = useCallback(
    (hints: EmuContentSizeHints) => {
      mainApi.setEmuContentSizeHints(hints).catch((err) => {
        reportMessagingError(`Sending the emulator window's size hints failed: ${err}.`);
      });
    },
    [mainApi]
  );

  // --- Extracted screen hook
  const {
    screenElement,
    displayElement,
    hasSurround,
    canvasWidth,
    canvasHeight,
    canvasPixelScale,
    imageBuffer8,
    xRatio,
    yRatio,
    displayScreenData,
    calculateDimensions,
    updateScreenDimensions
  } = useEmulatorScreen(screenArea, controllerRef, toolArea, onContentSizeHintsChanged);

  // --- Extracted audio hook
  const { beeperRenderer, initAudio } = useEmulatorAudio();

  // --- Extracted mouse hook. It must be mounted *before* the keyboard hook: both listen for
  // --- `keydown` on `window`, and the mouse hook's Ctrl+M handler relies on running first so it
  // --- can stop the chord from also reaching the machine's M key.
  const capturedPointer = useRef<HTMLDivElement>(null);
  const { captured, captureRefused } = useEmulatorMouse(screenElement, {
    indicatorRef: capturedPointer,
    controllerRef
  });
  useEmulatorLightPen(screenElement, controllerRef);
  const showCapturedPointer =
    normalizeMousePointerDisplay(useGlobalSetting(SETTING_EMU_MOUSE_SHOW_POINTER)) !== "never";

  // --- Extracted joystick hook. Like the mouse hook it must come *before* the keyboard hook: it
  // --- claims the host keys bound to a connector, and stops those events reaching anything else.
  const { claimsKey } = useEmulatorJoystick(controllerRef);

  // --- Extracted keyboard hook
  // --- A PC key also shows its key pressed on a front panel
  const signKeyStatus = useCallback(
    (code: number, down: boolean) => {
      const shown = controllerRef.current?.machine?.shownKeyOf?.(code) ?? code;
      keyStatusSet?.(shown, down);
      frontPanelApi.current?.signKeyStatus(shown, down);
    },
    [keyStatusSet]
  );
  const { setKeyData } = useEmulatorKeyboard(controllerRef, signKeyStatus, claimsKey);

  // --- Sends disk changes to the main process
  const saveDiskChanges = useCallback(async (diskIndex: number, changes: SectorChanges): Promise<void> => {
    const mediaId = diskIndex ? MEDIA_DISK_B : MEDIA_DISK_A;
    try {
      // --- Patched in place; a whole new image of another size (a reformatted disk) replaces the
      // --- media store's copy, and the machine already holds it
      const mediaContents = mediaStore.getMedia(mediaId)?.mediaContents;
      if (mediaContents instanceof Uint8Array) {
        const updated = applySectorChangesToDiskContents(mediaContents, changes);
        if (updated !== mediaContents) {
          mediaStore.addMedia({ id: mediaId, mediaContents: updated });
        }
      }
      const machineContents = controllerRef.current?.machine?.getMachineProperty(mediaId);
      if (machineContents instanceof Uint8Array && machineContents !== mediaContents && !changes.has(DSK_WHOLE_IMAGE_KEY)) {
        applySectorChangesToDiskContents(machineContents, changes);
      }
    } catch (err) {
      reportMessagingError(`Updating attached disk media failed: ${err.toString()}.`);
    }

    try {
      await mainApi.saveDiskChanges(diskIndex, changes);
    } catch (err) {
      reportMessagingError(`Saving disk changes failed: ${err.toString()}.`);
    }
  }, [mainApi]);

  // --- Sends a Microdrive cartridge's written slots to the main process (`dev/plans/MICRODRIVE_PLAN.md`)
  const saveMicrodriveChanges = useCallback(async (drive: number, changes: SectorChanges): Promise<void> => {
    // --- The media store's copy is the machine's too: patched in place, it stays the same cartridge
    const contents = mediaStore.getMedia(MEDIA_MICRODRIVES[drive])?.mediaContents;
    if (contents instanceof Uint8Array) {
      for (const [slot, data] of changes) {
        if ((slot + 1) * MDR_SLOT_SIZE <= contents.length) contents.set(data, slot * MDR_SLOT_SIZE);
      }
    }
    try {
      await mainApi.saveMicrodriveChanges(drive, changes);
    } catch (err) {
      reportMessagingError(`Saving Microdrive changes failed: ${err.toString()}.`);
    }
  }, [mainApi]);

  // --- Sends the banks a program wrote to an EasyFlash cartridge to the main process
  const saveC64CartChanges = useCallback(async (changes: CartBankChanges): Promise<void> => {
    // --- The media store's image is the one the next power-on inserts
    const image = mediaStore.getMedia(MEDIA_C64_CARTRIDGE)?.mediaContents as CrtImage | undefined;
    if (Array.isArray(image?.chips)) applyCartChanges(image, changes);
    try {
      await mainApi.saveC64CartridgeChanges(changes);
    } catch (err) {
      reportMessagingError(`Saving cartridge changes failed: ${err.toString()}.`);
    }
  }, [mainApi]);

  // --- Sets the overlay for paused mode
  const setPauseOverlay = useCallback((): void => {
    const showInstant = getGlobalSetting(store, SETTING_EMU_SHOW_INSTANT_SCREEN);
    setOverlay(
      overlayText(showInstant ? "panels.feature.emulator.pausedInstant" : "panels.feature.emulator.paused", {
        pc: `$${toHexa4(controllerRef.current?.machine?.pc)}`
      })
    );
  }, [store]);

  // --- Handles machine controller changes
  const machineControllerChanged = useCallback(async (ctrl: IMachineController): Promise<void> => {
    controllerRef.current = ctrl;
    if (!ctrl) return;

    setOverlay(overlayText("panels.feature.emulator.notStarted"));

    await initAudio(
      ctrl.machine.tactsInFrame,
      ctrl.machine.baseClockFrequency,
      audioSampleRate,
      ctrl.machine.uiFrameFrequency,
      ctrl.machine.frameTactMultiplier
    );

    updateScreenDimensions();

    setKeyData(ctrl.machine.getKeyCodeSet(), ctrl.machine.getDefaultKeyMapping());

    const toolInfo = machineEmuToolRegistry.find(
      (machine) => machine.machineId === ctrl.machine.machineId
    );
    setMachineTools(toolInfo ? toolInfo.toolFactory(ctrl.machine) : null);
    setMachineToolsSetting(toolInfo?.visibilitySetting);
  }, [audioSampleRate, initAudio, setKeyData, updateScreenDimensions]);

  // --- Handles machine state changes
  const machineStateChanged = useCallback(async (stateInfo: {
    oldState: MachineControllerState;
    newState: MachineControllerState;
  }): Promise<void> => {
    componentStateRef.current.machineStateHandlerQueue.push(stateInfo);
    if (componentStateRef.current.machineStateProcessing) return;
    componentStateRef.current.machineStateProcessing = true;
    try {
      while (componentStateRef.current.machineStateHandlerQueue.length > 0) {
        const toProcess = componentStateRef.current.machineStateHandlerQueue.shift();
        const currentController = controllerRef.current;
        if (!currentController) continue;

        switch (toProcess.newState) {
          case MachineControllerState.Running:
            // --- The machine draws again: a picture kept at an earlier pause is no longer its own
            componentStateRef.current.instantSnapshot = null;
            setOverlay(currentController.isDebugging ? overlayText("panels.feature.emulator.debugMode") : "");
            await beeperRenderer?.current?.play();
            await recordingManagerRef?.current?.onMachineRunning(
              currentController.machine.screenWidthInPixels,
              currentController.machine.screenHeightInPixels,
              Math.round(
                (currentController.machine.baseClockFrequency *
                  currentController.machine.frameTactMultiplier) /
                  currentController.machine.tactsInFrame /
                  currentController.machine.uiFrameFrequency
              ),
              xRatio.current,
              yRatio.current,
              audioSampleRate ?? 44100,
              // --- A picture with no border of its own is recorded in its surround (issue #1374)
              currentController.machine.getScreenSurroundColor
                ? () => controllerRef.current?.machine?.getScreenSurroundColor?.()
                : undefined
            );
            break;

          case MachineControllerState.Paused: {
            setPauseOverlay();
            refreshFrontPanel();
            setStopCount((n) => n + 1);
            await beeperRenderer?.current?.suspend();
            recordingManagerRef?.current?.onMachinePaused();
            const showInstantScreenOnPause = getGlobalSetting(
              store,
              SETTING_EMU_SHOW_INSTANT_SCREEN
            );
            if (showInstantScreenOnPause) {
              const shadow = currentController.machine.renderInstantScreen();
              // --- The first render of this pause keeps the machine's picture; the Instant Screen
              // --- effect may have rendered already, and then `shadow` is its render, not the machine's
              if (!componentStateRef.current.instantSnapshot) {
                componentStateRef.current.instantSnapshot = new Uint32Array(shadow);
              }
              displayScreenData();
            }
            break;
          }

          case MachineControllerState.Stopped:
            componentStateRef.current.instantSnapshot = null;
            setOverlay(overlayText("panels.feature.emulator.stopped", { pc: `$${toHexa4(currentController.machine.pc)}` }));
            await beeperRenderer?.current?.suspend();
            await recordingManagerRef?.current?.onMachineStopped();
            componentStateRef.current.machineStateHandlerQueue.length = 0;
            break;

          default:
            setOverlay("");
            break;
        }
      }
    } finally {
      componentStateRef.current.machineStateProcessing = false;
    }
  }, [
    audioSampleRate,
    beeperRenderer,
    displayScreenData,
    recordingManagerRef,
    refreshFrontPanel,
    setPauseOverlay,
    store,
    xRatio,
    yRatio
  ]);

  // --- Handles machine frame completion events
  const machineFrameCompleted = useCallback(async (args: FrameCompletedArgs): Promise<void> => {
    const currentController = controllerRef.current;
    if (!currentController) return;

    if (currentController.machine.frames % currentController.machine.uiFrameFrequency === 0) {
      displayScreenData();
    }
    refreshFrontPanel();

    if (args.fullFrame) {
      const soundLevel = store.getState()?.emulatorState?.soundLevel ?? 0.0;
      const rendering = store.getState()?.emulatorState?.rzx?.mode === "rendering";
      const heard = await renderMachineAudioFrame(
        currentController.machine,
        beeperRenderer.current,
        soundLevel,
        recordingManagerRef?.current,
        rendering
      );
      // --- The audio mixer: the machine's gains, and while a view watches, the frame's measures
      audioMixerMonitor.onFrame(heard, store.getState()?.emulatorState?.audioSampleRate ?? 0);
    }

    if (args.savedFileInfo) {
      (async () => {
        try {
          await mainApi.saveBinaryFile(
            args.savedFileInfo.name,
            args.savedFileInfo.contents,
            "saveFolder"
          );
        } catch (err) {
          reportMessagingError(`Saving file failed: ${err.toString()}.`);
        }
      })();
    }

    if (args.diskAChanges) {
      saveDiskChanges(0, args.diskAChanges);
    }

    if (args.diskBChanges) {
      saveDiskChanges(1, args.diskBChanges);
    }

    args.microdriveChanges?.forEach((changes, drive) => {
      if (changes) saveMicrodriveChanges(drive, changes);
    });

    if (args.c64CartChanges) {
      saveC64CartChanges(args.c64CartChanges);
    }

    // --- This handler runs on every completed frame (about 50 times a second), while the clock
    // --- multiplier changes only when the user changes it. Re-dispatching the value the store
    // --- already holds would notify every subscriber in this window 50 times a second for nothing.
    const currentMultiplier = store.getState()?.emulatorState?.clockMultiplier;
    if (args.clockMultiplier && args.clockMultiplier !== currentMultiplier) {
      store.dispatch(setClockMultiplierAction(args.clockMultiplier));
    }
  }, [beeperRenderer, displayScreenData, mainApi, recordingManagerRef, refreshFrontPanel, saveC64CartChanges, saveDiskChanges, saveMicrodriveChanges, store]);

  // --- Prepare the machine controller with event handlers
  const controller = useMachineController(
    machineControllerChanged,
    machineStateChanged,
    machineFrameCompleted
  );

  // --- The audio mixer: the machine it watches, and its settings
  useEffect(() => {
    audioMixerMonitor.attach(controller?.machine);
  }, [controller]);
  useEffect(() => {
    audioMixerMonitor.setSettings(audioMixerSettings);
  }, [audioMixerSettings]);

  // --- The ZX Spectrum Next layer debug view (`dev/plans/LAYER_COMPOSITION_PLAN.md`): mask, capture, pill
  const layerView = useNextLayerView(controller, displayScreenData);
  const layerState = useNextLayerRegs(
    layerView.machine,
    !!layerView.view.showClips,
    machineState === MachineControllerState.Running
  );

  // --- Keep controllerRef in sync with the latest controller value
  useEffect(() => {
    controllerRef.current = controller;
  }, [controller]);

  // --- Wire the pre-delay recording hook whenever the controller changes
  useEffect(() => {
    if (!controller) return undefined;
    controller.beforeFrameDelay = async () => {
      if (imageBuffer8.current) {
        // --- Only an unthrottled run waits for main's answer; a live one must not, or the IPC
        // --- round trips run the live sound dry (see MAX_FRAMES_IN_FLIGHT)
        await recordingManagerRef?.current?.submitFrame(imageBuffer8.current, !!controller.unthrottled);
      }
    };
    return () => {
      controller.beforeFrameDelay = undefined;
    };
  }, [controller, imageBuffer8, recordingManagerRef]);

  // --- Update screen dimensions when machine screen size changes
  useEffect(() => {
    updateScreenDimensions();
  }, [
    controller?.machine?.screenWidthInPixels,
    controller?.machine?.screenHeightInPixels,
    controller?.machine?.getAspectRatio,
    updateScreenDimensions
  ]);

  /*
   * A move into the past - a step back, Reverse Continue, a selected history row - and the return
   * to the present put the machine there by replaying frames with their side effects suppressed,
   * and the machine stays paused: no frame event and no state change redraws the picture, so the
   * screen kept showing the present. The machine's pixel buffer already holds the past; draw it,
   * and say the PC the machine is at now in the pause overlay.
   */
  useEffect(() => {
    displayScreenData();
    if (machineState === MachineControllerState.Paused) setPauseOverlay();
    // --- Only a move redraws; a state change has its own handler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reverseBehind, historyPosition, displayScreenData, setPauseOverlay]);

  /*
   * Refit once the machine's tool strip (the Z88 slot cards, the Spectrum media strip) is in the
   * DOM, and again whenever a switchable strip is shown or hidden.
   *
   * The strip mounts after the fit that `machineControllerChanged` runs, and the hook's resize
   * observer on it cannot attach in that same render (the ref is still empty when its dependency is
   * read). Until something else resized, the fit and the window's minimum size ignored the strip:
   * a Z88 window could be shrunk until the strip was pushed over the status bar (issue #1377).
   */
  useEffect(() => {
    calculateDimensions();
    displayScreenData();
  }, [showMachineTools, machineTools, calculateDimensions, displayScreenData]);

  // --- Respond to the FAST LOAD flag changes
  useEffect(() => {
    controller?.machine?.setMachineProperty(FAST_LOAD, fastLoad);
  }, [controller, fastLoad]);

  // --- The HT-1080Z's video switches (other machines ignore the properties)
  useEffect(() => {
    controller?.machine?.setMachineProperty(HT_VIDEO_CUT, !!htVideoCut);
    controller?.machine?.setMachineProperty(HT_VIDEO_DASH, htCpuDash !== false);
  }, [controller, htVideoCut, htCpuDash]);

  // --- The Southern Cross's clock switch and front panel view (other machines ignore the properties);
  // --- a paused panel is redrawn in the view just chosen
  useEffect(() => {
    controller?.machine?.setMachineProperty(SC_SLOW_CLOCK, !!scSlowClock);
    controller?.machine?.setMachineProperty(SC_LATCH_VIEW, !!scLatchView);
    controller?.machine?.setMachineProperty(TEC1_LATCH_VIEW, !!tec1LatchView);
    // --- The TEC-1G has the TEC-1's latches and shares its setting
    controller?.machine?.setMachineProperty(TEC1G_LATCH_VIEW, !!tec1LatchView);
    refreshFrontPanel();
  }, [controller, scSlowClock, scLatchView, tec1LatchView, refreshFrontPanel]);

  // --- The Sinclair ULA's late timing and snow (the 48K and 128K cores; other machines ignore them)
  useEffect(() => {
    controller?.machine?.setMachineProperty(ULA_LATE_TIMING, !!ulaLateTiming);
    controller?.machine?.setMachineProperty(ULA_SNOW, ulaSnow !== false);
  }, [controller, ulaLateTiming, ulaSnow]);

  // --- The ZX Spectrum Next's sound output (other machines ignore the property)
  useEffect(() => {
    controller?.machine?.setMachineProperty(NEXT_AUDIO_OUTPUT, nextAudioOutput);
  }, [controller, nextAudioOutput]);

  // --- The ZX Spectrum Next's real-time clock options, live (other machines ignore them)
  useEffect(() => {
    controller?.machine?.setMachineProperty(NEXT_RTC_CLOCK, normalizeNextRtcClock(nextRtcClock));
    controller?.machine?.setMachineProperty(NEXT_RTC_KEEP, nextRtcKeep !== false);
  }, [controller, nextRtcClock, nextRtcKeep]);

  // --- Respond to shadow screen changes
  useEffect(() => {
    const state = componentStateRef.current;
    const wasInstant = state.lastShowInstant;
    state.lastShowInstant = !!showInstantScreen;
    if (machineState !== MachineControllerState.Paused) return;
    setPauseOverlay();
    if (showInstantScreen) {
      const shadow = controller?.machine?.renderInstantScreen();
      // --- The first render of this pause keeps the machine's picture to put back (the snapshot is
      // --- dropped whenever the machine runs, so one left over is always this pause's)
      if (shadow && !state.instantSnapshot) state.instantSnapshot = new Uint32Array(shadow);
      displayScreenData();
    } else if (wasInstant && state.instantSnapshot) {
      // --- Switched off while paused: the machine's own picture again
      controller?.machine?.renderInstantScreen(state.instantSnapshot);
      state.instantSnapshot = null;
      displayScreenData();
    }
  }, [controller?.machine, displayScreenData, machineState, setPauseOverlay, showInstantScreen]);

  /*
   * Keep "Debug mode" in step with a running machine switching modes without stopping.
   *
   * The overlay is otherwise set only on a state change, which reads the controller's debug flag as
   * the machine *enters* Running. The ZX Spectrum Next launch flow (`.nexload`, and `nex-run -e`
   * breaking at a NEX entry point) starts the machine normally so its keystrokes are not cut short,
   * then switches the still-running machine to debug mode in place. No state change follows, so
   * without this the overlay stayed blank for the whole debug run until the first pause.
   *
   * Only while Running: a paused or stopped machine shows its own overlay, which this must not
   * overwrite.
   */
  useEffect(() => {
    if (store.getState()?.emulatorState?.machineState !== MachineControllerState.Running) return;
    setOverlay(isDebugging ? overlayText("panels.feature.emulator.debugMode") : "");
  }, [isDebugging, store]);

  useEffect(() => {
    const showInstantScreenSetting = getGlobalSetting(store, SETTING_EMU_SHOW_INSTANT_SCREEN);
    if (showInstantScreenSetting) {
      controller?.machine?.renderInstantScreen();
      displayScreenData();
    }
  }, [controller?.machine, displayScreenData, emuViewVersion, store]);

  // --- The beam position overlay (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md`). Declared after the
  // --- Instant Screen effects on purpose: effects run in order, and the picture it renders to the
  // --- beam must be drawn after theirs.
  const paused = machineState === MachineControllerState.Paused;
  const beamState = useBeamOverlay(controller?.machine, displayScreenData, {
    paused,
    enabled: showBeamPosition,
    instant: !!showInstantScreen,
    stopCount,
    viewVersion: emuViewVersion
  });

  return (
    <div className={styles.emulatorPanel} ref={hostElement} tabIndex={-1}>
      <div className={styles.screenArea} ref={screenArea}>
        {frontPanel ? (
          <div className={styles.frontPanelStage} onClick={() => setShowOverlay(true)}>
            <EmulatorOverlay
              overlay={overlay && typeof overlay === "object" ? t(overlay.key, overlay.args) : ""}
              showOverlay={showOverlay}
              onDismiss={() => setShowOverlay(false)}
              mouseCaptured={false}
              mouseCaptureRefused={false}
            />
            <FrontPanelView
              panel={frontPanel}
              onKey={(code, down) => controllerRef.current?.machine?.setKeyStatus(code, down)}
              apiLoaded={frontPanelLoaded}
            />
          </div>
        ) : (
        <div className={styles.machineStack}>
          <div
            ref={displayElement}
            className={hasSurround ? `${styles.display} ${styles.surround}` : styles.display}
            style={{
              width: `${canvasWidth ?? 0}px`,
              height: `${canvasHeight ?? 0}px`
            }}
            /*
             * A click on the screen restores the overlay and nothing else.
             *
             * Capturing the mouse from here was tried and removed: clicking the picture is what
             * someone does to bring the status pill back or simply to focus the window, and losing
             * the cursor to the machine for it is startling. Capture is now always something asked
             * for explicitly - the toolbar button or Ctrl+M.
             */
            onClick={() => setShowOverlay(true)}
          >
            <EmulatorOverlay
              overlay={overlay && typeof overlay === "object" ? t(overlay.key, overlay.args) : ""}
              showOverlay={showOverlay}
              onDismiss={() => setShowOverlay(false)}
              mouseCaptured={captured}
              mouseCaptureRefused={captureRefused}
              layerDebugText={layerView.pillText}
              layerDebugApproximate={layerView.approximate}
              beamText={beamState ? beamOverlayPill(beamState) : undefined}
            />
            {captured && showCapturedPointer && <CapturedPointer ref={capturedPointer} />}
            {/* --- Sized in CSS pixels; its backing store is `canvasPixelScale` times finer */}
            <canvas
              ref={screenElement}
              width={Math.round((canvasWidth ?? 0) * canvasPixelScale)}
              height={Math.round((canvasHeight ?? 0) * canvasPixelScale)}
              style={{ width: `${canvasWidth ?? 0}px`, height: `${canvasHeight ?? 0}px` }}
            />
            {beamState && (
              <BeamPositionOverlay
                state={beamState}
                screenWidth={controller?.machine?.screenWidthInPixels ?? 1}
                screenHeight={controller?.machine?.screenHeightInPixels ?? 1}
                aspectX={controller?.machine?.getAspectRatio?.()[0] ?? 1}
                // --- The probe and the captured mouse own the pointer; the readout steps aside
                hover={!captured && !(layerView.view.probe && layerView.paused)}
              />
            )}
            {layerView.machine && (
              <NextLayersScreenOverlay
                machine={layerView.machine}
                view={layerView.view}
                layerState={layerState}
                paused={layerView.paused}
                screenWidth={controller?.machine?.screenWidthInPixels ?? 720}
                screenHeight={controller?.machine?.screenHeightInPixels ?? 288}
              />
            )}
          </div>
          {showMachineTools && (
            <div className={styles.toolArea} ref={toolArea}>
              {machineTools}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
