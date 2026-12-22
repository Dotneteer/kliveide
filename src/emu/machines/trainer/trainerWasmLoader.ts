/*
 * Loads a trainer board's WASM core (the Southern Cross's `sc.wasm`, the TEC-1's `tec1.wasm`): the Z80 boards' loader
 * (`../z80board/z80BoardWasmLoader.ts`) with what every trainer core has besides - a monitor ROM, a keypad encoder and
 * a speaker - and the views over their buffers.
 */

import {
  fetchZ80BoardArtifact,
  loadZ80BoardWasm,
  resetZ80BoardModuleCache,
  viewChecker,
  z80BoardRequiredExports,
  type Z80BoardWasmLoaderOptions,
  type Z80BoardWasmRuntime,
  type Z80BoardWasmSpec
} from "../z80board/z80BoardWasmLoader";

/** The exports every trainer core has beyond a board's, without its prefix */
export const TRAINER_CORE_FUNCTIONS = [
  "SetKeyStatus",
  "GetKeyDebounceTacts",
  "GetRomCapacity",
  "SetAudioSampleRate",
  "AudioSamplesPtr",
  "AudioSetChannelGain",
  "AudioGetChannelGain",
  "AudioSetTapsEnabled",
  "AudioTapsPtr",
  "GetAudioChannelCount",
  "GetAudioSampleCapacity",
  "GetAudioSampleCount",
  "GetSpeakerLevel",
  "GetSpeakerEdges",
  "RomPtr"
] as const;

type TrainerFunction = (typeof TRAINER_CORE_FUNCTIONS)[number];

export type TrainerWasmLoaderOptions = Z80BoardWasmLoaderOptions;
/** What a trainer's loader tells the shared one; `extraFunctions` are the core's own beyond the trainers' */
export type TrainerWasmSpec = Z80BoardWasmSpec;

export type TrainerWasmRuntime<Extra extends string = never> = Z80BoardWasmRuntime<TrainerFunction | Extra> & {
  /** The ROM upload area */
  readonly rom: Uint8Array;
  /** The frame's audio samples, the mixer's heard mix: left and right doubles per sample (`speaker-audio.c`) */
  readonly audioSamples: Float64Array;
};

/** The spec as the boards' loader takes it: the trainers' functions among the extra ones */
function boardSpec(spec: TrainerWasmSpec): Z80BoardWasmSpec {
  return { ...spec, extraFunctions: [...TRAINER_CORE_FUNCTIONS, ...spec.extraFunctions] };
}

/** Every export a trainer core must have, with its prefix */
export function trainerRequiredExports(spec: TrainerWasmSpec): string[] {
  return z80BoardRequiredExports(boardSpec(spec));
}

/** Forgets the compiled modules of a core, so the next load reads and compiles the artifact again */
export const resetTrainerModuleCache = resetZ80BoardModuleCache;

/** Fetches `./dist/<artifact>` relative to the given URL, with the board cores' error messages */
export const fetchTrainerArtifact = fetchZ80BoardArtifact;

/** Loads a core: a fresh instance (its own linear memory) of the cached compiled module */
export async function loadTrainerWasm<Extra extends string = never>(
  spec: TrainerWasmSpec,
  options: TrainerWasmLoaderOptions = {}
): Promise<TrainerWasmRuntime<Extra>> {
  const runtime = await loadZ80BoardWasm<TrainerFunction>(boardSpec(spec), options);
  const { core, memoryBuffer, artifactName } = runtime;
  const check = viewChecker(spec, memoryBuffer, artifactName);
  const romSize = core.GetRomCapacity();
  check("rom", core.RomPtr(), romSize);
  const audioDoubles = core.GetAudioSampleCapacity() * 2;
  check("audioSamples", core.AudioSamplesPtr(), audioDoubles * 8);
  return Object.assign(runtime, {
    rom: new Uint8Array(memoryBuffer, core.RomPtr(), romSize),
    audioSamples: new Float64Array(memoryBuffer, core.AudioSamplesPtr(), audioDoubles)
  }) as unknown as TrainerWasmRuntime<Extra>;
}
