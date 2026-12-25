import { buildExportDisk } from "@common/diskfs/diskExport";
import { DiskFsError } from "@common/diskfs/types";
import type {
  BinarySegment,
  CompilerOutput,
  InjectableOutput,
  KliveCompilerOutput
} from "@abstractions/CompilerInfo";
import { compilationLabels } from "@common/profile/routineMap";
import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";
import type { CodeToInject, UnitTestDebugInfo } from "@abstractions/CodeToInject";
import { TapeDataBlock } from "@common/structs/TapeDataBlock";

import {
  IdeCommandBase,
  commandError,
  commandSuccess,
  commandSuccessWith,
  toHexa2,
  toHexa4
} from "@renderer/appIde/services/ide-commands";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { BinaryReader } from "@utils/BinaryReader";
import { TapReader } from "@emu/machines/tape/TapReader";
import { TzxReader } from "@emu/machines/tape/TzxReader";
import { createAutoStartBlock, createTapeBlocks, setTapeCheckSum } from "./spectrumTapeBlocks";
import { BinaryWriter } from "@utils/BinaryWriter";
import { TzxHeader } from "@emu/machines/tape/TzxHeader";
import { TzxStandardSpeedBlock } from "@emu/machines/tape/TzxStandardSpeedBlock";
import {
  incInjectionVersionAction,
  setProjectDebuggingAction
} from "@common/state/actions";
import { CommandArgumentInfo } from "@renderer/abstractions/IdeCommandInfo";
import { isInterface1Machine } from "@common/machines/interface1";
import { hasSourceLevelDebug, isBasicProgramOutput, isInjectableCompilerOutput } from "@renderer/appIde/utils/compiler-utils";
import { basicProgramStartedMessage, basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { BASIC_EXPORT_FORMATS, basicProgramExportFile, type BasicExportFormat } from "@common/basic/basicProgramExport";
import { nexFileNameOf, sdCardNexName } from "@renderer/appIde/utils/nex-file-name";
import { createSourceDebugSidecar, sidecarProgramOf, sourceDebugSidecarPath } from "@common/utils/source-debug-sidecar";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { getMachineName, machineRegistry } from "@common/machines/machine-registry";
import { MF_INJECT_SUPPORT, MI_Z88, MI_ZX80, MI_ZX81, MI_HT1080Z, MI_TVC, MI_ZXNEXT, MI_ENTERPRISE, MI_SAM_COUPE, MI_C64, MI_SOUTHERN_CROSS, MI_TEC1, MI_TEC1G, MI_MBC2, MC_MBC2_RUN, MI_RC2014 } from "@common/machines/constants";
import {
  zx8081ExportFile,
  zx8081ExportFormatOf,
  zx8081InjectionProblem
} from "@renderer/appIde/utils/zx8081-code";
import { NexFileWriter } from "@main/z80-compiler/nex-file-writer";
import type { IOutputBuffer } from "@renderer/appIde/ToolArea/abstractions";
import {
  buildDiagnosticsValue,
  compileCode,
  modelTypeToMachineType
} from "@renderer/appIde/utils/compile-code";
import { t } from "@common/i18n/i18n";
import { getGlobalSetting } from "@renderer/core/RendererProvider";
import { SETTING_IDE_FOCUS_EMU_ON_RUN } from "@common/settings/setting-const";
import {
  describeHt1080zPlacementProblem,
  isHt1080zPlacementProblem,
  placeHt1080zCode
} from "@common/ht1080z/codePlacement";
import { describeTvcPlacementProblem, isTvcPlacementProblem, placeTvcCode } from "@common/tvc/codePlacement";
import { describeC64PlacementProblem, isC64PlacementProblem, placeC64Code } from "@common/commodore/codePlacement";
import { CbmModelType } from "@main/m6502-compiler/CbmModelTypes";
import { resolveHt1080zHardware } from "@emu/machines/ht1080z/ht1080zMachineInfo";
import { ht1080zExportFile, ht1080zExportFormatOf, ht1080zFormatProblem } from "../utils/ht1080z-code";
import { tvcExportFile, tvcExportFormatOf, tvcFormatProblem } from "../utils/tvc-code";
import { epExportFile, epExportFormatOf, epFormatProblem } from "../utils/ep-code";
import { scExportFormatOf, scFormatProblem, scPlacementProblem } from "../utils/sc-code";
import { tec1ExportFormatOf, tec1FormatProblem, tec1PlacementProblem } from "../utils/tec1-code";
import { mbc2ExportFile, mbc2ExportFormatOf, mbc2FormatProblem, type Mbc2ExportFormat } from "../utils/mbc2-code";
import { isRc2014Build, rc2014ExportFile, rc2014FormatProblem, type Rc2014ExportFormat } from "../utils/rc2014-code";
import { rc2014ProfileOf, rc2014RomSizeOf, rc2014RunsUnderCpm } from "@emu/machines/rc2014/rc2014Profiles";
import { describeRc2014PlacementProblem, isRc2014PlacementProblem, placeRc2014Code, rc2014ComImage, rc2014RunRefusal } from "@common/rc2014/codePlacement";
import { describeMbc2PlacementProblem, isMbc2PlacementProblem, mbc2ComImage, placeMbc2Code } from "@common/mbc2/codePlacement";
import { tec1gExportFormatOf, tec1gFormatProblem, tec1gPlacementProblem } from "../utils/tec1g-code";
import { describeEpPlacementProblem, isEpPlacementProblem, placeEpCode } from "@common/enterprise/codePlacement";
import { describeSamPlacementProblem, isSamPlacementProblem, placeSamCode } from "@common/samcoupe/codePlacement";
import {
  describeScPlacementProblem,
  describeScStackAreaUse,
  isScPlacementProblem,
  placeScCode
} from "@common/southernCross/codePlacement";
import {
  describeTec1PlacementProblem,
  describeTec1StackAreaUse,
  isTec1PlacementProblem,
  placeTec1Code,
  tec1PlacementOptionsOf
} from "@common/tec1/codePlacement";
import {
  describeTec1gPlacementProblem,
  describeTec1gStackAreaUse,
  isTec1gPlacementProblem,
  placeTec1gCode,
  tec1gPlacementOptionsOf
} from "@common/tec1g/codePlacement";
import { samExportFile, samExportFormatOf, samFormatProblem } from "../utils/sam-code";
import {
  c64ExportFile,
  c64ExportFormatOf,
  c64FormatProblem,
  c64LabelFile,
  c64RunCartridgeFile
} from "../utils/c64-code";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import {
  C64_RUN_CARTRIDGE_SUFFIX,
  C64_RUN_FROM_DISK_OPTION,
  c64RunsAsCartridge,
  c64RunsFromDisk,
  type C64CartridgeRunInfo
} from "@common/commodore/programFiles";

const EXPORT_FILE_FOLDER = "KliveExports";

export type CodeInjectionType = "inject" | "run" | "debug";

export class KliveBuildCommand extends IdeCommandBase {
  readonly id = "klive.build";
  get description() {
    return t("commands.compile.build.description");
  }
  readonly usage = "klive.build";
  readonly aliases = ["kl.b"];
  //readonly noInteractiveUsage = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const compileResult = await compileCode(context);
    if (compileResult.message) {
      return commandError(compileResult.message);
    }

    return commandSuccessWith(t("commands.compile.compiled"));
  }
}

export class KliveCompileCommand extends IdeCommandBase {
  readonly id = "klive.compile";
  get description() {
    return t("commands.compile.compile.description");
  }
  readonly usage = "klive.compile";
  readonly aliases = ["kl.co"];
  readonly noInteractiveUsage = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const compileResult = await compileCode(context);
    return compileResult.message
      ? commandError(compileResult.message)
      : commandSuccessWith(t("commands.compile.compiled"));
  }
}

export class KliveInjectCodeCommand extends IdeCommandBase {
  readonly id = "klive.inject";
  get description() {
    return t("commands.compile.inject.description");
  }
  readonly usage = "klive.inject";
  readonly aliases = ["kl.inj"];
  readonly noInteractiveUsage = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    return await injectCode(context, "inject");
  }
}

export class KliveRunCodeCommand extends IdeCommandBase {
  readonly id = "klive.run";
  get description() {
    return t("commands.compile.run.description");
  }
  readonly usage = "klive.run";
  readonly aliases = ["kl.r"];
  readonly noInteractiveUsage = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    context.store.dispatch(setProjectDebuggingAction(false), "ide");
    const result = await injectCode(context, "run");
    return result;
  }
}

