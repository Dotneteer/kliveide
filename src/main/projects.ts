import { saveAllIdeRenderersBeforeQuit } from "./floating-windows-host";
import path from "path";
import fs from "fs";

import type {
  BreakpointInfo,
  LogpointGroupState,
  SourceCommentSwitches
} from "@abstractions/BreakpointInfo";
import { breakpointMatchesScope } from "@common/utils/breakpoint-scope";
import { withoutBreakpointRuntimeState } from "@common/utils/breakpoint-filters";
import type { WatchInfo } from "@common/state/AppState";

import {
  closeFolderAction,
  dimMenuAction,
  incProjectFileVersionAction,
  openFolderAction,
  resetCompileAction,
  saveProjectSettingAction,
  setBuildRootAction,
  setExcludedProjectItemsAction,
  setMachineSpecificAction,
  setProjectBuildFileAction,
  setExportDialogInfoAction,
  setProjectAnnotationsAction,
  setWorkspaceSettingsAction,
  setWatchesAction,
  setSourceWatchesAction,
  setLogpointGroupsAction,
  setSourceCommentsAction,
} from "@state/actions";
import { app, BrowserWindow, dialog } from "electron";
import { mainStore } from "./main-store";
import { rawUnitTestSection } from "./unit-tests/unitTestProjectSettings";
import { ExportDialogSettings, KLIVE_HOME_FOLDER } from "./settings";
import { getKliveHomeBase } from "./portable";
import {
  PROJECT_TEMPLATES,
  PROJECT_FILE,
  LAST_PROJECT_FOLDER,
  KLIVE_PROJECT_ROOT,
  MEDIA_TAPE,
  BUILD_FILE
} from "@common/structs/project-const";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { MAKE_PROJECT_DIALOG } from "@messaging/dialog-ids";
import { forgetPlainFolder, isRememberedPlainFolder } from "./plain-folders";
import { changeMachineType } from "./registeredMachines";
import { chosenMachine, setStandIn } from "./standInMachine";
import { showStandInMessage } from "./standInMessage";
import { startupMachineSettled } from "./startupMachine";
import { wasDeclinedAtStartup } from "./next-distro/nextModelGate";
import { getModelConfig, newProjectModelIds } from "@common/machines/machine-registry";
import { fileChangeWatcher } from "./file-watcher";
import { processBuildFile } from "./build";
import { KliveGlobalSettings } from "@common/settings/setting-definitions";
import { appSettings, getSettingDefinition, saveAppSettings } from "./settings-utils";
import { get, set } from "lodash";
import { t } from "@common/i18n/i18n";
import {
  copyTemplate,
  findTemplateConflicts,
  listTemplateFiles,
  readTemplateMerge
} from "./project-template";
import type {
  ProjectConversionOptions,
  ProjectConversionResult,
  TemplateConflict
} from "@common/structs/project-conversion";

type ProjectCreationResult = {
  path?: string;
  errorMessage?: string;
};

/**
 * The folder a new project with this name would be created in, when something is already there
 * (issue #1768: the New Project dialog says so under the name field instead of failing on Create).
 * @param projectName The name of the new project
 * @param projectFolder The root folder the project would be created in; the default when empty
 * @returns The full path of the existing item, or undefined when the name is free
 */
export function getExistingProjectFolder(
  projectName: string,
  projectFolder?: string
): string | undefined {
  const fullProjectFolder = path.join(getKliveProjectFolder(projectFolder), projectName);
  return fs.existsSync(fullProjectFolder) ? fullProjectFolder : undefined;
}

/**
 * Creates a new project in the specified folder
 * @param machineId Machine ID of the project
 * @param projectName Name of the project subfolder
 * @param projectFolder Project home directory
 */
