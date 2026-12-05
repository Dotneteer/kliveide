import type { MachineModel } from "@common/machines/info-types";
import type { CbmRomId } from "@common/commodore/cbmRoms";

import {
  C64_CHIP_6567R56A,
  C64_CHIP_6567R8,
  C64_CHIP_6569,
  C64_CHIP_6569R1,
  C64_CHIP_6572,
  C64_CHIP_8562,
  C64_CHIP_8565,
  C64_TIMINGS,
  type C64Timing,
  type C64TimingId
} from "./c64MachineInfo";

/*
 * The C64's models (`dev/plans/commodore/C64.md` §2 and §11, D-8.2; ids, names and chips the author's of 2026-12-05).
 * A model is a profile: each field is one constant the host gives the core at power-on. What the core derives from
 * the VIC-II itself is not repeated here: the clock, the mains frequency for the TOD, the glue logic (the C64C's
 * custom IC comes with the 8565/8562) and the board's SID (an 8580 with the HMOS VIC-IIs, `c64Init`).
 */

/** A C64 model's profile */
export type C64Profile = {
  modelId: string;
  /** The model's name in Select Machine and the Machine menu (a product name: not translated) */
  displayName: string;
  /** The VIC-II (`C64_CHIP_*`, `c64Init`'s ids) */
  chip: number;
  /** Its part number, for the hardware sheet */
  vicName: string;
  timing: C64TimingId;
  /** The CIAs: the new 6526A/8521 (C64C, C64GS) or the old 6526 (`c64SetCiaModel`) */
  newCia: boolean;
  /** The SID the board carries (the core picks it from the chip; for the hardware sheet) */
  sid: "6581" | "8580";
  /** The CPU's part number (the C64C's board has the 8500, the HMOS 6510) */
  cpuName: string;
  kernal: CbmRomId;
};

export const C64_PROFILES: readonly C64Profile[] = [
  {
    modelId: "c64-pal",
    displayName: "Commodore 64 (PAL)",
    chip: C64_CHIP_6569,
    vicName: "6569",
    timing: "pal",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "c64-kernal-901227-03"
  },
  {
    modelId: "c64-ntsc",
    displayName: "Commodore 64 (NTSC)",
    chip: C64_CHIP_6567R8,
    vicName: "6567R8",
    timing: "ntsc",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "c64-kernal-901227-03"
  },
  {
    modelId: "c64-pal-old",
    displayName: "Commodore 64, 1982 (PAL)",
    chip: C64_CHIP_6569R1,
    vicName: "6569R1",
    timing: "pal",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "c64-kernal-901227-02"
  },
  {
    modelId: "c64-ntsc-old",
    displayName: "Commodore 64, 1982 (NTSC)",
    chip: C64_CHIP_6567R56A,
    vicName: "6567R56A",
    timing: "ntscOld",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "c64-kernal-901227-01"
  },
  {
    modelId: "c64c-pal",
    displayName: "Commodore 64C (PAL)",
    chip: C64_CHIP_8565,
    vicName: "8565",
    timing: "pal",
    newCia: true,
    sid: "8580",
    cpuName: "MOS 8500",
    kernal: "c64-kernal-901227-03"
  },
  {
    modelId: "c64c-ntsc",
    displayName: "Commodore 64C (NTSC)",
    chip: C64_CHIP_8562,
    vicName: "8562",
    timing: "ntsc",
    newCia: true,
    sid: "8580",
    cpuName: "MOS 8500",
    kernal: "c64-kernal-901227-03"
  },
  {
    modelId: "sx64",
    displayName: "SX-64",
    chip: C64_CHIP_6569,
    vicName: "6569",
    timing: "pal",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "sx64-kernal-251104-04"
  },
  {
    modelId: "c64gs",
    displayName: "C64 Games System",
    chip: C64_CHIP_8565,
    vicName: "8565",
    timing: "pal",
    newCia: true,
    sid: "8580",
    cpuName: "MOS 8500",
    kernal: "c64gs-kernal-390852-01"
  },
  {
    modelId: "c64-drean",
    displayName: "Drean Commodore 64 (PAL-N)",
    chip: C64_CHIP_6572,
    vicName: "6572",
    timing: "palN",
    newCia: false,
    sid: "6581",
    cpuName: "MOS 6510",
    kernal: "c64-kernal-901227-03"
  }
];

/** The machine registry's models, in the profiles' order (the first is the default) */
export const C64_MODELS: MachineModel[] = C64_PROFILES.map((p) => ({ modelId: p.modelId, displayName: p.displayName, config: {} }));

/** A model's profile; an unknown or missing id (a session from before the models) is the PAL C64 */
export function c64ProfileOf(modelId?: string): C64Profile {
  return C64_PROFILES.find((p) => p.modelId === modelId) ?? C64_PROFILES[0];
}

/** A model's timing */
export function c64TimingOf(modelId?: string): C64Timing {
  return C64_TIMINGS[c64ProfileOf(modelId).timing];
}
