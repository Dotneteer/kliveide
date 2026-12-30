import { nextProfileOf } from "@emu/machines/zxNext/nextProfiles";
import {
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_C64,
  MI_VIC20,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_ZX80,
  MI_ZX81,
  MI_ZXNEXT,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014
} from "@common/machines/constants";

/*
 * Which machines run headless and which core each loads (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md`
 * D15, D16; `dev/plans/Z80_UNIT_TESTS_PLAN.md` D18). Kept apart from `HeadlessMachineFactory`, which
 * imports the machine classes: the main process needs only these facts, and only a worker or the
 * command line loads the cores.
 */

/** The cores' artifact names, as the loaders name them */
const SP48_WASM_V2_ARTIFACT_NAME = "zx-spectrum48.wasm";
const SP128_WASM_V2_ARTIFACT_NAME = "zx-spectrum128.wasm";
const SPP3E_WASM_V2_ARTIFACT_NAME = "zx-spectrum-p3e.wasm";
const ZX8081_WASM_V2_ARTIFACT_NAME = "zx8081.wasm";
const HT1080Z_WASM_V2_ARTIFACT_NAME = "ht1080z.wasm";
const TVC_WASM_V2_ARTIFACT_NAME = "tvc.wasm";
const EP_WASM_V2_ARTIFACT_NAME = "ep.wasm";
const SAM_WASM_V2_ARTIFACT_NAME = "sam.wasm";
const C64_WASM_ARTIFACT_NAME = "c64.wasm";
const VIC20_WASM_ARTIFACT_NAME = "vic20.wasm";
const SC_WASM_V2_ARTIFACT_NAME = "sc.wasm";
const TEC1_WASM_V2_ARTIFACT_NAME = "tec1.wasm";
const TEC1G_WASM_V2_ARTIFACT_NAME = "tec1g.wasm";
const MBC2_WASM_V2_ARTIFACT_NAME = "mbc2.wasm";
const RC2014_WASM_V2_ARTIFACT_NAME = "rc2014.wasm";

/** The display names of the machines, for refusal messages */
export const HEADLESS_MACHINE_NAMES: Record<string, string> = {
  sp48: "the ZX Spectrum 48K",
  sp128: "the ZX Spectrum 128K",
  spp3e: "the ZX Spectrum +2A/+3/+2E/+3E",
  zxnext: "the ZX Spectrum Next",
  timex: "the Timex TC2048/TC2068/TS2068",
  scorpion: "the Scorpion ZS-256",
  z88: "the Cambridge Z88",
  zx80: "the Sinclair ZX80",
  zx81: "the Sinclair ZX81",
  ht1080z: "the HT-1080Z",
  tvc: "the Videoton TVC",
  ep: "the Enterprise 64/128",
  sam: "the SAM Coupé",
  c64: "the Commodore 64",
  vic20: "the VIC-20",
  scross: "the Southern Cross",
  tec1: "the TEC-1",
  tec1g: "the TEC-1G",
  mbc2: "the Z80-MBC2",
  rc2014: "the RC2014"
};

/** The machines `HeadlessMachineFactory` creates (protocol 1's list: the Spectrums, ZX80/81, Next; the HT-1080Z, the TVC, the Enterprise, the SAM Coupé, the Commodore 64, the VIC-20, the Southern Cross, the TEC-1, the TEC-1G, the Z80-MBC2, the RC2014) */
export const HEADLESS_MACHINES = [MI_SPECTRUM_48, MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_ZXNEXT, MI_ZX80, MI_ZX81, MI_HT1080Z, MI_TVC, MI_ENTERPRISE, MI_SAM_COUPE, MI_C64, MI_VIC20, MI_SOUTHERN_CROSS, MI_TEC1, MI_TEC1G, MI_MBC2, MI_RC2014];

/** Why a machine cannot run headless, or `undefined` when it can */
export function headlessUnsupportedMessage(machineId: string | undefined): string | undefined {
  if (machineId && HEADLESS_MACHINES.includes(machineId)) return undefined;
  const name = (machineId && HEADLESS_MACHINE_NAMES[machineId]) ?? machineId ?? "this machine";
  return (
    `The command line does not run ${name} yet: it runs the ZX Spectrum 48K, 128K, +2A/+3/+2E/+3E, ` +
    "the ZX Spectrum Next, the ZX80, the ZX81, the HT-1080Z, the Videoton TVC, the Enterprise 64/128, the SAM Coupé, the Commodore 64, the VIC-20, the Southern Cross, the TEC-1, the TEC-1G, the Z80-MBC2 and the RC2014."
  );
}

/** The WASM artifact a machine loads */
export function artifactNameOf(machineId: string, modelId?: string): string {
  switch (machineId) {
    case MI_SPECTRUM_48:
      return SP48_WASM_V2_ARTIFACT_NAME;
    case MI_SPECTRUM_128:
      return SP128_WASM_V2_ARTIFACT_NAME;
    case MI_SPECTRUM_3E:
      return SPP3E_WASM_V2_ARTIFACT_NAME;
    case MI_ZXNEXT:
      // --- One artifact per Next model's hardware (`dev/ai/zxnext-models.md` D3)
      return nextProfileOf(modelId).wasmArtifact;
    case MI_ZX80:
    case MI_ZX81:
      return ZX8081_WASM_V2_ARTIFACT_NAME;
    case MI_HT1080Z:
      return HT1080Z_WASM_V2_ARTIFACT_NAME;
    case MI_TVC:
      return TVC_WASM_V2_ARTIFACT_NAME;
    case MI_ENTERPRISE:
      return EP_WASM_V2_ARTIFACT_NAME;
    case MI_SAM_COUPE:
      return SAM_WASM_V2_ARTIFACT_NAME;
    case MI_C64:
      return C64_WASM_ARTIFACT_NAME;
    case MI_VIC20:
      return VIC20_WASM_ARTIFACT_NAME;
    case MI_SOUTHERN_CROSS:
      return SC_WASM_V2_ARTIFACT_NAME;
    case MI_TEC1:
      return TEC1_WASM_V2_ARTIFACT_NAME;
    case MI_TEC1G:
      return TEC1G_WASM_V2_ARTIFACT_NAME;
    case MI_MBC2:
      return MBC2_WASM_V2_ARTIFACT_NAME;
    case MI_RC2014:
      return RC2014_WASM_V2_ARTIFACT_NAME;
    default:
      throw new Error(headlessUnsupportedMessage(machineId));
  }
}
