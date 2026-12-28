import {
  MC_ZX80_ROM8K,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_ZX80,
  MI_ZX81,
  MI_ZXNEXT,
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014
} from "@common/machines/constants";



export const enum SpectrumModelType {
  Spectrum48 = 1,
  Spectrum128 = 2,
  SpectrumP3 = 3,
  Next = 4,
  ZX80 = 5,
  ZX81 = 6,
  HT1080Z = 7,
  TVC = 8,
  Enterprise = 9,
  SamCoupe = 10,
  SouthernCross = 11,
  TEC1 = 12,
  TEC1G = 13,
  Z80MBC2 = 14,
  RC2014 = 15
}

/**
 * The type of the Spectrum model
 */
export const SpectrumModelTypes: Record<number, string> = {
  1: "Spectrum48",
  2: "Spectrum128",
  3: "SpectrumP3",
  4: "Next",
  5: "ZX80",
  6: "ZX81",
  7: "HT1080Z",
  8: "TVC",
  9: "Enterprise",
  10: "SamCoupe",
  11: "SouthernCross",
  12: "TEC1",
  13: "TEC1G",
  14: "Z80MBC2",
  15: "RC2014"
}

/**
 * Whether a model type is one of the Sinclair ZX80/ZX81 models
 * (`dev/ai/zx8081.md`, "Machine code decisions", D1)
 */
export function isZx8081ModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.ZX80 || modelType === SpectrumModelType.ZX81;
}

/**
 * Whether a model type is the HT-1080Z's, every model of it (`dev/plans/HT1080Z_CODE_INJECTION_PLAN.md`
 * D1, D-Q1)
 */
export function isHt1080zModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.HT1080Z;
}

/** Whether a model type is the Videoton TVC's, both models (`dev/ai/videoton-tvc.md`, "Run, Debug and
 * export") */
export function isTvcModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.TVC;
}

/** Whether a model type is the Enterprise 64/128's, both models */
export function isEnterpriseModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.Enterprise;
}

/** Whether a model type is the SAM Coupé's, both models */
export function isSamCoupeModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.SamCoupe;
}

/** Whether a model type is the Southern Cross's */
export function isSouthernCrossModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.SouthernCross;
}

/** Whether a model type is the TEC-1's, every model of it */
export function isTec1ModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.TEC1;
}

/** Whether a model type is the TEC-1G's (`dev/plans/TEC1G_PLAN.md` §3.8) */
export function isTec1gModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.TEC1G;
}

/** Whether a model type is the Z80-MBC2's (`dev/plans/Z80_MBC2_PLAN.md` §3.6) */
export function isMbc2ModelType(modelType: number | undefined): boolean {
  return modelType === SpectrumModelType.Z80MBC2;
}

/**
 * Finds the Spectrum model type by its name.
 * @param name The name of the Spectrum model.
 * @returns The corresponding model type number, or undefined if not found.
 */
export function findModelTypeByName(name: string): number | undefined {
  const modelType = Object.entries(SpectrumModelTypes).find(([_, modelName]) => modelName.toLowerCase() === name.toLowerCase());
  return modelType ? parseInt(modelType[0], 10) : undefined;
} 
/**
 * The model a source with no `.model` pragma is assembled for: the running machine's
 * (`dev/ai/zx8081.md`, "Machine code decisions", Q1). A ZX80 with the 8K ROM runs ZX81 code. Machines
 * with no model of their own (the Timex, the Scorpion, the Z88) keep the 48K default.
 * @param machineId The running machine
 * @param config The running machine's configuration
 */
export function defaultModelTypeForMachine(
  machineId: string | undefined,
  config?: Record<string, any>
): SpectrumModelType | undefined {
  switch (machineId) {
    case MI_SPECTRUM_48:
      return SpectrumModelType.Spectrum48;
    case MI_SPECTRUM_128:
      return SpectrumModelType.Spectrum128;
    case MI_SPECTRUM_3E:
      return SpectrumModelType.SpectrumP3;
    case MI_ZXNEXT:
      return SpectrumModelType.Next;
    case MI_ZX81:
      return SpectrumModelType.ZX81;
    case MI_ZX80:
      return config?.[MC_ZX80_ROM8K] === true ? SpectrumModelType.ZX81 : SpectrumModelType.ZX80;
    case MI_HT1080Z:
      return SpectrumModelType.HT1080Z;
    case MI_TVC:
      return SpectrumModelType.TVC;
    case MI_ENTERPRISE:
      return SpectrumModelType.Enterprise;
    case MI_SAM_COUPE:
      return SpectrumModelType.SamCoupe;
    case MI_SOUTHERN_CROSS:
      return SpectrumModelType.SouthernCross;
    case MI_TEC1:
      return SpectrumModelType.TEC1;
    case MI_TEC1G:
      return SpectrumModelType.TEC1G;
    case MI_MBC2:
      return SpectrumModelType.Z80MBC2;
    case MI_RC2014:
      return SpectrumModelType.RC2014;
    default:
      return undefined;
  }
}
