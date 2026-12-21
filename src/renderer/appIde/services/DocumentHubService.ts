import { incDocHubServiceVersionAction, setVolatileDocStateAction } from "@state/actions";
import { AppState } from "@state/AppState";
import { Store } from "@state/redux-light";
import { PROJECT_FILE } from "@common/structs/project-const";
import { delay } from "@renderer/utils/timing";
import { DocumentApi } from "@renderer/abstractions/DocumentApi";
import { IProjectService } from "@renderer/abstractions/IProjectService";
import { IDocumentHubService } from "@renderer/abstractions/IDocumentHubService";
import { ProjectDocumentState } from "@renderer/abstractions/ProjectDocumentState";
import { getFileTypeEntry, getNodeFile } from "@renderer/appIde/project/project-node";
import { documentPanelRegistry } from "@renderer/registry";
import { updateEditorModel } from "@renderer/features/editor/editorModelCache";

/**
 * The monotonic counter behind document activation stamps.
 *
 * Deliberately module-level rather than per-instance: the Open Editors panel lists the documents
 * of *every* hub in a single most-recently-used order, so the stamps of two hubs have to be
 * comparable with each other. A per-hub counter would look right until the view was split, and
 * would then interleave the two halves by accident rather than by activation time.
 */
let activationSequence = 0;

/**
 * This class provides the default implementation of the document service
 */
class DocumentHubService implements IDocumentHubService {
  private _documentViewState = new Map<string, any>();
  private _documentApi = new Map<string, DocumentApi>();

  /**
   * The open documents, in tab order.
   *
   * **Replaced, never mutated in place.** `getOpenDocuments()` hands this array straight to the
   * renderer, where React uses its identity as the "did the tab strip change?" signal — in effect
   * dependencies, in `useMemo`, in `React.memo` comparisons. While opens were `push` and reorders
   * were index swaps, that identity never changed, so those hooks never re-ran on anything but a
   * multi-document close (the one path that already used `filter`).
   *
   * That shipped as a visible bug: `DocumentTabs` memoised the duplicate-filename set on
   * `[openDocs]`, computed it while only one `klive.project` was open, and never recomputed when
   * the second arrived — so two tabs with the same name both rendered as that bare name, while the
   * overflow list beside them (which derived the same set unmemoised) correctly showed paths.
   *
   * Every structural change below therefore assigns a new array. It costs one shallow copy per
   * open/close/reorder of a list that is a dozen entries long, and it makes the reference mean what
   * every consumer already assumed it meant.
   */
  private _openDocs: ProjectDocumentState[] = [];
  /** Document ID -> the value of `activationSequence` when it was last activated. */
  private _activationStamps = new Map<string, number>();
  private _activeDocIndex = -1;
  private _closingDocumentIds = new Set<string>();
  private _hubClosureRequested = false;

  onProjectClosed = () => {
    this._documentViewState.clear();
  };

  /**
   * Initializes the service instance to use the specified store
   * @param store Store instance to use
   */
  constructor(
    public readonly hubId: number,
    private readonly store: Store<AppState>,
    private readonly projectService: IProjectService
  ) {
    projectService.projectClosed.on(this.onProjectClosed);
  }

  /**
   * Reloads a document from disk
   * @param documentId Document ID
   * @param newContents The file's contents, when the caller has already read them
   */
  async reloadDocument(documentId: string, newContents?: string | Uint8Array): Promise<void> {
    const document = this.getDocument(documentId);
    if (!document || !document.path) return;

    try {
      // Read the file content (not for a document whose panel reads the file itself: a hard disk)
      let contents = newContents;
      if (contents === undefined) {
        contents = getFileTypeEntry(document.path, this.store)?.noContent
          ? new Uint8Array(0)
          : await this.projectService.readFileContent(document.path);
      }

      // Update the document content
      document.contents = contents;

      // The code editor's model wins over the contents, in a background tab, too
      if (typeof contents === "string") {
        updateEditorModel(documentId, contents);
      }

      // Sign that the hub changed
      this.signHubStateChanged();
    } catch (err) {
      console.error(`Error reloading document ${documentId}:`, err);
    }
  }

