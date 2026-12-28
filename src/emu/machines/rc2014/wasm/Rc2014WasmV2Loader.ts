/*
 * Loads the RC2014 WASM core (`dist/rc2014.wasm`, built by `dev/scripts/build-rc2014-wasm.cjs`) through the Z80 boards'
 * shared loader (`../../z80board/z80BoardWasmLoader.ts`).
 */

import {
  fetchZ80BoardArtifact,
  loadZ80BoardWasm,
  resetZ80BoardModuleCache,
  z80BoardRequiredExports,
  type Z80BoardWasmLoaderOptions,
  type Z80BoardWasmRuntime,
  type Z80BoardWasmSpec
} from "../../z80board/z80BoardWasmLoader";
import { TERMINAL_BOARD_FUNCTIONS } from "../../z80board/TerminalBoardWasmMachine";

export const RC2014_WASM_V2_ARTIFACT_NAME = "rc2014.wasm";

/** The RC2014 core's own exports beyond the boards' shared ones, without the prefix */
export const RC2014_EXTRA_FUNCTIONS = [
  "Configure",
  "DecodePort",
  "GetRomCapacity",
  "SetRomBank",
  "GetRomBank",
  "GetRomPages",
  "GetPage",
  "GetWindowPage",
  "SetClock",
  "AciaGetControl",
  "AciaGetStatus",
  "AciaGetRtsHigh",
  "SioGetRegister",
  "CfSetCard",
  "CfGetSectors",
  "CfGetProtected",
  "CfGetHostRequest",
  "CfGetHostSector",
  "CfBufferPtr",
  "CfHostAnswer",
  "CfGetRegister",
  "BSerialGetBaud",
  "BSerialSetPaced",
  "BSerialRxWrite",
  "BSerialRxClear",
  "BSerialRxPending",
  "BSerialGetRxLost",
  "BSerialTxRead",
  "SerialGetBaud",
  "DigitalGetLeds",
  "DigitalSetButtons",
  "DigitalGetButtons",
  "UartGetRegister",
  "FlashGetChanged",
  "FlashSetUnchanged",
  "Ds1302SetTime",
  "Ds1302GetRegister",
  "Ds1302RamPtr",
  "SetAudioSampleRate",
  "AudioSamplesPtr",
  "GetAudioSampleCapacity",
  "GetAudioSampleCount",
  "GetAudioOverflows",
  "GetPsgRegisterIndex",
  "GetPsgRegisterValue",
  "AudioSetChannelGain",
  "AudioGetChannelGain",
  "AudioSetTapsEnabled",
  "AudioTapsPtr",
  "GetAudioChannelCount",
  ...TERMINAL_BOARD_FUNCTIONS
] as const;

export type Rc2014ExtraFunction = (typeof RC2014_EXTRA_FUNCTIONS)[number];
export type Rc2014WasmV2LoaderOptions = Z80BoardWasmLoaderOptions;
export type Rc2014WasmV2Runtime = Z80BoardWasmRuntime<Rc2014ExtraFunction>;

const RC2014_SPEC: Z80BoardWasmSpec = {
  machineName: "RC2014",
  prefix: "rc2014",
  defaultArtifactName: RC2014_WASM_V2_ARTIFACT_NAME,
  extraFunctions: RC2014_EXTRA_FUNCTIONS,
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  readArtifact: (artifactName) => fetchZ80BoardArtifact("RC2014", new URL(`./dist/${artifactName}`, import.meta.url))
};

/** Every export the machine needs; the build's allow-list (`build-rc2014-wasm.cjs`) must contain all of them */
export const rc2014WasmV2RequiredExports = z80BoardRequiredExports(RC2014_SPEC);

export function resetRc2014WasmV2ModuleCache(): void {
  resetZ80BoardModuleCache("rc2014");
}

export function loadRc2014WasmV2(options: Rc2014WasmV2LoaderOptions = {}): Promise<Rc2014WasmV2Runtime> {
  return loadZ80BoardWasm<Rc2014ExtraFunction>(RC2014_SPEC, options);
}
