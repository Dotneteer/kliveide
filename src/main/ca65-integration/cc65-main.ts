import fs from "fs";
import path from "path";
import { app, BrowserWindow, dialog } from "electron";
import { execa } from "execa";

import type { Cc65Info } from "@common/state/AppState";
import { applyProjectSettingAction, setCc65InfoAction } from "@common/state/actions";
import { t } from "@common/i18n/i18n";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { applyUserSetting } from "@main/settings-utils";
import { CA65_BIN_FOLDER, CA65_LINKER_CONFIG } from "./ca65-config";
import { cc65ToolName, isCc65Folder, parseCa65Version, resolveCc65Folder } from "./cc65-resolver";

/*
 * The Settings dialog's two cc65 rows (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18): the cc65 folder in
 * use with ca65's version (Browse sets `ca65.binFolder`, Reset clears it, so Klive finds cc65 again), and a C64
 * or VIC-20 project's linker configuration (`ca65.linkerConfig`, a project setting). The renderer cannot look at PATH or run
 * ca65, so main probes cc65 at startup and after each change and publishes what it found as the `cc65` app state.
 */

/** Finds cc65 as a build would and publishes it to the app state */
export async function refreshCc65Info(): Promise<Cc65Info> {
  const configured = createSettingsReader(mainStore.getState()).readSetting(CA65_BIN_FOLDER);
  const folder = resolveCc65Folder(typeof configured === "string" ? configured : undefined);
  let info: Cc65Info;
  if (typeof folder !== "string") {
    info = { missing: folder.missing };
  } else if (!folder) {
    info = {};
  } else {
    let version: string | undefined;
    try {
      const result = await execa(path.join(folder, cc65ToolName("ca65")), ["--version"], { reject: false, timeout: 5000 });
      version = parseCa65Version(`${result.stdout ?? ""}\n${result.stderr ?? ""}`);
    } catch {
      // --- Intentionally ignored: the row then shows the folder without a version
    }
    info = { folder, version };
  }
  mainStore.dispatch(setCc65InfoAction(info), "main");
  return info;
}

/** Browse: a folder that holds ca65 and ld65 becomes the user's `ca65.binFolder` */
export async function selectCc65Folder(owner: BrowserWindow | undefined): Promise<string | undefined> {
  const current = mainStore.getState()?.cc65?.folder;
  const options: Electron.OpenDialogOptions = {
    title: t("settings.integrations.cc65.select"),
    defaultPath: current || app.getPath("home"),
    properties: ["openDirectory"]
  };
  const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length < 1) return undefined;
  const folder = result.filePaths[0];
  if (!isCc65Folder(folder)) return t("settings.integrations.cc65.notCc65", { folder });
  applyUserSetting(CA65_BIN_FOLDER, folder);
  await refreshCc65Info();
  return undefined;
}

/** Reset: Klive finds cc65 itself again (PATH, then the usual folders) */
export async function resetCc65Folder(): Promise<void> {
  applyUserSetting(CA65_BIN_FOLDER, undefined);
  await refreshCc65Info();
}

/** Browse: the project's linker configuration, kept relative to the project folder when it is inside it */
export async function selectCa65LinkerConfig(owner: BrowserWindow | undefined): Promise<string | undefined> {
  const project = mainStore.getState()?.project;
  if (!project?.isKliveProject || !project.folderPath) return t("settings.integrations.ca65LinkerConfig.noProject");
  const options: Electron.OpenDialogOptions = {
    title: t("settings.integrations.ca65LinkerConfig.select"),
    defaultPath: project.folderPath,
    filters: [
      { name: t("settings.integrations.ca65LinkerConfig.filter"), extensions: ["cfg"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  };
  const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length < 1) return undefined;
  const file = result.filePaths[0];
  if (!fs.existsSync(file)) return undefined;
  const relative = path.relative(project.folderPath, file);
  const value = relative && !relative.startsWith("..") && !path.isAbsolute(relative) ? relative.split(path.sep).join("/") : file;
  mainStore.dispatch(applyProjectSettingAction(CA65_LINKER_CONFIG, value));
  await saveKliveProject();
  return undefined;
}

/** Forget: the project builds with its machine's configuration again */
export async function forgetCa65LinkerConfig(): Promise<string | undefined> {
  if (!mainStore.getState()?.project?.isKliveProject) return t("settings.integrations.ca65LinkerConfig.noProject");
  mainStore.dispatch(applyProjectSettingAction(CA65_LINKER_CONFIG, undefined));
  await saveKliveProject();
  return undefined;
}
