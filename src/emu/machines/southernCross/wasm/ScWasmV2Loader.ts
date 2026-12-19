/*
 * Loads the Southern Cross WASM core (`dist/sc.wasm`, built by `dev/scripts/build-sc-wasm.cjs`) through
 * the trainers' shared loader (`../../trainer/trainerWasmLoader.ts`). See `dev/plans/SOUTHERN_CROSS_PLAN.md`
 * §5.3 and `dev/plans/TEC1_PLAN.md` §4.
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

export const SC_WASM_V2_ARTIFACT_NAME = "sc.wasm";

/** The Southern Cross core's own exports beyond the trainers' shared ones, without the prefix */
export const SC_EXTRA_FUNCTIONS = [
  "GetLastScanWriteFrame",
  "GetLastScanWriteTact",
  "GetLastSegmentWriteFrame",
  "GetLastSegmentWriteTact",
  "GetScanLatch",
  "GetSegmentLatch",
  "SetSlowClock",
  "GetSlowClock"
] as const;

export type ScExtraFunction = (typeof SC_EXTRA_FUNCTIONS)[number];
export type ScWasmV2LoaderOptions = TrainerWasmLoaderOptions;
export type ScWasmV2Runtime = TrainerWasmRuntime<ScExtraFunction>;

const SC_SPEC: TrainerWasmSpec = {
  machineName: "Southern Cross",
  prefix: "sc",
  defaultArtifactName: SC_WASM_V2_ARTIFACT_NAME,
  extraFunctions: SC_EXTRA_FUNCTIONS,
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  readArtifact: (artifactName) => fetchTrainerArtifact("Southern Cross", new URL(`./dist/${artifactName}`, import.meta.url))
};

/** Every export the machine needs; the build's allow-list (`build-sc-wasm.cjs`) must contain all of them */
export const scWasmV2RequiredExports = trainerRequiredExports(SC_SPEC);

/** Forgets the compiled module, so the next load reads and compiles the artifact again */
export function resetScWasmV2ModuleCache(): void {
  resetTrainerModuleCache("sc");
}

/** Loads the core: a fresh instance (its own linear memory) of the cached compiled module */
export function loadScWasmV2(options: ScWasmV2LoaderOptions = {}): Promise<ScWasmV2Runtime> {
  return loadTrainerWasm<ScExtraFunction>(SC_SPEC, options);
}
