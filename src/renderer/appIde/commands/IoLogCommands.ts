import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";

import { IO_LOG_MACHINES } from "@common/ioLog/ioLog";
import { IO_LOG_PANEL_ID } from "@common/state/common-ids";
import { createSpecialDocument } from "@renderer/features/documents/specialDocuments";
import { IdeCommandBase, commandError, commandSuccess } from "@renderer/appIde/services/ide-commands";
import { t } from "@common/i18n/i18n";

/**
 * `show-io-log`: opens the I/O Log document, which records every CPU port access while it is open
 * (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6). Only machines whose core keeps the shared I/O log have it.
 */
export class ShowIoLogCommand extends IdeCommandBase {
  readonly id = "show-io-log";
  get description() {
    return t("commands.ioLog.showDescription");
  }
  readonly usage = "show-io-log";

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const machineId = context.service.machineService.getMachineInfo()?.machine?.machineId;
    if (!machineId || !IO_LOG_MACHINES.includes(machineId)) return commandError(t("commands.ioLog.notAvailable"));
    const documentHubService = context.service.projectService.getActiveDocumentHubService();
    if (documentHubService.isOpen(IO_LOG_PANEL_ID)) {
      await documentHubService.setActiveDocument(IO_LOG_PANEL_ID);
    } else {
      await documentHubService.openDocument(createSpecialDocument(IO_LOG_PANEL_ID), undefined, false);
    }
    return commandSuccess;
  }
}

/** `hide-io-log`: closes the I/O Log document, which stops its recording */
export class HideIoLogCommand extends IdeCommandBase {
  readonly id = "hide-io-log";
  get description() {
    return t("commands.ioLog.hideDescription");
  }
  readonly usage = "hide-io-log";

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    const documentHubService = context.service.projectService.getActiveDocumentHubService();
    await documentHubService.closeDocument(IO_LOG_PANEL_ID);
    return commandSuccess;
  }
}
