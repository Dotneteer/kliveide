import { AppServices } from "@renderer/abstractions/AppServices";
import {
  RequestMessage,
  ResponseMessage,
  defaultResponse,
  errorResponse,
  type MessageSource
} from "@messaging/messages-core";
import { AppState } from "@state/AppState";
import {
  BASIC_PANEL_ID,
  MEMORY_PANEL_ID,
  DISASSEMBLY_PANEL_ID
} from "@state/common-ids";
import { Store } from "@state/redux-light";
import { dimMenuAction } from "@common/state/actions";
import { IProjectService } from "@renderer/abstractions/IProjectService";
import { PANE_ID_BUILD } from "@common/integration/constants";
import { createSpecialDocument } from "@renderer/features/documents/specialDocuments";
import type { SpecialDocumentId } from "@renderer/features/documents/specialDocuments";
import { ProjectStructure, ProjectTreeNode } from "@main/ksx-runner/ProjectStructure";
import { CompositeOutputBuffer } from "./ToolArea/CompositeOutputBuffer";
import { ITreeView, ITreeNode } from "@abstractions/ITreeNode";
import { ProjectNode } from "@abstractions/ProjectNode";
import { IOutputPaneService } from "@renderer/abstractions/IOutputPaneService";
import { IScriptService } from "@renderer/abstractions/IScriptService";
import { IIdeCommandService } from "@renderer/abstractions/IIdeCommandService";
import { BufferOperation, IOutputBuffer, OutputSpecification } from "./ToolArea/abstractions";
import { OutputPaneBuffer } from "./ToolArea/OutputPaneBuffer";
import type { CapturedCommandResult } from "@common/messaging/IdeApi";
import { openRendererDialog } from "@renderer/controls/overlay/dialogRequestBridge";
import { reloadAnnotationSessionFromDisk } from "./annotations/annotationSession";
import { reloadImportedLabelFile } from "./annotations/importedLabels";
import type {
  DockedDocumentRequest,
  FloatingDocumentReveal
} from "@common/messaging/floating-documents";
import { getSatelliteController } from "@renderer/appFloat/satelliteController";
import type { NavigationEntry } from "@renderer/abstractions/NavigationLocation";
import type { INavigationHistoryService } from "@renderer/abstractions/INavigationHistoryService";
import { openDockedDocument } from "@renderer/features/documents/floatingDocumentTransfer";

/**
 * Handles IDE-related IPC messages and operations invoked from other processes.
 * Provides methods for output, script output, panel visibility, command execution, and project structure.
 * All public methods validate input and are safe for IPC exposure.
 */
/** Disk image reloads waiting for the machine's writes to settle, by path */
const diskImageReloads = new Map<string, ReturnType<typeof setTimeout>>();

class IdeMessageProcessor {
  /**
   * Constructs the IdeMessageProcessor.
   * @param store Redux store for app state.
   * @param outputPaneService Service for output pane operations.
   * @param ideCommandsService Service for IDE command execution.
   * @param projectService Service for project operations.
   * @param scriptService Service for script output operations.
   */
  constructor(
    private readonly store: Store<AppState>,
    private readonly outputPaneService: IOutputPaneService,
    private readonly ideCommandsService: IIdeCommandService,
    private readonly projectService: IProjectService,
    private readonly scriptService: IScriptService,
    private readonly navigationHistoryService?: INavigationHistoryService
  ) {}

  /**
   * Displays output in the IDE output pane.
   * @param toDisplay Output specification to display.
   */
  displayOutput(toDisplay: OutputSpecification) {
    // Input validation
    if (!toDisplay || typeof toDisplay !== "object" || typeof toDisplay.pane !== "string") return;
    // --- Input validated
    const buffer = this.outputPaneService.getOutputPaneBuffer(toDisplay.pane);
    if (!buffer) return;
    buffer.resetStyle();
    // --- Before the writes below, so the line it lands on is the one they append to.
    if (toDisplay.severity !== undefined) buffer.severity(toDisplay.severity);
    if (toDisplay.foreground !== undefined) buffer.color(toDisplay.foreground);
    if (toDisplay.background !== undefined) buffer.backgroundColor(toDisplay.background);
    buffer.bold(toDisplay.isBold ?? false);
    buffer.italic(toDisplay.isItalic ?? false);
    buffer.underline(toDisplay.isUnderline ?? false);
    buffer.strikethru(toDisplay.isStrikeThru ?? false);
    if (toDisplay.writeLine) {
      buffer.writeLine(toDisplay.text, toDisplay.data, toDisplay.actionable);
    } else {
      buffer.write(toDisplay.text, toDisplay.data, toDisplay.actionable);
    }
  }

