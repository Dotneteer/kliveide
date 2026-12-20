import type { FilePickerPort } from "@mvc/dialogs/DialogPorts";

import type { NewProjectRequest } from "./NewProjectModel";

export type NewProjectDialogResult = NewProjectRequest;

/**
 * Everything outside the dialog that creating a project touches, narrowed to
 * the steps the sequence actually performs.
 *
 * `loadBuildRoots` folds "wait for the main process to forward them" and "read
 * them" into one call: the dialog only ever wants the answer, and splitting it
 * would put a store read in the controller.
 */
export type NewProjectServicePort = {
  getTemplateDirectories(machineId: string): Promise<string[]>;
  // --- The models that need a download before they run (a Next's SD card): `favoriteKey` -> bytes
  getModelsNeedingDownload(): Promise<Record<string, number>>;
  // --- The full path of what is already where the project would go; undefined when the name is free
  getExistingProjectFolder(projectName: string, projectFolder: string): Promise<string | undefined>;
  createProject(request: NewProjectRequest): Promise<string>;
  // --- Resolves to a message when the folder could not be opened, rather than
  // --- rejecting; that is the shape the main process reports in.
  openFolder(path: string): Promise<string | undefined>;
  // --- Both wait for the project at `path`: until the main process's folder change arrives, the
  // --- previous project's tree and workspace are still loaded
  ensureProjectLoaded(path: string): Promise<void>;
  ensureWorkspaceLoaded(path: string): Promise<void>;
  loadBuildRoots(): Promise<string[]>;
  navigateTo(path: string): void;
  notify(type: "info" | "error", title: string, message: string): Promise<void>;
};

export type NewProjectClosePort = {
  // --- Awaited: the caller may need to finish opening the project before the
  // --- dialog goes away.
  created(result: NewProjectDialogResult): Promise<void> | void;
  cancelled(): void;
};

export type NewProjectPorts = {
  files: FilePickerPort;
  close: NewProjectClosePort;
  service: NewProjectServicePort;
};
