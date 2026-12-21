// ====================================================================================================================
// The code editor keeps one Monaco model per document path (`keepCurrentModel`), so reopening a document
// keeps its undo history. The kept model wins over the document's contents, so whoever learns that the
// file changed elsewhere (in a floating window, or on disk) must update the model or drop it.
//
// The editor module registers how to do that; callers that must not import Monaco (the project service,
// the document transfer, which the tab strip and its tests load) go through this module.
// ====================================================================================================================

import type { ExternalTextChange } from "./externalTextChange";

/**
 * What the editor can do with the models it keeps
 */
export type EditorModelAccess = {
  /** Drops the model kept for a document path */
  drop: (path: string) => void;
  /** Brings the model of a document path in line with the file's text */
  update: (path: string, contents: string) => ExternalTextChange | undefined;
};

let access: EditorModelAccess | undefined;

/**
 * Registers the editor's access to its models
 */
export function setEditorModelAccess(modelAccess: EditorModelAccess | undefined): void {
  access = modelAccess;
}

/**
 * Drops the editor model kept for a document path, so the next editor reads the document's contents
 */
export function dropEditorModel(path: string): void {
  access?.drop(path);
}

/**
 * Brings the editor model of a document path in line with the file's text, whether an editor shows it
 * now or its tab is in the background
 * @returns What changed; undefined when there is no such model or its lines are the same
 */
export function updateEditorModel(path: string, contents: string): ExternalTextChange | undefined {
  return access?.update(path, contents);
}
