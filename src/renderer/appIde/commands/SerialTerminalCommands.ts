import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";

import { SERIAL_MACHINES } from "@common/serial/serialTypes";
import { SERIAL_TERMINAL_PANEL_ID } from "@common/state/common-ids";
import { createSpecialDocument } from "@renderer/features/documents/specialDocuments";
import { IdeCommandBase, commandError, commandSuccess, commandSuccessWith } from "@renderer/appIde/services/ide-commands";
import type { InjectableOutput } from "@common/abstractions/CompilerInfo";
import { writeIntelHex } from "@common/utils/intelHex";
import { buildDiagnosticsValue, compileCode } from "@renderer/appIde/utils/compile-code";
import { isInjectableCompilerOutput } from "@renderer/appIde/utils/compiler-utils";
import { t } from "@common/i18n/i18n";

/**
 * `show-serial-terminal`: opens the Serial Terminal document (`dev/plans/TEC1G_PLAN.md` §3.7, D14), which shows
 * what the machine sends on its serial line and sends it text, files and programs. Only machines with a serial line
 * have it.
 */
export class ShowSerialTerminalCommand extends IdeCommandBase {
  readonly id = "show-serial-terminal";
  get description() {
    return t("commands.serialTerminal.showDescription");
  }
  readonly usage = "show-serial-terminal";

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const machineId = context.service.machineService.getMachineInfo()?.machine?.machineId;
    if (!machineId || !SERIAL_MACHINES.includes(machineId)) return commandError(t("commands.serialTerminal.notAvailable"));
    const documentHubService = context.service.projectService.getActiveDocumentHubService();
    if (documentHubService.isOpen(SERIAL_TERMINAL_PANEL_ID)) {
      await documentHubService.setActiveDocument(SERIAL_TERMINAL_PANEL_ID);
    } else {
      await documentHubService.openDocument(createSpecialDocument(SERIAL_TERMINAL_PANEL_ID), undefined, false);
    }
    return commandSuccess;
  }
}

/**
 * `serial-send-program`: compiles the project and sends the code to the machine's serial line as Intel HEX, for a
 * monitor's loader to take (MON3's Intel HEX Load, `dev/research/tec-1g/README.md` §10). The monitor must be waiting
 * for it; the program is not started.
 */
export class SerialSendProgramCommand extends IdeCommandBase {
  readonly id = "serial-send-program";
  get description() {
    return t("commands.serialTerminal.sendProgramDescription");
  }
  readonly usage = "serial-send-program";
  readonly requiresProject = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const machineId = context.service.machineService.getMachineInfo()?.machine?.machineId;
    if (!machineId || !SERIAL_MACHINES.includes(machineId)) return commandError(t("commands.serialTerminal.notAvailable"));
    const { message, result } = await compileCode(context);
    if (message) {
      if (!result) return commandError(message);
      if ((result.errors?.length ?? 0) > 0) {
        await context.service.ideCommandsService.executeCommand("outp build");
        return commandError(t("commands.compile.failedWithErrors"), buildDiagnosticsValue(result));
      }
    }
    if (!isInjectableCompilerOutput(result)) return commandError(t("commands.compile.notInjectable"));
    const segments = (result as InjectableOutput).segments
      .filter((s) => s.emittedCode.length > 0)
      .map((s) => ({ address: s.xorgValue ?? s.startAddress, data: s.emittedCode }));
    const hex = writeIntelHex(segments);
    const bytes = Array.from(hex, (c) => c.charCodeAt(0));
    const taken = await context.emuApi.serialSend(bytes);
    if (taken < bytes.length) return commandError(t("commands.serialTerminal.queueFull"));
    const size = segments.reduce((a, s) => a + s.data.length, 0);
    return commandSuccessWith(t("commands.serialTerminal.programSent", { bytes: size }));
  }
}