export async function createKliveProject(
  machineId: string,
  modelId: string | undefined,
  templateId: string,
  projectName: string,
  projectFolder?: string
): Promise<ProjectCreationResult> {
  const selectedTemplateId = templateId ?? "default";
  const projPath = getKliveProjectFolder(projectFolder);
  const fullProjectFolder = path.join(projPath, projectName);

  try {
    // --- The template must exist before anything is written: a missing one (issue #1744, a
    // --- machine shipped without its template) used to fail with a raw ENOENT after the project
    // --- folder was made, leaving an empty folder that blocked the next attempt
    const templateFolder = getTemplateFolder(machineId, selectedTemplateId);
    const missing = describeMissingTemplate(machineId, selectedTemplateId, templateFolder);
    if (missing) {
      return { errorMessage: missing };
    }

    // --- Check if the folder exists
    if (fs.existsSync(fullProjectFolder)) {
      return {
        errorMessage: t("messages.project.folderExists", { folder: fullProjectFolder })
      };
    }

    // --- Create the project folder
    fs.mkdirSync(fullProjectFolder, { recursive: true });

    // --- Copy templates (the folder is new, so nothing can be in the way)
    copyTemplate(templateFolder, fullProjectFolder, "all");

    // --- Create the project file
    writeNewProjectFile(fullProjectFolder, machineId, modelId, readTemplateMerge(templateFolder));
  } catch (err) {
    return {
      errorMessage: String(err)
    };
  }

  return {
    path: fullProjectFolder
  };
}

/**
 * Lists the template files that would land on existing items when the template is applied to the
 * folder. Nothing is written.
 * @param folder The folder to convert
 * @param machineId The machine whose template it is
 * @param templateId The template
 */
export function getProjectConversionConflicts(
  folder: string,
  machineId: string,
  templateId: string
): TemplateConflict[] {
  return findTemplateConflicts(getTemplateFolder(machineId, templateId), folder);
}

/**
 * Makes the open plain folder a Klive project: copies the template's files (replacing only the
 * existing files `overwrite` names), merges the template's project fragment, and writes
 * `klive.project` with the machine, model and build root. Everything is checked before anything
 * is written. The caller reopens the folder so it loads as a project.
 * @param options What to convert and how
 */
export async function convertFolderToProject(
  options: ProjectConversionOptions
): Promise<ProjectConversionResult> {
  const { folder, machineId, modelId, templateId, overwrite = [], buildRoot } = options;
  try {
    // --- The folder: the open one, and not a project yet. The project file is built from the
    // --- IDE's state (open documents, excluded items), which belongs to the open folder only.
    const project = mainStore.getState().project;
    if (!folder || !project?.folderPath || path.resolve(folder) !== path.resolve(project.folderPath)) {
      return { errorMessage: `Only the open folder can be made a Klive project: ${folder}` };
    }
    if (project.isKliveProject) {
      return { errorMessage: `${folder} is already a Klive project.` };
    }
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
      return { errorMessage: `Folder ${folder} does not exist.` };
    }

    // --- The template: required. Its `build.ksx` is what Compile, Run and Debug run, so a project
    // --- made without one could not build (decision Q7)
    if (!templateId) {
      return { errorMessage: "Choose a template to make the folder a Klive project." };
    }
    const templateFolder = getTemplateFolder(machineId, templateId);
    if (!fs.existsSync(templateFolder)) {
      return { errorMessage: `There is no '${templateId}' template for ${machineId}.` };
    }
    const templateFiles = listTemplateFiles(templateFolder);

    // --- The build root: inside the folder, and a file that exists or that the template writes
    if (buildRoot !== undefined) {
      const isInside =
        buildRoot.length > 0 &&
        !path.isAbsolute(buildRoot) &&
        !buildRoot.includes("\\") &&
        !buildRoot.split("/").some((part) => part === "" || part === "." || part === "..");
      const target = path.join(folder, ...buildRoot.split("/"));
      const exists = isInside && fs.existsSync(target) && fs.statSync(target).isFile();
      if (!isInside || !(exists || templateFiles.includes(buildRoot))) {
        return { errorMessage: `The build root ${buildRoot} is not a file in ${folder}.` };
      }
    }

    // --- Write: the template's files first, then the project file that makes it a project
    const copied = copyTemplate(templateFolder, folder, overwrite);
    const merge = readTemplateMerge(templateFolder);
    if (buildRoot !== undefined) {
      merge.builder = { ...(merge.builder ?? {}), roots: [buildRoot] };
    }
    writeNewProjectFile(folder, machineId, modelId, merge);
    forgetPlainFolder(folder);
    return { written: copied.written, skipped: copied.skipped };
  } catch (err) {
    return { errorMessage: String(err) };
  }
}

/** The folder of a machine's template; refuses names that would leave the templates folder */
function getTemplateFolder(machineId: string, templateId: string): string {
  for (const name of [machineId, templateId]) {
    if (!name || name === "." || name === ".." || /[\\/]/.test(name)) {
      throw new Error(`Invalid template name: ${machineId}/${templateId}`);
    }
  }
  return path.join(resolvePublicFilePath(PROJECT_TEMPLATES), machineId, templateId);
}

