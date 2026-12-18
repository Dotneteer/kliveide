/*
 * Loads the TEC-1 WASM core (`dist/tec1.wasm`, built by `dev/scripts/build-tec1-wasm.cjs`) through the trainers'
 * shared loader (`../../trainer/trainerWasmLoader.ts`; `dev/plans/TEC1_PLAN.md` §4, §5.3).
 */

import {
  fetchTrainerArtifact,
  loadTrainerWasm,
  resetTrainerModuleCache,
  trainerRequiredExports,
  type TrainerWasmLoaderOptions,
  type TrainerWasmRuntime,
  type TrainerWasmSpec
} from "../../trainer/trainerWasmLoader";

export const TEC1_WASM_V2_ARTIFACT_NAME = "tec1.wasm";

/** The TEC-1 core's own exports beyond the trainers' shared ones, without the prefix */
export const TEC1_EXTRA_FUNCTIONS = [
  "SetBoard",
  "GetModel",
  "GetPortMask",
  "SetMonSelect",
  "GetMonSelect",
  "SetClockFrequency",
  "SetShift",
  "GetDigitLatch",
  "GetSegmentLatch",
  "GetLastDigitWriteFrame",
  "GetLastDigitWriteTact",
  "GetLastSegmentWriteFrame",
  "GetLastSegmentWriteTact",
  "GetNmiCount",
  "GetLastNmiFrame",
  "GetLastNmiTact",
  "GetLastNmiPc",
  "GetKeyDa"
] as const;

export type Tec1ExtraFunction = (typeof TEC1_EXTRA_FUNCTIONS)[number];
export type Tec1WasmV2LoaderOptions = TrainerWasmLoaderOptions;
export type Tec1WasmV2Runtime = TrainerWasmRuntime<Tec1ExtraFunction>;

const TEC1_SPEC: TrainerWasmSpec = {
  machineName: "TEC-1",
  prefix: "tec1",
  defaultArtifactName: TEC1_WASM_V2_ARTIFACT_NAME,
  extraFunctions: TEC1_EXTRA_FUNCTIONS,
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  readArtifact: (artifactName) => fetchTrainerArtifact("TEC-1", new URL(`./dist/${artifactName}`, import.meta.url))
};

/** Every export the machine needs; the build's allow-list (`build-tec1-wasm.cjs`) must contain all of them */
export const tec1WasmV2RequiredExports = trainerRequiredExports(TEC1_SPEC);

export function resetTec1WasmV2ModuleCache(): void {
  resetTrainerModuleCache("tec1");
}

export function loadTec1WasmV2(options: Tec1WasmV2LoaderOptions = {}): Promise<Tec1WasmV2Runtime> {
  return loadTrainerWasm<Tec1ExtraFunction>(TEC1_SPEC, options);
}
