import path from "path";

import type { AssemblerErrorInfo } from "@abstractions/CompilerInfo";

/*
 * ca65's and ld65's messages (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o), as cc65 2.19 prints them:
 *
 *   main.s(3): Error: Illegal addressing mode          (ca65: the file as it was given, the 1-based line)
 *   main.s(4): Warning: User warning: careful
 *   ld65: Error: Missing memory area assignment for segment 'NOPE'
 *   Unresolved external 'ext' referenced in:           (ld65: the places on the lines after it)
 *     main.s(2)
 *   ld65: Error: 1 unresolved external(s) found - cannot create output file
 */

const LOCATED = /^(.+?)\((\d+)\):\s+(Error|Warning|Note):\s+(.*)$/;
const TOOL = /^(?:ca65|ld65|cl65)(?:\.exe)?:\s+(Error|Warning):\s+(.*)$/;
const UNRESOLVED = /^Unresolved external '(.+)' referenced in:\s*$/;
const PLACE = /^\s+(.+?)\((\d+)\)\s*$/;

const message = (filename: string, line: number, text: string, isWarning: boolean): AssemblerErrorInfo => ({
  errorCode: isWarning ? "Warning" : "Error",
  filename,
  line,
  startPosition: 0,
  endPosition: 0,
  startColumn: 0,
  endColumn: 0,
  message: text,
  isWarning
});

/**
 * The errors and warnings in the tools' output
 * @param output What ca65 or ld65 printed (stdout and stderr)
 * @param baseDir The folder a relative file name is relative to (the tool's working folder)
 */
export function parseCc65Messages(output: string, baseDir: string): AssemblerErrorInfo[] {
  const result: AssemblerErrorInfo[] = [];
  const lines = output.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let match = LOCATED.exec(line);
    if (match) {
      if (match[3] === "Note") continue;
      result.push(message(path.resolve(baseDir, match[1]), parseInt(match[2]), match[4], match[3] === "Warning"));
      continue;
    }
    match = UNRESOLVED.exec(line);
    if (match) {
      // --- One error at each place the symbol is used
      let place: RegExpExecArray | null;
      while (i + 1 < lines.length && (place = PLACE.exec(lines[i + 1]))) {
        i++;
        result.push(message(path.resolve(baseDir, place[1]), parseInt(place[2]), `Unresolved external '${match[1]}'`, false));
      }
      continue;
    }
    match = TOOL.exec(line);
    if (match) result.push(message("", -1, match[2], match[1] === "Warning"));
  }
  return result;
}