/** The subfolders of a folder, sorted; none when it does not exist */
function listSubfolders(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Says why a template cannot be used, or undefined when its folder exists */
function describeMissingTemplate(
  machineId: string,
  templateId: string,
  templateFolder: string
): string | undefined {
  if (fs.existsSync(templateFolder) && fs.statSync(templateFolder).isDirectory()) {
    return undefined;
  }
  const machineFolder = path.dirname(templateFolder);
  const templates = listSubfolders(machineFolder);
  if (templates.length === 0) {
    return t("messages.project.noMachineTemplates", {
      machine: machineId,
      machines: listSubfolders(path.dirname(machineFolder)).join(", ")
    });
  }
  return t("messages.project.noTemplate", {
    machine: machineId,
    template: templateId,
    templates: templates.join(", ")
  });
}

/**
 * Writes the project file of a new project (or of a folder made a project): the IDE's current
 * project structure, the template's fragment over it, then the machine, model and config.
 */
function writeNewProjectFile(
  folder: string,
  machineId: string,
  modelId: string | undefined,
  merge: Record<string, any>
): void {
  const project = { ...getKliveProjectStructureFromState([]), ...merge };
  project.machineType = machineId;
  // --- A new project without a model starts on the machine's new-project model (the Next's
  // --- newest core), so it never falls back to the model old model-less projects mean
  const newModelId = modelId ?? newProjectModelIds[machineId];
  project.modelId = newModelId;
  project.config = getModelConfig(machineId, newModelId);
  fs.writeFileSync(path.join(folder, PROJECT_FILE), JSON.stringify(project, null, 2));
}

/**
 * Opens a folder
 * @param browserWindow Host browser window
 */
export async function openFolder(browserWindow: BrowserWindow): Promise<void> {
  const lastFile = mainStore.getState()?.media?.[MEDIA_TAPE];
  const defaultPath =
    appSettings?.folders?.[LAST_PROJECT_FOLDER] ||
    (lastFile ? path.dirname(lastFile) : app.getPath("home"));
  mainStore.dispatch(dimMenuAction(true));

  // --- Open the project
  try {
    const dialogResult = await dialog.showOpenDialog(browserWindow, {
      title: t("messages.project.selectFolder"),
      defaultPath,
      properties: ["openDirectory"]
    });
    if (dialogResult.canceled || dialogResult.filePaths.length < 1) return;
    await openFolderByPath(dialogResult.filePaths[0], { offerConversion: true });
  } finally {
    mainStore.dispatch(dimMenuAction(false));
    mainStore.dispatch(resetCompileAction());
  }
}

/** How a folder is opened */
export type OpenFolderOptions = {
  /**
   * The user opened the folder (Open Folder, Open Recent, the `open` command): a plain folder gets
   * the offer to make it a Klive project. So does the IDE's reopen of the last folder at startup
   * (decision Q2). New Project, automation and the CLI leave it out.
   */
  offerConversion?: boolean;
};

/**
 * Opens the specified path
 * @param projectFolder Folder to open
 * @param options How the folder is opened
 * @returns null, if the operation is successful; otherwise, the error message
 */
export async function openFolderByPath(
  projectFolder: string,
  options: OpenFolderOptions = {}
): Promise<string | null> {
  // --- The project reopened at startup comes after the session's machine, which it may replace
  await startupMachineSettled();

  // --- Check if project files exists
  projectFolder = getKliveProjectFolder(projectFolder);
  if (!fs.existsSync(projectFolder)) {
    return `Folder ${projectFolder} does not exists.`;
  }
  // --- Every IDE renderer: the floating windows, then the IDE
  const canClose = await saveAllIdeRenderersBeforeQuit();
  if (!canClose) {
    return "Folder switch cancelled.";
  }
  const disp = mainStore.dispatch;
  disp(closeFolderAction());

  // --- Check if the folder is a Klive project
  const projectFile = path.join(projectFolder, PROJECT_FILE);
  let isValidProject = false;
  let loadError: string | null = null;
  if (fs.existsSync(projectFile)) {
    const projectContents = fs.readFileSync(projectFile, "utf8");
    try {
      const projectStruct = JSON.parse(projectContents) as KliveProjectStructure;
      isValidProject = !!(projectStruct.kliveVersion && projectStruct.machineType);

      // --- Apply the machine type saved in the project
      // --- (the project reopened at startup does not ask again for a download the user just declined)
      const toldAtStartup = wasDeclinedAtStartup(projectFolder, projectStruct.machineType, projectStruct.modelId);
      const machineOutcome = toldAtStartup
        ? "declined"
        : await changeMachineType(projectStruct.machineType, projectStruct.modelId, projectStruct.config);
      const machineApplied = machineOutcome === "applied";
      if (machineOutcome === "declined") {
        // --- A Next whose system software the user did not download: the machine that ran stays, and the
        // --- project keeps its own machine until the user changes the machine
        setStandIn({ machineId: projectStruct.machineType, modelId: projectStruct.modelId, config: projectStruct.config });
        const running = mainStore.getState()?.emulatorState;
        if (!toldAtStartup && running?.machineId) {
          showStandInMessage(
            { machineId: projectStruct.machineType, modelId: projectStruct.modelId },
            { machineId: running.machineId, modelId: running.modelId }
          );
        }
      }

      // --- Apply settings if the project is valid, merge with current state
      disp(setMachineSpecificAction(projectStruct.machineSpecific));
      disp(setExcludedProjectItemsAction(projectStruct.ide?.excludedProjectItems));
      disp(setBuildRootAction(projectStruct.builder?.roots, !!projectStruct.builder?.roots));
      disp(saveProjectSettingAction(projectStruct.settings));
      disp(setExportDialogInfoAction(projectStruct.exportDialog));
      disp(
        setProjectAnnotationsAction(
          typeof projectStruct.annotations === "string" ? projectStruct.annotations : undefined
        )
      );
      disp(setWorkspaceSettingsAction(undefined, projectStruct.workspaceSettings));

      // --- Restore the project's watch expressions. Unlike breakpoints this is not gated on the
      // --- machine: a watch is a symbol in this project's own compilation, not machine state. The
      // --- `?? []` matters — a project without saved watches must *clear* the list, otherwise the
      // --- previously open project's watches would leak into this one.
      disp(setWatchesAction(projectStruct.debugger?.watchExpressions ?? []));
      // --- `basicWatches`: the name project files written before the debugger became language-neutral use
      disp(setSourceWatchesAction(projectStruct.debugger?.sourceWatches ?? projectStruct.debugger?.basicWatches ?? []));
      // --- The logpoint group switch (`dev/plans/LOGPOINTS_PLAN.md` §4.6). Absent means everything
      // --- on, so a project without it resets what the previous project switched off. The
      // --- emulator reads it from the shared store.
      disp(setLogpointGroupsAction(readLogpointGroups(projectStruct.debugger?.logpointGroups)));
      // --- The ASSERTION / WPMEM switches (S6); absent means both on
      disp(setSourceCommentsAction(readSourceComments(projectStruct.debugger?.sourceComments)));

      // --- Restore breakpoints, but only onto the machine this project actually installed. If a
      // --- concurrent machine change superseded ours, the live machine is somebody else's and
      // --- wiping its breakpoints to install this project's would corrupt that machine's state.
      /*
       * A project from a newer Klive.
       *
       * Its breakpoints may use a notation this build reads differently — which is the whole reason
       * the marker exists. They are still loaded, because refusing would be worse than a warning
       * for something that is usually harmless, but the user is told where to look if a breakpoint
       * then behaves oddly.
       */
      const storedSchema = projectStruct.debugger?.schemaVersion;
      if (storedSchema !== undefined && storedSchema > DEBUGGER_STATE_SCHEMA_VERSION) {
        console.warn(
          `Project '${projectFolder}' stores breakpoints in schema ${storedSchema}, but this ` +
            `version of Klive understands ${DEBUGGER_STATE_SCHEMA_VERSION}. They have been ` +
            "loaded, but a breakpoint may not mean what it did in the newer version."
        );
      }

      // --- A declined machine (a Next without its SD card) leaves the machine that ran in its place
      // --- for this project: the breakpoints go onto it, as they would follow any machine change, so
      // --- the project's next save keeps them and they come along when its own machine runs.
      if (machineApplied || machineOutcome === "declined") {
        // --- Runtime state is stripped on the way in too: a hand-edited file (or one written by a
        // --- build with a bug) must not seed a hit counter or a condition error.
        const restoredBreakpoints = (projectStruct.debugger?.breakpoints ?? [])
          .filter((bp) => !(bp.line && bp.line <= 0))
          .map(withoutBreakpointRuntimeState);
        restoredBreakpoints.forEach((bp) => delete bp.resolvedAddress);

        // --- Install the whole set in one atomic call. The previous erase-then-add-each-one
        // --- sequence spanned many IPC round trips, during which a breakpoint the user toggled
        // --- in the IDE could be wiped or overwritten.
        //
        // --- Scoped to `project`: this call replaces only the breakpoints the project owns. It
        // --- used to replace *every* breakpoint the emulator held, so opening a project destroyed
        // --- breakpoints belonging to anything else — a `.nex` sidecar, or a live debug session.
        await getEmuApi().restoreBreakpoints(restoredBreakpoints, { kind: "project" });
        // --- The previous project's `LOGPOINT` comments belong to its build, not to this project;
        // --- they come back with this project's first build (`dev/plans/LOGPOINTS_PLAN.md` L10)
        await getEmuApi().restoreBreakpoints([], { kind: "annotation" });
      } else {
        console.warn(
          `Skipped restoring breakpoints for '${projectFolder}': the project's machine was ` +
            `superseded by a concurrent machine change.`
        );
      }
    } catch (err) {
      /*
       * The folder still opens, so its files can be reached and the project file fixed, but the
       * user is told. This used to be swallowed: a machine core that failed to load left an empty
       * Explorer and a blank document area with nothing to say why.
       */
      loadError =
        `The project in ${projectFolder} was not loaded completely: ` +
        (err instanceof Error ? err.message : String(err));
      console.error(loadError, err);
      reportProjectOpenError(
        t("messages.project.loadedIncompletely", {
          folder: projectFolder,
          error: err instanceof Error ? err.message : String(err)
        })
      );
    }
  }

  addRecentProject(projectFolder);
  disp(openFolderAction(projectFolder, isValidProject));

  // --- Start watching the changes in the opened folder, a plain folder's, too
  fileChangeWatcher.startWatching(projectFolder);

  // --- Chck for a build file
  const buildFile = path.join(projectFolder, BUILD_FILE);
  if (fs.existsSync(buildFile)) {
    disp(setProjectBuildFileAction(true));
    await processBuildFile();
  }

  // --- Save the folder into settings
  appSettings.folders ??= {};
  appSettings.folders[LAST_PROJECT_FOLDER] = projectFolder;
  saveAppSettings();

  // --- A plain folder the user opened: offer to make it a Klive project, unless they already said
  // --- to keep it plain. A project file that failed to load already got its error dialog.
  if (options.offerConversion && !isValidProject && !loadError && !isRememberedPlainFolder(projectFolder)) {
    offerProjectConversion(projectFolder);
  }
  return loadError;
}

/**
 * Shows the IDE's Make Klive Project dialog for the open folder. Not awaited: the open is complete,
 * and the dialog runs its own sequence (convert, reopen) when the user answers.
 * @param folder The plain folder just opened
 */
function offerProjectConversion(folder: string): void {
  getIdeApi()
    .displayDialog(MAKE_PROJECT_DIALOG, { folder, offer: true })
    .catch((err: unknown) => console.error("Could not offer to make the folder a Klive project", err));
}

/**
 * Tells the user that a project could not be loaded.
 *
 * A dialog rather than only the return value: the menu, the recent-projects list and the reopen at
 * startup all ignore what `openFolderByPath` returns. It is not awaited, so the open completes
 * while the dialog is up.
 * @param detail The failure, naming the project folder
 */
function reportProjectOpenError(detail: string): void {
  const options = {
    type: "error" as const,
    title: "Klive IDE",
    message: t("messages.project.notLoaded"),
    detail,
    buttons: [t("common.button.ok")]
  };
  const owner = BrowserWindow.getFocusedWindow();
  (owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)).catch(
    (err: unknown) => console.error("Could not show the project-open error", err)
  );
}

