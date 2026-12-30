import type {
  CallableDebugInfo,
  FileLine,
  ListFileItem,
  SourceLevelDebugInfo,
  StatementDebugInfo
} from "@abstractions/CompilerInfo";
import type {
  CallableFrameInfo,
  CallSiteDebugInfo,
  ReturnRegisters,
  SourceValueType,
  StackedBankCallInfo,
  VariableDebugInfo
} from "@abstractions/SourceDebugInfo";

/*
 * `<name>.dbg.json` (LZ80N 2.2.0, `lz80nc --debug`; its format is LZ80N's `docs/debug.md`) + the `.nex` →
 * `SourceLevelDebugInfo` with `language: "lz80n"` (`dev/plans/LZ80N_INTEGRATION_PLAN.md`, stage B).
 *
 * How an LZ80N program runs, and what that means here:
 *
 * - Every variable has a fixed address and no function builds a frame: functions are `fastcall`, the program
 *   `frameless`. Around a call that may come back to it, a function saves its variables on the stack; the code
 *   behind the call that restores them says where each one is (`savedVariables`).
 * - A banked function runs at $4000 in an 8K page of its own and returns into `rt_bcall`, which keeps the
 *   caller's page on the stack (`stackedBankCall`).
 * - Parts of a large main program are moved into pages as hidden functions (`partOf` the main program).
 * - Interrupt handlers are called by the program's interrupt routine, `__isr`, whose calls the file does not list.
 * - The library modules have no source file: their code is runtime code.
 *
 * What the file does not say is read from the program's code, by the exact instructions LZ80N writes there. When
 * they are not found, that feature is left out and `problems` says so.
 */

export type Lz80nDebugFile = {
  format: string;
  version: number;
  compiler: string;
  optimized: boolean;
  nexSize: number;
  nexFnv1a: number;
  files: { path?: string; library?: string }[];
  statements: { file: number; line: number; col: number; start: number; end: number; page: number; asm: boolean }[];
  functions: {
    name: string;
    file: number;
    line: number;
    endLine: number;
    address: number;
    page: number;
    banked: boolean;
    mainPart: boolean;
    interrupt: boolean;
    returns: string | null;
  }[];
  variables: {
    name: string;
    kind: "global" | "local" | "parameter" | "far";
    function: string | null;
    type: string;
    dims: number[];
    byRef: boolean;
    file: number;
    line: number;
    address?: number;
    page?: number;
  }[];
  constants: { name: string; function: string | null; value: number | string | boolean; file: number; line: number }[];
  structs: { name: string; size: number; fields: { name: string; type: string; dims: number[]; offset: number }[] }[];
  calls: { return: number; page: number; to: string }[];
};

export type Lz80nDebugAdapterInput = {
  dbg: Lz80nDebugFile;
  /** The program's 16K banks, as the .nex holds them. */
  banks: [number, Uint8Array][];
  /** The .nex header's start address. */
  entryAddress: number;
  /** The 16K bank the .nex maps to $C000. */
  entryBank: number;
  /** A source file's path as Klive knows it: lz80nc resolves symbolic links. */
  sourcePath?: (path: string) => string;
  readFile?: (file: string) => string | undefined;
};

export type Lz80nDebugAdapterOutput = {
  sourceLevelDebug: SourceLevelDebugInfo;
  sourceFileList: { filename: string; includes: [] }[];
  listFileItems: ListFileItem[];
  sourceMap: Record<number, FileLine>;
  /** What the debugger cannot do for this program, for the build output. */
  problems: string[];
};

const FORMAT = "lz80n-debug";
const VERSION = 1;
/** Banked functions run below this address; from here up the pages are fixed. */
const RESIDENT = 0x8000;

/** The debug file's content, or why it cannot be used. `nex` is the program it must belong to. */
export function readLz80nDebugFile(text: string, nex: Uint8Array): Lz80nDebugFile | string {
  let dbg: Lz80nDebugFile;
  try {
    dbg = JSON.parse(text);
  } catch {
    return "it is not valid JSON";
  }
  if (dbg?.format !== FORMAT) return "it is not an LZ80N debug file";
  if (dbg.version !== VERSION) return `its format version is ${dbg.version}, and this Klive reads version ${VERSION}`;
  const lists = ["files", "statements", "functions", "variables", "constants", "structs", "calls"] as const;
  const missing = lists.find((key) => !Array.isArray(dbg[key]));
  if (missing) return `it has no "${missing}" list`;
  if (dbg.nexSize !== nex.length || dbg.nexFnv1a !== fnv1a(nex)) return "it belongs to another build of the program";
  return dbg;
}

