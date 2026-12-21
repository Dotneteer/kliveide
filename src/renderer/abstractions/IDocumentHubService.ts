import type { DocumentApi } from "./DocumentApi";
import type { ProjectDocumentState } from "./ProjectDocumentState";

/**
 * Represents a service managing a collection of document views
 */
export interface IDocumentHubService {
  /**
   * The ID of the particular document hub service
   */
  readonly hubId: number;

  /**
   * Signals that the document hub changed and should be refreshed
   */
  signHubStateChanged (): void;

  /**
   * Gets the list of open documents
   */
  getOpenDocuments(): ProjectDocumentState[];

  /**
   * Gets the document with the specified ID
   * @param id Document ID
   */
  getDocument(id: string): ProjectDocumentState | undefined;

  /**
   * Gets the active document instance
   */
  getActiveDocument(): ProjectDocumentState | undefined;

  /**
   * Gets the index of the active document
   */
  getActiveDocumentIndex(): number;

  /**
   * Gets the activation stamp of the specified document.
   *
   * The stamp is a value from a counter shared by every hub, taken each time the document is
   * activated, so a larger stamp means "activated more recently" even when the two documents live
   * in different hubs of a split view. Documents that have only ever been opened as a background
   * tab were never activated and answer `0`.
   *
   * @param id Document ID
   */
  getActivationStamp(id: string): number;

  /**
   * Opens the specified document
   * @param document Document to open
   * @param data Arbitrary data assigned to the document
   * @param temporary Open it as a temporary document? (Default: true)
   */
  openDocument(
    document: ProjectDocumentState,
    data?: any,
    temporary?: boolean
  ): Promise<void>;

  /**
   * Opens the specified document as a tab without activating/rendering its contents.
   * @param document Document to open
   * @param data Arbitrary data assigned to the document
   * @param temporary Open it as a temporary document?
   */
  openDocumentTab(
    document: ProjectDocumentState,
    data?: any,
    temporary?: boolean
  ): Promise<void>;

  /**
   * Sets the specified document as permanent
   * @param id Document ID
   */  
  setPermanent(id: string): void;

  /**
   * Tests if the specified document is open
   * @param document
   */
  isOpen(id: string): boolean;

  /**
   * Wait while the document gets open in the IDE
   * @param id Document ID
   * @param timeout Timeout of waiting for the open state
   */
  waitOpen(
    id: string,
    waitForApi?: boolean,
    timeout?: number
  ): Promise<ProjectDocumentState | null>;

  /**
   * Tests if the project file is open
   */
  getOpenProjectFileDocument(): Promise<ProjectDocumentState | undefined>;

  /**
   * Sets the specified document as the active one
   * @param id The ID of the active document
   */
  setActiveDocument(id: string): Promise<void>;

  /**
   * Renames the document and optionally changes its ID
   * @param oldId Old document ID
   * @param newId New document ID
   */
  renameDocument(
    oldId: string,
    newId: string,
  ): void;

  /**
   * Closes the specified document
   * @param id Document to close
   */
  closeDocument(id: string): Promise<void>;

  /**
   * Detaches the specified document view without saving or disposing its shared document.
   * Used when moving an open document from one document area to another.
   * @param id Document to detach
   */
  detachDocument(id: string): ProjectDocumentState | undefined;

  /**
   * Closes all open documents
   */
  closeAllDocuments(...exceptIds: string[]): Promise<boolean>;

  /**
   * Checks if all open documents can be closed without actually closing them.
   */
  canCloseAllDocuments(...exceptIds: string[]): Promise<boolean>;

  /**
   * Closes all open explorer documents
   */
  closeAllExplorerDocuments(): Promise<void>;

  /**
   * Moves the active tab to the left
   */
  moveActiveToLeft(): void;

  /**
   * Moves the active tab to the right
   */
  moveActiveToRight(): void;

  /**
   * Moves a document tab before or after another document tab.
   */
  moveDocument(sourceId: string, targetId: string, after?: boolean): void;

  /**
   * Gets the state of the specified document
   * @param id Document ID
   */
  getDocumentViewState(id: string): any;

  /**
   * Saves the specified document state
   * @param id Document ID
   * @param state State to save
   */
  setDocumentViewState(id: string, state: any): void;

  /**
   * Saves the state of the active document
   * @param state State to save
   */
  saveActiveDocumentState(state: any): void;

  /**
   * Saves the state of the active document
   * @param state State to save
   */
  saveActiveDocumentPosition(line: number, column: number): void;

  /**
   * Gets the associated API of the specified document
   * @param id Document ID
   */
  getDocumentApi(id: string): DocumentApi;

  /**
   * Sets the API of the specified document
   * @param id Document ID
   * @param api API instance
   */
  setDocumentApi(id: string, api: DocumentApi | undefined): void;

  /**
   * Disposes the resources held by the instance
   */
  dispose(): void;

  /**
   * Reloads a document from disk
   * @param documentId Document ID
   * @param newContents The file's contents, when the caller has already read them
   */
  reloadDocument(documentId: string, newContents?: string | Uint8Array): Promise<void>
}