/**
 * Resolves the specified path using the public folder as relative root
 * @param toResolve Path to resolve
 * @returns Resolved path
 */
export function resolveHomeFilePath(toResolve: string): string {
  return path.isAbsolute(toResolve) ? toResolve : path.join(app.getPath("home"), toResolve);
}

/**
 * Resolves the specified path using the base of Klive's own folders as relative root. It is the user's home folder,
 * except in portable mode, where it is the portable data folder.
 * @param toResolve Path to resolve
 * @returns Resolved path
 */
export function resolveKliveHomeFilePath(toResolve: string): string {
  return path.isAbsolute(toResolve) ? toResolve : path.join(getKliveHomeBase(), toResolve);
}

/**
 * Resolves the specified path using the save folder as relative root
 * @param toResolve Path to resolve
 * @returns Resolved path
 */
export function resolveSavedFilePath(toResolve: string): string {
  const project = mainStore.getState().project;
  const isKliveProject = project?.isKliveProject ?? false;
  const projectFolder = project?.folderPath ?? "";
  const finalPath = path.isAbsolute(toResolve)
    ? toResolve
    : isKliveProject
      ? path.join(projectFolder, "SavedFiles", toResolve)
      : path.join(getKliveHomeBase(), KLIVE_HOME_FOLDER, "SavedFiles", toResolve);
  return finalPath;
}

