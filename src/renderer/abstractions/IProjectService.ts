import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import type { ProjectDocumentState } from "./ProjectDocumentState";
import type { VolatileDocumentInfo } from "./VolatileDocumentInfo";
import type { IDocumentHubService } from "./IDocumentHubService";
import type { ITreeNode, ITreeView } from "@abstractions/ITreeNode";
import type { ILiteEvent } from "@abstractions/ILiteEvent";
import type { ProjectNode } from "@abstractions/ProjectNode";

/**
 * This service is responsible to manage the hierarchy and contents of project files
 */
export type IProjectService = {
  /**
   * Gets the current project tree
   */
  getProjectTree: () => ITreeView<ProjectNode> | undefined;

  /**
   * Sets the current project tree to the specified one.
   * @param tree New project tree to use.
   */
  setProjectTree: (tree: ITreeView<ProjectNode>) => void;

  /**
   * Signs that a new item has been added to the project tree
   * @param node New project tree node
   */
  signItemAdded: (node: ITreeNode<ProjectNode>) => void;

  /**
   * Signs that a project item has been renamed
   * @param oldName Old project item id
   * @param node New project item node
   */
  signItemRenamed: (oldName: string, node: ITreeNode<ProjectNode>) => void;

  /**
   * Signs that a project item has benn removed from the project
   * @param node Project node removed
   */
  signItemDeleted: (node: ITreeNode<ProjectNode>) => void;

  /**
   * Signs that a project file has been saved
   * @param file File name
   * @param contents File contents
   */
  signFileSaved: (file: string, contents: string | Uint8Array) => void;

  /**
   * Fires when a project has been open
   */
  readonly projectOpened: ILiteEvent<void>;

  /**
   * Fires when a project has been closed
   */
  readonly projectClosed: ILiteEvent<void>;

  /**
   * Fires when an item has been added to the project
   */
  readonly itemAdded: ILiteEvent<ITreeNode<ProjectNode>>;

  /**
   * Fires when an item has been renamed in the project
   */
  readonly itemRenamed: ILiteEvent<{
    oldName: string;
    node: ITreeNode<ProjectNode>;
  }>;

  /**
   * Fires when an item hasn been deleted from the project
   */
  readonly itemDeleted: ILiteEvent<ITreeNode<ProjectNode>>;

  /**
   * Fires when a file has been saved
   */
  readonly fileSaved: ILiteEvent<{
    file: string;
    contents: string | Uint8Array;
  }>;

  /**
   * Gets the project node for the file with the specified name
   * @param file
   */
  getNodeForFile(file: string): ITreeNode<ProjectNode> | undefined;

  /**
   * Gets breakpoint information according to the address.
   * @param addr Binary address or a "[<projectFile>]:<lineNo>" format for source code address
   */
  getBreakpointAddressInfo(addr: string | number): BreakpointInfo;

  /**
   * Gets the available document service instances
   */
  getDocumentHubServiceInstances(): IDocumentHubService[];

  /**
   * Instantiates a new document service and registers it with the hub. The new document service
   * will be the active one.
   */
  createDocumentHubService(): IDocumentHubService;

  /**
   * Gets the active document service. Many project document related events are executed with the
   * active document service.
   */
  getActiveDocumentHubService(): IDocumentHubService | undefined;

  /**
   * Sets the specified document service as the active one.
   * @param instance The document service instance to activate
   */
  setActiveDocumentHubService(instance: IDocumentHubService): void;

  /**
   * Closes (and removes) the specified document service instance
   * @param instance
   */
  closeDocumentHubService(instance: IDocumentHubService): void;

  /**
   * Reads the contents of the specified file from the file system and puts the content into the cache
   * @param file File to read
   * @param isBinary Read it as a binary file? (Use the default according to the file's type)
   */
  readFileContent(
    file: string,
    isBinary?: boolean
  ): Promise<string | Uint8Array>;

  /**
   * Gets the contents of the file. First checks the cache, than uses the file system
   * @param file File to read
   * @param isBinary Read it as a binary file? (Use the default according to the file's type)
   */
  getFileContent(
    file: string,
    isBinary?: boolean
  ): Promise<string | Uint8Array>;

  /**
   * Saves the specified contents of the file to the file system, and then to the cache
   * @param file File name
   * @param contents File contents to save
   */
  saveFileContent(file: string, contents: string | Uint8Array): Promise<void>;
  saveFileContentAsYouType(
    file: string,
    contents: string | Uint8Array
  ): Promise<void>;

  performAllDelayedSavesNow(): Promise<void>;

  /**
   * Removes the specified file from the cache
   * @param file File to remove from the cache
   */
  forgetFile(file: string): void;

  /**
   * Compares files with what the IDE holds of them, and reloads the ones that differ: the content
   * cache, the open documents (background tabs, too) and the editor models kept for closed ones.
   * Klive's own saves do not differ, so they reload nothing. A document with unsaved edits keeps
   * them: they are saved in a moment.
   * @param files Absolute paths with forward slashes; every file the IDE holds when omitted
   */
  syncFilesWithDisk(files?: string[]): Promise<void>;

  /**
   * Tests if the document with the specified ID is open
   * @param id Document ID
   */
  isDocumentOpen(id: string): boolean;

  /**
   * Gets the document for the specified project node
   * @param node Project node to get
   */
  getDocumentForProjectNode(node: ProjectNode): Promise<ProjectDocumentState>;

  /**
   * Gets a lightweight document shell for the specified project node without reading file contents.
   * @param node Project node to get
   */
  getDocumentShellForProjectNode(node: ProjectNode): ProjectDocumentState;

  /**
   * Gets a volatile document according to the specified info
   * @param docInfo
   */
  getVolatileDocument(
    docInfo: VolatileDocumentInfo
  ): Promise<ProjectDocumentState>;

  /**
   * Signs that a document hub has opened the specified document
   * @param id Document ID
   * @param hub Hub opening the document
   */
  openInDocumentHub(id: string, hub: IDocumentHubService): void;

  /**
   * Signs that a document hub has closed the specified document
   * @param id Document ID
   * @param hub Hub opening the document
   */
  closeInDocumentHub(id: string, hub: IDocumentHubService): void;

  /**
   * Gets the project document by its ID
   * @param id Project document id
   */
  getDocumentById(id: string): ProjectDocumentState | undefined;

  /**
   * Sets the specified document permanent
   * @param id The ID of the document to set permanent
   */
  setPermanent(id: string): void;

  /**
   * Renames the document and optionally changes its ID
   * @param oldId Old document ID
   * @param newId New document ID
   */
  renameDocument(oldId: string, newId: string): void;

  /**
   * Set the files to be locked
   * @param fileIds 
   */
  setLockedFiles(fileIds: string[]): void;

  /**
   * Gets the files to be locked
   */
  getLockedFiles(): string[];

  /**
   * Releases all locks on the documents
   */
  releaseLocks(): void;
};
