import path from "path";

import type { AssemblerErrorInfo } from "@abstractions/CompilerInfo";
import { t } from "@common/i18n/i18n";

/*
 * lz80nc's diagnostics as Klive's. Observed forms (2.1.0), on stderr:
 *
 *   /p/main.lz80n:3:7: error: expected expression, found `)`   compiler: line and column from 1
 *   /b/main.asm:49: error: unknown instruction `frob`          assembler: a line of the generated assembly,
 *       frob b                                                 followed by that line's text
 *   /p/main.lz80n: No such file or directory (os error 2)      a file it cannot read or write
 *   2 error(s) / 5 assembler error(s)                          summary (skipped)
 *
 * An assembler error carries no LZ80N position, so it links to the generated assembly and says so. It is never
 * given a guessed source line; when lz80nc reports a source position itself, the first form reads it.
 */

const LOCATED = /^(.+?):(\d+)(?::(\d+))?: (error|warning|note): (.*)$/;
const SUMMARY = /^\d+ (assembler )?(error|warning)\(s\)$/;

export function parseLz80nDiagnostics(output: string, cwd: string): AssemblerErrorInfo[] {
  const result: AssemblerErrorInfo[] = [];
  const lines = (output ?? "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (!line.trim() || SUMMARY.test(line)) continue;
    const match = LOCATED.exec(line);
    if (!match) continue;
    const [, file, lineNo, column, severity, message] = match;
    const isWarning = severity !== "error";
    const generated = column === undefined && /\.asm$/i.test(file);
    const instruction = generated && /^\s+\S/.test(lines[i + 1] ?? "") ? lines[++i].trim() : "";
    result.push({
      ...lz80nError(
        path.isAbsolute(file) ? file : path.resolve(cwd, file),
        generated ? t("compiler.lz80n.generatedAssembly", { message, instruction }) : message,
        isWarning ? "LZ80N-W" : generated ? "LZ80N-ASM" : "LZ80N"
      ),
      line: Number(lineNo),
      startColumn: column ? Number(column) - 1 : 0,
      ...(isWarning ? { isWarning: true } : {})
    });
  }
  return result;
}

/** An error at the build root's top: for problems without a place in the source. */
export function lz80nError(filename: string, message: string, errorCode = "LZ80N"): AssemblerErrorInfo {
  return { errorCode, filename, line: -1, startPosition: 0, endPosition: 0, startColumn: 0, endColumn: 0, message };
}
