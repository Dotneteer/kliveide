import path from "path";

import { ExpressionValueType } from "@abstractions/CompilerInfo";
import type { BinarySegment, FileLine, ListFileItem } from "@abstractions/CompilerInfo";
import type { ISourceFileItem } from "@main/compiler-common/abstractions";
import type { ViceLabel } from "@common/commodore/viceLabels";

/*
 * The cc65 toolchain's debug information (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18): ld65's
 * `--dbgfile` (version 2.0, a record per line: a kind, a tab, then `key=value` pairs separated by commas, strings
 * in double quotes) turned into Klive's build output: the segments' bytes from the output files they name, the
 * source lines at their addresses, the symbols. Facts read from ld65's own output (`cc65 2.19`), not from its
 * sources: lines are 1-based and carry their code as spans (`span=a+b`), a span lies in a segment at an offset;
 * a line of a macro's body has `type=2`; a segment written to a file has `oname` and `ooffs`; a module from a
 * library has `lib`; a symbol predefined by the assembler (`__C64__`) is defined on a line numbered 0.
 */

export type DbgRecord = Record<string, string>;

/** A `.dbg` file's records by kind ("file", "line", "seg", "span", "sym", "scope", "mod", ...), in file order */
export function parseCc65Dbg(text: string): Map<string, DbgRecord[]> {
  const records = new Map<string, DbgRecord[]>();
  for (const raw of text.split(/\r?\n/)) {
    const tab = raw.indexOf("\t");
    if (tab < 0) continue;
    const kind = raw.substring(0, tab);
    const record: DbgRecord = {};
    let i = tab + 1;
    while (i < raw.length) {
      const eq = raw.indexOf("=", i);
      if (eq < 0) break;
      const key = raw.substring(i, eq);
      let value = "";
      i = eq + 1;
      if (raw[i] === '"') {
        // --- A string: up to the closing quote (a backslash escapes the next character)
        i++;
        while (i < raw.length && raw[i] !== '"') {
          if (raw[i] === "\\" && i + 1 < raw.length) i++;
          value += raw[i++];
        }
        i++;
      } else {
        const comma = raw.indexOf(",", i);
        value = raw.substring(i, comma < 0 ? raw.length : comma);
        i = comma < 0 ? raw.length : comma;
      }
      record[key] = value;
      if (raw[i] === ",") i++;
    }
    if (!records.has(kind)) records.set(kind, []);
    records.get(kind)!.push(record);
  }
  return records;
}

const num = (value: string | undefined) => (value === undefined ? NaN : Number(value));
const ids = (value: string | undefined) => (value ? value.split("+").map(Number) : []);

/** The Klive assembler's `SymbolType`s (`compiler-common/abstractions.ts`) */
const SYMBOL_LABEL = 1;
const SYMBOL_EQU = 3;

export type Cc65BuildOutput = {
  segments: BinarySegment[];
  sourceFileList: ISourceFileItem[];
  sourceMap: Record<number, FileLine>;
  listFileItems: ListFileItem[];
  symbols: Record<string, unknown>;
};

/**
 * Klive's build output from a `.dbg` file
 * @param dbgText The `.dbg` file
 * @param readOutput Reads an output file a segment names (`oname`, as ld65 wrote it)
 * @param baseDir The folder relative source names are relative to (ca65's working folder)
 * @param viceLabels ld65's `-Ln` labels: the ones the `.dbg` file has no symbol for are added, but not the linker's
 *   own `__NAME__` values (sizes and offsets, not places)
 */
