import type { AudioSample } from "@emu/abstractions/IAudioDevice";
import type { IAudioChannelMixer } from "@emu/abstractions/IAudioChannelMixer";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { CharacterLcdState, FrontPanel } from "@common/frontPanel/frontPanelTypes";
import type { TrainerWasmRuntime } from "./trainerWasmLoader";

import { createFrontPanelRaster, type FrontPanelRaster } from "@common/frontPanel/frontPanelRaster";
import { createFixedAudioMixer } from "../audioChannelTables";
import { AUDIO_SAMPLE_RATE } from "../machine-props";
import { Z80BoardWasmMachine } from "../z80board/Z80BoardWasmMachine";

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
const DC_FILTER_CUTOFF_HZ = 1.4;

/** One raster per panel description, shared by every machine instance */
const rasters = new Map<string, FrontPanelRaster>();
function panelRaster(panel: FrontPanel): FrontPanelRaster {
  let raster = rasters.get(panel.id);
  if (raster == null) {
    raster = createFrontPanelRaster(panel);
    rasters.set(panel.id, raster);
  }
  return raster;
}

/**
 * A trainer board on its WASM core: the part the Southern Cross, the TEC-1 and the TEC-1G share beyond what any Z80 board
 * has (`../z80board/Z80BoardWasmMachine.ts`): the front panel's lights and picture, the 74C923 keypad, the speaker's
 * samples and the monitor ROM's partition.
 *
 * The board supplies the core (`loadCore`), the ROM, the panel, the port map, the memory sections, the keys
 * and the run recipe. The core's functions are called without their prefix, through `runtime.core`.
 */
export abstract class TrainerWasmMachine extends Z80BoardWasmMachine {
  declare public wasmV2Runtime?: TrainerWasmRuntime<string>;

  private readonly wasmV2AudioSamples: AudioSample[] = [];

  /** The audio mixer's gain and tap for the speaker (`audioChannelTables.ts`) */
  readonly audioMixer: IAudioChannelMixer;

  constructor(
    machineId: string,
    modelInfo: MachineModel | undefined,
    config: MachineConfigSet | undefined,
    messenger: MessengerBase | undefined,
    /** The core's export prefix, as the state image and the export contract name it */
    reverseCoreId: string
  ) {
    super(machineId, modelInfo, config, messenger, reverseCoreId);
    this.audioMixer = createFixedAudioMixer(
      reverseCoreId,
      this.audioChannels(),
      () => this.wasmV2Runtime as never
    );
  }

  // ==========================================================================================
  // What the board supplies

  /** The audio mixer's channel table */
  protected abstract audioChannels(): Parameters<typeof createFixedAudioMixer>[1];
  /** The machine property that makes the panel show the latch view (`getIndicatorBuffer`) */
  protected abstract latchViewProperty(): string;
  /** The front panel description */
  abstract get frontPanel(): FrontPanel;
  /** The key code of the RESET key (not on the encoder) */
  protected abstract resetKeyCode(): number;
  /** The first code that is not a key of the encoder */
  protected abstract firstSwitchKey(): number;
  /** The monitor ROM, as its own partition (`-1`), for the ROM annotations */
  protected abstract romPartitionRange(): { start: number; size: number };

  // ==========================================================================================
  // Sound

  protected override onCorePoweredOn(runtime: TrainerWasmRuntime<string>): void {
    this.syncAudioSampleRate(runtime);
  }

  /** The host's audio rate (`AUDIO_SAMPLE_RATE`) and the DC filter's coefficient for it */
  private syncAudioSampleRate(runtime: TrainerWasmRuntime<string>): void {
    const rate = this.getMachineProperty(AUDIO_SAMPLE_RATE);
    if (typeof rate === "number" && rate > 0) {
      runtime.core.SetAudioSampleRate(rate, Math.exp((-2 * Math.PI * DC_FILTER_CUTOFF_HZ) / rate));
    }
  }

