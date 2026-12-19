import type { BasicProgramOutput } from "@abstractions/CompilerInfo";
import type { CodeToInject } from "@abstractions/CodeToInject";

import { MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { machineRegistry } from "@common/machines/machine-registry";
import { BasicProgramTooLargeError, basicProgramImage } from "@common/basic/basicProgramImage";
import { t } from "@common/i18n/i18n";

/*
 * Run and Inject for a Sinclair BASIC build (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D2, D6, D7):
 * which flow takes the machine to which BASIC, or why the program cannot go there. A listing is
 * never debugged (D7).
 */

/** The IDE operation: `CodeInjectionType` of `KliveCompilerCommands.ts` */
type CodeInjectionType = "inject" | "run" | "debug";

/** PROG and RAMTOP after a reset without Interface 1 channels: the size check before the run */
const DEFAULT_PROG = 23755;
const DEFAULT_RAMTOP = 0xff57;

/**
 * The code to inject for a BASIC program, or the reason there is none
 * @param machineId The emulated machine
 * @param output The build
 * @param operationType Run, Inject or Debug
 */
export function basicProgramToInject (
  machineId: string | undefined,
  output: BasicProgramOutput,
  operationType: CodeInjectionType
): { code: CodeToInject } | { error: string } {
  if (operationType === "debug") return { error: t("commands.compile.sinclairNoDebug") };
  const machine = machineRegistry.find((m) => m.machineId === machineId)?.displayName ?? machineId ?? "";
  const { model, bytes, autostart } = output.basicProgram;

  // --- 48 BASIC on every Spectrum; 128 BASIC (+3 BASIC on the +3) where there is one
  let flowModel: string;
  if (machineId === MI_SPECTRUM_48) {
    if (model === 128) return { error: t("commands.compile.sinclairNeeds128", { machine }) };
    flowModel = "sp48";
  } else if (machineId === MI_SPECTRUM_128 || machineId === MI_SPECTRUM_3E) {
    flowModel = model === 48 ? "sp48" : machineId;
  } else {
    return { error: t("commands.compile.sinclairWrongMachine", { machine }) };
  }

  try {
    basicProgramImage(bytes, DEFAULT_PROG, DEFAULT_RAMTOP);
  } catch (err) {
    if (!(err instanceof BasicProgramTooLargeError)) throw err;
    return { error: t("commands.compile.sinclairTooLarge", { size: err.size, free: err.available }) };
  }

  return {
    code: {
      model: flowModel,
      segments: [],
      options: {},
      basicProgram: {
        bytes,
        run: operationType === "run",
        ...(autostart === undefined ? {} : { autostart })
      }
    }
  };
}

/** What Run or Inject says when the program is in */
export function basicProgramStartedMessage (output: BasicProgramOutput, operationType: CodeInjectionType): string {
  const args = { lines: output.basicProgram.lineCount, bytes: output.basicProgram.bytes.length };
  return operationType === "run"
    ? t("commands.compile.sinclairStarted", args)
    : t("commands.compile.sinclairInjected", args);
}
