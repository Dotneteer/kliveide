/*
 * Loads the TEC-1G WASM core (`dist/tec1g.wasm`, built by `dev/scripts/build-tec1g-wasm.cjs`) through the trainers'
 * shared loader (`../../trainer/trainerWasmLoader.ts`; `dev/plans/TEC1G_PLAN.md` §5.3).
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

export const TEC1G_WASM_V2_ARTIFACT_NAME = "tec1g.wasm";

/** The TEC-1G core's own exports beyond the trainers' shared ones, without the prefix */
export const TEC1G_EXTRA_FUNCTIONS = [
  "SetBoard",
  "SetRomSwitches",
  "SetConfig",
  "GetChipSize",
  "GetRomA14",
  "GetRomA15",
  "GetPendingRomA14",
  "GetPendingRomA15",
  "GetNmiSource",
  "GetConfig",
  "GetU9",
  "U9Ptr",
  "GetReadOffset",
  "GetSystemLatch",
  "SetClockFrequency",
  "SetFn",
  "DecodeDevice",
  "GetDigitLatch",
  "GetSegmentLatch",
  "GetLastDigitWriteFrame",
  "GetLastDigitWriteTact",
  "GetLastSegmentWriteFrame",
  "GetLastSegmentWriteTact",
  "GetLastLatchWriteFrame",
  "GetLastLatchWriteTact",
  "GetNmiCount",
  "GetLastNmiFrame",
  "GetLastNmiTact",
  "GetLastNmiPc",
  "GetKeyDa",
  "LcdRefresh",
  "LcdViewPtr",
  "LcdCgramPtr",
  "LcdDdramPtr",
  "LcdGetCursorCell",
  "LcdGetAc",
  "LcdGetShift",
  "LcdGetEntryMode",
  "LcdGetWritesWhileBusy",
  "LcdGetBusyTacts",
  "SetMatrixKey",
  "SetJoystickBits",
  "GetMatrixRow",
  "GetJoystickBits",
  "SerialSetBaud",
  "SerialGetBaud",
  "SerialTxRead",
  "SerialTxFramingErrors",
  "SerialRxWrite",
  "SerialRxPending",
  "SerialRxClear",
  "SerialGetLines",
  "SerialSetLoopback",
  "SetCards",
  "GetCards",
  "RtcPoke",
  "RtcPeek",
  "SetSdCardInfo",
  "GetSdHostCommand",
  "GetSdHostSector",
  "GetSdWriteBufferPtr",
  "GetSdWriteBufferLength",
  "ClearSdHostCommand",
  "SetSdReadResponse",
  "SetSdWriteResponse",
  "SerialGetLoopback",
  "PeekSystemInput",
  "PeekKeys"
] as const;

export type Tec1gExtraFunction = (typeof TEC1G_EXTRA_FUNCTIONS)[number];
export type Tec1gWasmV2LoaderOptions = TrainerWasmLoaderOptions;
export type Tec1gWasmV2Runtime = TrainerWasmRuntime<Tec1gExtraFunction>;

const TEC1G_SPEC: TrainerWasmSpec = {
  machineName: "TEC-1G",
  prefix: "tec1g",
  defaultArtifactName: TEC1G_WASM_V2_ARTIFACT_NAME,
  extraFunctions: TEC1G_EXTRA_FUNCTIONS,
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  readArtifact: (artifactName) => fetchTrainerArtifact("TEC-1G", new URL(`./dist/${artifactName}`, import.meta.url))
};

/** Every export the machine needs; the build's allow-list (`build-tec1g-wasm.cjs`) must contain all of them */
export const tec1gWasmV2RequiredExports = trainerRequiredExports(TEC1G_SPEC);

export function resetTec1gWasmV2ModuleCache(): void {
  resetTrainerModuleCache("tec1g");
}

export function loadTec1gWasmV2(options: Tec1gWasmV2LoaderOptions = {}): Promise<Tec1gWasmV2Runtime> {
  return loadTrainerWasm<Tec1gExtraFunction>(TEC1G_SPEC, options);
}
