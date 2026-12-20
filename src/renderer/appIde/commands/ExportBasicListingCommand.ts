import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";
import type { CommandArgumentInfo } from "@renderer/abstractions/IdeCommandInfo";
import { sinclairMessage } from "@common/basic/sinclairMessages";
import { LANGUAGE_SETTINGS } from "@common/structs/project-const";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { t } from "@common/i18n/i18n";
import { machineRegistry } from "@common/machines/machine-registry";
import {
  BASIC_LISTING_MACHINES,
  freeListingName,
  listingExtension,
  listingOfMemory
} from "@renderer/appIde/utils/basic-listing-export";
import { IdeCommandBase, commandError, commandSuccessWith } from "../services/ide-commands";

type ExportBasicListingArgs = { filename?: string };

/** The folder the save dialog remembers when no project is open */
export const BASIC_LISTING_SETTINGS_ID = "basicListingExport";

/**
 * `expbas [filename]`: saves the program in the Spectrum's memory as a Sinclair BASIC listing
 * (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md, D8); the BASIC Listing panel's Save button runs it.
 * Without a file name a save dialog asks for one: in the project's `code/` folder, with a free name,
 * when a project is open; in the folder last used otherwise. A file in the project opens in the editor.
 */
export class ExportBasicListingCommand extends IdeCommandBase<ExportBasicListingArgs> {
  readonly id = "expbas";
  get description() {
    return t("commands.basicListing.description");
  }
  readonly usage = "expbas [filename]";

  readonly argumentInfo: CommandArgumentInfo = {
    optional: [{ name: "filename", type: "string" }]
  };

  async execute(context: IdeCommandContext, args: ExportBasicListingArgs): Promise<IdeCommandResult> {
    const state = context.store.getState();
    const machineId = state.emulatorState?.machineId;
    if (!BASIC_LISTING_MACHINES.includes(machineId)) {
      return commandError(t("commands.basicListing.wrongMachine"));
    }
    const info = await context.emuApi.getMemoryContents();
    if (!info?.osInitialized) return commandError(t("commands.basicListing.notReady"));

    const headerComment = [
      t("commands.basicListing.header", {
        machine: machineRegistry.find((m) => m.machineId === machineId)?.displayName ?? machineId,
        time: new Date().toLocaleString()
      })
    ];
    const listing = listingOfMemory(info.memory, machineId, headerComment);
    if (listing.lineCount === 0) return commandError(t("commands.basicListing.empty"));

    // --- Where the file goes
    const projectFolder = state.project?.folderPath;
    let filePath = args.filename;
    if (filePath && projectFolder && !/^([\\/]|[A-Za-z]:)/.test(filePath)) {
      filePath = `${projectFolder}/${filePath}`;
    }
    if (!filePath) {
      const extension = listingExtension(createSettingsReader(state).readSetting(LANGUAGE_SETTINGS));
      let defaultPath = `program${extension}`;
      if (projectFolder) {
        const folder = (await folderNames(context, projectFolder)).includes("code")
          ? `${projectFolder}/code`
          : projectFolder;
        defaultPath = `${folder}/${freeListingName(await folderNames(context, folder), extension)}`;
      }
      filePath = await context.mainApi.showSaveFileDialog({
        title: t("commands.basicListing.saveTitle"),
        defaultPath,
        filters: [{ name: t("commands.basicListing.filter"), extensions: [extension.slice(1)] }],
        settingsId: projectFolder ? undefined : BASIC_LISTING_SETTINGS_ID
      });
      if (!filePath) return commandSuccessWith(t("commands.basicListing.cancelled"));
    }

    // --- Write it, then report what does not read back exactly
    let saved: string;
    try {
      saved = await context.mainApi.saveTextFile(filePath, listing.text);
    } catch (err) {
      return commandError(String(err));
    }
    if (listing.warnings.length) {
      context.output.color("yellow");
      for (const w of listing.warnings) context.output.writeLine(`${w.code}: ${sinclairMessage(w.code, w.args)}`);
      context.output.resetStyle();
    }
    if (listing.keptNumbers) {
      context.output.writeLine(t("commands.basicListing.keptNumbers", { count: listing.keptNumbers }));
    }

    // --- A file in the project opens in the editor
    const normalized = saved.replace(/\\/g, "/");
    if (projectFolder && normalized.startsWith(`${projectFolder.replace(/\\/g, "/")}/`)) {
      await context.service.ideCommandsService.executeCommand(`nav "${normalized}"`);
    }
    return commandSuccessWith(t("commands.basicListing.saved", { file: saved, count: listing.lineCount }), {
      file: saved
    });
  }
}

/** The names in a folder, none when it cannot be read */
async function folderNames(context: IdeCommandContext, folder: string): Promise<string[]> {
  try {
    const node = await context.mainApi.getDirectoryContent(folder);
    return (node?.children ?? []).map((c) => c.name);
  } catch {
    return [];
  }
}