  /**
   * Displays several output spans in one round trip.
   *
   * The buffer coalesces its own change notification, so a batch of any size costs one repaint.
   * @param toDisplay Output specifications, applied in order.
   */
  displayOutputBatch(toDisplay: OutputSpecification[]) {
    // Input validation
    if (!Array.isArray(toDisplay)) return;
    // --- Input validated
    for (const spec of toDisplay) this.displayOutput(spec);
  }

  /**
   * Sends script output to the IDE.
   * @param id Script ID.
   * @param operation Buffer operation to perform.
   * @param args Optional arguments for the operation.
   */
  scriptOutput(id: number, operation: any, args?: any[]) {
    // Input validation
    if (typeof id !== "number" || !operation) return;
    // --- Input validated
    executeScriptOutput(this.scriptService, id, operation, args);
  }

  /**
   * Applies a run of script-output operations in one round trip.
   *
   * Order matters here in a way it does not for `displayOutputBatch`: script output style is
   * stateful, so a `color` must be applied before the `write` it colours.
   * @param id Script ID.
   * @param operations Buffer operations, applied in order.
   */
  scriptOutputBatch(id: number, operations: { operation: any; args?: any[] }[]) {
    // Input validation
    if (typeof id !== "number" || !Array.isArray(operations)) return;
    // --- Input validated
    for (const op of operations) {
      if (!op?.operation) continue;
      executeScriptOutput(this.scriptService, id, op.operation, op.args);
    }
  }

  /**
   * Shows or hides the memory panel.
   * @param show True to show, false to hide.
   */
  async showMemory(show: boolean) {
    // Input validation
    if (typeof show !== "boolean") return;
    // --- Input validated
    await this.ideCommandsService.executeCommand(show ? "show-memory" : "hide-memory");
  }

  /**
   * Shows or hides the disassembly panel.
   * @param show True to show, false to hide.
   */
  async showDisassembly(show: boolean) {
    // Input validation
    if (typeof show !== "boolean") return;
    // --- Input validated
    await this.ideCommandsService.executeCommand(show ? "show-disass" : "hide-disass");
  }

  /**
   * Shows or hides the BASIC listing panel.
   * @param show True to show, false to hide.
   */
  async showBasic(show: boolean) {
    // Input validation
    if (typeof show !== "boolean") return;
    // --- Input validated
    await this.setSpecialDocumentVisibility(BASIC_PANEL_ID, show);
  }

  private async setSpecialDocumentVisibility(
    documentId: SpecialDocumentId,
    show: boolean
  ): Promise<void> {
    const documentHubService = this.projectService.getActiveDocumentHubService();
    if (!documentHubService) return;

    if (!show) {
      await documentHubService.closeDocument(documentId);
      return;
    }

    if (documentHubService.isOpen(documentId)) {
      await documentHubService.setActiveDocument(documentId);
      return;
    }

    await documentHubService.openDocument(createSpecialDocument(documentId), undefined, false);
  }

  /**
   * Displays a registered IDE dialog.
   */
  async displayDialog(dialogId: number, dialogData?: any) {
    if (typeof dialogId !== "number") return;
    return await openRendererDialog("ide", dialogId, dialogData);
  }

  /**
   * Executes a command in the IDE.
   * @param commandText The command text to execute.
   * @param scriptId Optional script ID for script context.
   */
  async executeCommand(commandText: string, scriptId?: number) {
    // Input validation
    if (typeof commandText !== "string" || (scriptId !== undefined && typeof scriptId !== "number")) {
      return Promise.resolve(undefined);
    }
    // --- Input validated
    const buildOutput = this.outputPaneService.getOutputPaneBuffer(PANE_ID_BUILD);
    const scriptOutput = scriptId
      ? this.scriptService.getScriptOutputBuffer(scriptId)
      : undefined;
    const buffers = [buildOutput];
    if (scriptOutput) {
      buffers.push(scriptOutput);
    }
    return await this.ideCommandsService.executeCommand(
      commandText,
      new CompositeOutputBuffer(buffers)
    );
  }