/**
 * Resolves the specified path using the public folder as relative root
 * @param toResolve Path to resolve
 * @returns Resolved path
 */
export function resolvePublicFilePath(toResolve: string): string {
  return path.isAbsolute(toResolve) ? toResolve : path.join(process.env.PUBLIC, toResolve);
}

// --- Gets the klive folder for the specified project folder
export function getKliveProjectFolder(projectFolder: string): string {
  return projectFolder
    ? path.isAbsolute(projectFolder)
      ? projectFolder
      : path.join(getKliveHomeBase(), KLIVE_PROJECT_ROOT, projectFolder)
    : path.join(getKliveHomeBase(), KLIVE_PROJECT_ROOT);
}

// --- Get the current klive project structure to save
export async function getKliveProjectStructure(options: {
  includeBreakpoints?: boolean;
} = {}): Promise<KliveProjectStructure> {
  const includeBreakpoints = options.includeBreakpoints ?? true;
  const bpResponse = includeBreakpoints
    ? await getEmuApi().listBreakpoints()
    : { breakpoints: [] };
  // --- Only the breakpoints this project owns. `listBreakpoints` returns the emulator's whole set,
  // --- which is a union of sets owned by different persisters: a `.nex` sidecar's bank breakpoints
  // --- and a session's one-shots live in there too, and writing them here would store them twice
  // --- and then restore them from two diverging places.
  // --- The runtime-only fields `listBreakpoints` reports (live hit count, condition state) are
  // --- stripped: a counter restarts with the machine, and a stored one would also make every
  // --- save after a run differ from the last, rewriting the file for nothing.
  const projectBreakpoints = (bpResponse.breakpoints ?? [])
    .filter((bp) => breakpointMatchesScope(bp.owner, { kind: "project" }))
    .map(withoutBreakpointRuntimeState);
  return getKliveProjectStructureFromState(projectBreakpoints);
}

