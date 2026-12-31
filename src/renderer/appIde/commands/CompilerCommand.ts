import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";

import { IdeCommandBase, commandError, commandSuccessWith } from "../services/ide-commands";
import { setProjectDebuggingAction } from "@common/state/actions";
import { buildDiagnosticsValue, compileCode } from "@renderer/appIde/utils/compile-code";
/*
 * `injectCode` is shared with the `klive.*` commands and lives in their module, because the NEX
 * export step it performs for ZX Next builds calls `ExportCodeCommand`, which is defined there.
 * See the note on the function itself.
 */
import { injectCode } from "./KliveCompilerCommands";
import { saveNexToProject } from "@renderer/appIde/utils/nex-project-output";
import { t } from "@common/i18n/i18n";

export class CompileCommand extends IdeCommandBase {
  readonly id = "compile";
  get description() {
    return t("commands.build.compileDescription");
  }
  readonly usage = "compile";
  readonly aliases = ["co"];
  readonly requiresProject = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const compileResult = await compileCode(context);
    // --- The diagnostics as the result value (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D10)
    const value = buildDiagnosticsValue(compileResult.result);
    if (compileResult.message) return commandError(compileResult.message, value);
    await saveNexToProject(context, compileResult.result);
    return commandSuccessWith(t("commands.build.compiled"), value);
  }
}

export class InjectCodeCommand extends IdeCommandBase {
  readonly id = "inject";
  get description() {
    return t("commands.build.injectDescription");
  }
  readonly usage = "inject";
  readonly aliases = ["inj"];
  readonly requiresProject = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    return await injectCode(context, "inject");
  }
}

export class RunCodeCommand extends IdeCommandBase {
  readonly id = "run";
  get description() {
    return t("commands.build.runDescription");
  }
  readonly usage = "run";
  readonly aliases = ["r"];
  readonly requiresProject = true;

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    context.store.dispatch(setProjectDebuggingAction(false), "ide");
    return await injectCode(context, "run");
  }
}

export class DebugCodeCommand extends IdeCommandBase {
  readonly id = "debug";
  get description() {
    return t("commands.build.debugDescription");
  }
  readonly usage = "debug";
  readonly aliases = ["rd"];

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    context.store.dispatch(setProjectDebuggingAction(true), "ide");
    return await injectCode(context, "debug");
  }
}
