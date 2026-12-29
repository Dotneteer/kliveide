import { CommandArgumentInfo } from "@renderer/abstractions/IdeCommandInfo";
import { IdeCommandContext } from "../../abstractions/IdeCommandContext";
import { IdeCommandResult } from "../../abstractions/IdeCommandResult";
import { commandSuccess, commandSuccessWith, IdeCommandBase } from "../services/ide-commands";
import { LZ80N_ALL, LZ80N_INSTALL_FOLDER } from "@main/lz80n-integration/lz80n-config";
import { LZ80N_INTEGRATION_DIALOG } from "@common/messaging/dialog-ids";
import { openRendererDialog } from "@renderer/controls/overlay/dialogRequestBridge";
import { t } from "@common/i18n/i18n";

type ResetLz80nCommandArgs = {
  folder: string;
};

/** Replaces the LZ80N settings with a compiler folder (or, without an argument, removes them); for scripts. */
export class ResetLz80nCommand extends IdeCommandBase<ResetLz80nCommandArgs> {
  readonly id = "lz80n-reset";
  get description() {
    return t("commands.lz80n.resetDescription");
  }
  readonly usage = "lz80n-reset [<LZ80N compiler folder>]";
  readonly aliases = [];

  readonly argumentInfo: CommandArgumentInfo = {
    optional: [{ name: "folder" }]
  };

  async execute(context: IdeCommandContext, { folder }: ResetLz80nCommandArgs): Promise<IdeCommandResult> {
    // --- The executable's own path would win over the folder
    await context.service.ideCommandsService.executeCommand(`set ${LZ80N_ALL}`);
    if (!folder) return commandSuccessWith(t("commands.lz80n.removed"));
    await context.service.ideCommandsService.executeCommand(`set ${LZ80N_INSTALL_FOLDER} "${folder}"`);
    return commandSuccessWith(t("commands.lz80n.folderSet", { path: folder }));
  }
}

/** Opens the LZ80N setup dialog (`dev/plans/LZ80N_INTEGRATION_PLAN.md`). */
export class SetupLz80nCommand extends IdeCommandBase {
  readonly id = "lz80n-setup";
  // --- Opens a modal dialog: never through automation
  readonly automation = "deny" as const;
  get description() {
    return t("commands.lz80n.setupDescription");
  }
  readonly usage = "lz80n-setup";
  readonly aliases = [];

  async execute(): Promise<IdeCommandResult> {
    await openRendererDialog("ide", LZ80N_INTEGRATION_DIALOG);
    return commandSuccess;
  }
}