function fnv1a(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const b of bytes) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
  return hash;
}

const SCALARS: Record<string, SourceValueType> = {
  byte: "u8",
  sbyte: "i8",
  bool: "bool",
  word: "u16",
  sword: "i16",
  long: "i32",
  fixed: "fix8.8",
  fixed16: "fix16.16",
  string: "str.short:64"
};
const RETURNED_IN: Record<string, ReturnRegisters> = {
  byte: "a",
  sbyte: "a",
  bool: "a",
  word: "hl",
  sword: "hl",
  fixed: "hl",
  long: "dehl",
  fixed16: "dehl"
};

/** A piece of code: resident, or in the 8K page `partition`. */
type Place = { address: number; partition?: number };
type Routine = Place & { name: string; end: number; source?: Lz80nDebugFile["functions"][number]; callable?: number };

export function adaptLz80nDebugInfo(input: Lz80nDebugAdapterInput): Lz80nDebugAdapterOutput {
  const { dbg } = input;
  const problems: string[] = [];
  const code = codeReader(input.banks, input.entryBank);
  const isUser = (file: number) => dbg.files[file]?.path !== undefined;
  const place = (address: number, page: number): Place => (address < RESIDENT ? { address, partition: page } : { address });

  // --- The user's files come first in the list, so an index means the same file here and there
  const files = dbg.files
    .filter((f) => f.path !== undefined)
    .map((f, index) => ({ index, filename: (input.sourcePath?.(f.path!) ?? f.path!).replaceAll("\\", "/") }));

  // ─── Functions: a function's code ends where its last statement does ─────────────────────────
  const routines: Routine[] = dbg.functions
    .map((f) => ({ ...place(f.address, f.page), name: f.name, end: f.address, source: f }))
    .sort((a, b) => (a.partition ?? -1) - (b.partition ?? -1) || a.address - b.address);
  const main: Routine = { name: "main program", address: input.entryAddress, end: input.entryAddress, callable: 0 };
  const routineAt = (at: Place): Routine | undefined =>
    routines.filter((r) => r.partition === at.partition && r.address <= at.address).at(-1) ?? (at.partition === undefined ? main : undefined);
  for (const s of dbg.statements) {
    const r = routineAt(place(s.start, s.page));
    if (r && s.end > r.end) r.end = s.end;
  }

  const callables: CallableDebugInfo[] = [];
  const frames: CallableFrameInfo[] = [];
  const addCallable = (r: Routine, kind: CallableDebugInfo["kind"], extra: Partial<CallableFrameInfo>) => {
    const index = callables.length;
    r.callable = index;
    const f = r.source;
    callables.push({
      index,
      name: f?.mainPart ? main.name : r.name,
      kind,
      fileIndex: f?.file ?? 0,
      startLine: f?.line ?? 1,
      endLine: f?.endLine ?? 1,
      entryAddress: r.address,
      exitAddresses: [],
      ...(r.partition !== undefined ? { partition: r.partition } : {}),
      firstStatementIndex: 0,
      lastStatementIndex: -1
    });
    frames.push({
      callableIndex: index,
      convention: "fastcall",
      startAddress: r.address,
      bodyStart: r.address,
      epilogueStart: r.end,
      endAddress: r.end,
      ...(r.partition !== undefined ? { partition: r.partition } : {}),
      ...extra
    });
  };
  addCallable(main, "entrypoint", { convention: "entrypoint" });
  for (const r of routines) {
    const f = r.source!;
    if (!isUser(f.file)) continue;
    const returnedIn = f.returns ? RETURNED_IN[f.returns] : undefined;
    addCallable(r, f.name.includes(".") ? "method" : f.returns ? "function" : "subroutine", {
      // --- A banked function's own return address is `rt_bcall`'s; the caller's is above it and the saved page
      ...(f.banked ? { returnSlotOffset: 4 } : {}),
      ...(f.mainPart ? { partOf: 0 } : {}),
      ...(returnedIn ? { returns: { type: SCALARS[f.returns!], typeLabel: f.returns!, in: returnedIn } } : {})
    });
  }

  // ─── Statements, in address order ────────────────────────────────────────────────────────────
  const readFile = input.readFile ?? (() => undefined);
  const lineTexts = files.map((f) => (readFile(f.filename) ?? "").split(/\r?\n/));
  const columnsOnLine = new Map<string, number[]>();
  const lineKey = (file: number, line: number) => `${file}:${line}`;
  // --- Where a part of the main program was moved out, only its call is left, with the position of the part's
  // --- first statement: they are one statement, or a breakpoint and a step would stop at it twice
  type RawStatement = Lz80nDebugFile["statements"][number];
  const movedOut = new Map<RawStatement, RawStatement>();
  const partOf = new Map(dbg.functions.filter((f) => f.mainPart).map((f) => [f.name, f]));
  for (const call of dbg.calls) {
    const part = partOf.get(call.to);
    const stub = part && dbg.statements.find((s) => s.start === call.return - 3 && s.end === call.return && s.page === call.page);
    const first = stub && dbg.statements.find((s) => s.start === part.address && s.page === part.page);
    if (first && first.file === stub.file && first.line === stub.line && first.col === stub.col) movedOut.set(stub, first);
  }
  const userStatements = dbg.statements.filter(
    (s) => isUser(s.file) && s.end > s.start && !movedOut.has(s) && routineAt(place(s.start, s.page))?.callable !== undefined
  );
  for (const s of userStatements) {
    const key = lineKey(s.file, s.line);
    columnsOnLine.set(key, [...(columnsOnLine.get(key) ?? []), s.col - 1]);
  }
  const statements: StatementDebugInfo[] = userStatements
    .map((s) => ({ s, at: place(s.start, s.page) }))
    .sort((a, b) => a.s.start - b.s.start || (a.at.partition ?? -1) - (b.at.partition ?? -1))
    .map(({ s, at }, index) => {
      const startColumn = s.col - 1;
      const text = lineTexts[s.file][s.line - 1] ?? "";
      const next = Math.min(...columnsOnLine.get(lineKey(s.file, s.line))!.filter((c) => c > startColumn), text.length);
      return {
        index,
        fileIndex: s.file,
        startLine: s.line,
        startColumn,
        endLine: s.line,
        endColumn: Math.max(startColumn + 1, startColumn + text.slice(startColumn, next).trimEnd().length),
        startAddress: s.start,
        endAddress: s.end,
        ...(at.partition !== undefined ? { partition: at.partition } : {}),
        kind: s.asm ? "asm" : "other",
        callableIndex: routineAt(at)!.callable!
      };
    });
  callables.forEach((c, i) => {
    const own = statements.filter((s) => s.callableIndex === i);
    if (own.length) callables[i] = { ...c, firstStatementIndex: own[0].index, lastStatementIndex: own.at(-1)!.index };
  });
  const statementAt = (at: Place) => statements.findIndex((s) => s.partition === at.partition && s.startAddress <= at.address && at.address < s.endAddress);

  // ─── Calls ───────────────────────────────────────────────────────────────────────────────────
  const calleeOf = new Map(routines.filter((r) => r.callable !== undefined && !r.source!.mainPart).map((r) => [r.name, r]));
  const callSites: CallSiteDebugInfo[] = [];
  const orderIn = new Map<number, number>();
  for (const call of [...dbg.calls].sort((a, b) => a.return - b.return)) {
    const callee = calleeOf.get(call.to);
    // --- The return address may already be the next statement's: the `call` before it is this one's
    const at = place(call.return - 1, call.page);
    const statementIndex = statementAt(at);
    if (!callee || statementIndex < 0) continue;
    const order = orderIn.get(statementIndex) ?? 0;
    orderIn.set(statementIndex, order + 1);
    const savedVariables = savedAround(code, call.return, call.page);
    // --- A call within a page goes straight to the function, without `rt_bcall`
    const direct = callee.partition !== undefined && code.word(call.return - 2, call.page) === callee.address;
    callSites.push({
      returnAddress: call.return,
      ...(at.partition !== undefined ? { partition: at.partition } : {}),
      statementIndex,
      callerIndex: statements[statementIndex].callableIndex,
      kind: "routine",
      ...(callee.source!.returns ? { returnsValue: true as const } : {}),
      calleeIndex: callee.callable!,
      moreCallsFollow: false,
      order,
      ...(savedVariables ? { savedVariables } : {}),
      ...(direct ? { returnSlotOffset: 0 } : {})
    });
  }
  for (const site of callSites) site.moreCallsFollow = site.order < orderIn.get(site.statementIndex)! - 1;

  const handlers = routines.filter((r) => r.source!.interrupt && r.callable !== undefined);
  if (handlers.length) {
    const found = interruptCalls(code, input.entryAddress, handlers);
    callSites.push(...found);
    if (found.length < handlers.length) problems.push("the interrupt routine was not recognized: the call stack ends at the interrupt handler");
  }
  callSites.sort((a, b) => a.returnAddress - b.returnAddress || (a.partition ?? -1) - (b.partition ?? -1));

  let stackedBankCall: StackedBankCallInfo | undefined;
  if (dbg.functions.some((f) => f.banked)) {
    stackedBankCall = findBankedCall(code);
    if (!stackedBankCall) problems.push("the code for banked calls was not recognized: the call stack may be incomplete");
  }

  // ─── Variables ───────────────────────────────────────────────────────────────────────────────
  const sizes = new Map(dbg.structs.map((s) => [s.name, s.size]));
  const typeOf = (name: string): SourceValueType => SCALARS[name] ?? (sizes.has(name) ? `struct.${sizes.get(name)}:${name}` : name);
  const scopeOf = (name: string | null): VariableDebugInfo["scope"] | undefined => {
    if (name === null) return { callableIndex: 0 };
    const callable = calleeOf.get(name)?.callable;
    return callable === undefined ? undefined : { callableIndex: callable };
  };
  const variables: VariableDebugInfo[] = [];
  for (const v of dbg.variables) {
    const isGlobal = v.kind === "global" || v.kind === "far";
    const scope = isGlobal ? "global" : scopeOf(v.function);
    if (!isUser(v.file) || !scope) continue;
    const type = typeOf(v.type);
    variables.push({
      name: v.name,
      displayName: v.name,
      type,
      typeLabel: v.type,
      kind: v.kind === "far" ? "global" : v.kind,
      ...(v.byRef ? { byRef: true } : {}),
      location: v.address !== undefined ? { at: "absolute", address: v.address } : { at: "pages", page: v.page! },
      ...(v.dims.length
        ? { array: { elementType: type, elementLabel: v.type, layout: "inline" as const, dimensions: v.dims.map((d) => ({ lower: 0, upper: d - 1 })) } }
        : {}),
      scope,
      declaredAt: { fileIndex: v.file, line: v.line, column: 0 }
    });
  }
  for (const c of dbg.constants) {
    const scope = c.function === null ? "global" : scopeOf(c.function);
    if (!isUser(c.file) || !scope) continue;
    const isBool = typeof c.value === "boolean";
    variables.push({
      name: c.name,
      displayName: c.name,
      type: isBool ? "bool" : typeof c.value === "string" ? "str.short:255" : Number.isInteger(c.value) ? "i32" : "fix16.16",
      typeLabel: isBool ? "bool" : typeof c.value === "string" ? "string" : "",
      kind: "constant",
      location: { at: "constant", value: typeof c.value === "boolean" ? Number(c.value) : c.value },
      scope,
      declaredAt: { fileIndex: c.file, line: c.line, column: 0 }
    });
  }

  // --- `__start` is `di : ld sp,nn`: the operand is the main program's SP, as a word in memory
  const setsStack = code.byte(input.entryAddress) === 0xf3 && code.byte(input.entryAddress + 1) === 0x31;
  if (!setsStack) problems.push("the program's start was not recognized: there is no call stack, and stepping over calls does not work");

  // ─── The address maps: a statement's code, and -1 for everything between ─────────────────────
  const partitions = [...new Set(statements.flatMap((s) => (s.partition === undefined ? [] : [s.partition])))].sort((a, b) => a - b);
  const mapOf = (partition: number | undefined): [number, number][] => {
    const map: [number, number][] = [[0, -1]];
    const calls = [...movedOut].map(([s, first]) => {
      const at = place(s.start, s.page);
      return { partition: at.partition, startAddress: s.start, endAddress: s.end, index: statementAt(place(first.start, first.page)) };
    });
    const ranges = [...statements, ...calls].filter((x) => x.partition === partition).sort((a, b) => a.startAddress - b.startAddress);
    for (const s of ranges) {
      if (map.at(-1)![0] === s.startAddress) map.pop();
      map.push([s.startAddress, s.index], [s.endAddress, -1]);
    }
    return map;
  };

  const sourceLevelDebug: SourceLevelDebugInfo = {
    language: "lz80n",
    files,
    statements,
    callables,
    addressToStatement: mapOf(undefined),
    ...(partitions.length
      ? { usesBanking: true, partitionedAddressMap: partitions.map((partition) => ({ partition, addressToStatement: mapOf(partition) })) }
      : {}),
    extensions: {
      variables,
      callSites,
      frames,
      mainBaselineSymbol: setsStack ? input.entryAddress + 2 : 0,
      frameless: true,
      ...(stackedBankCall ? { stackedBankCall } : {}),
      structs: dbg.structs.map((s) => ({
        name: s.name,
        fields: s.fields.map((f) => ({
          name: f.name,
          type: typeOf(f.type),
          typeLabel: f.type,
          ...(f.dims.length ? { dimensions: f.dims } : {}),
          offset: f.offset
        }))
      })),
      runtimeSymbols: [],
      optimizationLevel: dbg.optimized ? 1 : 0
    }
  };
  return {
    sourceLevelDebug,
    ...classicTables(files, statements),
    problems: [...problems, ...validateLz80nSourceLevel(sourceLevelDebug)]
  };
}