function getKliveProjectStructureFromState(breakpoints: BreakpointInfo[]): KliveProjectStructure {
  const state = mainStore.getState() ?? {};
  const emulatorState = state.emulatorState ?? {};
  const globalSettings: Record<string, any> = {};
  Object.keys(KliveGlobalSettings).forEach((key) => {
    if (getSettingDefinition(key)?.saveWithProject ?? false) {
      set(globalSettings, key, get(state.globalSettings, key));
    }
  });
  const unitTests = rawUnitTestSection(state.project?.folderPath);
  // --- While a machine stands in for a declined one (a Next without its SD card), the chosen one is kept
  const chosen = chosenMachine();
  return {
    kliveVersion: app.getVersion(),
    machineType: chosen ? chosen.machineId : emulatorState.machineId,
    modelId: chosen ? chosen.modelId : emulatorState.modelId,
    config: chosen ? chosen.config : emulatorState.config,
    clockMultiplier: emulatorState.clockMultiplier,
    soundLevel: emulatorState.soundLevel,
    soundMuted: emulatorState.soundMuted,
    savedSoundLevel: emulatorState.savedSoundLevel,
    media: state.media,
    machineSpecific: emulatorState.machineSpecific,
    ide: {
      excludedProjectItems: state.project?.excludedItems ?? []
    },
    viewOptions: {
      theme: state.theme
    },
    debugger: {
      schemaVersion: DEBUGGER_STATE_SCHEMA_VERSION,
      breakpoints,
      // --- Unlike breakpoints, watches live in the shared store rather than in the emulator, so
      // --- they are read straight from the state snapshot instead of over IPC.
      watchExpressions: state.watchExpressions ?? [],
      sourceWatches: state.sourceWatches ?? [],
      // --- Absent when everything logs, so a project that never touched the switch stays
      // --- byte-identical (`dev/plans/LOGPOINTS_PLAN.md` §4.6)
      ...(isDefaultLogpointGroups(state.logpointGroups)
        ? {}
        : { logpointGroups: state.logpointGroups }),
      // --- Absent when both are on (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` §4.8)
      ...(isDefaultSourceComments(state.sourceComments)
        ? {}
        : { sourceComments: state.sourceComments })
    },
    builder: {
      roots: state.project?.buildRoots ?? []
    },
    settings: state.projectSettings,
    exportDialog: state.project?.exportSettings,
    // --- Only when the project names its own sidecar; the default is written as no key at all
    ...(state.project?.annotations ? { annotations: state.project.annotations } : {}),
    workspaceSettings: state.workspaceSettings,
    // --- Written by hand, never by the IDE (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D19): carried over as is
    ...(unitTests !== undefined ? { unitTests } : {}),
  };
}

