import fs from "fs";
import path from "path";
import { app, dialog, type BrowserWindow, type OpenDialogOptions } from "electron";

import { t } from "@common/i18n/i18n";
import type { NextDistroStatus } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { NEXT_PROFILE_IDS } from "@emu/machines/zxNext/nextProfiles";
import { isPortableMode } from "@main/portable";
import { DistroJobs } from "./distroJobs";
import { nextDistroHost } from "./obtainDistribution";
import { prepareNextModel } from "./prepareModel";
import { runImageJobInWorker } from "./runDistroWorker";
import { romSetIdOf } from "./workingCards";

/* The Electron side of the download dialog; the emulator window reaches it through `MainApi`. */

const jobs = new DistroJobs();

/** Checks a set id that came from a renderer */
export function knownNextSet(setId: string): NextRomSetId {
  if (!Object.hasOwn(NEXT_ROM_SETS, setId)) throw new Error(`Unknown ZX Spectrum Next ROM set: ${setId}`);
  return setId as NextRomSetId;
}

/**
 * Starts getting the distribution of a model into `folder`, downloaded or from a copy the user has (`file`);
 * returns at once
 */
export function startNextDistro(modelId: string, folder: string, file?: string): void {
  if (!NEXT_PROFILE_IDS.some((id) => id === modelId)) throw new Error(`Unknown ZX Spectrum Next model: ${modelId}`);
  if (!path.isAbsolute(folder)) throw new Error("The folder must be a full path.");
  void jobs.start(romSetIdOf(modelId), (job) =>
    prepareNextModel(modelId, {
      ...job,
      folder,
      file,
      userAgent: `KliveIDE/${app.getVersion()}`,
      host: nextDistroHost(app.isPackaged),
      // --- In a development run the "app" is the repository, and its `.local/` is a fine place
      appFolder: app.isPackaged ? installedFolder() : undefined,
      runJob: (input, options) => runImageJobInWorker(input, options)
    })
  );
}

export const nextDistroStatus = (setId: string): NextDistroStatus => jobs.status(knownNextSet(setId));
export const cancelNextDistro = (setId: string): void => jobs.cancel(knownNextSet(setId));

/**
 * What an update or an uninstall replaces: the `.app` bundle on macOS, the executable's folder elsewhere. A
 * portable Klive keeps the user's data in that folder, so there only its resources are out of bounds.
 */
function installedFolder(): string {
  if (isPortableMode()) return process.resourcesPath;
  const folder = path.dirname(app.getPath("exe"));
  return process.platform === "darwin" ? path.resolve(folder, "../..") : folder;
}

/** Asks for the folder the image goes to; undefined when the user closed the picker */
export function pickNextDistroFolder(window: BrowserWindow | undefined, current: string): Promise<string | undefined> {
  return pick(window, {
    title: t("dialog.nextDistro.folderTitle"),
    defaultPath: nearestExisting(current),
    properties: ["openDirectory", "createDirectory"]
  });
}

/** Asks for a copy of the release the user downloaded: an archive, or an image Klive made */
export function pickNextDistroCopy(window: BrowserWindow | undefined): Promise<string | undefined> {
  return pick(window, {
    title: t("dialog.nextDistro.copyTitle"),
    defaultPath: app.getPath("downloads"),
    properties: ["openFile"],
    filters: [
      { name: t("dialog.nextDistro.copyFilter"), extensions: ["gz", "tgz", "zip", "cim"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ]
  });
}

async function pick(window: BrowserWindow | undefined, options: OpenDialogOptions): Promise<string | undefined> {
  const picked = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  return picked.canceled ? undefined : picked.filePaths[0];
}

function nearestExisting(folder: string): string {
  const parent = path.dirname(folder);
  return fs.existsSync(folder) || parent === folder ? folder : nearestExisting(parent);
}
