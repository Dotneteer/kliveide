import type * as monacoEditor from "monaco-editor";
import { getExternalTextChange, splitLines, type ExternalTextChange } from "../externalTextChange";

type TextModel = monacoEditor.editor.ITextModel;

// --- `monaco.editor.EndOfLineSequence`, which the renderer bundle exports only as a type
const EOL_LF = 0;
const EOL_CRLF = 1;

/** The models being updated from disk right now */
const updating = new Set<TextModel>();

/**
 * Tells whether a content change comes from `updateModelFromDisk`. Monaco raises its change events
 * synchronously, so an editor asks this at the start of its change handler: such a change is not an
 * edit, and must not be saved back to the file.
 */
export function isModelUpdatingFromDisk(model: TextModel | null | undefined): boolean {
  return !!model && updating.has(model);
}

/**
 * Brings a model in line with the text of its file. Undo returns to the text before.
 * @returns What changed; undefined when the lines are the same
 */
export function updateModelFromDisk(model: TextModel, contents: string): ExternalTextChange | undefined {
  const eol = contents.includes("\r\n") ? "\r\n" : "\n";
  const eolDiffers = /[\r\n]/.test(contents) && model.getEOL() !== eol;
  const change = getExternalTextChange(model.getLinesContent(), splitLines(contents));
  if (!change && !eolDiffers) return undefined;

  updating.add(model);
  try {
    // --- An undo step of its own, apart from what the user typed before and after
    model.pushStackElement();
    if (eolDiffers) model.pushEOL(eol === "\r\n" ? EOL_CRLF : EOL_LF);
    if (change) model.pushEditOperations([], [toEditOperation(model, change)], () => null);
    model.pushStackElement();
  } finally {
    updating.delete(model);
  }
  return change;
}

function toEditOperation(
  model: TextModel,
  { startLine, removedLines, newLines }: ExternalTextChange
): monacoEditor.editor.IIdentifiedSingleEditOperation {
  const oldLineCount = model.getLineCount();
  const endLine = startLine + removedLines;
  if (endLine <= oldLineCount) {
    // --- Whole lines, up to the start of the first unchanged line below
    return {
      range: { startLineNumber: startLine, startColumn: 1, endLineNumber: endLine, endColumn: 1 },
      text: newLines.map((line) => `${line}\n`).join("")
    };
  }
  const endColumn = model.getLineMaxColumn(oldLineCount);
  if (startLine > 1) {
    // --- The block reaches the end of the file: it starts at the end of the line above
    return {
      range: {
        startLineNumber: startLine - 1,
        startColumn: model.getLineMaxColumn(startLine - 1),
        endLineNumber: oldLineCount,
        endColumn
      },
      text: newLines.map((line) => `\n${line}`).join("")
    };
  }
  return {
    range: { startLineNumber: 1, startColumn: 1, endLineNumber: oldLineCount, endColumn },
    text: newLines.join("\n")
  };
}