  /**
   * Gets the list of open documents
   */
  getOpenDocuments(): ProjectDocumentState[] {
    return this._openDocs;
  }

  /**
   * Gets the document with the specified ID
   * @param id Document ID
   */
  getDocument(id: string): ProjectDocumentState | undefined {
    return this._openDocs.find((d) => d.id === id);
  }

  /**
   * Gets the active document instance
   */
  getActiveDocument(): ProjectDocumentState | undefined {
    return this._openDocs[this._activeDocIndex];
  }

  /**
   * Gets the index of the active document
   */
  getActiveDocumentIndex(): number {
    return this._activeDocIndex;
  }

  /**
   * Gets the activation stamp of the specified document (0 if it was never activated)
   * @param id Document ID
   */
  getActivationStamp(id: string): number {
    return this._activationStamps.get(id) ?? 0;
  }

  /**
   * Opens the specified document
   * @param document Document to open
   * @param viewState Optional viewstate assigned to the document
   * @param temporary Open it as a temporary document? (Default: true)
   */
  async openDocument(
    document: ProjectDocumentState,
    viewState?: any,
    temporary = true
  ): Promise<void> {
    const wasAdded = this.addDocument(document, viewState, temporary);
    await this.setActiveDocument(document.id);
    if (wasAdded) {
      this.signHubStateChanged();
    }
  }

  /**
   * Opens the specified document as a tab without activating/rendering its contents.
   * @param document Document to open
   * @param viewState Optional viewstate assigned to the document
   * @param temporary Open it as a temporary document?
   */
  async openDocumentTab(
    document: ProjectDocumentState,
    viewState?: any,
    temporary = false
  ): Promise<void> {
    const wasAdded = this.addDocument(document, viewState, temporary);
    if (wasAdded) {
      this.signHubStateChanged();
    }
  }

  /**
   * Sets the specified document as permanent
   * @param id
   */
  setPermanent(id: string): void {
    const docIndex = this._openDocs.findIndex((d) => d.id === id);
    if (docIndex < 0) return;

    const document = this._openDocs[docIndex];
    document.isTemporary = false;
    this.signHubStateChanged();
  }

  /**
   * Tests if the specified document is open
   * @param id Document ID to check
   */
  isOpen(id: string): boolean {
    return !!this.getDocument(id);
  }

  /**
   * Wait while the document gets open in the IDE
   * @param id Document ID
   * @param timeout Timeout of waiting for the open state
   */
  async waitOpen(
    id: string,
    waitForApi = false,
    timeout = 5000
  ): Promise<ProjectDocumentState | null> {
    let waitTime = 0;
    while (waitTime < timeout) {
      if (this.isOpen(id)) {
        const doc = this.projectService.getDocumentById(id);
        const api = this.getDocumentApi(id);
        if (!waitForApi || api) return doc;
      }
      await delay(50);
      waitTime += 50;
    }
    return null;
  }

  /**
   * Gets the open project file document, if any.
   */
  async getOpenProjectFileDocument(): Promise<ProjectDocumentState | undefined> {
    const state = this.store.getState();
    var projectInfo = state?.project;
    if (projectInfo?.isKliveProject) {
      const projectDoc = this._openDocs.find(
        (d) => d.path === `${projectInfo.folderPath}/${PROJECT_FILE}`
      );
      if (projectDoc) {
        projectDoc.contents = await this.projectService.readFileContent(projectDoc.id);
      }
      return projectDoc;
    }
    return null;
  }

  /**
   * Sets the specified document as the active one
   * @param id The ID of the active document
   */
  async setActiveDocument(id: string): Promise<void> {
    const docIndex = this._openDocs.findIndex((d) => d.id === id);
    if (docIndex < 0) {
      throw new Error(`Unknown document: ${id}`);
    }
    const document = this._openDocs[docIndex];

    // --- Stamped before the "already active" bail-out below: re-activating the current document
    // --- is still an activation, and the stamp is what "most recently used" is read from.
    this._activationStamps.set(id, ++activationSequence);

    let documentWasLoaded = false;
    if (document.path && document.node && document.contents === undefined) {
      await this.projectService.getDocumentForProjectNode(document.node);
      documentWasLoaded = true;
    }
    if (this._activeDocIndex === docIndex) {
      if (documentWasLoaded) {
        this.signHubStateChanged();
      }
      // --- No change
      return;
    }

    this._activeDocIndex = docIndex;
    this.signHubStateChanged();
  }

