import type { MachineModel } from "@common/machines/info-types";
import type { CbmRomId } from "@common/commodore/cbmRoms";

import { VIC20_CHIP_6560, VIC20_CHIP_6561, VIC20_TIMINGS, type Vic20Timing, type Vic20TimingId } from "./vic20MachineInfo";

/*
 * The VIC-20's models (`dev/plans/commodore/VIC20.md`, D-9.1). A model is a profile: its VIC chip and its ROMs. The RAM
 * expansion is a machine setting (`MC_VIC20_RAM`, D-9.2), not a model.
 */

export type Vic20Profile = {
  modelId: string;
  /** The model's name in Select Machine and the Machine menu (a product name: not translated) */
  displayName: string;
  /** The VIC (`VIC20_CHIP_*`, `vic20Init`'s ids) */
  chip: number;
  /** Its part number, for the hardware sheet */
  vicName: string;
  timing: Vic20TimingId;
  kernal: CbmRomId;
  chargen: CbmRomId;
};

export const VIC20_PROFILES: readonly Vic20Profile[] = [
  {
    modelId: "vic20-pal",
    displayName: "VIC-20 (PAL)",
    chip: VIC20_CHIP_6561,
    vicName: "6561",
    timing: "pal",
    kernal: "vic20-kernal-901486-07",
    chargen: "vic20-chargen-901460-03"
  },
  {
    modelId: "vic20-ntsc",
    displayName: "VIC-20 (NTSC)",
    chip: VIC20_CHIP_6560,
    vicName: "6560",
    timing: "ntsc",
    kernal: "vic20-kernal-901486-06",
    chargen: "vic20-chargen-901460-03"
  },
  {
    modelId: "vic1001",
    displayName: "VIC-1001",
    chip: VIC20_CHIP_6560,
    vicName: "6560",
    timing: "ntsc",
    kernal: "vic1001-kernal-901486-02",
    chargen: "vic1001-chargen-901460-02"
  }
];

/** BASIC V2, the same in every model */
export const VIC20_BASIC_ROM: CbmRomId = "vic20-basic-901486-01";

/** The machine registry's models, in the profiles' order (the first is the default) */
export const VIC20_MODELS: MachineModel[] = VIC20_PROFILES.map((p) => ({ modelId: p.modelId, displayName: p.displayName, config: {} }));

/** A model's profile; an unknown or missing id is the PAL VIC-20 */
export function vic20ProfileOf(modelId?: string): Vic20Profile {
  return VIC20_PROFILES.find((p) => p.modelId === modelId) ?? VIC20_PROFILES[0];
}

/** A model's timing */
export function vic20TimingOf(modelId?: string): Vic20Timing {
  return VIC20_TIMINGS[vic20ProfileOf(modelId).timing];
}