/** The tables source breakpoints and the execution point use. */
function classicTables(files: { filename: string }[], statements: StatementDebugInfo[]) {
  const sourceMap: Record<number, FileLine> = {};
  const listFileItems: ListFileItem[] = statements.map((s) => {
    sourceMap[s.startAddress] ??= { fileIndex: s.fileIndex, line: s.startLine, startColumn: s.startColumn, endColumn: s.endColumn };
    return {
      fileIndex: s.fileIndex,
      address: s.startAddress,
      lineNumber: s.startLine,
      codeLength: s.endAddress - s.startAddress,
      ...(s.partition !== undefined ? { partition: s.partition } : {})
    };
  });
  return { sourceFileList: files.map((f) => ({ filename: f.filename, includes: [] as [] })), listFileItems, sourceMap };
}

/** The structural checks the debugger relies on; a problem means that a step may stop in the wrong place. */
export function validateLz80nSourceLevel(sld: SourceLevelDebugInfo): string[] {
  const problems: string[] = [];
  const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;
  const ends = new Map<number, number>();
  for (const s of sld.statements) {
    const partition = s.partition ?? -1;
    if (s.startAddress < (ends.get(partition) ?? 0)) problems.push(`two statements overlap at ${hex(s.startAddress)}`);
    ends.set(partition, s.endAddress);
    const f = sld.extensions!.frames[s.callableIndex];
    if (s.startAddress < f.startAddress || s.endAddress > f.endAddress) problems.push(`the statement at ${hex(s.startAddress)} is outside its function`);
    if (!sld.files[s.fileIndex]) problems.push(`the statement at ${hex(s.startAddress)} has no source file`);
  }
  return problems;
}