export function cc65BuildOutput(
  dbgText: string,
  readOutput: (oname: string) => Uint8Array,
  baseDir: string,
  viceLabels: ViceLabel[] = []
): Cc65BuildOutput {
  const dbg = parseCc65Dbg(dbgText);
  const byId = (kind: string) => new Map((dbg.get(kind) ?? []).map((r) => [num(r.id), r]));
  const segs = byId("seg");
  const spans = byId("span");
  const files = byId("file");
  const mods = byId("mod");
  const scopes = byId("scope");
  const lines = byId("line");

  // --- The segments written to a file, in address order; a PRG's load address is not code
  const outputs = new Map<string, Uint8Array>();
  const segments: BinarySegment[] = [];
  for (const seg of segs.values()) {
    const size = num(seg.size);
    if (!seg.oname || !(size > 0)) continue;
    if (!outputs.has(seg.oname)) outputs.set(seg.oname, readOutput(seg.oname));
    const offset = num(seg.ooffs);
    const bytes = outputs.get(seg.oname)!.slice(offset, offset + size);
    const start = num(seg.start);
    if (isPrgLoadAddress(start, offset, bytes)) continue;
    segments.push({ startAddress: start, emittedCode: Array.from(bytes) });
  }
  segments.sort((a, b) => a.startAddress - b.startAddress);

  // --- The sources: the files of the program's own modules (a library module's are not on this computer)
  const libraryMods = new Set([...mods.values()].filter((m) => m.lib !== undefined).map((m) => num(m.id)));
  const sourceFileList: ISourceFileItem[] = [];
  const fileIndexById = new Map<number, number>();
  for (const file of files.values()) {
    if (ids(file.mod).every((m) => libraryMods.has(m)) && file.mod !== undefined) continue;
    fileIndexById.set(num(file.id), sourceFileList.length);
    sourceFileList.push({ filename: path.resolve(baseDir, file.name), includes: [] } as ISourceFileItem);
  }

  // --- A source line's address: the start of its first span. Lines of a macro's body (type 2) are left out: the
  // --- line that invokes the macro maps its code
  const spanAddress = (spanId: number) => {
    const span = spans.get(spanId);
    const seg = span ? segs.get(num(span.seg)) : undefined;
    return span && seg ? num(seg.start) + num(span.start) : NaN;
  };
  const sourceMap: Record<number, FileLine> = {};
  const listFileItems: ListFileItem[] = [];
  for (const line of lines.values()) {
    if (line.type !== undefined && line.type !== "0") continue;
    const fileIndex = fileIndexById.get(num(line.file));
    const lineNumber = num(line.line);
    if (fileIndex === undefined || !(lineNumber > 0) || !line.span) continue;
    const addresses = ids(line.span).map(spanAddress).filter((a) => Number.isFinite(a));
    if (addresses.length === 0) continue;
    const address = Math.min(...addresses) & 0xffff;
    listFileItems.push({ address, fileIndex, lineNumber });
  }
  listFileItems.sort((a, b) => a.address - b.address || a.fileIndex - b.fileIndex || a.lineNumber - b.lineNumber);
  for (const item of listFileItems) {
    sourceMap[item.address] ??= { fileIndex: item.fileIndex, line: item.lineNumber };
  }

  // --- The symbols: labels and equates of the program's own modules, named with their scopes joined by dots
  // --- (`main.inner`); a cheap local (`@loop`) is local to the symbol before it (`main.@loop`)
  const syms = byId("sym");
  const scopeName = (scopeId: number): string => {
    const scope = scopes.get(scopeId);
    if (!scope || !scope.name) return "";
    const parent = scope.parent === undefined ? "" : scopeName(num(scope.parent));
    return parent ? `${parent}.${scope.name}` : scope.name;
  };
  const symbolName = (sym: DbgRecord): string => {
    if (sym.parent !== undefined) {
      const parent = syms.get(num(sym.parent));
      return parent ? `${symbolName(parent)}.${sym.name}` : sym.name;
    }
    const scope = sym.scope === undefined ? "" : scopeName(num(sym.scope));
    return scope ? `${scope}.${sym.name}` : sym.name;
  };
  const scopeIsLibrary = (sym: DbgRecord): boolean => {
    if (sym.parent !== undefined) {
      const parent = syms.get(num(sym.parent));
      return parent ? scopeIsLibrary(parent) : false;
    }
    const scope = scopes.get(num(sym.scope));
    return !!scope && libraryMods.has(num(scope.mod));
  };
  const symbols: Record<string, unknown> = {};
  for (const sym of syms.values()) {
    if (sym.type !== "lab" && sym.type !== "equ") continue;
    if (scopeIsLibrary(sym)) continue;
    const value = num(sym.val);
    if (!Number.isFinite(value)) continue;
    // --- Where it is defined; one defined on line 0 is the assembler's own (`__C64__`)
    const def = lines.get(ids(sym.def)[0]);
    if (def && !(num(def.line) > 0)) continue;
    const name = symbolName(sym);
    const definitionFileIndex = def ? fileIndexById.get(num(def.file)) : undefined;
    symbols[name.toLowerCase()] = {
      name,
      type: sym.type === "lab" ? SYMBOL_LABEL : SYMBOL_EQU,
      value: { _type: ExpressionValueType.Integer, _value: value },
      ...(sym.parent !== undefined || (sym.scope !== undefined && scopeName(num(sym.scope))) ? { isLocal: true } : {}),
      ...(definitionFileIndex !== undefined ? { definitionFileIndex, definitionLine: num(def!.line) } : {})
    };
  }
  const known = new Set(Object.values(symbols).map((s) => (s as { name: string }).name.split(".").pop()!.toLowerCase()));
  for (const label of viceLabels) {
    const key = label.name.toLowerCase();
    if (/^__.*__$/.test(label.name) || known.has(key) || symbols[key]) continue;
    symbols[key] = {
      name: label.name,
      type: SYMBOL_LABEL,
      value: { _type: ExpressionValueType.Integer, _value: label.address }
    };
  }

  return { segments, sourceFileList, sourceMap, listFileItems, symbols };
}

/** A PRG's load address: the two bytes at the start of a file that hold their own address plus two */
function isPrgLoadAddress(start: number, offset: number, bytes: Uint8Array): boolean {
  return offset === 0 && bytes.length === 2 && (bytes[0] | (bytes[1] << 8)) === ((start + 2) & 0xffff);
}
