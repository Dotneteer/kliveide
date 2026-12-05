import type { CommandArgumentInfo } from "@renderer/abstractions/IdeCommandInfo";
import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";

import { readViceLabels } from "@common/commodore/viceLabels";
import { t } from "@common/i18n/i18n";
import { C64_LABEL_FILES_SETTING, labelFilePaths } from "@renderer/appIde/annotations/importedLabels";
import { commandError, commandSuccess, commandSuccessWith, IdeCommandBase, writeMessage } from "../services/ide-commands";
import { resolveCommandFilePath } from "./commandFilePath";

/*
 * `vice-labels`: the VICE label files a C64 project imports (`c64.labelFiles`, `dev/plans/commodore/IDE_INTEGRATION.md`
 * step 7o, D-7.18). With a file it adds one (kept relative to the project folder when it is inside it), with `-r` it
 * removes one, and with nothing it lists them. The labels reach every view through the shared resolver.
 */

type ViceLabelsArgs = { "-r"?: boolean; file?: string };

/** The setting's entries, as the project stores them */
function storedEntries(context: IdeCommandContext): string[] {
  const value = C64_LABEL_FILES_SETTING.split(".").reduce<any>(
    (node, key) => (node == null ? undefined : node[key]),
    context.store.getState().projectSettings
  );
  return Array.isArray(value) ? value.filter((e): e is string => typeof e === "string") : [];
}

/** A path as the setting keeps it: relative (with `/`) inside the project folder, else absolute */
export function labelFileEntry(absolute: string, projectFolder: string): string {
  const folder = projectFolder.replace(/[\\/]+$/, "");
  const prefix = `${folder}/`;
  const normalized = absolute.replace(/\\/g, "/");
  const folderNormalized = prefix.replace(/\\/g, "/");
  return normalized.startsWith(folderNormalized) ? normalized.slice(folderNormalized.length) : absolute;
}

export class ViceLabelsCommand extends IdeCommandBase<ViceLabelsArgs> {
  readonly id = "vice-labels";
  get description() {
    return t("commands.viceLabels.description");
  }
  readonly usage = "vice-labels [<file>] [-r]";
  readonly argumentInfo: CommandArgumentInfo = {
    commandOptions: ["-r"],
    optional: [{ name: "file", type: "string" }]
  };

  async execute(context: IdeCommandContext, args: ViceLabelsArgs): Promise<IdeCommandResult> {
    const project = context.store.getState().project;
    if (!project?.isKliveProject || !project.folderPath) return commandError(t("commands.viceLabels.noProject"));
    const folder = project.folderPath;
    const entries = storedEntries(context);

    if (!args.file?.trim()) {
      if (args["-r"]) return commandError(t("commands.viceLabels.removeNeedsFile"));
      if (!entries.length) return commandSuccessWith(t("commands.viceLabels.none"));
      entries.forEach((entry) => writeMessage(context.output, entry, "cyan"));
      return commandSuccess;
    }

    const resolved = resolveCommandFilePath(context, args.file);
    if ("error" in resolved) return commandError(resolved.error);
    const entry = labelFileEntry(resolved.path, folder);
    const absolute = labelFilePaths([entry], folder)[0];
    const index = entries.findIndex((e) => labelFilePaths([e], folder)[0] === absolute);

    if (args["-r"]) {
      if (index < 0) return commandError(t("commands.viceLabels.notImported", { file: entry }));
      const rest = entries.filter((_, i) => i !== index);
      await context.mainApi.applyProjectSettings(C64_LABEL_FILES_SETTING, rest.length ? rest : undefined);
      return commandSuccessWith(t("commands.viceLabels.removed", { file: entry }));
    }

    let text: string;
    try {
      text = await context.mainApi.readTextFile(absolute);
    } catch {
      return commandError(t("commands.viceLabels.cannotRead", { file: absolute }));
    }
    const count = readViceLabels(text).length;
    if (!count) return commandError(t("commands.viceLabels.noLabels", { file: absolute }));
    if (index < 0) await context.mainApi.applyProjectSettings(C64_LABEL_FILES_SETTING, [...entries, entry]);
    return commandSuccessWith(t("commands.viceLabels.added", { file: entry, count }));
  }
}
