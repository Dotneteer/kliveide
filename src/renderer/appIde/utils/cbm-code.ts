import type { CbmSegment } from "@common/commodore/basicProgram";
import { describeC64PlacementProblem, isC64PlacementProblem, placeC64Code } from "@common/commodore/codePlacement";
import type { CbmRunMachine } from "@common/commodore/programFiles";
import { describeVic20PlacementProblem, isVic20PlacementProblem, placeVic20Code } from "@common/commodore/vic20CodePlacement";
import { writeViceLabels } from "@common/commodore/viceLabels";
import { t } from "@common/i18n/i18n";
import { MC_VIC20_RAM, MI_C64, MI_VIC20 } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { MEDIA_C64_CARTRIDGE, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { vic20RamBlocks } from "@emu/machines/commodore/vic20/vic20MachineInfo";

import { c64ExportFile, c64RunCartridgeFile } from "./c64-code";
import { vic20ExportFile, vic20RunCartridgeFile } from "./vic20-code";

/*
 * The Commodore machines whose code Run starts and Export Code writes, for the commands that treat them alike. Each machine's
 * rules are its own: `c64-code.ts`, `vic20-code.ts`.
 */

export type FileOrError = { data: Uint8Array } | { error: string };

/** The formats that hold the program; `lbl` holds the build's labels */
export type CbmProgramFormat = "prg" | "d64" | "tap" | "crt";

type CbmBuild = { segments: CbmSegment[]; entryAddress?: number };

export type CbmTarget = {
  machine: CbmRunMachine;
  /** The Klive 6502 assembler's model ID (`CbmModelType`, a const enum of the main process) */
  modelType: number;
  /** The media id of its expansion port */
  cartridgeMedia: string;
  /** Why Run cannot put the build on the machine with this configuration, or undefined */
  placementProblem: (build: CbmBuild, config: MachineConfigSet | undefined) => string | undefined;
  exportFile: (format: CbmProgramFormat, build: CbmBuild, name: string) => FileOrError;
  /** The cartridge Run as cartridge puts into the port: refused when nothing would start it */
  runCartridgeFile: (segments: CbmSegment[], name: string) => FileOrError;
  /** The refusal of a format of another machine */
  formatProblem: (format: string) => string;
};

const C64_TARGET: CbmTarget = {
  machine: MI_C64,
  modelType: 101,
  cartridgeMedia: MEDIA_C64_CARTRIDGE,
  placementProblem: (build) => {
    const placement = placeC64Code(build.segments, build.entryAddress);
    return isC64PlacementProblem(placement) ? describeC64PlacementProblem(placement) : undefined;
  },
  exportFile: c64ExportFile,
  runCartridgeFile: c64RunCartridgeFile,
  formatProblem: (format) => t("commands.compile.c64Format", { format })
};

const VIC20_TARGET: CbmTarget = {
  machine: MI_VIC20,
  modelType: 102,
  cartridgeMedia: MEDIA_VIC20_CARTRIDGE,
  placementProblem: (build, config) => {
    const placement = placeVic20Code(build.segments, build.entryAddress, vic20RamBlocks(config?.[MC_VIC20_RAM]));
    return isVic20PlacementProblem(placement) ? describeVic20PlacementProblem(placement) : undefined;
  },
  exportFile: vic20ExportFile,
  runCartridgeFile: vic20RunCartridgeFile,
  formatProblem: (format) => t("commands.compile.vic20Format", { format })
};

const TARGETS = [C64_TARGET, VIC20_TARGET];

/** The Commodore machine running now, or undefined */
export function cbmTargetOfMachine(machineId: string | undefined): CbmTarget | undefined {
  return TARGETS.find((target) => target.machine === machineId);
}

/** The machine a build is for: its `.model`, or with none the machine running now */
export function cbmTargetOfBuild(modelType: number | undefined, machineId: string | undefined): CbmTarget | undefined {
  return modelType === undefined ? cbmTargetOfMachine(machineId) : TARGETS.find((target) => target.modelType === modelType);
}

/** Why a build cannot be exported in a format, or undefined for its own formats and Intel HEX */
export function cbmFormatProblem(target: CbmTarget, format: string | undefined): string | undefined {
  return !format || ["prg", "d64", "tap", "crt", "lbl", "hex"].includes(format) ? undefined : target.formatProblem(format);
}

/**
 * The build's labels as a VICE label file (step 7o, D-7.18): `al C:0801 .start`, sorted by address, what VICE's
 * `-moncommands` and its monitor's `load_labels` read
 * @param labels The build's code labels (`compilationLabels`)
 */
export function cbmLabelFile(labels: readonly { name: string; address: number }[]): { text: string } | { error: string } {
  if (!labels.length) return { error: t("commands.compile.c64NoLabels") };
  return { text: writeViceLabels(labels) };
}
