import type { CbmRunMachine } from "@common/commodore/programFiles";
import type { NextSdCardFileResult } from "@common/zxnext/nextSdCardFile";
import type { NextDistroStatus } from "@common/zxnext/nextDistribution";
import { ProjectNodeWithChildren } from "@abstractions/ProjectNode";
import type { HardDiskView } from "@common/diskfs/hardDisk";
import type { DiskEdit } from "@common/diskfs/edit";
import type { FmDriveRef, FmListing } from "@common/fileManager/fmTypes";
import type {
  FmConflictDecision,
  FmDeleteResult,
  FmJobResult,
  FmJobStatus,
  FmTransferPlan,
  FmTransferRequest
} from "@common/fileManager/fmJobTypes";
import type { SdCardFingerprint } from "@common/machineState/machineStateTypes";
import type { NextRtcKeptEntry } from "@common/zxnext/nextRtcKept";
import { buildMessagingProxy } from "./MessageProxy";
import type {
  ProjectConversionOptions,
  ProjectConversionResult,
  TemplateConflict
} from "@common/structs/project-conversion";
import type { UnitTestRunRequest, UnitTestRunResponse } from "@common/unit-tests/unitTestTypes";
import type { AddUnitTestSupportResult } from "@main/unit-tests/addUnitTestSupport";
import { MessengerBase } from "./MessengerBase";
import type { AppState } from "@common/state/AppState";
import type { IdeCommandResult } from "@renderer/abstractions/IdeCommandResult";
import type { NavigationEntry } from "@renderer/abstractions/NavigationLocation";
import type {
  FloatingDocumentRequest,
  FloatingDocumentResult,
  FloatingDocumentReveal,
  FloatingSavedDocument
} from "./floating-documents";
import { CompilerOptions, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import { SectorChanges } from "@emu/abstractions/SectorChanges";
import { ScriptStartInfo } from "@abstractions/ScriptStartInfo";
import { ScriptRunInfo } from "@abstractions/ScriptRunInfo";
import { AppSettings } from "@main/settings";
import type { EmuContentSizeHints } from "@common/utils/emu-window-size";
import type {
  ToolIntegrationApplyRequest,
  ToolProbeResult,
  ToolReleaseDownloadRequest,
  ToolReleaseDownloadResult,
  ToolReleaseListRequest,
  ToolReleaseListResult
} from "./ToolIntegration";
import type { ExternalToolId } from "@common/tools/externalTools";
import type {
  Z88dkDownloadProgress,
  Z88dkIntegrationApplyRequest,
  Z88dkProbeResult,
  Z88dkReleaseDownloadRequest,
  Z88dkReleaseDownloadResult,
  Z88dkReleaseListResult
} from "./Z88dkIntegration";
import type {
  BorielInstallResult,
  BorielNexDebug,
  BorielSetupDecision,
  BorielSetupStatus
} from "./BorielIntegration";

const NO_PROXY_ERROR = "Method should be implemented by a proxy.";

export type MessageBoxType = "none" | "info" | "error" | "question" | "warning";

export type ZxNextStorageRef = { kind: "current" } | { kind: "cim"; cimFile: string };

export type ZxNextStorageCopyDirection = "to" | "from";

export type ZxNextStorageCopyRequest = {
  direction: ZxNextStorageCopyDirection;
  storage: ZxNextStorageRef;
  hostPath: string;
  storagePath: string;
  overwrite?: boolean;
};

export type ZxNextStorageCopyResult = {
  hostPath: string;
  storagePath: string;
  cimFile: string;
  bytesCopied: number;
};

/**
 * This class defines the shape of the main process API that can be called from
 * the Emu and Ide processes. The methods are called through a JavaScript proxy.
 */
/** What `beginDiskImageEdit` hands back */
export type DiskImageEditStart = {
  contents: Uint8Array;
  /** The drive the image is in (0: A, 1: B), if any */
  drive?: number;
  /** The Microdrive the cartridge is in (0: 1, 1: 2), if any */
  microdrive?: number;
  /** The machine was running and the edit paused it */
  resume?: boolean;
  /** It was running under the debugger */
  debug?: boolean;
};

class MainApiImpl {
  /**
   * Reads a text file from disk and returns its contents as a string.
   * @param _path The file path to read.
   * @param _encoding The text encoding to use (default: utf8).
   * @param _resolveIn Optional base path context.
   */
  async readTextFile(_path: string, _encoding?: string, _resolveIn?: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reads a binary file from disk and returns its contents as a Uint8Array.
   * @param _path The file path to read.
   * @param _resolveIn Optional base path context.
   */
  async readBinaryFile(_path: string, _resolveIn?: string): Promise<Uint8Array> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Displays a message box dialog in the main window.
   * @param _messageType The type of message box to display.
   * @param _title The dialog title.
   * @param _message The dialog message.
   */
  async displayMessageBox(_messageType?: MessageBoxType, _title?: string, _message?: string) {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Asks the user to confirm overwriting an existing file.
   * @param _targetPath The target path that would be overwritten.
   */
  async confirmFileOverwrite(_targetPath: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Asks the user to confirm an action that cannot be undone: a question box with the action's own
   * button and Cancel (the default). Resolves true only when the action's button was chosen.
   * @param _title The box's title
   * @param _message The question
   * @param _detail What happens, in more words (optional)
   * @param _confirmLabel The action's button, a verb ("Take Over")
   */
  async confirmAction(_title: string, _message: string, _detail: string | undefined, _confirmLabel: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Where a new disk image goes unless the user names a folder: the open project's `disks` folder,
   * or `Klive/Disks` in Klive's home folder
   */
  async getDefaultDiskFolder(): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Creates a new disk file of the specified type in the given folder (empty: the default folder).
   * @param _diskFolder The folder to create the disk in.
   * @param _filename The name of the disk file.
   * @param _diskType The type of disk to create.
   */
  async createDiskFile(_diskFolder: string, _filename: string, _diskType: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts an edit of a disk image file (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, D4): a machine
   * running with the image in a drive is paused, and the file's current bytes come back.
   * @param _filePath The image's full path
   */
  async beginDiskImageEdit(_filePath: string): Promise<DiskImageEditStart> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Finishes an edit: the bytes replace the file (written beside it and renamed over; the session's
   * first edit keeps a `.bak`), a mounted disk is inserted again, and a paused machine runs on.
   * @param _filePath The image's full path
   * @param _contents The edited image
   * @param _start What `beginDiskImageEdit` returned (its contents left out)
   */
  async commitDiskImageEdit(
    _filePath: string,
    _contents: Uint8Array,
    _start?: Omit<DiskImageEditStart, "contents">
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Abandons an edit (it failed): a machine `beginDiskImageEdit` paused runs on
   * @param _start What `beginDiskImageEdit` returned (its contents left out)
   */
  async cancelDiskImageEdit(_start?: Omit<DiskImageEditStart, "contents">): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * What a hard-disk image (`.img`, `.hdf`, `.cim`) holds: its partitions, its FAT file system and a
   * folder's files (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, C2). Read sector by sector in the
   * main process: the image is never sent whole.
   */
  async queryHardDisk(
    _filePath: string,
    _options?: { partition?: number; dir?: string; deleted?: boolean }
  ): Promise<HardDiskView> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A file's contents on a hard-disk image */
  async readHardDiskFile(_filePath: string, _name: string, _partition?: number): Promise<Uint8Array> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * A file on the ZX Spectrum Next's current SD card (the selected card, or the model's own), read
   * under the SD card lock
   */
  async readNextSdCardFile(_name: string): Promise<NextSdCardFileResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A file's clusters on a hard-disk image (the Layout view) */
  async hardDiskFileClusters(_filePath: string, _name: string, _partition?: number): Promise<number[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Changes a hard-disk image; an image the machine uses as its SD card is edited under its lock */
  async editHardDisk(_filePath: string, _edit: DiskEdit, _partition?: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Copies a host folder's files and folders into a folder of a hard-disk image; returns the file count */
  async copyFolderToHardDisk(_filePath: string, _hostFolder: string, _targetDir?: string, _partition?: number): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** The File Manager's drives: this computer's volumes and folders, and the open project (`dev/ai/file-manager.md`) */
  async fmListDrives(): Promise<FmDriveRef[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** An image file opened as File Manager drives: one for a floppy or cartridge, one per FAT partition */
  async fmOpenImage(_filePath: string): Promise<FmDriveRef[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A folder of a File Manager drive; the drive's top when `dir` is omitted */
  async fmList(_driveId: string, _dir?: string): Promise<FmListing> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A file's bytes on a File Manager drive (a Spectrum file's header left out) */
  async fmRead(_driveId: string, _path: string): Promise<Uint8Array> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Plans a File Manager copy or move: what it writes, its conflicts, whether it fits (§5.2) */
  async fmPlanTransfer(_request: FmTransferRequest): Promise<FmTransferPlan> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Runs a planned copy or move; resolves when it is done or cancelled */
  async fmRunTransfer(_id: string, _decisions: Record<number, FmConflictDecision>): Promise<FmJobResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** A File Manager job's progress */
  async fmJobStatus(_id: string): Promise<FmJobStatus | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Asks a running File Manager job to stop after the file it is writing */
  async fmCancelJob(_id: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Deletes files and folders of a File Manager drive: to the Trash on this computer, for good on an image */
  async fmDelete(_driveId: string, _paths: string[]): Promise<FmDeleteResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Makes a folder in a folder of a File Manager drive; resolves to its path */
  async fmMkdir(_driveId: string, _dir: string, _name: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Renames a file or folder of a File Manager drive; resolves to its new path */
  async fmRename(_driveId: string, _path: string, _newName: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Moves a file one place earlier (-1) or later (1) on a tape drive */
  async fmMoveOnTape(_driveId: string, _name: string, _by: -1 | 1): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Creates a formatted hard-disk image (`.img`, `.hdf` or `.cim` by the name's extension) */
  async createHardDiskImage(
    _filePath: string,
    _options: { sizeMb: number; fatType: 16 | 32; label?: string; partitioned?: boolean }
  ): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a folder selection dialog and returns the selected folder path.
   * @param _settingsId Optional settings key for default path.
   */
  async showOpenFolderDialog(_settingsId?: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a file selection dialog and returns the selected file path.
   * @param _filters Optional file filters for the dialog.
   * @param _settingsId Optional settings key for default path.
   */
  async showOpenFileDialog(
    _filters?: { name: string; extensions: string[] }[],
    _settingsId?: string
  ): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a save dialog on the IDE window and returns the chosen path, or undefined when canceled.
   * The dialog itself confirms replacing an existing file.
   * @param _options `defaultPath` is a file name or a full path; with `settingsId` the dialog opens
   * in the folder used last under that key and remembers the new one
   */
  /**
   * The save dialog of "Export as source": opened in the export folder (`export.sourceFolder`, or
   * the suggested default), whose choice is remembered in the project's or the user's settings.
   */
  async showSourceExportDialog(_options: {
    title: string;
    defaultName: string;
    filters: { name: string; extensions: string[] }[];
  }): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  async showSaveFileDialog(_options: {
    title?: string;
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
    settingsId?: string;
  }): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Gets the directory content, filtered as needed for the project.
   * @param _directory The directory path to list.
   */
  async getDirectoryContent(_directory: string): Promise<ProjectNodeWithChildren> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a folder in the IDE or by path, returns error message or null.
   * @param _folder Optional folder path to open.
   * @param _offerConversion True when the user opened the folder, or the IDE reopened the last one
   * at startup: a plain folder then gets the offer to make it a Klive project. Without a folder
   * (the picker) the offer is always made.
   * @returns Error message or null if successful.
   */
  async openFolder(_folder?: string, _offerConversion?: boolean): Promise<string | null> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Remembers that the user keeps the folder as a plain folder, so the offer to make it a Klive
   * project is not repeated.
   * @param _folder The folder.
   */
  async rememberPlainFolder(_folder: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Checks a Z88 card file and returns its status or content.
   * @param _path The card file path.
   * @param _expectedSize Optional expected size of the card.
   */
  async checkZ88Card(_path: string, _expectedSize?: number): Promise<any> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Creates a new Klive project and returns its path.
   * @param _machineId The machine type ID.
   * @param _projectName The name of the new project.
   * @param _folder Optional folder to create the project in.
   * @param _modelId Optional model ID.
   * @param _templateId Optional template ID.
   */
  async createKliveProject(
    _machineId: string,
    _projectName: string,
    _folder?: string,
    _modelId?: string,
    _templateId?: string
  ): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The full path of the item already where a new project with this name would be created, or
   * undefined when the name is free. Nothing is written.
   * @param _projectName The name of the new project.
   * @param _folder Optional folder to create the project in.
   */
  async getExistingProjectFolder(_projectName: string, _folder?: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Lists the template files that would replace or collide with existing items when the template
   * is applied to a folder being made a Klive project. Nothing is written.
   * @param _folder The folder to convert.
   * @param _machineId The machine whose template it is.
   * @param _templateId The template.
   */
  async getProjectConversionConflicts(
    _folder: string,
    _machineId: string,
    _templateId: string
  ): Promise<TemplateConflict[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Makes the open plain folder a Klive project. The caller reopens the folder afterwards.
   * @param _options The folder, machine, model, template, files to overwrite and build root.
   */
  async convertFolderToProject(
    _options: ProjectConversionOptions
  ): Promise<ProjectConversionResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns a string of globally excluded project items.
   */
  async getGloballyExcludedProjectItems(): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Adds items to the global exclusion list and returns the updated list.
   * @param _files The files or folders to exclude.
   */
  async addGlobalExcludedProjectItem(_files: string[]): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets the global exclusion list to the provided files.
   * @param _files The new exclusion list.
   */
  async setGloballyExcludedProjectItems(_files: string[]): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Deletes a file or folder from disk.
   * @param _isFolder True if the target is a folder, false for a file.
   * @param _name The file or folder name.
   */
  async deleteFileEntry(_isFolder: boolean, _name: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Adds a new file or folder to the specified location.
   * @param _name The name of the new file or folder.
   * @param _isFolder True to create a folder, false for a file.
   * @param _folder Optional parent folder path.
   */
  async addNewFileEntry(_name: string, _isFolder?: boolean, _folder?: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Renames a file or folder on disk.
   * @param _oldName The current name of the file or folder.
   * @param _newName The new name for the file or folder.
   */
  async renameFileEntry(_oldName: string, _newName: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves text data to a file and returns the file path.
   * @param _path The file path to save to.
   * @param _data The text data to write.
   * @param _resolveIn Optional base path context.
   */
  async saveTextFile(_path: string, _data: string, _resolveIn?: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The absolute path of a file in the Klive home folder (`<home>/Klive`, or the portable data
   * folder's `Klive`): where a user's annotations of a shipped ROM are kept
   * (`dev/patterns/annotations.md`, "ROM Annotations").
   * @param _relative The path inside the Klive home folder
   */
  async resolveKliveHomePath(_relative: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Follow an annotation sidecar (an absolute `.dis` path) for changes made by other programs: the
   * main process calls `IdeApi.annotationFileChanged` when it changes on disk. Each call is counted;
   * `unwatchAnnotationFile` releases one. Returns false when the file's folder cannot be watched.
   * @param _filePath An absolute sidecar path
   */
  async watchAnnotationFile(_filePath: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Release one `watchAnnotationFile` of a sidecar.
   * @param _filePath An absolute sidecar path
   */
  async unwatchAnnotationFile(_filePath: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Follow a label file the project imports (`c64.labelFiles`, an absolute path) for changes: the main process
   * calls `IdeApi.labelFileChanged` when it changes on disk. Counted like `watchAnnotationFile`.
   * @param _filePath An absolute label file path
   */
  async watchLabelFile(_filePath: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Release one `watchLabelFile` of a label file.
   * @param _filePath An absolute label file path
   */
  async unwatchLabelFile(_filePath: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Whether a file can be written next to the given one (its folder exists and is writable): a
   * user ROM's sidecar goes beside it when it can, in the Klive home folder when it cannot.
   * @param _filePath An absolute file path
   */
  async canWriteBeside(_filePath: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Assembles Klive Z80 (or 6502) source held in memory and returns its segments and errors, with no
   * file I/O: how source export (`dev/patterns/reverse-engineering-tools.md`, "Export as source", R10) proves its output
   * reassembles to the bytes it came from.
   * @param _source The source text (it names its own `.model`)
   * @param _cpu `m6502` for Klive 6502 source (a Commodore ROM's export); the Z80 otherwise
   */
  async assembleText(_source: string, _cpu?: "z80" | "m6502"): Promise<AssembledText> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Assembles instructions one by one, each at its own address, and returns each one's bytes or
   * why it does not assemble: the byte check of a SkoolKit import
   * (`dev/patterns/reverse-engineering-tools.md`, S-T2). The assembler lives in the main process.
   */
  async assembleLines(
    _lines: { text: string; address: number }[],
    _z80n: boolean
  ): Promise<({ bytes: number[] } | { error: string })[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves binary data to a file and returns the file path.
   * @param _path The file path to save to.
   * @param _data The binary data to write.
   * @param _resolveIn Optional base path context.
   */
  async saveBinaryFile(_path: string, _data: Uint8Array, _resolveIn?: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The SD card image the ZX Spectrum Next uses now, with a fingerprint of its content
   * (`dev/plans/SNAPSHOT_SAVING_AND_STATE_FILES_PLAN.md` D12); undefined when there is no image file.
   */
  async getSdCardFingerprint(): Promise<SdCardFingerprint | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The SD card a state or recording saved on a machine will use once that machine runs, with a
   * fingerprint: the Next model's card, or the DivMMC's, whatever machine runs now; undefined when
   * there is no image file.
   * @param _offerDownload A Next model whose card is not on this computer offers the download first
   * and throws when the user does not get it
   */
  async getSdCardFingerprintFor(
    _machineId: string,
    _modelId: string | undefined,
    _offerDownload: boolean
  ): Promise<SdCardFingerprint | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The Klive version (the app's package version, "x.y.z").
   */
  async getAppVersion(): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves the current project state to disk.
   */
  async saveProject(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Copies the specified file to the SD card image.
   * @param _srcFile
   * @param _destFile The destination file path on the SD card image.
   */
  async copyToSdCard(_srcFile: string, _destFile: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Copies a file between the host filesystem and ZX Spectrum Next storage.
   * @param _request Copy direction, storage target, host path, and storage path.
   */
  async copyZxNextStorageFile(
    _request: ZxNextStorageCopyRequest
  ): Promise<ZxNextStorageCopyResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves application settings to disk.
   */
  async saveSettings(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the current user settings object.
   */
  async getUserSettings(): Promise<Record<string, any>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the current project settings object.
   */
  async getProjectSettings(): Promise<Record<string, any>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Applies a user setting and saves it.
   * @param _key The setting key.
   * @param _value The value to set (omit to remove).
   */
  async applyUserSettings(_key: string, _value?: any): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Applies a project setting and saves it.
   * @param _key The setting key.
   * @param _value The value to set.
   */
  async applyProjectSettings(_key: string, _value?: any): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Moves or copies settings between user and project scopes.
   * @param _pull True to move from user to project, false for the reverse.
   * @param _copy True to copy, false to merge.
   */
  async moveSettings(_pull: boolean, _copy: boolean): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Probes a folder or executable path as a possible installation of an external tool.
   * @param _tool The tool to set up.
   * @param _path Folder or executable path to probe.
   */
  async probeToolPath(_tool: ExternalToolId, _path: string): Promise<ToolProbeResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns an external tool's executable candidates detected from the current PATH.
   */
  async getToolPathSuggestions(_tool: ExternalToolId): Promise<ToolProbeResult[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The folder an external tool's releases are downloaded into by default (`~/lz80n`).
   * @param _tool The tool to set up.
   */
  async getToolDefaultDownloadFolder(_tool: ExternalToolId): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Lists an external tool's GitHub releases and marks compatible assets for the current platform.
   * @param _tool The tool to set up.
   * @param _request Release list options.
   */
  async listToolReleases(
    _tool: ExternalToolId,
    _request?: ToolReleaseListRequest
  ): Promise<ToolReleaseListResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Downloads and prepares a selected release asset of an external tool under a destination folder.
   * @param _tool The tool to set up.
   * @param _request Selected release asset and destination folder.
   */
  async downloadToolRelease(
    _tool: ExternalToolId,
    _request: ToolReleaseDownloadRequest
  ): Promise<ToolReleaseDownloadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Validates an external tool's executable by compiling a tiny program.
   * @param _tool The tool to set up.
   * @param _executablePath Executable path to validate.
   */
  async validateToolExecutable(_tool: ExternalToolId, _executablePath: string): Promise<ToolProbeResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Applies a validated tool setup to user or project settings.
   * @param _tool The tool to set up.
   * @param _request Validated integration settings.
   */
  async applyToolIntegration(_tool: ExternalToolId, _request: ToolIntegrationApplyRequest): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Probes a folder (or zcc itself) as a possible z88dk installation, without running it.
   * @param _path Folder or executable path to probe.
   */
  async probeZ88dkPath(_path: string): Promise<Z88dkProbeResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the z88dk installations found on this machine, each with its version.
   */
  async getZ88dkPathSuggestions(): Promise<Z88dkProbeResult[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Lists the z88dk GitHub releases, supported ones first (cached; `refresh` asks GitHub again).
   * @param _request Release list options.
   */
  async listZ88dkReleases(_request?: { refresh?: boolean }): Promise<Z88dkReleaseListResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Downloads, installs and tests a z88dk release asset as `<destination>/<tag>`.
   * @param _request Selected release asset and destination folder.
   */
  async downloadZ88dkRelease(_request: Z88dkReleaseDownloadRequest): Promise<Z88dkReleaseDownloadResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reports what the running z88dk download is doing.
   */
  async getZ88dkDownloadProgress(): Promise<Z88dkDownloadProgress> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Cancels the running z88dk download.
   */
  async cancelZ88dkDownload(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The folder z88dk releases are downloaded into by default (`~/KliveTools/z88dk`).
   */
  async getZ88dkDefaultDownloadFolder(): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Validates a z88dk installation: reads zcc's version and compiles a one-line program.
   * @param _root The install folder.
   */
  async validateZ88dkInstall(_root: string): Promise<Z88dkProbeResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Applies a validated z88dk installation to user or project settings.
   * @param _request Validated integration settings.
   */
  async applyZ88dkIntegration(_request: Z88dkIntegrationApplyRequest): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reports the bundled Boriel BASIC kit and the installation the settings point at (probed).
   */
  async getBorielSetupStatus(): Promise<BorielSetupStatus> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Installs the bundled Boriel BASIC kit into a folder and, when it works, records it in the settings.
   * @param _folder The installation folder.
   */
  async installBoriel(_folder: string): Promise<BorielInstallResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Accepts an existing Boriel BASIC installation (a folder or zxbc itself) and records it.
   * @param _itemPath The folder or executable.
   */
  async useExistingBoriel(_itemPath: string): Promise<BorielInstallResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Makes Klive BASIC or Boriel BASIC the compiler of BASIC programs (the `zxbasic.compiler` user setting).
   * @param _choice "klive" or "boriel".
   */
  async setBasicCompiler(_choice: "klive" | "boriel"): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The source-level debug sidecar for a `.nex` that zxbc built outside Klive, made from the zxbc
   * `.dbg` beside it; why that `.dbg` cannot be used; or undefined when there is none.
   * @param _nexPath The `.nex` file.
   */
  async borielNexDebug(_nexPath: string): Promise<BorielNexDebug | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Remembers the user's answer to the Boriel BASIC setup offer.
   * @param _decision "declined" (don't ask again for this kit) or "postponed".
   */
  async recordBorielSetupDecision(_decision: BorielSetupDecision): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Compiles a file using the specified language and options.
   * @param _filename The file to compile.
   * @param _language The language to use.
   * @param _options Optional compiler options.
   * @param _params Optional additional parameters.
   */
  async compileFile(
    _filename: string,
    _language: string,
    _options?: CompilerOptions,
    _params?: any
  ): Promise<KliveCompilerOutput> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Runs the unit tests of the last build in a worker (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D6, D15): the
   * caller builds first. Results stream into the store; the whole run comes back when it ends.
   * @param _request Which tests, and how
   */
  async runUnitTests(_request: UnitTestRunRequest): Promise<UnitTestRunResponse> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Stops the unit-test run in progress, if any */
  async cancelUnitTests(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Adds unit-test support to the build root (D4, D5): the include file and the include line
   * @param _buildRoot The build root's full path
   * @param _language Its language (`kz80-asm`, `sjasmp`)
   */
  async addUnitTestSupport(_buildRoot: string, _language: string): Promise<AddUnitTestSupportResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts a background compilation process for a file using the specified language and options.
   * This method initiates compilation but does not wait for it to complete.
   * @param _filename The file to compile in the background.
   * @param _language The language to use for compilation.
   * @param _options Optional compiler options.
   * @param _params Optional additional parameters for the compiler.
   * @returns A boolean indicating whether the background compilation was started.
   * Returns false if the compilation is already in progress.
   */
  async startBackgroundCompile(
    _filename: string,
    _language: string,
    _options?: CompilerOptions,
    _params?: any
  ): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Determines if a line in a file can have a breakpoint.
   * @param _line The line of code to check.
   * @param _language The language of the file.
   */
  async canLineHaveBreakpoint(_line: string, _language: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Shows a file or folder in the system's file explorer.
   * @param _itemPath The path to show in the file explorer.
   */
  async showItemInFolder(_itemPath: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Exits the application.
   */
  async exitApp(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens the Klive website in the default browser.
   * @param _docsPath Optional page of the site to open, e.g. `/working-with-ide/breakpoints#…`
   */
  async showWebsite(_docsPath?: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Saves changes to a disk image file.
   * @param _diskIndex The index of the disk to save.
   * @param _changes The sector changes to write.
   */
  async saveDiskChanges(_diskIndex: number, _changes: SectorChanges): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Writes the slots the guest changed into Microdrive `drive`'s `.mdr` file (`dev/plans/MICRODRIVE_PLAN.md`)
   * @param _drive Microdrive 1 (0) or 2 (1)
   * @param _changes The changed slots, keyed by slot, 543 bytes each
   */
  async saveMicrodriveChanges(_drive: number, _changes: SectorChanges): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the list of template directories for a machine.
   * @param _machineId The machine type ID.
   */
  async getTemplateDirectories(_machineId: string): Promise<string[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts a script, optionally with function and text.
   * @param _filename The script file to run.
   * @param _scriptFunction Optional function to invoke.
   * @param _scriptText Optional script text to run.
   * @param _speciality Optional script speciality.
   */
  async startScript(
    _filename: string,
    _scriptFunction?: string,
    _scriptText?: string,
    _speciality?: string
  ): Promise<ScriptStartInfo> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Stops a running script by ID or filename.
   * @param _idOrFilename The script ID or filename.
   */
  async stopScript(_idOrFilename: number | string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Closes a running script.
   * @param _script The script run info object.
   */
  async closeScript(_script: ScriptRunInfo): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Removes completed scripts from the manager.
   */
  async removeCompletedScripts(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Resolves a module for a script.
   * @param _mainFile The main script file.
   * @param _moduleName The module name to resolve.
   */
  async resolveModule(_mainFile: string, _moduleName: string): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the list of available build function IDs.
   */
  async getBuildFunctions(): Promise<string[]> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Removes a file from the project's build roots.
   * @param _filename The file to remove from build roots.
   */
  async checkBuildRoot(_filename: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reads a sector from the SD card and returns its data.
   * @param _sectorIndex The sector index to read.
   * @param _card The card: 0, or 1 for a ZX Spectrum Next's second reader (`MEDIA_SD_CARD_2`), or
   * `SD_CARD_DIVMMC` for the DivMMC's.
   */
  async readSdCardSector(_sectorIndex: number, _card?: number): Promise<Uint8Array> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Writes data to a sector on the SD card.
   * @param _sectorIndex The sector index to write.
   * @param _data The data to write to the sector.
   * @param _card The card: 0, or 1 for a ZX Spectrum Next's second reader, or `SD_CARD_DIVMMC`.
   * @returns Object with success status and persistence confirmation flag.
   */
  async writeSdCardSector(
    _sectorIndex: number,
    _data: Uint8Array,
    _card?: number
  ): Promise<{ success: boolean; persistenceConfirmed: boolean }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the total number of 512-byte sectors on the mounted SD card image; 0 for an empty slot.
   * @param _card The card: 0, or 1 for a ZX Spectrum Next's second reader, or `SD_CARD_DIVMMC`.
   */
  async getSdCardInfo(_card?: number): Promise<{ totalSectors: number }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The Z80-MBC2's SD card, a host folder: files by number (`@common/mbc2/cardFiles`), results as `Mbc2CardError`.
   * Is there a card?
   */
  async mbc2CardMount(): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Does the card have the file, and how long is it? */
  async mbc2CardOpen(_file: number): Promise<{ error: number; size: number }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Up to `_length` bytes of a file of the card; fewer at its end */
  async mbc2CardRead(_file: number, _position: number, _length: number): Promise<{ error: number; data: Uint8Array }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** What the Z80-MBC2's printer printed, added to its text file (`src/main/mbc2-printer.ts`) */
  async mbc2Print(_data: Uint8Array): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Writes one 512-byte sector inside a file of the card */
  async mbc2CardWriteSector(_file: number, _sector: number, _data: Uint8Array): Promise<number> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The machine models that need a download before they run (a ZX Spectrum Next's SD card, for the
   * model lists): `favoriteKey` -> the download's size in bytes
   */
  async getModelsNeedingDownload(): Promise<Record<string, number>> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Runs a machine's setup before the emulator switches to it from a file (a machine state, a debug
   * recording): a ZX Spectrum Next whose distribution is not here offers its download. False when the
   * machine cannot run (the user declined).
   */
  async prepareMachine(_machineId: string, _modelId?: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts getting the distribution (System/Next) of a ZX Spectrum Next model, then making the model's SD
   * card; returns at once. The download dialog polls `getNextDistroStatus`.
   * @param _modelId The Next model (`nextProfiles.ts`)
   * @param _folder The folder the distribution's image goes to
   * @param _file A copy of the release the user has, used in place of the download
   */
  async startNextDistro(_modelId: string, _folder: string, _file?: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** How far the work for a ROM set (`nextRomSets.json`) is */
  async getNextDistroStatus(_setId: string): Promise<NextDistroStatus> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Stops the work for a ROM set; it leaves no unfinished file */
  async cancelNextDistro(_setId: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Asks for the folder of the distribution's image; undefined when the user picked none */
  async pickNextDistroFolder(_current: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Asks for a copy of the release the user downloaded; undefined when the user picked none */
  async pickNextDistroCopy(): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Opens the Next License, on SpecNext's GitLab, in the browser */
  async showNextLicense(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Makes sure the distribution of a ROM set is on this computer, offering its download when it is not.
   * False when the user declined.
   */
  async ensureNextRomSet(_setId: string): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * A ZX Spectrum Next model's kept real-time clock (`zxnext-rtc.json`), or undefined.
   * @param _profileId The Next model (`nextProfiles.ts`)
   */
  async getNextRtcState(_profileId: string): Promise<NextRtcKeptEntry | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Keeps a ZX Spectrum Next model's real-time clock in `zxnext-rtc.json`.
   * @param _profileId The Next model (`nextProfiles.ts`)
   * @param _entry The clock
   */
  async saveNextRtcState(_profileId: string, _entry: NextRtcKeptEntry): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a file or folder with the system shell.
   * @param _path The path to open.
   * @returns An object with the opened path or error.
   */
  async openWithShell(_path: string): Promise<{ path?: string; error?: string }> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Returns the current application settings object.
   */
  async getAppSettings(): Promise<AppSettings> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Whether the IDE leaves the last project closed at startup, because Klive was started with
   * `--machine` or `--start` (the project's own machine would replace that machine).
   */
  async skipsLastProjectReopen(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reloads the currently selected tape file.
   */
  async reloadTapeFile(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Inserts a tape file: the same path as the emulator's "Select Tape File..." menu, so the media
   * state, the Eject menu and the remembered folder all follow. Inserting the tape already in the
   * deck reloads it from block 0.
   * @param _filename The tape's full path
   * @returns An error message, or undefined when the tape was inserted
   */
  async setTapeFile(_filename: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Puts a disk image file into the C64's or the VIC-20's drive 8: the same path as Machine › Disks › Insert Disk, so the media
   * state, the media strip and the project follow; the leaving disk's writes are saved first (IDE_INTEGRATION.md
   * step 7l, Run from disk)
   * @param _filename The image's full path (D64, G64, P64 or NIB)
   * @returns An error message, or undefined when the disk went in
   */
  async insertCbmDisk(_filename: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Puts the cartridge Run built into the expansion port of the C64 or the VIC-20: the same path as Machine › Cartridge › Insert, so the
   * media state, the media strip and the project follow. A running machine power-cycles with it.
   * @param _machine The machine the cartridge is for
   * @param _filename The `.crt` file's full path
   * @returns An error message, or undefined when the cartridge went in
   */
  async insertCbmCartridge(_machine: CbmRunMachine, _filename: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Run on the RC2014 starts a program through the Small Computer Monitor: with another ROM in the socket, asks whether to
   * put the monitor back.
   * @returns Whether the monitor is there
   */
  async offerRc2014Monitor(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Writes the banks a program wrote to the C64's EasyFlash into the cartridge's `.crt` file
   * @param _changes The written 8K banks, by bank (ROMH's plus 64)
   */
  async saveC64CartridgeChanges(_changes: Map<number, Uint8Array>): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /** Empties the expansion port of the C64 or the VIC-20, as Machine › Cartridge › Remove does */
  async removeCbmCartridge(_machine: CbmRunMachine): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a file dropped onto the emulator window (`droppedFileAction`): a snapshot is run through
   * its IDE command, a tape is inserted. Problems are shown in a message box by the main process.
   * @param _path The dropped file's full path
   * @returns An error message, or undefined when the file was opened
   */
  async openDroppedFile(_path: string): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Brings the emulator window to the front and gives it the keyboard focus (restoring it if it is
   * minimized). Used after an IDE action starts the machine on something the user then types into,
   * such as loading a tape, so the keys reach the machine and not the IDE.
   */
  async focusEmuWindow(): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  // --- Floating document windows

  /**
   * Opens a document in a new floating window (Pop Out to Window). The caller closes its own tab
   * only when this answers with a slot.
   * @param _request The document as the workspace saves it, and the area it comes from
   */
  async openFloatingDocument(_request: FloatingDocumentRequest): Promise<FloatingDocumentResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Docks the document of a floating window back into the IDE, then destroys the window.
   * @param _slot The window's slot
   * @param _document The document with its current position and view state
   */
  async dockFloatingDocument(_slot: number, _document: FloatingSavedDocument): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Destroys a floating window once its renderer ran the close path (Close)
   * @param _slot The window's slot
   */
  async closeFloatingDocument(_slot: number): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Focuses the window that holds a document and moves its view; false when it does not float.
   * @param _reveal The document and the position
   */
  async focusFloatingDocument(_reveal: FloatingDocumentReveal): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Records the current position and view state of a floating window's document (the workspace
   * saves it, plan Q3).
   * @param _slot The window's slot
   * @param _document The document
   */
  async updateFloatingDocument(_slot: number, _document: FloatingSavedDocument): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The file of a document was renamed: its floating window, if any, follows.
   * @param _oldId The old path
   * @param _newId The new path
   */
  async renameFloatingDocument(_oldId: string, _newId: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The main process's whole current state. A floating window opens long after the broadcasts
   * the other windows received at startup, so it starts from this (plan §3.2).
   */
  async getFullState(): Promise<AppState> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens a document in the IDE window (or the floating window that holds it) and brings that
   * window forward: what a floating document does when it navigates to another document.
   * @param _filename The document's path
   * @param _line The line to go to
   * @param _column The column to go to
   */
  async navigateInIde(
    _filename: string,
    _line?: number,
    _column?: number,
    _origin?: NavigationEntry
  ): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * A floating window records a jump in the IDE's navigation history.
   * @param _from Where the jump started
   * @param _to Where it ended
   */
  async recordNavigation(_from?: NavigationEntry, _to?: NavigationEntry): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Runs a command in the IDE window: a floating window's document command bar (build, run, load a
   * tape or a NEX) acts on the project and the machine, and its output belongs in the IDE's panes.
   * @param _commandText The command
   */
  async executeIdeCommand(_commandText: string): Promise<IdeCommandResult> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * A floating window steps the IDE's navigation history (Go Back / Go Forward); the window that
   * shows the location it reaches comes forward.
   * @param _direction -1: back, 1: forward
   * @param _current Where the floating window is now
   */
  async stepNavigation(_direction: -1 | 1, _current?: NavigationEntry): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * The IDE's history reached a location of a floating document: its window comes forward and shows it.
   * @param _entry The location
   */
  async restoreFloatingNavigation(_entry: NavigationEntry): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Inserts a tape or disk through the open-file dialog: the same path as the Machine menu's
   * "Select Tape File..." / "Insert Disk into Drive X..." items, so the media state, the menus and
   * the project all follow. Does nothing when the dialog is cancelled.
   * @param _mediaId MEDIA_TAPE, MEDIA_DISK_A or MEDIA_DISK_B
   */
  async selectMediaFile(_mediaId: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Ejects a tape (after the menu's confirmation) or a disk, as the Machine menu does.
   * @param _mediaId MEDIA_TAPE, MEDIA_DISK_A or MEDIA_DISK_B
   */
  async ejectMediaFile(_mediaId: string): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Opens one of the IDE's ZX Spectrum Next inspectors from the emulator window: the pixel probe's
   * "open the owning inspector" (`dev/plans/LAYER_COMPOSITION_PLAN.md` D7). Only these four, never an
   * arbitrary command.
   * @param _inspector Which inspector
   */
  async openNextInspector(_inspector: "sprites" | "tilemap" | "layer2" | "layers"): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Runs one of the main process's UI actions (`src/main/ui-actions.ts`): the Settings dialog's
   * buttons and app-state values, and the toolbar and status-bar controls
   * (`dev/plans/MENU_REDESIGN_PLAN.md` §4–§5). Each runs the code its old menu item ran.
   * @param _actionId The action
   * @param _value Its argument, if it takes one
   * @returns An error message for an unknown action or value, undefined when done
   */
  async runUiAction(
    _actionId: import("@common/settings/ui-action-ids").UiActionId,
    _value?: unknown
  ): Promise<string | undefined> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Sets a global application setting value.
   * @param _settingId The setting key to set.
   * @param _value The value to set.
   */
  async setGlobalSettingsValue(_settingId: string, _value: any): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Reports the window content the emulator needs for the current machine (issue #1377): the
   * minimum (the picture at 1x) and the fit (the picture at its current zoom step). The main
   * process uses them for the window's minimum size, View | Fit Window to Screen, and restoring
   * each machine's own window size.
   * @param _hints The sizes, in CSS pixels, and the machine they are for
   */
  async setEmuContentSizeHints(_hints: EmuContentSizeHints): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Checks if the ZX Spectrum Next files system has an "autoexec.1st" file.
   * @returns True if the "autoexec.1st" file exists, false otherwise.
   */
  async hasNextAutoExec(): Promise<boolean> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Starts a new screen recording session.
   * @param _width  Frame width in pixels.
   * @param _height Frame height in pixels.
   * @param _fps    Target frames-per-second for the recording.
   * @returns The absolute path of the file being written.
   */
  async startScreenRecording(_width: number, _height: number, _fps: number, _xRatio = 1, _yRatio = 1, _sampleRate = 44100, _crf = 18, _format: import("@common/state/AppState").RecordingFormat = "mp4"): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Appends one raw RGBA frame to the current recording.
   * @param _rgba Raw RGBA pixel data (width × height × 4 bytes).
   */
  async appendRecordingFrame(_rgba: Uint8Array): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Appends a batch of interleaved stereo audio samples to the current recording.
   * @param _samples Interleaved stereo f32le samples [L, R, L, R, …].
   */
  async appendRecordingAudio(_samples: Float32Array): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Finalises the current recording and closes the output file.
   * @returns The absolute path of the finished file.
   */
  async stopScreenRecording(): Promise<string> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }

  /**
   * Appends emulator sound to the running IDE + Emulator recording.
   * @param _samples Interleaved stereo f32le samples [L, R, L, R, …].
   */
  async appendWindowRecordingAudio(_samples: Float32Array): Promise<void> {
    return Promise.reject(new Error(NO_PROXY_ERROR));
  }
}

/** The result of `MainApi.assembleText`. */
export type AssembledText = {
  errors: { line: number; message: string; isWarning?: boolean }[];
  segments: { startAddress: number; bank?: number; emittedCode: number[] }[];
};

export type MainApi = MainApiImpl;

/**
 * Main-process methods whose duration is genuinely unbounded, and which therefore opt out of the
 * default request timeout. Everything else is covered by it, so a lost response surfaces as an
 * error instead of hanging forever.
 */
const UNBOUNDED_MAIN_METHODS = [
  // --- Block until the user responds
  "displayMessageBox",
  "offerRc2014Monitor",
  "showOpenFolderDialog",
  "showOpenFileDialog",
  "showSaveFileDialog",
  "showSourceExportDialog",
  "selectMediaFile",
  "ejectMediaFile",
  // --- File pickers, confirmations and dialogs of their own
  "runUiAction",
  // --- Runs an IDE command, which may itself wait on the user
  "navigateInIde",
  "executeIdeCommand",
  // --- Restoring a location may open a document, which may ask the user
  "stepNavigation",
  "restoreFloatingNavigation",
  // --- The IDE may ask about unsaved documents while it opens the docked one
  "dockFloatingDocument",
  // --- A File Manager copy runs as long as its files take (`dev/ai/file-manager.md`)
  "fmRunTransfer",
  // --- The app is terminating; a response may legitimately never arrive
  "exitApp",
  // --- Compilation time scales with the project and the external toolchain
  "compileFile",
  "startBackgroundCompile",
  // --- Script lifetime is controlled by the script/user, not by this call
  "startScript",
  "stopScript",
  "closeScript",
  // --- Bulk media work whose duration scales with file size
  "copyToSdCard",
  // --- File pickers of the Next's download dialog, and the dialog itself
  "pickNextDistroFolder",
  "pickNextDistroCopy",
  "ensureNextRomSet",
  // --- A machine's setup may wait on that dialog
  "prepareMachine",
  // --- So may loading a Next state whose model's card is not on this computer
  "getSdCardFingerprintFor",
  "downloadToolRelease",
  "installBoriel",
  "startScreenRecording",
  "stopScreenRecording"
] as const;

export function createMainApi(messenger: MessengerBase): MainApiImpl {
  return buildMessagingProxy(new MainApiImpl(), messenger, "main", {
    unboundedMethods: UNBOUNDED_MAIN_METHODS
  });
}