/**
 * Serializes project saves.
 *
 * A save is not atomic: it awaits a cross-window IPC round trip (to collect the breakpoints)
 * before writing the whole project file from a state snapshot. Two overlapping saves can
 * therefore finish in a different order than they started, letting an older snapshot be written
 * last and silently revert the newer one. Chaining them guarantees each save observes the state
 * as of its own turn, and that the last save to *start* is also the last to be written.
 */
let saveProjectChain: Promise<void> = Promise.resolve();

/**
 * Reads the current contents of the project file, or undefined when it cannot be read (it does not
 * exist yet, or it is inaccessible). An unreadable file must always count as "different" so that
 * the save goes ahead.
 * @param projectFile Full path of the project file
 */
function readProjectFileContents(projectFile: string): string | undefined {
  try {
    return fs.readFileSync(projectFile, "utf8");
  } catch {
    return undefined;
  }
}

// --- Saves the current Klive project
export function saveKliveProject(): Promise<void> {
  const runSave = async () => {
    const projectState = mainStore.getState().project;
    if (!projectState?.folderPath) return;
    // --- A plain folder (no valid `klive.project`) is never turned into a project behind the
    // --- user's back. Saving it used to write a full project file, so the folder silently became a
    // --- project on its next open (issue #1641).
    if (!projectState.isKliveProject) return;

    try {
      const projectFile = path.join(projectState.folderPath, PROJECT_FILE);
      const project = await getKliveProjectStructure();
      const projectContents = JSON.stringify(project, null, 2);

      // --- Writing a project file that is byte-for-byte identical to the one already on disk is
      // --- pure churn: it rewrites the file, wakes the project folder watcher, and - through
      // --- `incProjectFileVersionAction` - tells both renderers about a change that never
      // --- happened. The document layer answers that notification by persisting its (unchanged)
      // --- workspace and requesting another save, which closes a feedback loop that keeps
      // --- re-saving the project about once a second for as long as the project file is open as
      // --- a document. Comparing against the file itself, rather than a cached string, keeps an
      // --- externally modified project file correctly rewritten.
      if (readProjectFileContents(projectFile) === projectContents) return;

      fs.writeFileSync(projectFile, projectContents);
      mainStore.dispatch(incProjectFileVersionAction());
    } catch (err) {
      // --- A failed save must not break the chain for subsequent saves, but it should no longer
      // --- vanish without a trace either.
      console.error("Saving the Klive project failed.", err);
    }
  };

  saveProjectChain = saveProjectChain.then(runSave, runSave);
  return saveProjectChain;
}

let recentProjects: string[] = [];
const MAX_RECENT_PROJECTS = 10;

// --- Retrieve the recent projects
export function getRecentProjects(): string[] {
  return recentProjects;
}

// --- Set the recent projects (after loading the settings)
export function setRecentProjects(projects: string[]): void {
  recentProjects = projects;
}

// --- Add a recent project
function addRecentProject(projectFolder: string): void {
  projectFolder = projectFolder.replace(/\\/g, "/");
  if (recentProjects.includes(projectFolder)) {
    recentProjects = recentProjects.filter((p) => p !== projectFolder);
  }
  recentProjects.unshift(projectFolder);
  recentProjects = recentProjects.slice(0, MAX_RECENT_PROJECTS);
  appSettings.recentProjects = recentProjects;
  saveAppSettings();
}