/**
 * Runs the build from drive 8 once, whatever the project's `c64.runFromDisk` (IDE_INTEGRATION.md step 7l): the
 * D64 export goes into the drive, and LOAD"*",8,1 loads it through the true drive
 */
export class KliveRunFromDiskCommand extends IdeCommandBase {
  readonly id = "klive.rundisk";
  get description() {
    return t("commands.compile.runDisk.description");
  }
  readonly usage = "klive.rundisk";
  readonly aliases = ["kl.rdisk"];

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    if (context.store.getState().emulatorState?.machineId !== MI_C64) {
      return commandError(t("commands.compile.runDisk.notC64"));
    }
    context.store.dispatch(setProjectDebuggingAction(false), "ide");
    return await injectCode(context, "run", undefined, { c64FromDisk: true });
  }
}

/**
 * Runs the build as a cartridge once, whatever the project's `c64.runAsCartridge`: the `.crt` export goes into the
 * expansion port and the machine powers on with it
 */
export class KliveRunAsCartridgeCommand extends IdeCommandBase {
  readonly id = "klive.runcart";
  get description() {
    return t("commands.compile.runCart.description");
  }
  readonly usage = "klive.runcart";
  readonly aliases = ["kl.rcart"];

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    if (context.store.getState().emulatorState?.machineId !== MI_C64) {
      return commandError(t("commands.compile.runCart.notC64"));
    }
    context.store.dispatch(setProjectDebuggingAction(false), "ide");
    return await injectCode(context, "run", undefined, { c64AsCartridge: true });
  }
}

export class KliveDebugCodeCommand extends IdeCommandBase {
  readonly id = "klive.debug";
  get description() {
    return t("commands.compile.debug.description");
  }
  readonly usage = "klive.debug";
  readonly aliases = ["kl.rd"];
  readonly noInteractiveUsage = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    context.store.dispatch(setProjectDebuggingAction(true), "ide");
    return await injectCode(context, "debug");
  }
}

type ExportCommandArgs = {
  filename: string;
  "-n"?: string;
  "-f"?: string;
  "-as"?: boolean;
  "-p"?: boolean;
  "-c"?: boolean;
  "-b"?: number;
  "-sb"?: boolean;
  "-addr"?: number;
  "-scr"?: string;
  "-bank"?: number;
};

export class ExportCodeCommand extends IdeCommandBase<ExportCommandArgs> {
  readonly id = "expc";
  get description() {
    return t("commands.compile.export.description");
  }
  readonly usage =
    "expc filename [-n name] [-f tap|tzx|hex|nex|dsk|trd|mdr|p|o|cmd|cas|mgt|bin|com|prg|d64|epr] [-as] [-p] [-c] [-b border] [-sb] [-addr address] [-scr screenfile] [-bank rombank]";

  readonly argumentInfo: CommandArgumentInfo = {
    mandatory: [{ name: "filename" }],
    commandOptions: ["-as", "-p", "-c", "-sb"],
    namedOptions: [
      { name: "-n" },
      { name: "-f" },
      { name: "-as" },
      { name: "-b", type: "number", minValue: 0, maxValue: 7 },
      { name: "-addr", type: "number", minValue: 16384, maxValue: 65535 },
      { name: "-scr", type: "string" },
      { name: "-bank", type: "number", minValue: 0, maxValue: 7 }
    ]
  };

  readonly requiresProject = true;

  async execute(context: IdeCommandContext, args: ExportCommandArgs): Promise<IdeCommandResult> {
    // --- Compile before export
    const { message, result } = await compileCode(context);
    const errorNo = result?.errors?.length ?? 0;
    if (message) {
      if (!result) {
        return commandError(message);
      }
      if (errorNo > 0) {
        await context.service.ideCommandsService.executeCommand("outp build");
        return commandError(t("commands.compile.failedWithErrors"), buildDiagnosticsValue(result));
      }
    }

    // --- A Sinclair BASIC listing has no code segments; exportCompiledCode writes it as a program file
    if (!isBasicProgramOutput(result) && !isInjectableCompilerOutput(result)) {
      return commandError(t("commands.compile.notInjectable"));
    }

    return this.exportCompiledCode(context, result, args);
  }

  async exportCompiledCode(
    context: IdeCommandContext,
    output: KliveCompilerOutput,
    args: ExportCommandArgs
  ): Promise<IdeCommandResult> {
    // --- A Microdrive cartridge is only for a machine that can have an Interface 1 (not the +2A/+3)
    if ((args["-f"] ?? exportFormatFromFilename(args.filename, ["mdr"])) === "mdr") {
      const { machineId, modelId, config } = context.store.getState().emulatorState ?? {};
      if (machineId && !isInterface1Machine(machineId, modelId, config)) {
        const machine = getMachineName(machineId, modelId) || getMachineName(machineId) || machineId;
        return commandError(t("commands.compile.mdrNeedsInterface1", { machine }));
      }
    }

    // --- A Sinclair BASIC listing exports as a program file: a tape, or a disk its boot loads (§7)
    if (isBasicProgramOutput(output)) {
      // --- With no `-f`, the file's extension names the format (`expc invaders.mdr` is a cartridge)
      const format = (args["-f"] ?? exportFormatFromFilename(args.filename, BASIC_EXPORT_FORMATS) ?? "tap") as BasicExportFormat;
      if (!BASIC_EXPORT_FORMATS.includes(format)) {
        return commandError(t("commands.compile.sinclairExportFormat", { format, formats: BASIC_EXPORT_FORMATS.join(", ") }));
      }
      const stem = args.filename.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
      const data = basicProgramExportFile(format, {
        name: args["-n"] ?? output.basicProgram.name ?? stem,
        bytes: output.basicProgram.bytes,
        autostart: output.basicProgram.autostart
      });
      try {
        const filePath = await context.mainApi.saveBinaryFile(args.filename, data, `kliveHome:${EXPORT_FILE_FOLDER}`);
        return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
      } catch (err) {
        return commandError(err.toString());
      }
    }

    // --- A C build (z88dk) exports the native file appmake wrote instead of rebuilding it
    // --- (`dev/plans/Z88DK_INTEGRATION_PLAN.md` §7); `.nex` takes the NEX path below, which uses it too
    const z88dkExport = await exportZ88dkArtefact(context, output, args);
    if (z88dkExport) return z88dkExport;

    const emulatorState = context.store.getState().emulatorState;

    // --- HT-1080Z code exports as a .cmd load module or a .cas SYSTEM tape (`HT1080Z_CODE_INJECTION_PLAN.md` D6)
    const htFormat = ht1080zExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId);
    if (htFormat) {
      const htRequested = args["-f"] ?? htFormat;
      const problem = ht1080zFormatProblem(htRequested);
      if (problem) return commandError(problem);
      if (htRequested === "cmd" || htRequested === "cas") {
        const file = ht1080zExportFile(
          htRequested,
          output as CompilerOutput,
          emulatorState?.machineId,
          emulatorState?.config,
          args["-n"] ?? args.filename
        );
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveBinaryFile(args.filename, file.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
    }

    // --- Enterprise code exports as an EXOS `$$APP` .com file (`renderer/appIde/utils/ep-code.ts`)
    const epFormat = epExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId);
    if (epFormat) {
      const epRequested = args["-f"] ?? epFormat;
      const problem = epFormatProblem(epRequested);
      if (problem) return commandError(problem);
      if (epRequested === "com") {
        const file = epExportFile(output as CompilerOutput);
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveBinaryFile(args.filename, file.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
    }

    // --- Southern Cross code exports as Intel HEX, within Run's placement rules (`renderer/appIde/utils/sc-code.ts`)
    if (scExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId)) {
      const problem = scFormatProblem(args["-f"]) ?? scPlacementProblem(output as CompilerOutput);
      if (problem) return commandError(problem);
      return await saveIntelHexFile(context, args.filename, output);
    }

    // --- TEC-1 code exports as Intel HEX, within Run's placement rules for the monitor (`renderer/appIde/utils/tec1-code.ts`)
    if (tec1ExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId)) {
      const machine = emulatorState?.machineId === MI_TEC1 ? emulatorState : undefined;
      const problem = tec1FormatProblem(args["-f"]) ?? tec1PlacementProblem(output as CompilerOutput, machine);
      if (problem) return commandError(problem);
      return await saveIntelHexFile(context, args.filename, output);
    }

    // --- TEC-1G code exports as Intel HEX, within Run's placement rules for the monitor (`renderer/appIde/utils/tec1g-code.ts`)
    if (tec1gExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId)) {
      const machine = emulatorState?.machineId === MI_TEC1G ? emulatorState : undefined;
      const problem = tec1gFormatProblem(args["-f"]) ?? tec1gPlacementProblem(output as CompilerOutput, machine);
      if (problem) return commandError(problem);
      return await saveIntelHexFile(context, args.filename, output);
    }