  /**
   * Executes a command into a fresh buffer, mirrored to the Build pane, and returns its output as
   * plain text lines (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D9). With `automation`, a command
   * marked `automation: "deny"` is refused instead of run (T5).
   * @param commandText The command text to execute.
   * @param options Options of the run.
   */
  async executeCommandCaptured(
    commandText: string,
    options?: { automation?: boolean }
  ): Promise<CapturedCommandResult> {
    // Input validation
    if (typeof commandText !== "string") {
      return { success: false, finalMessage: "The command must be a string.", output: [] };
    }
    // --- Input validated
    if (options?.automation) {
      const denied = automationDeniedCommand(this.ideCommandsService, commandText);
      if (denied) {
        return {
          success: false,
          denied: true,
          finalMessage:
            `'${denied}' cannot be run through automation: it needs someone at the IDE ` +
            "(a dialog, a confirmation, or quitting Klive).",
          output: []
        };
      }
    }
    const captured = new OutputPaneBuffer();
    const buildOutput = this.outputPaneService.getOutputPaneBuffer(PANE_ID_BUILD);
    const buffers = buildOutput ? [buildOutput, captured] : [captured];
    const result = await this.ideCommandsService.executeCommand(
      commandText,
      new CompositeOutputBuffer(buffers)
    );
    return {
      success: !!result?.success,
      ...(result?.finalMessage !== undefined ? { finalMessage: result.finalMessage } : {}),
      ...(result?.value !== undefined ? { value: result.value } : {}),
      output: outputBufferLines(captured)
    };
  }

  /**
   * Saves all files before quitting the IDE.
   */
  async saveAllBeforeQuit() {
    // --- No input to validate
    return await saveAllBeforeQuit(this.store, this.projectService);
  }

  /**
   * An annotation sidecar the IDE follows changed on disk: re-read it into its session.
   * @param filePath The sidecar's absolute path, as the session is keyed.
   */
  async annotationFileChanged(filePath: string) {
    // Input validation
    if (typeof filePath !== "string") return;
    // --- Input validated
    await reloadAnnotationSessionFromDisk(filePath, this.projectService);
  }

  /**
   * A label file the project imports (`c64.labelFiles`) changed on disk: read its labels again.
   * @param filePath The label file's absolute path
   */
  async labelFileChanged(filePath: string) {
    // Input validation
    if (typeof filePath !== "string" || !filePath) return;
    // --- Input validated
    await reloadImportedLabelFile(filePath);
  }

  /**
   * The machine wrote to a disk image file: every open document showing it reloads (a Disk
   * Explorer). A SAVE writes for many frames in a row, so the reload waits for a quiet moment.
   * @param filePath The image's absolute path
   */
  async diskImageChanged(filePath: string) {
    // Input validation
    if (typeof filePath !== "string" || !filePath) return;
    // --- Input validated
    const pending = diskImageReloads.get(filePath);
    if (pending) clearTimeout(pending);
    diskImageReloads.set(
      filePath,
      setTimeout(() => {
        diskImageReloads.delete(filePath);
        const normalized = filePath.replace(/\\/g, "/");
        for (const hub of this.projectService.getDocumentHubServiceInstances()) {
          for (const doc of hub.getOpenDocuments()) {
            const docPath = (doc.node?.fullPath ?? doc.path ?? doc.id)?.replace(/\\/g, "/");
            if (docPath === normalized) void hub.reloadDocument(doc.id);
          }
        }
      }, 400)
    );
  }

  /**
   * Gets the current project structure.
   */
  getProjectStructure() {
    // --- No input to validate
    return convertToProjectStructure(this.store, this.projectService.getProjectTree());
  }

  /**
   * Another renderer saved a file: drop it from this one's file-content cache
   *
   * @param filePath The saved file's path
   */
  fileContentChanged(filePath: string) {
    if (typeof filePath !== "string" || !filePath) return;
    this.projectService.forgetFile(filePath);
  }

  /**
   * Files of the open folder changed on disk: reload the ones that differ from what this window holds
   *
   * @param files Absolute paths with forward slashes; undefined when any file may have changed
   */
  async filesChangedOnDisk(files?: string[]) {
    if (files != null && !Array.isArray(files)) return;
    await this.projectService.syncFilesWithDisk(files?.filter((f) => typeof f === "string" && !!f));
  }