type KliveProjectStructure = {
  kliveVersion: string;
  machineType?: string;
  modelId?: string;
  config?: Record<string, any>;
  viewOptions?: ViewOptions;
  clockMultiplier?: number;
  soundLevel?: number;
  soundMuted?: boolean;
  savedSoundLevel?: number;
  media?: Record<string, any>;
  machineSpecific?: Record<string, any>;
  keyMappingFile?: string;
  ide?: Record<string, any>;
  debugger?: DebuggerState;
  builder?: BuilderState;
  settings?: Record<string, any>;
  exportDialog?: ExportDialogSettings;
  workspaceSettings?: Record<string, any>;
  unitTests?: unknown;
  /** The project's annotation sidecar, relative to its folder (default `annotations.dis`). */
  annotations?: string;
};

interface ViewOptions {
  theme?: string;
  keyboardHeight?: number;
}

/**
 * The breakpoint schema this build writes and understands.
 *
 * **1** is "breakpoints as written since a positive ZX Spectrum Next partition index means an 8K
 * page". Bump it when the *meaning* of a stored breakpoint changes, and add the migration next to
 * the read — not when a field is merely added, which older and newer builds both survive because
 * every reader already tolerates absent fields.
 */
const DEBUGGER_STATE_SCHEMA_VERSION = 1;

// --- Represents the state of the debugger
type DebuggerState = {
  /**
   * The schema the stored breakpoints were written against.
   *
   * Absent in every project written before this marker existed, which is not a problem to fix: the
   * one semantic change so far — a positive ZX Spectrum Next partition index meaning an 8K page
   * rather than a 16K bank (§4.1) — is *not* migratable, because a stored index is genuinely
   * ambiguous and a user following the documented behaviour already meant the new reading.
   *
   * It exists so the **next** such change is migratable, and so a project written by a newer Klive
   * announces itself instead of loading breakpoints that quietly mean something else. See
   * `dev/ai/nex-debugging.md`, item 0.
   */
  schemaVersion?: number;
  breakpoints: BreakpointInfo[];
  /**
   * Watch expressions. Optional so that projects written by an older build still load — they simply
   * restore an empty list.
   */
  watchExpressions?: WatchInfo[];
  /** Source-level watch expressions (the Variables panel); optional for the same reason. */
  sourceWatches?: string[];
  /** The same list as project files written by older builds name it; read, never written. */
  basicWatches?: string[];
  /**
   * Which logpoint groups log (`dev/plans/LOGPOINTS_PLAN.md` §4.6). Absent when everything does - an
   * additive field, so no schema bump.
   */
  logpointGroups?: LogpointGroupState;
  /**
   * The ASSERTION / WPMEM comment switches (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` S6).
   * Absent when both are on - an additive field, so no schema bump.
   */
  sourceComments?: SourceCommentSwitches;
};

/** Are both comment switches on? */
function isDefaultSourceComments(state: SourceCommentSwitches | undefined): boolean {
  return !state || (state.assertion !== false && state.wpmem !== false);
}

/** The stored comment switches, validated: anything but an explicit `false` reads as on. */
export function readSourceComments(stored: unknown): SourceCommentSwitches | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const { assertion, wpmem } = stored as Record<string, unknown>;
  return {
    ...(assertion === false ? { assertion: false } : {}),
    ...(wpmem === false ? { wpmem: false } : {})
  };
}

/** Is this the default logpoint group state - everything on? */
function isDefaultLogpointGroups(state: LogpointGroupState | undefined): boolean {
  return !state || (state.enabled && !state.groups);
}

/**
 * The stored logpoint group state, validated: a malformed value is read as "everything on" (the
 * direction in which nothing is silently lost).
 */
export function readLogpointGroups(stored: unknown): LogpointGroupState | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const { enabled, groups } = stored as Record<string, unknown>;
  if (typeof enabled !== "boolean") return undefined;
  if (groups === undefined) return { enabled };
  if (!Array.isArray(groups) || groups.some((g) => typeof g !== "string")) return { enabled };
  return { enabled, groups: groups as string[] };
}

// --- Represents the state of the builder
type BuilderState = {
  roots: string[];
};