    // --- RC2014 code exports as Intel HEX for its monitor, or as a ROM chip's image (`renderer/appIde/utils/rc2014-code.ts`)
    if (isRc2014Build((output as CompilerOutput).modelType, emulatorState?.machineId)) {
      const problem = rc2014FormatProblem(args["-f"]);
      if (problem) return commandError(problem);
      const file = rc2014ExportFile((args["-f"] ?? "hex") as Rc2014ExportFormat, output as CompilerOutput, {
        bank: args["-bank"],
        modelId: emulatorState?.machineId === MI_RC2014 ? emulatorState.modelId : undefined
      });
      if ("error" in file) return commandError(file.error);
      try {
        const folder = `kliveHome:${EXPORT_FILE_FOLDER}`;
        const filePath =
          "text" in file
            ? await context.mainApi.saveTextFile(args.filename, file.text, folder)
            : await context.mainApi.saveBinaryFile(args.filename, file.data, folder);
        return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
      } catch (err) {
        return commandError(err.toString());
      }
    }

    // --- Z80-MBC2 code exports as Intel HEX for iLoad, as AUTOBOOT.BIN or as a CP/M `.COM` (`renderer/appIde/utils/mbc2-code.ts`)
    if (mbc2ExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId)) {
      const problem = mbc2FormatProblem(args["-f"]);
      if (problem) return commandError(problem);
      const file = mbc2ExportFile((args["-f"] ?? "hex") as Mbc2ExportFormat, output as CompilerOutput);
      if ("error" in file) return commandError(file.error);
      try {
        const folder = `kliveHome:${EXPORT_FILE_FOLDER}`;
        const filePath =
          "text" in file
            ? await context.mainApi.saveTextFile(args.filename, file.text, folder)
            : await context.mainApi.saveBinaryFile(args.filename, file.data, folder);
        return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
      } catch (err) {
        return commandError(err.toString());
      }
    }

    // --- SAM Coupé code exports as an .mgt disk with a CODE file, or as raw bytes (`renderer/appIde/utils/sam-code.ts`)
    const samFormat = samExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId);
    if (samFormat) {
      const samRequested = args["-f"] ?? samFormat;
      const problem = samFormatProblem(samRequested);
      if (problem) return commandError(problem);
      if (samRequested === "mgt" || samRequested === "bin") {
        const file = samExportFile(samRequested, output as CompilerOutput, args["-n"] ?? args.filename);
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveBinaryFile(args.filename, file.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
    }

    // --- C64 code exports as a .prg, as a .d64 with that PRG on it, or as a .tap in the KERNAL's format
    // --- (`renderer/appIde/utils/c64-code.ts`)
    const c64Format = c64ExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId);
    if (c64Format) {
      const c64Requested = args["-f"] ?? c64Format;
      const problem = c64FormatProblem(c64Requested);
      if (problem) return commandError(problem);
      // --- The build's labels for VICE's monitor (step 7o): a text file, not the program
      if (c64Requested === "lbl") {
        const file = c64LabelFile(compilationLabels(output as Parameters<typeof compilationLabels>[0], emulatorState?.machineId));
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveTextFile(args.filename, file.text, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
      if (c64Requested === "prg" || c64Requested === "d64" || c64Requested === "tap" || c64Requested === "crt") {
        const file = c64ExportFile(c64Requested, output as CompilerOutput, args["-n"] ?? args.filename);
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveBinaryFile(args.filename, file.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
    }

    // --- TVC code exports as a .cas program file that LOAD runs (`renderer/appIde/utils/tvc-code.ts`)
    const tvcFormat = tvcExportFormatOf((output as CompilerOutput).modelType, emulatorState?.machineId);
    if (tvcFormat) {
      const tvcRequested = args["-f"] ?? tvcFormat;
      const problem = tvcFormatProblem(tvcRequested);
      if (problem) return commandError(problem);
      if (tvcRequested === "cas") {
        const file = tvcExportFile(output as CompilerOutput);
        if ("error" in file) return commandError(file.error);
        try {
          const filePath = await context.mainApi.saveBinaryFile(args.filename, file.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
          return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
        } catch (err) {
          return commandError(err.toString());
        }
      }
    }

    // --- A ZX80/ZX81 program exports as the machine's own program file (`dev/ai/zx8081.md`, "Machine code decisions", D8)
    const zxFormat = zx8081ExportFormatOf(
      (output as CompilerOutput).modelType,
      emulatorState?.machineId,
      emulatorState?.config
    );
    const format = args["-f"] ?? zxFormat;
    if (format === "p" || format === "o") {
      const file = zx8081ExportFile(
        format,
        output as CompilerOutput,
        emulatorState?.machineId,
        emulatorState?.config,
        !!args["-as"]
      );
      if ("error" in file) return commandError(file.error);
      try {
        const filePath = await context.mainApi.saveBinaryFile(
          args.filename,
          file.data,
          `kliveHome:${EXPORT_FILE_FOLDER}`
        );
        return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
      } catch (err) {
        return commandError(err.toString());
      }
    }
    if (zxFormat && format !== "hex") {
      return commandError(
        t("commands.compile.zx8081Format", { machine: zxFormat === "p" ? "ZX81" : "ZX80", format: zxFormat })
      );
    }

    // --- Check if this is a NEX file export (based on explicit format or .savenex pragma)
    // --- Respect explicit format choice: only use NEX if format is "nex" or if no format is specified and nexConfig exists
    if (args["-f"] === "nex" || ((output as CompilerOutput).nexConfig && !args["-f"])) {
      return await this.exportNexFile(context, output, args);
    }

    if (args["-f"] == "hex") {
      return await saveIntelHexFile(context, args.filename, output);
    }

    // --- Check for screen file error
    let scrContent: Uint8Array;
    const screenFile = args["-scr"];
    let screenFileType = 0;
    if (screenFile) {
      // --- Check the validity of the screen file
      scrContent = (await context.service.projectService.readFileContent(
        screenFile,
        true
      )) as Uint8Array;
      context.service.projectService.forgetFile(screenFile);
      screenFileType = checkScreenFileType(scrContent);
      if (!screenFileType) {
        return commandError(t("commands.compile.invalidScreenFile", { file: screenFile }));
      }
    }

    // --- A bootable disk (`dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md` B6): the code files and a
    // --- BASIC loader the machine's own boot runs - `DISK` on a +3, `boot` under TR-DOS, `run` on a
    // --- Microdrive cartridge (MICRODRIVE_PLAN 4.4)
    // --- With no `-f`, a `.dsk`/`.trd`/`.mdr` file name asks for that disk, not a tape under its name
    const diskFormat = args["-f"] ?? exportFormatFromFilename(args.filename, ["dsk", "trd", "mdr"]);
    if (diskFormat === "dsk" || diskFormat === "trd" || diskFormat === "mdr") {
      const screen =
        screenFileType === 1
          ? scrContent
          : screenFileType === 2
            ? scrContent.slice(128)
            : screenFileType === 3
              ? readTapeData(scrContent)?.[1]?.data.slice(1, 6913)
              : undefined;
      const compiled = output as CompilerOutput;
      try {
        const image = buildExportDisk(diskFormat, {
          name: args["-n"] ?? args.filename.replace(/^.*[\\/]/, ""),
          segments: compiled.segments,
          entryAddress:
            args["-addr"] ?? compiled.exportEntryAddress ?? compiled.entryAddress ?? compiled.segments[0].startAddress,
          clear: !!args["-c"],
          border: args["-b"],
          screen: screen?.length === 6912 ? screen : undefined
        });
        const filePath = await context.mainApi.saveBinaryFile(args.filename, image, `kliveHome:${EXPORT_FILE_FOLDER}`);
        return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
      } catch (err) {
        return commandError(err instanceof DiskFsError ? t("commands.compile.diskExportBanked") : String(err));
      }
    }

    // --- Step #6: Create code segments
    const codeBlocks = createTapeBlocks(output as InjectableOutput, args);
    let screenBlocks: Uint8Array[] | undefined;
    if (screenFile) {
      switch (screenFileType) {
        case 1:
          screenBlocks = createScreenDataBlocks(screenFile, scrContent);
          break;
        case 2:
          screenBlocks = createScreenDataBlocks(screenFile, scrContent.slice(128));
          break;
        case 3:
          const blocks = readTapeData(scrContent);
          if (blocks) {
            screenBlocks = [blocks[0].data, blocks[1].data];
          }
          break;
      }
    }

    // --- Step #7: Create Auto Start header block, if required
    const blocksToSave: Uint8Array[] = [];

    // --- A compiler that writes its own tape (a banked Boriel BASIC program, whose loader must page
    // --- the banks as its runtime expects) hands over the tape's bytes: they are saved as they are
    const prebuiltTape = (output as { prebuiltTape?: number[] }).prebuiltTape;
    if (prebuiltTape) {
      const blocks = readTapeData(new Uint8Array(prebuiltTape));
      if (!blocks) return commandError(t("commands.compile.prebuiltTapeUnreadable"));
      const ignored = ["-as", "-n", "-b", "-scr", "-c", "-p", "-sb", "-addr"].filter((o) => {
        const value = (args as Record<string, unknown>)[o];
        return value !== undefined && value !== false;
      });
      if (ignored.length) {
        context.output.color("yellow");
        context.output.writeLine(
          t("commands.compile.prebuiltTapeIgnored", { options: ignored.join(", "), count: ignored.length })
        );
        context.output.resetStyle();
      }
      blocksToSave.push(...blocks.map((b) => b.data));
      return await saveDataBlocks();
    }
    let address = args["-addr"];
    if (address === undefined) {
      address =
        (output as CompilerOutput).exportEntryAddress ??
        (output as CompilerOutput).entryAddress ??
        (output as CompilerOutput).segments[0].startAddress;
    }

    if (args["-as"]) {
      const autoStartBlocks = createAutoStartBlock(output as CompilerOutput, args, address);
      blocksToSave.push(...autoStartBlocks);

      // --- Step #8: Save all the blocks
      if (screenBlocks) {
        blocksToSave.push(...screenBlocks);
      }
    }

    blocksToSave.push(...codeBlocks);
    return await saveDataBlocks();

    // --- Reads tape data from the specified contents
    function readTapeData(contents: Uint8Array): TapeDataBlock[] | null {
      let dataBlocks: TapeDataBlock[] = [];
      try {
        const reader = new BinaryReader(contents);
        const tzxReader = new TzxReader(reader);
        let result = tzxReader.readContent();
        if (result) {
          reader.seek(0);
          const tapReader = new TapReader(reader);
          result = tapReader.readContent();
          if (result) {
            // --- Not a TZX or a TAP file
            return null;
          } else {
            dataBlocks = tapReader.dataBlocks;
          }
        } else {
          dataBlocks = tzxReader.dataBlocks.map((b) => b.getDataBlock()).filter((b) => b);
        }
        return dataBlocks;
      } catch {
        return null;
      }
    }

    function checkScreenFileType(contents: Uint8Array): number {
      // --- Check for 6912 bytes
      if (contents.length === 6912) {
        // --- Standard screen file
        return 1;
      }

      if (contents.length === 7040) {
        return 2;
      }

      // --- Try to read a .TZX file
      const dataBlocks = readTapeData(contents);
      if (!dataBlocks) {
        return 0;
      }

      // --- Block lengths should be 19 and 6914
      var header = dataBlocks[0].data;
      if (header.length !== 19 || dataBlocks[1].data.length != 6914) {
        // --- Problem with block length
        return 0;
      }

      // --- Test header bytes
      return header[0] === 0x00 &&
        header[1] == 0x03 && // --- Code header
        header[12] == 0x00 &&
        header[13] == 0x1b && // --- Length: 0x1B00
        header[14] == 0x00 &&
        header[15] == 0x40 // --- Address: 0x4000
        ? 3
        : 0;
    }

    function createScreenDataBlocks(filename: string, contents: Uint8Array): Uint8Array[] {
      // --- Create a ZX Spectrum Tape header
      const segments = filename.split("/");
      const header = new Uint8Array(19);
      header[0] = 0x00; // --- Header ID
      header[1] = 0x03; // --- Code block

      // --- Copy the first (up to 10) characters of the filename into the tape header
      const name = segments[segments.length - 1].slice(0, 10).padEnd(10, " ");
      for (let i = 0; i < 10; i++) {
        header[2 + i] = name.charCodeAt(i);
      }
      header[12] = 0x00; // --- Length LSB
      header[13] = 0x1b; // --- Length MSB
      header[14] = 0x00; // --- Param1 LSB
      header[15] = 0x40; // --- Param1 MSB
      header[16] = 0x00; // --- Param2 LSB
      header[17] = 0x80; // --- Param2 MSB
      setTapeCheckSum(header);

      // --- Create a new Uint8Array starting with 0xff and followed by the contents
      const screenData = new Uint8Array(contents.length + 2);
      screenData[0] = 0xff;
      screenData.set(contents, 1);
      setTapeCheckSum(screenData);

      return [header, screenData];
    }

    // --- Saves an Intel HEX file
    async function saveIntelHexFile(
      context: IdeCommandContext,
      filename: string,
      output: KliveCompilerOutput
    ): Promise<IdeCommandResult> {
      const rowLen = 0x10;
      let hexOut = "";

      for (const segment of (output as InjectableOutput).segments) {
        var offset = 0;
        while (offset + rowLen < segment.emittedCode.length) {
          // --- Write an entire data row
          writeDataRecord(segment, offset, rowLen);
          offset += rowLen;
        }

        // --- Write the left of the data row
        var leftBytes = segment.emittedCode.length - offset;
        writeDataRecord(segment, offset, leftBytes);
      }

      // --- Write End-Of-File record
      hexOut += ":00000001FF";

      // --- Save the data to a file
      try {
        const path = await context.mainApi.saveTextFile(
          filename,
          hexOut,
          `kliveHome:${EXPORT_FILE_FOLDER}`
        );
        return commandSuccessWith(t("commands.compile.exported", { file: path }), { file: path });
      } catch (err) {
        return commandError(err.toString());
      }

      // --- Write out a single data record
      function writeDataRecord(segment: BinarySegment, offset: number, bytesCount: number): void {
        if (bytesCount === 0) return;
        var addr = ((segment.xorgValue ?? segment.startAddress) + offset) & 0xffff;
        hexOut += `:${toHexa2(bytesCount)}${toHexa4(addr)}00`; // --- Data record header
        let checksum = bytesCount + (addr >> 8) + (addr & 0xff);
        for (var i = offset; i < offset + bytesCount; i++) {
          var data = segment.emittedCode[i];
          checksum += data;
          hexOut += `${toHexa2(data)}`;
        }
        const chk = (256 - (checksum & 0xff)) & 0xff;
        hexOut += `${toHexa2(chk)}\r\n`;
      }
    }

    // --- Save the collected data blocks
    async function saveDataBlocks(): Promise<IdeCommandResult> {
      const writer = new BinaryWriter();
      try {
        // --- Save data blocks
        if (args["-f"] === "tzx") {
          const header = new TzxHeader();
          header.writeTo(writer);
          for (const block of blocksToSave) {
            const tzxBlock = new TzxStandardSpeedBlock();
            tzxBlock.data = block;
            tzxBlock.dataLength = block.length & 0xffff;
            tzxBlock.writeTo(writer);
          }
        } else {
          for (const block of blocksToSave) {
            writer.writeUint16(block.length & 0xffff);
            writer.writeBytes(block);
          }
        }

        // --- Save the data to a file
        if (args.filename) {
          try {
            const filePath = await context.mainApi.saveBinaryFile(
              args.filename,
              writer.buffer,
              `kliveHome:${EXPORT_FILE_FOLDER}`
            );
            return commandSuccessWith(t("commands.compile.exported", { file: filePath }), { file: filePath });
          } catch (err) {
            return commandError(err.toString());
          }
        }
        return commandSuccess;
      } catch (err) {
        return commandError(err.toString());
      }
    }
  }

  /**
   * Export code as NEX file for ZX Spectrum Next
   */
  async exportNexFile(
    context: IdeCommandContext,
    output: KliveCompilerOutput,
    args: ExportCommandArgs
  ): Promise<IdeCommandResult> {
    try {
      // --- Cast to CompilerOutput since we need to access NEX-specific properties
      const compiledOutput = output as CompilerOutput;

      // --- Ensure we're targeting Next model
      if (compiledOutput.modelType !== SpectrumModelType.Next) {
        return commandError(t("commands.compile.nexNeedsModel"));
      }

      // --- Ensure we have NEX configuration
      if (!compiledOutput.nexConfig) {
        return commandError(t("commands.compile.nexNeedsSavenex"));
      }

      // --- Determine output filename
      const filename = args.filename || compiledOutput.nexConfig.filename;
      if (!filename) {
        return commandError(t("commands.compile.nexNeedsFilename"));
      }

      // --- Get the base directory for resolving relative paths
      const state = context.store.getState();
      const projectRoot = state.project?.folderPath;
      if (!projectRoot) {
        return commandError(t("commands.compile.noProject"));
      }

      // --- A compiler that writes its own NEX (Boriel BASIC's zxbc) hands over the file's bytes
      const prebuiltNex = (output as { prebuiltNex?: number[] }).prebuiltNex;
      if (prebuiltNex) {
        const prebuiltPath = await context.mainApi.saveBinaryFile(
          filename,
          new Uint8Array(prebuiltNex),
          `kliveHome:${EXPORT_FILE_FOLDER}`
        );
        await context.mainApi.copyToSdCard(
          prebuiltPath,
          "_klive/" + sdCardNexName(compiledOutput.nexConfig.filename, prebuiltPath)
        );
        // --- The same debug sidecar Klive BASIC's NEX gets, so `nex-run -d` debugs it at source level
        if (hasSourceLevelDebug(output)) {
          const sidecarFile = await context.mainApi.saveTextFile(
            sourceDebugSidecarPath(prebuiltPath),
            createSourceDebugSidecar(new Uint8Array(prebuiltNex), output.sourceLevelDebug, sidecarProgramOf(output))
          );
          return commandSuccessWith(
            t("commands.compile.prebuiltNexWithSidecar", {
              file: prebuiltPath,
              bytes: prebuiltNex.length,
              sidecar: sidecarFile
            })
          );
        }
        return commandSuccessWith(
          t("commands.compile.prebuiltNex", { file: prebuiltPath, bytes: prebuiltNex.length })
        );
      }

      // --- Generate NEX file data. Problems the writer works around (code it drops or may
      // --- truncate) still produce a file, so they are shown as warnings rather than failing.
      const nexWarnings: string[] = [];
      const nexData = await NexFileWriter.fromAssemblerOutput(
        compiledOutput as any,
        projectRoot,
        async (filename) => await context.mainApi.readBinaryFile(filename),
        (message) => nexWarnings.push(message)
      );
      writeNexWarnings(context.output, nexWarnings);

      // --- Save the NEX file
      const filePath = await context.mainApi.saveBinaryFile(
        filename,
        nexData,
        `kliveHome:${EXPORT_FILE_FOLDER}`
      );

      await context.mainApi.copyToSdCard(
        filePath,
        "_klive/" + sdCardNexName(compiledOutput.nexConfig.filename, filePath)
      );

      // --- Source-level debug info (Klive BASIC, plan §8.5) goes beside the NEX, so `nex-run` can
      // --- debug the file at source level without a rebuild
      let sidecarPath: string | undefined;
      if (hasSourceLevelDebug(output)) {
        sidecarPath = await context.mainApi.saveTextFile(
          sourceDebugSidecarPath(filePath),
          createSourceDebugSidecar(nexData, output.sourceLevelDebug, sidecarProgramOf(output))
        );
      }

      // --- Build summary message
      const bankCount = compiledOutput.segments.filter(
        (s) => s.bank !== undefined && s.bank !== null
      ).length;
      const hasScreens =
        compiledOutput.nexConfig.screens && compiledOutput.nexConfig.screens.length > 0;
      const hasPalette = compiledOutput.nexConfig.paletteFile !== undefined;
      const hasCopper = compiledOutput.nexConfig.copperFile !== undefined;

      // --- One line per fact; the RAM, bank and entry values are invariant figures
      const lines = [
        t("commands.compile.nex.exported", { file: filePath }),
        t("commands.compile.nex.size", { bytes: nexData.length }),
        t("commands.compile.nex.ram", { size: compiledOutput.nexConfig.ramSize }),
        t("commands.compile.nex.banks", { count: bankCount }),
        t("commands.compile.nex.entry", {
          address: `0x${(compiledOutput.nexConfig.entryAddr ?? compiledOutput.entryAddress ?? 0).toString(16).toUpperCase()}`
        })
      ];
      if (hasScreens) lines.push(t("commands.compile.nex.loadingScreen"));
      if (hasPalette) lines.push(t("commands.compile.nex.palette"));
      if (hasCopper) lines.push(t("commands.compile.nex.copper"));
      if (compiledOutput.nexConfig.loadingBar.enabled) lines.push(t("commands.compile.nex.loadingBar"));
      if (sidecarPath) lines.push(t("commands.compile.nex.sidecar", { file: sidecarPath }));
      if (nexWarnings.length > 0) lines.push(t("commands.compile.nex.warnings", { count: nexWarnings.length }));
      const summary = lines.join("\n  ");

      return commandSuccessWith(summary, { file: filePath });
    } catch (err) {
      return commandError(t("commands.compile.nexFailed", { error: err.toString() }));
    }
  }
}

/**
 * Writes the NEX writer's warnings to the build output, styled and marked like the assembler's
 * own warnings.
 *
 * They go to the output rather than into the command's result text because `run` and `debug`
 * export the NEX too and discard that result: written here, the user sees them on every path.
 */
/** The project's build root is a C file (z88dk builds it). */
function isCBuildRoot(context: IdeCommandContext): boolean {
  const roots = context.store.getState().project?.buildRoots ?? [];
  return roots.some((root: string) => /\.c$/i.test(root));
}

/**
 * The native file a z88dk build wrote for the requested format (`tap`, `p`, `o`, `dsk`, `epr`),
 * copied to the export file; undefined when the build is not a z88dk one, or has no such file and
 * Klive's own exporter should make it (`tap`, `tzx`, `hex`, `nex`, `p`, `o`).
 */
async function exportZ88dkArtefact(
  context: IdeCommandContext,
  output: KliveCompilerOutput,
  args: ExportCommandArgs
): Promise<IdeCommandResult | undefined> {
  const artefacts = (output as { z88dkArtefacts?: Record<string, string> }).z88dkArtefacts;
  if (!artefacts) return undefined;
  const requested = (args["-f"] ?? defaultZ88dkExportFormat(artefacts, args.filename) ?? "").toLowerCase();
  const key = ({ tap: "tap", p: "P", o: "O", dsk: "dsk", epr: "epr" } as Record<string, string>)[requested];
  const source = key ? artefacts[key] : undefined;
  if (!source) {
    if (requested === "dsk" || requested === "epr") {
      return commandError(
        t("commands.compile.z88dkNoArtefact", { format: requested, available: Object.keys(artefacts).join(", ") || "-" })
      );
    }
    return undefined;
  }
  const ignored = ["-as", "-n", "-b", "-scr", "-c", "-p", "-sb", "-addr"].filter((o) => {
    const value = (args as Record<string, unknown>)[o];
    return value !== undefined && value !== false;
  });
  if (ignored.length) {
    context.output.color("yellow");
    context.output.writeLine(t("commands.compile.z88dkOptionsIgnored", { options: ignored.join(", "), count: ignored.length }));
    context.output.resetStyle();
  }
  try {
    const bytes = await context.mainApi.readBinaryFile(source);
    const filePath = await context.mainApi.saveBinaryFile(args.filename, bytes, `kliveHome:${EXPORT_FILE_FOLDER}`);
    return commandSuccessWith(t("commands.compile.z88dkExported", { file: filePath, bytes: bytes.length }), { file: filePath });
  } catch (err) {
    return commandError(String(err));
  }
}

/** With no `-f`: the export file's extension, else the one native file the build has (a +3's `.dsk`). */
function defaultZ88dkExportFormat(artefacts: Record<string, string>, filename: string): string | undefined {
  const ext = exportFormatFromFilename(filename, ["tap", "tzx", "hex", "nex", "p", "o", "dsk", "trd", "mdr", "epr"]);
  if (ext) return ext;
  const own = Object.keys(artefacts);
  return own.length === 1 ? own[0].toLowerCase() : undefined;
}

/** The export file's extension (lower case) when it is one of `formats` */
function exportFormatFromFilename<T extends string>(filename: string, formats: readonly T[]): T | undefined {
  const ext = /\.([A-Za-z0-9]+)$/.exec(filename ?? "")?.[1]?.toLowerCase();
  return ext && (formats as readonly string[]).includes(ext) ? (ext as T) : undefined;
}

export function writeNexWarnings(out: IOutputBuffer, warnings: readonly string[]): void {
  for (const warning of warnings) {
    out.severity("warning");
    out.color("yellow");
    out.bold(true);
    out.write(`${t("commands.compile.nexWarningPrefix")} `);
    out.bold(false);
    out.write(warning);
    out.writeLine();
    out.resetStyle();
  }
}

/**
 * Compiles the build root and injects the result into the machine.
 *
 * ## Why this is exported, and why it lives here
 *
 * There were two of these, one per compiler command file, and unlike the two `compileCode`s they
 * had genuinely diverged — seven user-visible differences, both copies reachable from live UI:
 * `ExecutionControls` drives `run`/`debug`, while the document toolbar reaches `klive.inject` and
 * friends through build.ksx. They were merged onto *this* behaviour, so `run` and `debug` now also
 * export a NEX file for ZX Next builds, lock the compiled source list while debugging, and pass the
 * exported path to `runCodeCommand`; they no longer raise a modal for a successful injection or for
 * zero-length output, the command result already says both.
 *
 * It stays in this module rather than moving to `utils/` beside `compileCode` because the NEX step
 * calls `ExportCodeCommand.exportCompiledCode`, which is defined below and is far too entangled to
 * follow it. `CompilerCommand.ts` importing from here is one-directional; the reverse import does
 * not exist.
 *
 * One difference was deliberately left unresolved: the paused-machine check below fires only for
 * ZX Next, where the other copy required a paused machine before any injection. That is a safety
 * rule, not a style choice, and it is being revisited separately.
 */
export async function injectCode(
  context: IdeCommandContext,
  operationType: CodeInjectionType,
  unitTestOf?: (result: KliveCompilerOutput) => UnitTestDebugInfo | string,
  runOptions?: { c64FromDisk?: boolean; c64AsCartridge?: boolean }
): Promise<IdeCommandResult> {
  /*
   * Refused before compiling, not after: there is nothing to do with the output on a machine that
   * cannot take injected code, so building it first only wastes the user's time.
   *
   * The document header hides the Inject button for these machines, but the button is not the only
   * way in — `inject` is a command, reachable from the prompt and from a script — so the rule lives
   * here as well as in the UI. Run and debug deliver the code by whatever route the machine does
   * support: for the Next that is the exported `.nex` file below. A machine with no such route (the
   * Cambridge Z88, whose memory OZ owns) refuses them too, rather than "running" code it never
   * delivered.
   */
  {
    const machineId = context.store.getState().emulatorState?.machineId;
    const machine = machineRegistry.find((mi) => mi.machineId === machineId);
    // --- The Z88 runs a C program (z88dk) as a card application: Run and Debug go on to build it
    const z88CardRoute = machineId === MI_Z88 && operationType !== "inject" && isCBuildRoot(context);
    if (machine && machine.features?.[MF_INJECT_SUPPORT] === false && !z88CardRoute) {
      if (operationType === "inject") {
        return commandError(
          machine.machineId === MI_ZXNEXT
            ? t("commands.compile.noInjectUseRun", { machine: machine.displayName })
            : t("commands.compile.noInject", { machine: machine.displayName })
        );
      }
      if (machine.machineId !== MI_ZXNEXT) {
        return commandError(t("commands.compile.noRoute", { machine: machine.displayName }));
      }
    }
  }

  // --- A debug run builds with the debug profile (plan §8.6): code the debugger can follow exactly
  const { message, result } = await compileCode(context, operationType === "debug" ? "debug" : "build");
  const errorNo = result?.errors?.length ?? 0;
  if (message) {
    if (!result) {
      return commandError(message);
    }
    if (errorNo > 0) {
      await context.service.ideCommandsService.executeCommand("outp build");
      return commandError(t("commands.compile.failedNoInjection"), buildDiagnosticsValue(result));
    }
  }

  // --- A Sinclair BASIC listing: the program goes to PROG and the ROM runs it
  if (isBasicProgramOutput(result)) {
    const plan = basicProgramToInject(context.store.getState().emulatorState?.machineId, result, operationType);
    if ("error" in plan) return commandError(plan.error);
    await context.emuApi.runCodeCommand(plan.code, undefined, false, false);
    context.store.dispatch(incInjectionVersionAction());
    if (operationType === "run") await focusEmulatorAfterStart(context);
    return commandSuccessWith(basicProgramStartedMessage(result, operationType));
  }

  if (!isInjectableCompilerOutput(result)) {
    return commandError(t("commands.compile.notInjectable"));
  }

  // --- Handle ZX Spectrum Next: export NEX file instead of code injection
  const compiledOutput = result as CompilerOutput;
  let additionalInfo: any = null;
  const isZxNext = compiledOutput.modelType === SpectrumModelType.Next;

  // --- Debug one unit test (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D12): the test and its labels
  let unitTest: UnitTestDebugInfo | undefined;
  if (unitTestOf) {
    const resolved = unitTestOf(result);
    if (typeof resolved === "string") return commandError(resolved);
    if (isZxNext) {
      return commandError(t("commands.compile.unitTestOnNext"));
    }
    unitTest = resolved;
  }
  if (isZxNext && compiledOutput.nexConfig) {
    // --- Export NEX file for Next model. Without `.savenex file` the name comes from the project
    // --- folder; the exported file, its SD card copy and the file the run loads share it
    const nexName = nexFileNameOf(compiledOutput.nexConfig.filename, context.store.getState().project?.folderPath);
    const exportCmd = new ExportCodeCommand();
    const args: ExportCommandArgs = {
      filename: nexName
    };

    // --- Stop the machine before exporting
    await context.emuApi.issueMachineCommand("stop");
    await exportCmd.exportCompiledCode(context, result, args);
    additionalInfo = "_klive/" + nexName;
  }

  // --- A C build for the Z88 is a card application: into the slot, soft reset, □ + its key (§7)
  const z88Card = (result as { z88Card?: { file: string; sizeKb: number; appKey: string } }).z88Card;
  if (context.store.getState().emulatorState?.machineId === MI_Z88) {
    if (!z88Card) return commandError(t("commands.compile.noRoute", { machine: "Cambridge Z88" }));
    if (operationType === "debug") {
      context.service.projectService.setLockedFiles((result.sourceFileList ?? []).map((f) => f.filename));
    }
    try {
      await context.emuApi.setSourceDebugInfo(hasSourceLevelDebug(result) ? result.sourceLevelDebug : undefined);
    } catch {
      // --- An emulator without source stepping keeps instruction stepping
    }
    await context.emuApi.startZ88Application(z88Card.file, z88Card.sizeKb, z88Card.appKey, operationType === "debug");
    context.output.writeLine(t("commands.compile.z88CardStarted", { file: z88Card.file, key: z88Card.appKey }));
    context.store.dispatch(incInjectionVersionAction());
    await focusEmulatorAfterStart(context, !!unitTestOf);
    return commandSuccessWith(
      operationType === "debug" ? t("commands.compile.startedDebug") : t("commands.compile.started")
    );
  }

  // --- A C build for the ZX80/ZX81 (z88dk, `dev/plans/Z88DK_INTEGRATION_PLAN.md` §5.2) brings its own
  // --- program file: Run and Debug load it as `tape-load -r`/`-d` does, Inject has nothing to place
  const programFile = (result as { programFile?: string }).programFile;
  if (programFile) {
    const machineId = context.store.getState().emulatorState?.machineId;
    const machine = machineRegistry.find((mi) => mi.machineId === machineId)?.displayName ?? machineId ?? "";
    if (operationType === "inject") return commandError(t("commands.compile.programFileNoInject", { machine }));
    let bytes: Uint8Array;
    try {
      bytes = await context.mainApi.readBinaryFile(programFile);
    } catch (err) {
      return commandError(t("commands.tapeLoad.readFailed", { file: programFile, error: String(err) }));
    }
    const insertError = await context.mainApi.setTapeFile(programFile);
    if (insertError) return commandError(insertError);
    if (operationType === "debug") {
      context.service.projectService.setLockedFiles((result.sourceFileList ?? []).map((f) => f.filename));
    }
    try {
      await context.emuApi.setSourceDebugInfo(hasSourceLevelDebug(result) ? result.sourceLevelDebug : undefined);
    } catch {
      // --- An emulator without source stepping keeps instruction stepping
    }
    await context.emuApi.startTapeLoad(operationType === "debug");
    context.output.writeLine(t("commands.compile.programFileLoaded", { file: programFile, bytes: bytes.length, machine }));
    context.store.dispatch(incInjectionVersionAction());
    await focusEmulatorAfterStart(context, !!unitTestOf);
    return commandSuccessWith(
      operationType === "debug" ? t("commands.compile.startedDebug") : t("commands.compile.started")
    );
  }

  let sumCodeLength = 0;
  result.segments.forEach((s) => (sumCodeLength += s.emittedCode.length));
  if (sumCodeLength === 0) {
    return commandSuccessWith(t("commands.compile.emptyCode"));
  }

  // --- The ZX80/ZX81 put the code in a 1 REM line: refuse here what the machine could not lay out
  const emulatorState = context.store.getState().emulatorState;
  const isZx8081 = emulatorState?.machineId === MI_ZX80 || emulatorState?.machineId === MI_ZX81;
  const zx8081Problem = zx8081InjectionProblem(
    emulatorState?.machineId,
    emulatorState?.config,
    result.segments,
    result.entryAddress,
    !!unitTest
  );
  if (zx8081Problem) return commandError(zx8081Problem);

  // --- The HT-1080Z takes code in RAM it can protect from BASIC (`dev/plans/HT1080Z_CODE_INJECTION_PLAN.md` D2)
  const isHt1080z = emulatorState?.machineId === MI_HT1080Z;
  // --- Another machine's code (a Spectrum build from sjasmplus or Klive BASIC) gets the machine's
  // --- model-mismatch refusal instead
  if (isHt1080z && (result.modelType === undefined || result.modelType === SpectrumModelType.HT1080Z)) {
    const placement = placeHt1080zCode(
      result.segments,
      result.entryAddress,
      resolveHt1080zHardware(emulatorState?.config).ramKb
    );
    if (isHt1080zPlacementProblem(placement)) return commandError(describeHt1080zPlacementProblem(placement));
  }

  // --- The TVC takes code between BASIC's launcher line and the room BASIC needs (`common/tvc/codePlacement.ts`)
  const isTvc = emulatorState?.machineId === MI_TVC;
  if (isTvc && (result.modelType === undefined || result.modelType === SpectrumModelType.TVC)) {
    const placement = placeTvcCode(result.segments, result.entryAddress);
    if (isTvcPlacementProblem(placement)) return commandError(describeTvcPlacementProblem(placement));
  }

  // --- The Enterprise runs an EXOS `$$APP` from 0100h (`common/enterprise/codePlacement.ts`)
  const isEp = emulatorState?.machineId === MI_ENTERPRISE;
  if (isEp && (result.modelType === undefined || result.modelType === SpectrumModelType.Enterprise)) {
    const placement = placeEpCode(result.segments, result.entryAddress);
    if (isEpPlacementProblem(placement)) return commandError(describeEpPlacementProblem(placement));
  }

  // --- The SAM Coupé runs code paged in as SAM BASIC pages a program (`common/samcoupe/codePlacement.ts`)
  const isSam = emulatorState?.machineId === MI_SAM_COUPE;
  if (isSam && (result.modelType === undefined || result.modelType === SpectrumModelType.SamCoupe)) {
    const placement = placeSamCode(result.segments, result.entryAddress);
    if (isSamPlacementProblem(placement)) return commandError(describeSamPlacementProblem(placement));
  }

  // --- The Southern Cross takes code in its RAM below the monitor's (`common/southernCross/codePlacement.ts`)
  const isSc = emulatorState?.machineId === MI_SOUTHERN_CROSS;
  if (isSc && (result.modelType === undefined || result.modelType === SpectrumModelType.SouthernCross)) {
    const placement = placeScCode(result.segments, result.entryAddress);
    if (isScPlacementProblem(placement)) return commandError(describeScPlacementProblem(placement));
    if (placement.stackAreaUse !== undefined) {
      context.output.color("yellow");
      context.output.writeLine(describeScStackAreaUse(placement.stackAreaUse));
      context.output.resetStyle();
    }
  }

  // --- The TEC-1 takes code in its RAM outside the monitor's, by monitor (`common/tec1/codePlacement.ts`)
  const isTec1 = emulatorState?.machineId === MI_TEC1;
  if (isTec1 && (result.modelType === undefined || result.modelType === SpectrumModelType.TEC1)) {
    const options = tec1PlacementOptionsOf(emulatorState?.modelId, emulatorState?.config);
    const placement = placeTec1Code(options, result.segments, result.entryAddress);
    if (isTec1PlacementProblem(placement)) return commandError(describeTec1PlacementProblem(options, placement));
    if (placement.stackAreaUse !== undefined) {
      context.output.color("yellow");
      context.output.writeLine(describeTec1StackAreaUse(placement));
      context.output.resetStyle();
    }
  }

  // --- The TEC-1G takes code in its RAM outside the monitor's, by the monitor its chip and switches select
  // --- (`common/tec1g/codePlacement.ts`)
  const isTec1g = emulatorState?.machineId === MI_TEC1G;
  if (isTec1g && (result.modelType === undefined || result.modelType === SpectrumModelType.TEC1G)) {
    const options = tec1gPlacementOptionsOf(emulatorState?.config);
    const placement = placeTec1gCode(options, result.segments, result.entryAddress);
    if (isTec1gPlacementProblem(placement)) return commandError(describeTec1gPlacementProblem(options, placement));
    if (placement.stackAreaUse !== undefined) {
      context.output.color("yellow");
      context.output.writeLine(describeTec1gStackAreaUse(placement));
      context.output.resetStyle();
    }
  }

  // --- The Z80-MBC2 takes code anywhere; an entry other than 0000h needs its JP there (`common/mbc2/codePlacement.ts`)
  const isMbc2 = emulatorState?.machineId === MI_MBC2;
  if (isMbc2 && (result.modelType === undefined || result.modelType === SpectrumModelType.Z80MBC2)) {
    const placement = placeMbc2Code(result.segments, result.entryAddress);
    if (isMbc2PlacementProblem(placement)) return commandError(describeMbc2PlacementProblem(placement));
    if (operationType !== "inject" && emulatorState?.config?.[MC_MBC2_RUN] === "cpm") {
      const com = mbc2ComImage(result.segments, result.entryAddress);
      if ("code" in com) return commandError(describeMbc2PlacementProblem(com));
    }
  }

  // --- The RC2014 takes code in its RAM, started by the monitor, or at 0000h, as the ROM (`common/rc2014/codePlacement.ts`)
  const isRc2014 = emulatorState?.machineId === MI_RC2014 && isRc2014Build(result.modelType, MI_RC2014);
  if (isRc2014 && rc2014RunsUnderCpm(rc2014ProfileOf(emulatorState.modelId), emulatorState.config)) {
    const com = rc2014ComImage(result.segments, result.entryAddress);
    if ("code" in com) return commandError(describeRc2014PlacementProblem(com));
  } else if (isRc2014) {
    const placement = placeRc2014Code(result.segments, result.entryAddress, rc2014RomSizeOf(emulatorState.modelId));
    if (isRc2014PlacementProblem(placement)) return commandError(describeRc2014PlacementProblem(placement));
    if (operationType === "inject") {
      if (placement.target === "rom") return commandError(describeRc2014PlacementProblem({ code: "injectRom" }));
    } else if (placement.target === "ram" && !(await context.mainApi.offerRc2014Monitor())) {
      return commandError(rc2014RunRefusal(rc2014ProfileOf(emulatorState.modelId)));
    }
  }

  // --- The C64 takes code anywhere in its RAM but the 6510's port (`common/commodore/codePlacement.ts`)
  const isC64 = emulatorState?.machineId === MI_C64;
  const isC64Build = isC64 && (result.modelType === undefined || result.modelType === (CbmModelType.C64 as number));
  if (isC64Build) {
    const placement = placeC64Code(result.segments, result.entryAddress);
    if (isC64PlacementProblem(placement)) return commandError(describeC64PlacementProblem(placement));
  }

  // --- Run as cartridge: the build becomes a `.crt` (the export's) in Klive's export folder, that cartridge goes into
  // --- the expansion port, and the run is the machine's power-on. A command's own choice wins over the project's.
  const startsC64 = isC64Build && operationType !== "inject";
  const c64AsCartridge =
    startsC64 &&
    (runOptions?.c64AsCartridge ||
      (!runOptions?.c64FromDisk && c64RunsAsCartridge(context.store.getState().projectSettings)));
  if (c64AsCartridge) {
    const name = baseNameOf(context.store.getState().project?.folderPath) || "program";
    const cartridge = c64RunCartridgeFile(result.segments, name);
    if ("error" in cartridge) return commandError(cartridge.error);
    let cartridgePath: string;
    try {
      cartridgePath = await context.mainApi.saveBinaryFile(
        `${name}${C64_RUN_CARTRIDGE_SUFFIX}`,
        cartridge.data,
        `kliveHome:${EXPORT_FILE_FOLDER}`
      );
    } catch (err) {
      return commandError(String(err));
    }
    // --- Stopped first: a running machine would power-cycle with the cartridge before the run does
    await context.emuApi.issueMachineCommand("stop");
    const insertError = await context.mainApi.insertC64Cartridge(cartridgePath);
    if (insertError) return commandError(insertError);
    context.output.writeLine(t("commands.compile.c64RunAsCartridge", { file: cartridgePath }));
    additionalInfo = { c64Cartridge: true } satisfies C64CartridgeRunInfo;
  } else if (startsC64) {
    // --- The cartridge an earlier Run left in the port would start instead of BASIC
    const inPort = context.store.getState().media?.[MEDIA_C64_CARTRIDGE];
    if (typeof inPort === "string" && inPort.endsWith(C64_RUN_CARTRIDGE_SUFFIX)) {
      await context.emuApi.issueMachineCommand("stop");
      await context.mainApi.removeC64Cartridge();
    }
  }

  // --- Run from disk (IDE_INTEGRATION.md step 7l): the build goes onto a D64 (the `.d64` export) in Klive's export
  // --- folder, that disk into drive 8, and Run types LOAD"*",8,1 before RUN or SYS: the true drive loads it
  const c64FromDisk =
    startsC64 &&
    !c64AsCartridge &&
    (runOptions?.c64FromDisk || c64RunsFromDisk(context.store.getState().projectSettings));
  if (c64FromDisk) {
    const name = baseNameOf(context.store.getState().project?.folderPath) || "program";
    const disk = c64ExportFile("d64", result, name);
    if ("error" in disk) return commandError(disk.error);
    let diskPath: string;
    try {
      diskPath = await context.mainApi.saveBinaryFile(`${name}-run.d64`, disk.data, `kliveHome:${EXPORT_FILE_FOLDER}`);
    } catch (err) {
      return commandError(String(err));
    }
    const insertError = await context.mainApi.insertC64Disk(diskPath);
    if (insertError) return commandError(insertError);
    context.output.writeLine(t("commands.compile.c64RunFromDisk", { file: diskPath }));
  }

  if (isZxNext && operationType === "inject") {
    if (context.store.getState().emulatorState?.machineState !== MachineControllerState.Paused) {
      return commandError(t("commands.compile.mustBePaused"));
    }
  }

  // --- Collect files affected by project debugging
  // --- A compiler without the classic tables has no sourceFileList (a Boriel build without debug data)
  const sourceFiles = result.sourceFileList ?? [];
  if (operationType === "debug") {
    context.service.projectService.setLockedFiles(sourceFiles.map((f) => f.filename));
  }

  // --- Create the code to inject into the emulator
  const codeToInject: CodeToInject = {
    model: modelTypeToMachineType(result.modelType),
    entryAddress: result.entryAddress,
    // --- A unit test returns to its wrapper, not to BASIC
    subroutine: unitTest ? false : result.injectOptions["subroutine"],
    ...(unitTest ? { unitTest } : {}),
    segments: result.segments.map((s) => ({
      startAddress: s.startAddress,
      bank: s.bank,
      bankOffset: s.bankOffset ?? 0,
      emittedCode: s.emittedCode
    })),
    options: c64FromDisk ? { ...result.injectOptions, [C64_RUN_FROM_DISK_OPTION]: true } : result.injectOptions
  };

  const dispatch = context.store.dispatch;
  let returnMessage = "";

  // --- Source-level debug info (plan §10.2) goes to the emulator before a debug run starts, so its
  // --- error stop and statement tracking (§10.10) are armed from the first instruction, and again
  // --- after the injection, which may have replaced the machine controller; a program without it
  // --- clears the previous one's
  const sendSourceDebugInfo = async () => {
    try {
      await context.emuApi.setSourceDebugInfo(hasSourceLevelDebug(result) ? result.sourceLevelDebug : undefined);
    } catch {
      // --- An emulator without source stepping keeps instruction stepping
    }
  };
  if (operationType === "debug") await sendSourceDebugInfo();

  switch (operationType) {
    case "inject":
      await context.emuApi.injectCodeCommand(codeToInject);
      {
        const injected = {
          bytes: sumCodeLength,
          segments: codeToInject.segments.length,
          address: `$${codeToInject.segments[0].startAddress.toString(16).padStart(4, "0").toUpperCase()}`
        };
        returnMessage = isZx8081
          ? t("commands.compile.injectedRem", injected)
          : isHt1080z
            ? t("commands.compile.injectedHt1080z", injected)
            : isTvc
              ? t("commands.compile.injectedTvc", { ...injected, entry: placeTvcEntry(result) })
              : t("commands.compile.injected", injected);
      }
      break;

    case "run": {
      await context.emuApi.runCodeCommand(codeToInject, additionalInfo, false, false);
      returnMessage = t("commands.compile.started");
      break;
    }

    case "debug": {
      // --- Check if we have debug information
      if (sourceFiles.length === 0) {
        const out = context.output;
        out.color("yellow");
        out.writeLine(t("commands.compile.noDebugInfo"));
        out.resetStyle();
        await context.emuApi.runCodeCommand(codeToInject, additionalInfo, false, false);
        // --- "$W:" is a marker the command service reads (a warning), not text
        returnMessage = `$W:${t("commands.compile.startedNoDebug")}`;
        break;
      }
      await context.emuApi.runCodeCommand(codeToInject, additionalInfo, true, true);
      returnMessage = t("commands.compile.startedDebug");
      break;
    }
  }

  await sendSourceDebugInfo();

  // --- Injection done
  dispatch(incInjectionVersionAction());
  if (operationType !== "inject") await focusEmulatorAfterStart(context, !!unitTest);
  return commandSuccessWith(returnMessage);
}

/**
 * Once Run or Debug has started the program, hands the keyboard to the emulator window (setting
 * `SETTING_IDE_FOCUS_EMU_ON_RUN`, on by default), so the keys the user presses next reach the
 * machine rather than the IDE that launched it. A unit test's debug run is left alone: it waits for
 * no keys, and the user is looking at the test in the IDE. Best effort - a window that cannot be
 * focused does not make the run fail.
 */
export async function focusEmulatorAfterStart(context: IdeCommandContext, isUnitTest = false): Promise<void> {
  if (isUnitTest || !getGlobalSetting(context.store, SETTING_IDE_FOCUS_EMU_ON_RUN)) return;
  try {
    await context.mainApi.focusEmuWindow();
  } catch {
    // --- Intentionally ignored
  }
}

/** The decimal entry the TVC's `USR` calls, for the inject message */
function placeTvcEntry(result: { segments: { startAddress: number; emittedCode: ArrayLike<number> }[]; entryAddress?: number }): number {
  const placement = placeTvcCode(result.segments, result.entryAddress);
  return isTvcPlacementProblem(placement) ? 0 : placement.entry;
}

/** The last part of a folder's path */
function baseNameOf(folder: string | undefined): string {
  return (folder ?? "").replace(/[\\/]+$/, "").replace(/^.*[\\/]/, "");
}