// ─── Reading the program's code ──────────────────────────────────────────────────────────────

type Code = {
  /** A byte at a CPU address; `page` is needed below $8000. */
  byte(address: number, page?: number): number;
  word(address: number, page?: number): number;
};

function codeReader(banks: [number, Uint8Array][], entryBank: number): Code {
  const byBank = new Map(banks);
  const byte = (address: number, page?: number) => {
    const at = address < RESIDENT ? page : address < 0xc000 ? 4 + ((address >> 13) & 1) : 2 * entryBank + ((address >> 13) & 1);
    return at === undefined ? 0 : (byBank.get(at >> 1)?.[(at & 1) * 0x2000 + (address & 0x1fff)] ?? 0);
  };
  return { byte, word: (address, page) => byte(address, page) | (byte(address + 1, page) << 8) };
}

/**
 * The variables the caller restores behind a call, in the order they come off the stack. LZ80N writes
 * `ex af,af' : exx`, then per variable `pop af : ld (nn),a`, `pop hl : ld (nn),hl`, or
 * `ld hl,0 : add hl,sp : ld de,nn : ld bc,size : ldir : ld sp,hl`, then `exx : ex af,af'`.
 */
function savedAround(code: Code, address: number, page: number): CallSiteDebugInfo["savedVariables"] {
  const byte = (offset: number) => code.byte(at + offset, page);
  const word = (offset: number) => code.word(at + offset, page);
  let at = address;
  if (byte(0) !== 0x08 || byte(1) !== 0xd9) return undefined;
  at += 2;
  const saved: NonNullable<CallSiteDebugInfo["savedVariables"]> = [];
  for (let offset = 0; ; ) {
    if (byte(0) === 0xf1 && byte(1) === 0x32) {
      // --- A byte was pushed as AF: it is the high byte
      saved.push({ address: word(2), size: 1, offset: offset + 1 });
      offset += 2;
      at += 4;
    } else if (byte(0) === 0xe1 && byte(1) === 0x22) {
      saved.push({ address: word(2), size: 2, offset });
      offset += 2;
      at += 4;
    } else if (byte(0) === 0x21 && word(1) === 0 && byte(3) === 0x39 && byte(4) === 0x11 && byte(7) === 0x01 && word(10) === 0xb0ed && byte(12) === 0xf9) {
      saved.push({ address: word(5), size: word(8), offset });
      offset += word(8);
      at += 13;
    } else break;
  }
  return byte(0) === 0xd9 && byte(1) === 0x08 && saved.length ? saved : undefined;
}

