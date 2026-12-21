import { AppState } from "@state/AppState";
import { Store } from "@state/redux-light";
import { IProjectService } from "../../abstractions/IProjectService";
import { compareProjectNode, getFileTypeEntry, getNodeDir, getNodeFile, registerDetectedTextFile, clearDetectedTextFiles, registerDetectedBinaryFile, clearDetectedBinaryFiles, fileContentKindOf, registerFileContentKind } from "@renderer/appIde/project/project-node";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import { MessengerBase } from "@common/messaging/MessengerBase";
import { ProjectDocumentState } from "@renderer/abstractions/ProjectDocumentState";
import { VolatileDocumentInfo } from "@renderer/abstractions/VolatileDocumentInfo";
import { IDocumentHubService } from "@renderer/abstractions/IDocumentHubService";
import { createDocumentHubService } from "./DocumentHubService";
import {
  incBreakpointsVersionAction,
  incDocHubServiceVersionAction,
  incProjectViewStateVersionAction,
  incExploreViewVersionAction
} from "@common/state/actions";
import { documentPanelRegistry } from "@renderer/registry";
import { TEXT_EDITOR, UNKNOWN_EDITOR, BIN_VIEWER } from "@state/common-ids";
import { DelayedJobs } from "@common/utils/DelayedJobs";
import { ILiteEvent } from "@abstractions/ILiteEvent";
import { ITreeView, ITreeNode } from "@abstractions/ITreeNode";
import { ProjectNode } from "@abstractions/ProjectNode";
import { LiteEvent } from "@emu/utils/lite-event";
import { createMainApi } from "@common/messaging/MainApi";
import { createEmuApi } from "@common/messaging/EmuApi";
import { dropEditorModel, updateEditorModel } from "@renderer/features/editor/editorModelCache";
import { stripBom, type ExternalTextChange } from "@renderer/features/editor/externalTextChange";

const JOB_KIND_SAVE_FILE = 21;

/**
 * Probes a byte buffer to determine whether its content looks like plain text.
 * A file is considered text if it contains no null bytes in the first 8 KB.
 */
function looksLikeText(data: Uint8Array): boolean {
  const sampleSize = Math.min(data.length, 8192);
  for (let i = 0; i < sampleSize; i++) {
    if (data[i] === 0x00) return false;
  }
  return true;
}

/** The spelling the explorer uses for paths */
function normalizePath(file: string): string {
  return file.replace(/\\/g, "/");
}