  override setMachineProperty(key: string, value?: any): void {
    super.setMachineProperty(key, value);
    if (key === AUDIO_SAMPLE_RATE && this.wasmV2Runtime != null) this.syncAudioSampleRate(this.wasmV2Runtime);
  }

  /** The current frame's samples (the speaker, mono in both channels), read from the core */
  getAudioSamples(): AudioSample[] {
    const runtime = this.requireWasmV2Runtime();
    const values = runtime.audioSamples;
    const count = runtime.core.GetAudioSampleCount();
    const samples = this.wasmV2AudioSamples;
    for (let i = 0; i < count; i++) {
      const sample = samples[i];
      if (sample) {
        sample.left = values[i * 2];
        sample.right = values[i * 2 + 1];
      } else {
        samples.push({ left: values[i * 2], right: values[i * 2 + 1] });
      }
    }
    samples.length = count;
    return samples;
  }

  // ==========================================================================================
  // The monitor ROM

  /** The monitor ROM as one partition, `-1`: its own file and ROM annotations */
  protected override getRomPartitionImages(): Map<number, Uint8Array> {
    const core = this.requireWasmV2Runtime().core;
    const { start, size } = this.romPartitionRange();
    const image = new Uint8Array(size);
    for (let i = 0; i < size; i++) image[i] = core.ReadMemory(start + i);
    return new Map([[-1, image]]);
  }

  // ==========================================================================================
  // Keypad

  /**
   * A keypad key goes down or up: the 20 encoder keys go to the 74C923 model in the core, which raises DA
   * after its debounce; RESET pulses /RESET when it goes down. A board with more switches overrides
   * `setSwitchStatus`.
   */
  setKeyStatus(key: number, isDown: boolean): void {
    const runtime = this.wasmV2Runtime;
    if (runtime == null) return;
    if (key === this.resetKeyCode()) {
      if (!isDown) return;
      runtime.core.ResetLine();
      this.syncCpuFromWasmV2(runtime);
      return;
    }
    if (key < this.firstSwitchKey()) runtime.core.SetKeyStatus(key, isDown ? 1 : 0);
    else this.setSwitchStatus(runtime, key, isDown);
  }

  /** A key that is neither on the encoder nor RESET */
  protected setSwitchStatus(_runtime: TrainerWasmRuntime<string>, _key: number, _isDown: boolean): void {}

  /** The 74C923's debounce, in T-states */
  get keyDebounceTacts(): number {
    return this.requireWasmV2Runtime().core.GetKeyDebounceTacts();
  }

  // ==========================================================================================
  // The front panel

  /** A panel with a character LCD overrides this with what the LCD shows */
  getCharacterLcdState(): CharacterLcdState | undefined {
    return undefined;
  }

  /**
   * The front panel's lights, one brightness byte (0-255) per light: `persisted`, what the eye sees,
   * updated at every frame end; or `latch`, what the latches light at this instant, at full brightness
   * (for a paused machine). With no kind, the one the latch-view setting picks.
   */
  override getIndicatorBuffer(kind?: "persisted" | "latch"): Uint8Array {
    return super.getIndicatorBuffer(kind ?? (this.getMachineProperty(this.latchViewProperty()) ? "latch" : "persisted"));
  }

  get screenWidthInPixels(): number {
    return panelRaster(this.frontPanel).width;
  }

  get screenHeightInPixels(): number {
    return panelRaster(this.frontPanel).height;
  }

  /** The display as the eye sees it; all dark before the core is loaded */
  getPixelBuffer(): Uint32Array {
    const raster = panelRaster(this.frontPanel);
    return this.wasmV2Runtime ? raster.draw(this.getIndicatorBuffer(), this.getCharacterLcdState()) : raster.draw([]);
  }

  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    return this.getPixelBuffer();
  }

  protected override requireWasmV2Runtime(): TrainerWasmRuntime<string> {
    return super.requireWasmV2Runtime() as TrainerWasmRuntime<string>;
  }

  protected override get w() {
    return this.wasmV2Runtime?.core;
  }
}
