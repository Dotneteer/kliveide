import {
  NEW_PROJECT_DIALOG,
  EXPORT_CODE_DIALOG,
  CREATE_DISK_DIALOG,
  SJASMPLUS_INTEGRATION_DIALOG,
  LZ80N_INTEGRATION_DIALOG,
  DETECT_CODE_DATA_DIALOG,
  BORIEL_SETUP_DIALOG,
  Z88DK_INTEGRATION_DIALOG
} from "@common/messaging/dialog-ids";
import { IdeCommandContext } from "../../abstractions/IdeCommandContext";
import { IdeCommandResult } from "../../abstractions/IdeCommandResult";
import { commandSuccess, commandError, IdeCommandBase } from "../services/ide-commands";
import { CommandArgumentInfo } from "@renderer/abstractions/IdeCommandInfo";
import { openRendererDialog } from "@renderer/controls/overlay/dialogRequestBridge";
import { MessageSource } from "@common/messaging/messages-core";
import { t } from "@common/i18n/i18n";

type DialogCommandArgs = {
  dialogId: string;
};

export class DisplayDialogCommand extends IdeCommandBase<DialogCommandArgs> {
  readonly id = "display-dialog";
  // --- Opens a modal dialog: never through automation (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` T5)
  readonly automation = "deny" as const;
  get description() {
    return t("commands.displayDialog.description");
  }
  readonly usage = "display-dialog <dialogId>";
  readonly aliases = [];
  readonly noInteractiveUsage = true;

  readonly argumentInfo: CommandArgumentInfo = {
    mandatory: [{ name: "dialogId" }]
  };

  async execute(context: IdeCommandContext, args: DialogCommandArgs): Promise<IdeCommandResult> {
    const dialogInfo = publicDialogIds[args.dialogId];
    if (dialogInfo) {
      if (dialogInfo.source === "emu") {
        await context.emuApi.displayDialog(dialogInfo.dialogId);
      } else {
        await openRendererDialog("ide", dialogInfo.dialogId);
      }
      return commandSuccess;
    }
    return commandError(t("commands.displayDialog.unknown", { id: args.dialogId }));
  }
}

type PublicDialogInfo = {
  source: Extract<MessageSource, "ide" | "emu">;
  dialogId: number;
};

export const publicDialogIds: Record<string, PublicDialogInfo> = {
  newProject: { source: "ide", dialogId: NEW_PROJECT_DIALOG },
  export: { source: "ide", dialogId: EXPORT_CODE_DIALOG },
  sjasmplusIntegration: { source: "ide", dialogId: SJASMPLUS_INTEGRATION_DIALOG },
  detectCodeData: { source: "ide", dialogId: DETECT_CODE_DATA_DIALOG },
  borielSetup: { source: "ide", dialogId: BORIEL_SETUP_DIALOG },
  lz80nIntegration: { source: "ide", dialogId: LZ80N_INTEGRATION_DIALOG },
  z88dkIntegration: { source: "ide", dialogId: Z88DK_INTEGRATION_DIALOG },
  createDisk: { source: "emu", dialogId: CREATE_DISK_DIALOG }
};
