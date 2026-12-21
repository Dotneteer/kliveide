// ====================================================================================================================
// The difference between an editor's text and the file another program has just written, as one block of
// lines. Replacing only that block keeps the cursor, the scroll position and the undo history, and tells
// how far the breakpoints below it move.
// ====================================================================================================================

/**
 * A block of lines replaced by another one
 */
export type ExternalTextChange = {
  /** The first line of the block (1-based) */
  startLine: number;
  /** How many lines the block had; 0 when lines were only inserted before `startLine` */
  removedLines: number;
  /** The lines that take their place */
  newLines: string[];
  /** The number of lines after the change */
  lineCount: number;
};

/** A byte order mark is not part of the text: Monaco drops it, and so does `TextDecoder` */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function splitLines(text: string): string[] {
  return stripBom(text).split(/\r\n|\r|\n/);
}

/**
 * Gets the smallest block of lines that turns the old lines into the new ones; undefined when they
 * are the same
 */
export function getExternalTextChange(
  oldLines: string[],
  newLines: string[]
): ExternalTextChange | undefined {
  const common = Math.min(oldLines.length, newLines.length);
  let head = 0;
  while (head < common && oldLines[head] === newLines[head]) head++;
  if (head === oldLines.length && head === newLines.length) return undefined;
  let tail = 0;
  while (
    tail < common - head &&
    oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]
  ) {
    tail++;
  }
  return {
    startLine: head + 1,
    removedLines: oldLines.length - tail - head,
    newLines: newLines.slice(head, newLines.length - tail),
    lineCount: newLines.length
  };
}