  /**
   * A document comes back from a floating window (Dock): it opens in the area it came from when
   * that still exists, otherwise in the active one
   * @param request The document and its source area
   */
  async openDockedDocument(request: DockedDocumentRequest) {
    if (!request || typeof request.document?.id !== "string") return false;
    return await openDockedDocument(this.projectService, this.store, request);
  }

  /**
   * Floating windows only: moves the view of the window's document
   */
  async revealFloatingDocument(reveal: FloatingDocumentReveal) {
    if (!reveal || typeof reveal.documentId !== "string") return;
    await requireSatellite().reveal(reveal);
  }

  /**
   * Floating windows only: the file of the window's document was renamed
   */
  async floatingDocumentRenamed(oldId: string, newId: string) {
    if (typeof oldId !== "string" || typeof newId !== "string") return;
    await requireSatellite().renamed(oldId, newId);
  }

  /**
   * Floating windows only: the OS asked to close the window
   */
  async requestFloatingClose() {
    return await requireSatellite().requestClose();
  }

  /**
   * Records a jump a floating window made
   */
  recordNavigation(from?: NavigationEntry, to?: NavigationEntry) {
    if ((from && !isEntry(from)) || (to && !isEntry(to))) return;
    this.navigationHistoryService?.recordExternal?.(from, to);
  }

  /**
   * Steps the history from a floating window's location
   */
  async stepNavigation(direction: -1 | 1, current?: NavigationEntry) {
    if (direction !== -1 && direction !== 1) return { moved: false };
    if (current && !isEntry(current)) return { moved: false };
    const moved = (await this.navigationHistoryService?.stepFrom?.(direction, current)) ?? false;
    const documentId = this.projectService.getActiveDocumentHubService()?.getActiveDocument()?.id;
    return { moved, documentId };
  }

  /**
   * The next recorded jump starts at a floating window's location
   */
  setNavigationOrigin(origin?: NavigationEntry) {
    if (origin && !isEntry(origin)) return;
    this.navigationHistoryService?.setNextJumpOrigin?.(origin);
  }

  /**
   * Floating windows only: restores a location of the window's document
   */
  async restoreNavigation(entry: NavigationEntry) {
    if (!isEntry(entry)) return false;
    requireSatellite();
    return (await this.navigationHistoryService?.restoreExternal?.(entry)) ?? false;
  }
}

function isEntry(value: unknown): value is NavigationEntry {
  const entry = value as NavigationEntry;
  return (
    !!entry &&
    typeof entry === "object" &&
    typeof entry.documentId === "string" &&
    typeof entry.documentType === "string" &&
    !!entry.locator
  );
}

function requireSatellite() {
  const controller = getSatelliteController();
  if (!controller) {
    throw new Error("This window is not a floating document window.");
  }
  return controller;
}

/**
 * Process the messages coming from the emulator to the main process
 * @param message Emulator message
 * @returns Message response
 */
export async function processMainToIdeMessages(
  message: RequestMessage,
  store: Store<AppState>,
  appServices: AppServices,
  forwardedActionSource?: MessageSource
): Promise<ResponseMessage> {
  switch (message.type) {
    case "ForwardAction":
      // --- The emu sent a state change action. Replay it in the main store without formatting it.
      // --- This deliberately needs nothing but the store, so state broadcast from the main
      // --- process still lands while this window is still starting up and its app services do
      // --- not exist yet.
      store.dispatch(message.action, forwardedActionSource ?? message.sourceId);
      break;

    case "ApiMethodRequest":
      const {
        outputPaneService,
        ideCommandsService,
        projectService,
        scriptService,
        navigationHistoryService
      } = appServices;
      const ideMessageProcessor = new IdeMessageProcessor(
        store,
        outputPaneService,
        ideCommandsService,
        projectService,
        scriptService,
        navigationHistoryService
      );

      // --- We accept only methods defined in the MainMessageProcessor
      const processingMethod = ideMessageProcessor[message.method];
      if (typeof processingMethod === "function") {
        try {
          // --- Call the method with the given arguments. We do not call the
          // --- function through the mainMessageProcessor instance, so we need
          // --- to pass it as the "this" parameter.
          return {
            type: "ApiMethodResponse",
            result: await (processingMethod as Function).call(ideMessageProcessor, ...message.args)
          };
        } catch (err) {
          // --- Report the error
          console.error(`Error processing message (${message.method}): ${err}`);
          return errorResponse(err.toString());
        }
      }
      return errorResponse(`Unknown method ${message.method}`);
  }
  return defaultResponse();
}

