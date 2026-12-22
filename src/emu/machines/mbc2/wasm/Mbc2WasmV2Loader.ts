/*
 * Loads the Z80-MBC2 WASM core (`dist/mbc2.wasm`, built by `dev/scripts/build-mbc2-wasm.cjs`) through the Z80 boards'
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

export const MBC2_WASM_V2_ARTIFACT_NAME = "mbc2.wasm";

/** The Z80-MBC2 core's own exports beyond the boards' shared ones, without the prefix */
export const MBC2_EXTRA_FUNCTIONS = [
  "IoLogSetEachByte",
  "SetClockFrequency",
  "GetOsBank",
  "GetOpcode",
  "GetByteCount",
  "GetUserLed",
  "GetSysFlags",
  "SetUserKey",
  "SetAutoExec",
  "SerialSetBaud",
  "SerialGetBaud",
  "SerialSetPaced",
  "SerialSetRxBuffer",
  "SerialRxWrite",
  "SerialRxClear",
  "SerialRxPending",
  "SerialGetRxCount",
  "SerialGetRxLost",
  "SerialGetTxFree",
  "SerialTxRead",
  "BootImagePtr",
  "BootMapPtr",
  "GetBootImageCapacity",
  "GetBootMapCapacity",
  "SetBootProgram",
  "SetCpmProgram",
  "GetCpmProgram",
  "GetCpuHeld",
  "SetBootMode",
  "GetBootMode",
  "SetDiskSet",
  "GetDiskSet",
  "GetAutoExec",
  "GetKeptClock",
  "GetKeptBaud",
  "GetBootProgramPresent",
  "WantBootMenu",
  "GetBootState",
  "GetHostRequest",
  "GetHostFile",
  "GetHostSector",
  "SectorBufferPtr",
  "HostAnswer",
  "CardChanged",
  "GetCardMounted",
  "GetDiskFile",
  "GetDiskFileSize",
  "GetDiskState",
  "GetIrqState",
  "GetTickPeriod",
  "SetRtc",
  "GetRtc",
  "SetGpioPresent",
  "SetGpioInputs",
  "GetGpioPins",
  "GetGpioDirection",
  "GetGpioDriven",
  "SetPrinterPresent",
  "GetPrinterMode",
  "GetPrinterPending",
  "GetPrinterByte",
  "SetPrinterTaken",
  "TerminalConfigure",
  "TerminalSetColours",
  "TerminalRender",
  "TerminalPixelsPtr",
  "TerminalGlyphPtr",
  "TerminalAttrPtr",
  "TerminalGetRows",
  "TerminalGetCursor",
  "TerminalGetModes",
  "TerminalGetBells",
  "TerminalGetUnknown"
] as const;

export type Mbc2ExtraFunction = (typeof MBC2_EXTRA_FUNCTIONS)[number];
export type Mbc2WasmV2LoaderOptions = Z80BoardWasmLoaderOptions;
export type Mbc2WasmV2Runtime = Z80BoardWasmRuntime<Mbc2ExtraFunction>;

const MBC2_SPEC: Z80BoardWasmSpec = {
  machineName: "Z80-MBC2",
  prefix: "mbc2",
  defaultArtifactName: MBC2_WASM_V2_ARTIFACT_NAME,
  extraFunctions: MBC2_EXTRA_FUNCTIONS,
  // --- Vite's dynamic-asset-URL pattern; a production build content-hashes the file name
  readArtifact: (artifactName) => fetchZ80BoardArtifact("Z80-MBC2", new URL(`./dist/${artifactName}`, import.meta.url))
};

/** Every export the machine needs; the build's allow-list (`build-mbc2-wasm.cjs`) must contain all of them */
export const mbc2WasmV2RequiredExports = z80BoardRequiredExports(MBC2_SPEC);

export function resetMbc2WasmV2ModuleCache(): void {
  resetZ80BoardModuleCache("mbc2");
}

export function loadMbc2WasmV2(options: Mbc2WasmV2LoaderOptions = {}): Promise<Mbc2WasmV2Runtime> {
  return loadZ80BoardWasm<Mbc2ExtraFunction>(MBC2_SPEC, options);
}