/**
 * `rt_bcall`'s return address. Its code: `ld c,a : ld a,(rt_codepage) : push af : ld a,c : ld (rt_codepage),a :
 * nextreg $52,a : ld de,.back : push de : jp (hl)`, with `.back` right behind it. The page pushed with AF is the
 * high byte of the word above the return address.
 */
function findBankedCall(code: Code): StackedBankCallInfo | undefined {
  for (let a = RESIDENT; a < 0xffe0; a++) {
    if (code.byte(a) !== 0x4f || code.byte(a + 1) !== 0x3a || code.byte(a + 4) !== 0xf5 || code.byte(a + 5) !== 0x79) continue;
    if (code.byte(a + 6) !== 0x32 || code.word(a + 7) !== code.word(a + 2) || code.word(a + 9) !== 0x92ed || code.byte(a + 11) !== 0x52) continue;
    const back = a + 17;
    if (code.byte(a + 12) === 0x11 && code.word(a + 13) === back && code.byte(a + 15) === 0xd5 && code.byte(a + 16) === 0xe9) {
      return { returnAddress: back, partitionOffset: 3 };
    }
  }
  return undefined;
}

/** The interrupt routine is at most this long: it calls the handlers one after the other. */
const MAX_ISR = 0x400;

/**
 * The calls of the interrupt handlers in `__isr`. The program's start stores the routine's address with
 * `ld hl,__isr : ld ($FDFE),hl`; the routine first pushes the registers and the pages it changes, so the
 * interrupted PC is above those.
 */
