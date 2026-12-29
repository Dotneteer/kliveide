import type {
  ToolIntegrationApplyRequest,
  ToolProbeResult,
  ToolReleaseDownloadRequest,
  ToolReleaseDownloadResult,
  ToolReleaseListRequest,
  ToolReleaseListResult
} from "@common/messaging/ToolIntegration";
import { t } from "@common/i18n/i18n";
import { EXTERNAL_TOOLS, type ExternalToolId } from "@common/tools/externalTools";
import type { ConfirmPort, DialogClosePort, FilePickerPort } from "@mvc/dialogs/DialogPorts";

export type ToolSetupDialogResult = "close";

// --- The external tools' part of the main process API, narrowed to what this dialog
// --- uses. Narrow because a fake has to implement all of it.
export type ToolSetupServicePort = {
  probePath(path: string): Promise<ToolProbeResult>;
  getPathSuggestions(): Promise<ToolProbeResult[]>;
  /** Where releases go unless the user picks another folder. */
  getDefaultDownloadFolder(): Promise<string>;
  listReleases(request: ToolReleaseListRequest): Promise<ToolReleaseListResult>;
  downloadRelease(
    request: ToolReleaseDownloadRequest
  ): Promise<ToolReleaseDownloadResult>;
  validateExecutable(executablePath: string): Promise<ToolProbeResult>;
  apply(request: ToolIntegrationApplyRequest): Promise<void>;
};

/**
 * Everything outside the tool setup dialog that its controller may touch. This
 * is the seam the tests fake: with it, the whole dialog runs headless.
 */
export type ToolSetupPorts = {
  files: FilePickerPort;
  confirm: ConfirmPort;
  close: DialogClosePort<ToolSetupDialogResult>;
  service: ToolSetupServicePort;
};

/** The file picker's filter for the tool's executable. */
export const executableFilters = (tool: ExternalToolId) => [
  { name: t("dialog.toolSetup.filter.executable", { tool: EXTERNAL_TOOLS[tool].name }), extensions: ["exe", "*"] }
];

// --- Where the pickers remember their last folder, one per tool
export const executableFolderKey = (tool: ExternalToolId) => `${tool}Executable`;
export const downloadFolderKey = (tool: ExternalToolId) => `${tool}DownloadFolder`;