export async function saveAllBeforeQuit(
  store: Store<AppState>,
  projectService: IProjectService,
  options: { checkDocumentDisposal?: boolean } = {}
): Promise<boolean> {
  let wasDimmed = store.getState().dimMenu;
  store.dispatch(dimMenuAction(true));
  try {
    await projectService.performAllDelayedSavesNow();
    if (options.checkDocumentDisposal === false) {
      return true;
    }
    const canCloseResults = await Promise.all(
      projectService
        .getDocumentHubServiceInstances()
        .map((hub) => hub.canCloseAllDocuments())
    );
    return canCloseResults.every((canClose) => canClose);
  } finally {
    store.dispatch(dimMenuAction(wasDimmed));
  }
}

/**
 * The id of the command a text would run, when that command is marked `automation: "deny"`
 * (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` T5); undefined when it may run.
 */
export function automationDeniedCommand(
  commands: Pick<IIdeCommandService, "getCommandByIdOrAlias">,
  commandText: string
): string | undefined {
  const word = commandText.trim().split(/\s+/)[0] ?? "";
  const info = word ? commands.getCommandByIdOrAlias(word) : undefined;
  return info?.automation === "deny" ? info.id : undefined;
}

/** A buffer's lines as plain text: the spans joined, colours and styles dropped */
export function outputBufferLines(buffer: IOutputBuffer): string[] {
  return buffer.getContents().map((line) => line.spans.map((span) => span.text).join(""));
}

function executeScriptOutput(
  scriptService: IScriptService,
  id: number,
  operation: BufferOperation,
  args?: any[]
): void {
  if (!scriptService) return;

  const buffer = scriptService.getScriptOutputBuffer(id);
  if (!buffer) return;

  switch (operation) {
    case "clear":
      buffer.clear();
      break;
    case "severity":
      buffer.severity(args?.[0]);
      break;
    case "write":
      buffer.write(args[0]?.toString(), args[1], args[2]);
      break;
    case "writeLine":
      buffer.writeLine(args[0]?.toString(), args[1], args[2]);
      break;
    case "resetStyle":
      buffer.resetStyle();
      break;
    case "color":
      buffer.color(args[0]);
      break;
    case "backgroundColor":
      buffer.backgroundColor(args[0]);
      break;
    case "bold":
      buffer.bold(args[0]);
      break;
    case "italic":
      buffer.italic(args[0]);
      break;
    case "underline":
      buffer.underline(args[0]);
      break;
    case "strikethru":
      buffer.strikethru(args[0]);
      break;
    case "pushStyle":
      buffer.pushStyle();
      break;
    case "popStyle":
      buffer.popStyle();
      break;
  }
}

function convertToProjectStructure(
  store: Store<AppState>,
  tree: ITreeView<ProjectNode>
): ProjectStructure {
  const project = store.getState().project;
  const nodes = collectNodes(tree.rootNode.children);
  const buildRoots = project.buildRoots ?? [];

  return {
    rootPath: project.folderPath,
    hasBuildFile: !!project.hasBuildFile,
    buildRoot: buildRoots.length > 0 ? buildRoots[0] : undefined,
    buildFunctions: [],
    children: nodes
  };

  function collectNodes(children: ITreeNode<ProjectNode>[]): ProjectTreeNode[] {
    if (!children) return [];

    const result: ProjectTreeNode[] = [];
    children.forEach((child) => {
      const nodeChildren = collectNodes(child.children);
      result.push({
        depth: child.depth,
        name: child.data.name,
        fullPath: child.data.fullPath,
        projectPath: child.data.projectPath,
        isFolder: child.data.isFolder,
        isReadonly: child.data.isReadOnly,
        isBinary: child.data.isBinary,
        canBeBuildRoot: child.data.canBeBuildRoot,
        children: nodeChildren.length > 0 ? nodeChildren : []
      });
    });
    return result;
  }
}