  /**
   * Renames the document and optionally changes its ID
   * @param oldId Old document ID
   * @param newId New document ID
   * @param newName New document name
   * @param newIcon New document icon
   */
  renameDocument(oldId: string, newId: string): void {
    const docIndex = this._openDocs.findIndex((d) => d.id === oldId);
    if (docIndex < 0) return;

    const document = this._openDocs[docIndex];

    // --- Rename the document instance
    (document.id = newId),
      (document.name = getNodeFile(newId)),
      (document.iconName = getFileTypeEntry(newId, this.store)?.icon);

    // TODO: move file into new doc ID

    // --- Re-index the activation stamp, so a renamed document keeps its place in the
    // --- most-recently-used order instead of dropping to the bottom of it.
    const oldStamp = this._activationStamps.get(oldId);
    if (oldStamp !== undefined) {
      this._activationStamps.delete(oldId);
      this._activationStamps.set(newId, oldStamp);
    }

    // --- Re-index the document API
    const oldApi = this._documentApi.get(oldId);
    if (oldApi) {
      this._documentApi.delete(oldId);
      this._documentApi.set(newId, oldApi);
    }

    // --- Re-index the document viewstate
    const oldVs = this._documentViewState.get(oldId);
    if (oldVs) {
      this._documentViewState.delete(oldId);
      this._documentViewState.set(newId, oldVs);
    }

    // --- Done, refresh the UI
    this.signHubStateChanged();
  }
  /**
   * Closes the specified document
   * @param id Document to close
   */
  async closeDocument(id: string): Promise<void> {
    await this.closeDocuments(id);
  }

  /**
   * Detaches the specified document view without invoking disposal/save hooks.
   */
  detachDocument(id: string): ProjectDocumentState | undefined {
    const docIndex = this._openDocs.findIndex((doc) => doc.id === id);
    if (docIndex < 0) return undefined;

    const activeDoc = this._openDocs[this._activeDocIndex];
    const detachedDoc = this._openDocs[docIndex];
    this._openDocs = this._openDocs.filter((_, i) => i !== docIndex);

    // --- Release the view-local API and state, but keep shared document contents alone.
    this._documentApi.delete(detachedDoc.id);
    this._documentViewState.delete(detachedDoc.id);
    this._activationStamps.delete(detachedDoc.id);
    this.projectService.closeInDocumentHub(detachedDoc.id, this);

    this._activeDocIndex = this._openDocs.indexOf(activeDoc);
    if (this._activeDocIndex < 0 && this._openDocs.length > 0) {
      this._activeDocIndex = docIndex > 0 ? docIndex - 1 : docIndex;
    }

    this.signHubStateChanged();
    this.requestHubClosureIfEmpty();

    return detachedDoc;
  }

  private async closeDocuments(...ids: string[]): Promise<boolean> {
    const documentIds = [...new Set(ids)].filter(
      (id) => !this._closingDocumentIds.has(id) && !!this.getDocument(id)
    );
    if (documentIds.length <= 0) return true;

    documentIds.forEach((id) => this._closingDocumentIds.add(id));
    try {
      const indices = documentIds
        .map((id) => this._openDocs.findIndex((doc) => doc.id === id))
        .filter((i) => i >= 0);

      if (indices.length <= 0) return true;

      const closedDocs = indices.map((i) => this._openDocs[i]);
      const canClose = await this.ensureDocumentSaved(...closedDocs.map((doc) => doc.id));
      if (!canClose) return false;

      // --- This is needed when evaluating active document below.
      const activeDoc = this._openDocs[this._activeDocIndex];

      this._openDocs = this._openDocs.filter((doc) => !closedDocs.includes(doc));
      for (const doc of closedDocs) {
        // --- If volatile, sign its closed
        if (!doc.path) {
          this.store.dispatch(setVolatileDocStateAction(doc.id, false), "ide");
        }

        // --- Release the document API
        this._documentApi.delete(doc.id);

        // --- Release the document view data
        this._documentViewState.delete(doc.id);

        // --- Forget where the document stood in the most-recently-used order
        this._activationStamps.delete(doc.id);

        // --- Notify the project service about closing the document
        this.projectService.closeInDocumentHub(doc.id, this);
      }

      // --- Activate another document
      this._activeDocIndex = this._openDocs.indexOf(activeDoc);
      if (this._activeDocIndex < 0 && this._openDocs.length > 0) {
        const docIndex = indices.sort()[0];
        this._activeDocIndex = docIndex > 0 ? docIndex - 1 : docIndex;
      }

      this.signHubStateChanged();

      this.requestHubClosureIfEmpty();
      return true;
    } finally {
      documentIds.forEach((id) => this._closingDocumentIds.delete(id));
    }
  }