function sameContents(a: string | Uint8Array, b: string | Uint8Array): boolean {
  if (typeof a === "string" || typeof b === "string") {
    return typeof a === "string" && typeof b === "string" && stripBom(a) === stripBom(b);
  }
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

class ProjectService implements IProjectService {
  private _tree: ITreeView<ProjectNode>;
  private _lockedFiles: string[] = [];
  private _oldState: AppState;
  private _projectOpened = new LiteEvent<void>();
  private _projectClosed = new LiteEvent<void>();
  private _itemAdded = new LiteEvent<ITreeNode<ProjectNode>>();
  private _itemRenamed = new LiteEvent<{
    oldName: string;
    node: ITreeNode<ProjectNode>;
  }>();
  private _itemDeleted = new LiteEvent<ITreeNode<ProjectNode>>();
  private _fileSaved = new LiteEvent<{
    file: string;
    contents: string | Uint8Array;
  }>();
  private _fileCache = new Map<string, string | Uint8Array>();
  private _projectItemCache = new Map<string, ProjectDocumentState>();
  // --- Tracks all files that have been probed for text content (both text and binary results)
  private _probedFilePaths = new Set<string>();

  // --- Document hub related fields
  private _docHubIdsInUse = new Set<number>();
  private _docHubServices: IDocumentHubService[] = [];
  private _docHubActivations: IDocumentHubService[] = [];
  private _activeDocHub: IDocumentHubService | undefined;

  private _delayedJobs = new DelayedJobs();

  constructor(
    private readonly store: Store<AppState>,
    private readonly messenger: MessengerBase,
    private readonly options: ProjectServiceOptions = {}
  ) {
    store.subscribe(() => {
      const newState = store.getState();
      const newFolderPath = newState?.project?.folderPath;
      const oldFolderPath = this._oldState?.project?.folderPath;
      this._oldState = newState;
      if (oldFolderPath !== newFolderPath) {
        // --- The tree is the previous folder's: nothing may find files in it any more. The explorer
        // --- sets the new folder's tree once it has read it.
        this._tree = undefined;
        if (newFolderPath) {
          this._projectOpened.fire();
        } else {
          clearDetectedTextFiles();
          clearDetectedBinaryFiles();
          this._probedFilePaths.clear();
          this._projectClosed.fire();
        }
      }
    });
  }

  setProjectTree(tree: ITreeView<ProjectNode>): void {
    this._tree = tree;
    // --- Probe unknown-extension files in the background so the explorer
    // --- can display the correct icon without waiting for the user to open them.
    this.probeUnknownFilesInBackground(tree);
  }

  getProjectTree(): ITreeView<ProjectNode> | undefined {
    return this._tree;
  }

  /**
   * Walks the project tree and probes every file whose editor is UNKNOWN_EDITOR to
   * determine whether it contains plain text. Detected text files are registered and
   * a single explorer-refresh action is dispatched if any new ones are found.
   */
  private async probeUnknownFilesInBackground(tree: ITreeView<ProjectNode>): Promise<void> {
    // --- Collect all unknown-editor, non-folder nodes that haven't been probed yet
    const candidates: string[] = [];
    const collectUnknown = (node: ITreeNode<ProjectNode>) => {
      const d = node.data;
      if (!d.isFolder && d.editor === UNKNOWN_EDITOR && d.fullPath && !this._probedFilePaths.has(d.fullPath)) {
        candidates.push(d.fullPath);
      }
      for (const child of node.children) {
        collectUnknown(child);
      }
    };
    collectUnknown(tree.rootNode);

    if (candidates.length === 0) return;

    // --- Probe all candidates in parallel
    const mainApi = createMainApi(this.messenger);
    const results = await Promise.allSettled(
      candidates.map(async (fullPath) => {
        const binary = await mainApi.readBinaryFile(fullPath);
        return { fullPath, isText: looksLikeText(binary) };
      })
    );

    // --- Register newly detected text files
    let anyNew = false;
    for (const result of results) {
      if (result.status === "fulfilled") {
        this._probedFilePaths.add(result.value.fullPath);
        if (result.value.isText) {
          registerDetectedTextFile(result.value.fullPath);
          anyNew = true;
        } else {
          registerDetectedBinaryFile(result.value.fullPath);
          anyNew = true;
        }
      }
    }

    // --- Trigger a single explorer rebuild if we found at least one text file
    if (anyNew) {
      this.store.dispatch(incExploreViewVersionAction(), "ide");
    }
  }

  get projectOpened(): ILiteEvent<void> {
    return this._projectOpened;
  }

  get projectClosed(): ILiteEvent<void> {
    return this._projectClosed;
  }

  signItemAdded(node: ITreeNode<ProjectNode>): void {
    this._itemAdded.fire(node);
  }

  signItemRenamed(oldName: string, node: ITreeNode<ProjectNode>): void {
    this._itemRenamed.fire({ oldName, node });
  }

  signItemDeleted(node: ITreeNode<ProjectNode>): void {
    this._itemDeleted.fire(node);
  }

  signFileSaved(file: string, contents: string | Uint8Array): void {
    this._fileSaved.fire({ file, contents });
  }

  get itemAdded(): ILiteEvent<ITreeNode<ProjectNode>> {
    return this._itemAdded;
  }

  get itemRenamed(): ILiteEvent<{
    oldName: string;
    node: ITreeNode<ProjectNode>;
  }> {
    return this._itemRenamed;
  }

  get itemDeleted(): ILiteEvent<ITreeNode<ProjectNode>> {
    return this._itemDeleted;
  }

  get fileSaved(): ILiteEvent<{
    file: string;
    contents: string | Uint8Array;
  }> {
    return this._fileSaved;
  }

  getNodeForFile(file: string): ITreeNode<ProjectNode> {
    return this._tree ? findFileNode(this._tree.rootNode, file) : undefined;

    function findFileNode(
      node: ITreeNode<ProjectNode>,
      name: string
    ): ITreeNode<ProjectNode> | undefined {
      if (node.data.fullPath === file || node.data.projectPath === file) return node;
      if (node.childCount > 0) {
        for (const child of node.children) {
          const found = findFileNode(child, name);
          if (found) return found;
        }
      }
      return undefined;
    }
  }

  getBreakpointAddressInfo(addr: string | number): BreakpointInfo | undefined {
    if (typeof addr === "number") {
      return {
        address: addr & 0xffff
      };
    }

    addr = addr.trim();
    if (!addr.startsWith("[")) return null;

    const parts = addr.split(":");
    if (parts.length < 2) return null;

    let resource = "";
    let line = 0;

    const last = parts[parts.length - 1];
    if (!/^\d+$/.test(last)) return null;
    line = parseInt(last, 10);

    if (!parts[parts.length - 2].endsWith("]")) return null;
    resource = parts.slice(0, -1).join(":").slice(1, -1);
    // --- File name must be in the project
    const node = this.getNodeForFile(resource);
    return node
      ? {
          resource,
          line
        }
      : undefined;
  }

  /**
   * Gets the available document service instances
   */
  getDocumentHubServiceInstances(): IDocumentHubService[] {
    return this._docHubServices.slice(0);
  }

  /**
   * Instantiates a new document service and registers it with the hub. The new document service
   * will be the active one.
   */
  createDocumentHubService(): IDocumentHubService {
    const newDocHubService = createDocumentHubService(
      this.getNextDocumentHubId(),
      this.store,
      this
    );
    this._docHubServices.push(newDocHubService);
    this.setActiveDocumentHubService(newDocHubService);
    this.signDocServiceVersionChanged(newDocHubService.hubId);
    return newDocHubService;
  }

  /**
   * Gets the active document service. Many project document related events are executed with the
   * active document service.
   */
  getActiveDocumentHubService(): IDocumentHubService | undefined {
    return this._activeDocHub;
  }

  /**
   * Sets the specified document service as the active one.
   * @param instance The document service instance to activate
   */
  setActiveDocumentHubService(instance: IDocumentHubService): void {
    if (this._activeDocHub === instance) return;
    if (this._docHubServices.indexOf(instance) < 0) {
      throw new Error("Cannot find document service instance");
    }
    this._activeDocHub = instance;
    this._docHubActivations = this._docHubActivations.filter((d) => d !== instance);
    this._docHubActivations.push(instance);
    this.signDocServiceVersionChanged(instance.hubId);
  }

  /**
   * Closes (and removes) the specified document service instance
   * @param instance
   */
  closeDocumentHubService(instance: IDocumentHubService): void {
    if (this._docHubServices.indexOf(instance) < 0) {
      throw new Error("Cannot find document service instance");
    }

    // --- Keep the last instance alive
    if (this._docHubServices.length <= 1) return;

    // --- Remove the document hub service gracefully
    this._docHubIdsInUse.delete(instance.hubId);
    instance.dispose();
    this._docHubServices = this._docHubServices.filter((d) => d !== instance);
    this._docHubActivations = this._docHubActivations.filter((d) => d !== instance);
    if (this._docHubActivations.length === 0) {
      this._activeDocHub = null;
      this.signDocServiceVersionChanged(instance.hubId);
    } else {
      this.setActiveDocumentHubService(this._docHubActivations.pop());
    }
  }

  /**
   * Reads the contents of the specified file from the file system and puts the content into the cache
   * @param file File to read
   * @param isBinary Read it as a binary file? (Use the default according to the file's type)
   */
  async readFileContent(file: string, isBinary?: boolean): Promise<string | Uint8Array> {
    const fileTypeEntry = getFileTypeEntry(file, this.store);
    let contents: string | Uint8Array;
    if (isBinary ?? fileTypeEntry?.isBinary) {
      // --- Read a binary file file
      contents = await createMainApi(this.messenger).readBinaryFile(file);
    } else {
      // --- Read a text file
      contents = await createMainApi(this.messenger).readTextFile(file);
    }

    // --- Done
    this._fileCache.set(file, contents);
    return contents;
  }

  /**
   * Reads the contents of the specified file from the file system and puts the content into the cache
   * @param file File to read
   * @param isBinary Read it as a binary file? (Use the default according to the file's type)
   */
  async getFileContent(file: string, isBinary?: boolean): Promise<string | Uint8Array> {
    const contents = this._fileCache.get(file);
    return contents ?? (await this.readFileContent(file, isBinary));
  }

  /**
   * Saves the specified contents of the file to the file system, and then to the cache
   * @param file File name
   * @param contents File contents to save
   */
  saveFileContent(file: string, contents: string | Uint8Array): Promise<void> {
    this._delayedJobs.cancel(file);
    return this.saveFileContentInner(file, contents);
  }

  saveFileContentAsYouType(file: string, contents: string | Uint8Array): Promise<void> {
    const TYPING_DELAY = 1000;
    return this._delayedJobs.schedule(
      TYPING_DELAY,
      JOB_KIND_SAVE_FILE,
      file,
      this.saveFileContentInner.bind(this, file, contents)
    );
  }

  private async saveFileContentInner(file: string, contents: string | Uint8Array): Promise<void> {
    if (typeof contents === "string") {
      await createMainApi(this.messenger).saveTextFile(file, contents);
    } else {
      await createMainApi(this.messenger).saveBinaryFile(file, contents);
    }

    // --- Done.
    this._fileCache.set(file, contents);
    this.signFileSaved(file, contents);
  }

  performAllDelayedSavesNow(): Promise<void> {
    return this._delayedJobs.instantlyRunAllOf(JOB_KIND_SAVE_FILE);
  }

  /**
   * Removes the specified file from the cache
   * @param file File to remove from the cache
   */
  forgetFile(file: string): void {
    this._fileCache.delete(file);
  }

  async syncFilesWithDisk(files?: string[]): Promise<void> {
    const wanted = files ? new Set(files.map(normalizePath)) : undefined;
    const held = new Set<string>(this._fileCache.keys());
    for (const doc of this._projectItemCache.values()) {
      if (doc.path) held.add(doc.path);
    }
    for (const file of held) {
      if (wanted && !wanted.delete(normalizePath(file))) continue;
      if (this.getHubsShowing(file).length && this.getDocumentById(file)?.contents !== undefined) {
        await this.syncOpenDocument(file, !files);
      } else {
        await this.syncClosedFile(file);
      }
    }
    // --- The IDE may still keep an editor model of a file it does not hold any more
    wanted?.forEach((file) => dropEditorModel(file));
  }

  /**
   * Tests if the document with the specified ID is open
   * @param id Document ID
   */
  isDocumentOpen(id: string): boolean {
    return this._projectItemCache.has(id);
  }

  /**
   * Gets the document for the specified project node
   * @param node Project node to get
   */
  async getDocumentForProjectNode(node: ProjectNode): Promise<ProjectDocumentState> {
    // --- Check the document cache
    const documentState = this._projectItemCache.get(node.fullPath);
    if (documentState?.contents !== undefined) return documentState;

    let contents: string | Uint8Array;
    let editorType = node.editor;

    if (node.editor === UNKNOWN_EDITOR) {
      // --- For files with no known extension, read as binary and probe for text content
      const binary = await createMainApi(this.messenger).readBinaryFile(node.fullPath);
      if (looksLikeText(binary)) {
        // --- Decode as UTF-8 and open with the plain-text editor
        contents = new TextDecoder("utf-8").decode(binary);
        editorType = TEXT_EDITOR;
        // --- Register this path so that buildProjectTree uses the TEXT_EDITOR icon,
        // --- then trigger an explorer tree rebuild to show the updated icon.
        registerDetectedTextFile(node.fullPath);
        this.store.dispatch(incExploreViewVersionAction(), "ide");
      } else {
        contents = binary;
        editorType = BIN_VIEWER;
        registerDetectedBinaryFile(node.fullPath);
        this.store.dispatch(incExploreViewVersionAction(), "ide");
      }
      // --- Store the resolved content in the file cache
      this._fileCache.set(node.fullPath, contents);
    } else if (getFileTypeEntry(node.fullPath, this.store)?.noContent) {
      // --- Its panel reads what it shows through the main process: the file is not loaded
      contents = new Uint8Array(0);
    } else {
      // --- Load the document's contents the normal way
      contents = await this.getFileContent(node.fullPath, node.isBinary);
    }

    const projectDoc = documentState ?? this.createProjectDocumentState(node, editorType);
    this.assignDocumentRenderer(projectDoc, node, editorType);
    projectDoc.contents = contents;
    this._projectItemCache.set(node.fullPath, projectDoc);
    return projectDoc;
  }

  /**
   * Gets a lightweight document shell for the specified project node without reading file contents.
   * @param node Project node to get
   */
  getDocumentShellForProjectNode(node: ProjectNode): ProjectDocumentState {
    const documentState = this._projectItemCache.get(node.fullPath);
    if (documentState) return documentState;

    const projectDoc = this.createProjectDocumentState(node, node.editor);
    this._projectItemCache.set(node.fullPath, projectDoc);
    return projectDoc;
  }

  /**
   * Gets a volatile document according to the specified info
   * @param docInfo
   */
  async getVolatileDocument(docInfo: VolatileDocumentInfo): Promise<ProjectDocumentState> {
    // --- Check the document cache
    const documentState = this._projectItemCache.get(docInfo.id);
    if (documentState) return documentState;

    // --- Create the document's initial state
    const projectDoc: ProjectDocumentState = {
      id: docInfo.id,
      name: docInfo.name,
      type: docInfo.type,
      iconName: docInfo.iconName,
      iconFill: docInfo.iconFill,
      isTemporary: false,
      editVersionCount: 1,
      savedVersionCount: 1
    };
    this._projectItemCache.set(docInfo.id, projectDoc);
    return projectDoc;
  }

  /**
   * Signs that a document hub has opened the specified document
   * @param id Document ID
   * @param hub Hub opening the document
   */
  openInDocumentHub(id: string, hub: IDocumentHubService): void {
    const doc = this.getDocumentById(id);
    if (!doc) return;
    doc.usedIn ??= [];
    if (doc.usedIn.includes(hub)) return;
    doc.usedIn.push(hub);
  }

  /**
   * Signs that a document hub has closed the specified document
   * @param id Document ID
   * @param hub Hub opening the document
   */
  closeInDocumentHub(id: string, hub: IDocumentHubService): void {
    const doc = this.getDocumentById(id);
    if (!doc?.usedIn) return;
    const docIndex = doc.usedIn.indexOf(hub);
    if (docIndex < 0) return;
    doc.usedIn.splice(docIndex, 1);

    if (!doc.usedIn.length) {
      // --- We deleted the last view of the document instance, close in the project service
      this._projectItemCache.delete(id);
    }
  }

  /**
   * Gets the project document by its ID
   * @param id Project document id
   */
  getDocumentById(id: string): ProjectDocumentState | undefined {
    return this._projectItemCache.get(id);
  }

  /**
   * Sets the specified document permanent
   * @param id The ID of the document to set permanent
   */
  setPermanent(id: string): void {
    const doc = this.getDocumentById(id);
    if (!doc) {
      throw new Error(`Cannot find document ${id}`);
    }
    if (!doc.isTemporary) return;
    doc.isTemporary = false;
    this.signProjectViewstateVersionChanged();
  }

  /**
   * Renames the document and optionally changes its ID
   * @param oldId Old document ID
   * @param newId New document ID
   */
  renameDocument(oldId: string, newId: string): void {
    const renamedNode = this.getNodeForFile(oldId);
    if (!renamedNode) {
      throw new Error(`Cannot find file node for ${oldId}`);
    }

    // --- The content does not change with the name: the sniffed kind moves with it
    registerFileContentKind(newId, fileContentKindOf(oldId));
    const fileTypeEntry = getFileTypeEntry(newId, this.store);
    renamedNode.data.icon = fileTypeEntry?.icon;

    // --- Change the properties of the renamed node
    const oldProjectPath = getNodeDir(renamedNode.data.projectPath);
    const newName = getNodeFile(newId);
    renamedNode.data.fullPath = newId;
    renamedNode.data.projectPath = oldProjectPath ? `${oldProjectPath}/${newName}` : newName;;
    renamedNode.data.name = getNodeFile(newId);
    renamedNode.data.subType = fileTypeEntry?.subType;
    renamedNode.parentNode.sortChildren((a, b) => compareProjectNode(a.data, b.data));

    // --- Re-index the file cache
    const oldContent = this._fileCache.get(oldId);
    if (oldContent !== undefined) {
      this._fileCache.delete(oldId);
      this._fileCache.set(newId, oldContent);
    }

    // --- Re-index the project item cache
    const oldItem = this._projectItemCache.get(oldId);
    if (oldItem) {
      this._projectItemCache.delete(oldId);
      oldItem.path = newId;
      oldItem.name = getNodeFile(newId);
      oldItem.language = fileTypeEntry?.subType;
      oldItem.node = renamedNode.data;
      this._projectItemCache.set(newId, oldItem);
    }

    // --- Sign the change
    this.signProjectViewstateVersionChanged();
    this.signItemRenamed(oldId, renamedNode);
  }

  /**
   * Set the files to be locked
   * @param fileIds 
   */
  setLockedFiles(fileIds: string[]): void {
    this._lockedFiles = fileIds;
    this.signProjectViewstateVersionChanged();
  }

  /**
   * Gets the files to be locked
   */
  getLockedFiles(): string[] {
    return this._lockedFiles.slice(0);
  }

  /**
   * Releases all locks on the documents
   */
  releaseLocks(): void {
    this._lockedFiles = [];
    this.signProjectViewstateVersionChanged();
  }

  // --- Helper methods

  private getHubsShowing(file: string): IDocumentHubService[] {
    return this._docHubServices.filter((hub) => hub.isOpen(file));
  }

  /**
   * Reads a file without touching the cache; undefined when it cannot be read (it has been deleted)
   */
  private async readFromDisk(file: string, isBinary: boolean): Promise<string | Uint8Array | undefined> {
    try {
      const mainApi = createMainApi(this.messenger);
      return isBinary ? await mainApi.readBinaryFile(file) : await mainApi.readTextFile(file);
    } catch {
      return undefined;
    }
  }

  private async syncOpenDocument(file: string, reloadNoContent: boolean): Promise<void> {
    if (getFileTypeEntry(file, this.store)?.noContent) {
      // --- Its panel reads the file itself, and there is nothing here to compare: only on request
      if (reloadNoContent) {
        for (const hub of this.getHubsShowing(file)) await hub.reloadDocument(file);
      }
      return;
    }

    const isBinary = typeof this.getDocumentById(file)?.contents !== "string";
    const contents = await this.readFromDisk(file, isBinary);

    // --- From here to the reload nothing may be awaited: the user could type in the meantime
    const doc = this.getDocumentById(file);
    const hubs = this.getHubsShowing(file);
    if (contents === undefined || !doc || !hubs.length) return;
    if (doc.editVersionCount !== doc.savedVersionCount) return;
    // --- A binary editor saves without updating the document, a text editor always updates it
    const known = isBinary ? this._fileCache.get(file) ?? doc.contents : doc.contents;
    this._fileCache.set(file, contents);
    if (sameContents(known, contents)) return;

    const change = typeof contents === "string" ? updateEditorModel(file, contents) : undefined;
    await Promise.all(hubs.map((hub) => hub.reloadDocument(file, contents)));
    if (change) await this.moveBreakpoints(doc.node?.projectPath, change);
  }

  private async syncClosedFile(file: string): Promise<void> {
    const known = this._fileCache.get(file);
    if (known !== undefined) {
      const contents = await this.readFromDisk(file, typeof known !== "string");
      if (contents !== undefined && sameContents(known, contents)) return;
      // --- Opened while the file was being read
      if (this.getHubsShowing(file).length) return;
    }
    // --- Whoever opens it next reads it again. A preview tab's document stays in the item cache after
    // --- another file took its tab, so its contents go, too.
    this._fileCache.delete(file);
    const doc = this.getDocumentById(file);
    if (doc) doc.contents = undefined;
    dropEditorModel(file);
  }

  /**
   * Moves the breakpoints below lines another program replaced, as typing the same change would
   */
  private async moveBreakpoints(
    resource: string | undefined,
    { startLine, removedLines, newLines, lineCount }: ExternalTextChange
  ): Promise<void> {
    const shift = newLines.length - removedLines;
    if (!resource || !shift) return;
    const emuApi = createEmuApi(this.messenger);
    const lineBelow = startLine + removedLines;
    try {
      // --- With fewer lines than before, the breakpoints of the lines that are gone are removed
      await emuApi.scrollBreakpoints(
        { resource, line: lineBelow },
        shift,
        shift < 0 ? startLine + newLines.length : undefined,
        shift < 0 ? lineBelow : undefined
      );
      await emuApi.normalizeBreakpoints(resource, lineCount);
      this.store.dispatch(incBreakpointsVersionAction(), "ide");
    } catch (err) {
      console.error(`Cannot move the breakpoints of ${resource}`, err);
    }
  }

  /**
   * Gets the lowest document hub ID not in use. Hub IDs key `ideView.documentHubState` in the shared
   * store, so a floating window's start at its own base.
   */
  private getNextDocumentHubId(): number {
    let nextId = (this.options.hubIdBase ?? 0) + 1;
    while (this._docHubIdsInUse.has(nextId)) {
      nextId++;
    }
    this._docHubIdsInUse.add(nextId);
    return nextId;
  }

  private signProjectViewstateVersionChanged(): void {
    this.store.dispatch(incProjectViewStateVersionAction(), "ide");
  }

  private signDocServiceVersionChanged(hubId: number): void {
    this.store.dispatch(incDocHubServiceVersionAction(hubId), "ide");
  }

  private createProjectDocumentState(
    node: ProjectNode,
    editorType: string
  ): ProjectDocumentState {
    const projectDoc: ProjectDocumentState = {
      id: node.fullPath,
      name: node.name,
      path: node.fullPath,
      type: editorType,
      language: node.subType,
      isReadOnly: node.isReadOnly,
      isTemporary: true,
      node,
      editVersionCount: 1,
      savedVersionCount: 1
    };
    this.assignDocumentRenderer(projectDoc, node, editorType);
    return projectDoc;
  }

  private assignDocumentRenderer(
    document: ProjectDocumentState,
    node: ProjectNode,
    editorType: string
  ): void {
    const docRenderer = documentPanelRegistry.find((dp) => dp.id === editorType);
    document.type = editorType;
    document.iconName =
      editorType === TEXT_EDITOR || editorType === BIN_VIEWER
        ? docRenderer?.icon
        : node.icon ?? docRenderer?.icon;
    document.iconFill =
      editorType === TEXT_EDITOR || editorType === BIN_VIEWER
        ? docRenderer?.iconFill
        : node.iconFill ?? docRenderer?.iconFill;
  }
}

/**
 * Options of a project service
 */
export type ProjectServiceOptions = {
  /** The first document hub ID is one above this (a floating window's `floatHubIdBase`) */
  hubIdBase?: number;
};

export const createProjectService = (
  store: Store<AppState>,
  messenger: MessengerBase,
  options?: ProjectServiceOptions
) => new ProjectService(store, messenger, options);