function interruptCalls(code: Code, entryAddress: number, handlers: Routine[]): CallSiteDebugInfo[] {
  let isr: number | undefined;
  for (let a = entryAddress; a < entryAddress + 0x100; a++) {
    if (code.byte(a) === 0x21 && code.byte(a + 3) === 0x22 && code.word(a + 4) === 0xfdfe) isr = code.word(a + 1);
  }
  if (isr === undefined) return [];
  let pushed = 0;
  for (let a = isr; ; ) {
    const op = code.byte(a);
    if (op === 0xf5 || op === 0xc5 || op === 0xd5 || op === 0xe5) pushed += 2;
    if (op === 0xf5 || op === 0xc5 || op === 0xd5 || op === 0xe5 || op === 0xd9 || op === 0x08) a++;
    else if (op === 0x3a) a += 3;
    else if (op === 0xfd && code.byte(a + 1) === 0xe5) {
      pushed += 2;
      a += 2;
    } else break;
  }
  const sites: CallSiteDebugInfo[] = [];
  for (const handler of handlers) {
    for (let a = isr; a < isr + MAX_ISR; a++) {
      if (code.byte(a) !== 0xcd || code.word(a + 1) !== handler.address) continue;
      sites.push({
        returnAddress: a + 3,
        statementIndex: -1,
        callerIndex: 0,
        kind: "routine",
        calleeIndex: handler.callable!,
        moreCallsFollow: false,
        order: 0,
        interruptedPcOffset: pushed
      });
      break;
    }
  }
  return sites;
}