  /**
   * Closes all open documents
   */
  async closeAllDocuments(...exceptIds: string[]): Promise<boolean> {
    // --- Close the documents
    const closed = await this.closeDocuments(
      ...this._openDocs.filter((d) => exceptIds?.includes(d.id) !== true).map((d) => d.id)
    );
    if (!closed) return false;

    // --- Wait while all documents are closed
    let count = 0;
    while (count < 100) {
      await delay(100);
      if (this._openDocs.length <= 0) break;
      count++;
    }
    return this._openDocs.every((doc) => exceptIds?.includes(doc.id) === true);
  }

  /**
   * Checks if all open documents can be closed without actually closing them.
   */
  async canCloseAllDocuments(...exceptIds: string[]): Promise<boolean> {
    return await this.ensureDocumentSaved(
      ...this._openDocs
        .filter((doc) => exceptIds?.includes(doc.id) !== true)
        .map((doc) => doc.id)
    );
  }

  /**
   * Closes all open explorer documents
   */
  async closeAllExplorerDocuments(): Promise<void> {
    // --- Close the documents
    await this.closeDocuments(...this._openDocs.filter((d) => d.node).map((d) => d.id));
  }

  /**
   * Moves the active tab to the left
   */
  moveActiveToLeft(): void {
    const index = this._activeDocIndex;
    if (index === 0) return;
    const reordered = [...this._openDocs];
    [reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]];
    this._openDocs = reordered;
    this._activeDocIndex--;
    this.signHubStateChanged();
  }

  /**
   * Moves the active tab to the right
   */
  moveActiveToRight(): void {
    const index = this._activeDocIndex;
    if (index < 0 || index >= this._openDocs.length - 1) return;
    const reordered = [...this._openDocs];
    [reordered[index + 1], reordered[index]] = [reordered[index], reordered[index + 1]];
    this._openDocs = reordered;
    this._activeDocIndex++;
    this.signHubStateChanged();
  }

  /**
   * Moves a document tab before or after another document tab.
   */
  moveDocument(sourceId: string, targetId: string, after = false): void {
    const sourceIndex = this._openDocs.findIndex((d) => d.id === sourceId);
    const targetIndex = this._openDocs.findIndex((d) => d.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;

    let insertIndex = targetIndex;
    if (sourceIndex < targetIndex) {
      insertIndex--;
    }
    if (after) {
      insertIndex++;
    }
    insertIndex = Math.max(0, Math.min(insertIndex, this._openDocs.length));
    if (insertIndex === sourceIndex) return;

    const activeDoc = this._openDocs[this._activeDocIndex];
    const reordered = [...this._openDocs];
    const [document] = reordered.splice(sourceIndex, 1);
    reordered.splice(insertIndex, 0, document);
    this._openDocs = reordered;
    this._activeDocIndex = this._openDocs.indexOf(activeDoc);
    this.signHubStateChanged();
  }

  /**
   * Gets the state of the specified document
   * @param id Document ID
   */
  getDocumentViewState(id: string): any {
    return this._documentViewState.get(id);
  }

  /**
   * Saves the specified document state
   * @param id Document ID
   * @param viewState State to save
   */
  setDocumentViewState(id: string, viewState: any): void {
    this._documentViewState.set(id, viewState);
    this.signHubStateChanged();
  }

  /**
   * Saves the state of the active document
   * @param viewState State to save
   */
  saveActiveDocumentState(viewState: any): void {
    this.setDocumentViewState(this.getActiveDocument()?.id, viewState);
  }

  /**
   * Saves the state of the active document
   * @param state State to save
   */
  saveActiveDocumentPosition(line: number, column: number): void {
    const doc = this.getActiveDocument();
    if (!doc) return;
    doc.editPosition = { line, column };
  }

  /**
   * Gets the associated API of the specified document
   * @param id Document ID
   */
  getDocumentApi(id: string): any {
    return this._documentApi.get(id);
  }

  /**
   * Sets the API of the specified document
   * @param id Document ID
   * @param api API instance
   */
  setDocumentApi(id: string, api: DocumentApi | undefined): void {
    const doc = this._openDocs.find((d) => d.id === id);
    if (!doc) return;
    if (api) {
      this._documentApi.set(id, api);
    } else {
      this._documentApi.delete(id);
    }
  }

  /**
   * Disposes the resources held by the instance
   */
  dispose(): void {
    this.onDispose();
  }

  // --- Helper methods

  // --- This method ensures the document is saved before deactivating and disposing it
  private async ensureDocumentSaved(...ids: string[]): Promise<boolean> {
    // --- Use the API to save the document
    const disposalResults = await Promise.all(
      ids
        .map((id) => this.getDocumentApi(id))
        .filter((api) => !!api?.beforeDocumentDisposal)
        .map((api) => api?.beforeDocumentDisposal())
    );
    return disposalResults.every((result) => result !== false);
  }

  private addDocument(
    document: ProjectDocumentState,
    viewState: any,
    temporary: boolean
  ): boolean {
    this._hubClosureRequested = false;
    const docIndex = this._openDocs.findIndex((d) => d.id === document.id);
    let wasAdded = false;
    this.assignDocumentRendererMetadata(document);
    if (docIndex >= 0) {
      // --- A similar document exists with the same ID
      const existingDoc = this._openDocs[docIndex];
      if (existingDoc !== document) {
        throw new Error(`Duplicated document with ID '${document.id}'`);
      }
    } else {
      if (temporary) {
        // --- Check for temporary documents
        document.isTemporary = true;
        const tempIndex = this._openDocs.findIndex((d) => d.isTemporary);
        if (tempIndex >= 0) {
          // --- Change the former temp document to this one
          this._activationStamps.delete(this._openDocs[tempIndex].id);
          this._openDocs = this._openDocs.map((d, i) => (i === tempIndex ? document : d));
        } else {
          // --- Add as the last document
          this._openDocs = [...this._openDocs, document];
        }
      } else {
        // --- Add as the last document
        document.isTemporary = false;
        this._openDocs = [...this._openDocs, document];
      }
      wasAdded = true;
    }

    // --- Save (or remove) the document data
    if (viewState) {
      this._documentViewState.set(document.id, viewState);
    } else {
      this._documentViewState.delete(document.id);
    }

    this.projectService.openInDocumentHub(document.id, this);
    return wasAdded;
  }

  private assignDocumentRendererMetadata(document: ProjectDocumentState): void {
    const docRenderer = documentPanelRegistry.find((dp) => dp.id === document.type);
    if (!docRenderer) return;
    document.iconName ||= docRenderer.icon;
    document.iconFill ||= docRenderer.iconFill;
    // --- Pop Out to Window reads it
    if (docRenderer.floatable === false) document.floatable = false;
  }

  private requestHubClosureIfEmpty(): void {
    if (this._openDocs.length > 0 || this._hubClosureRequested) return;

    this._hubClosureRequested = true;
    this.projectService.closeDocumentHubService(this);
  }

  // --- Increment the document hub service version number to sign a state change
  signHubStateChanged(): void {
    this.store.dispatch(incDocHubServiceVersionAction(this.hubId), "ide");
  }

  // --- Removes event handlers attached to the project service
  private onDispose(): void {
    this.projectService.projectClosed.off(this.onProjectClosed);
  }
}

/**
 * Creates a document hub service instance
 * @param id: Document hub service instance ID
 * @param store Store instance
 * @param projectService Project service instance
 * @returns Document service instance
 */
export function createDocumentHubService(
  id: number,
  store: Store<AppState>,
  projectService: IProjectService
) {
  return new DocumentHubService(id, store, projectService);
}
