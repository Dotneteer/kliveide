import fs from "fs";
import path from "path";
import zlib from "zlib";

import type { SourceLevelDebugInfo } from "@abstractions/CompilerInfo";
import type { SourceStopInfo } from "@abstractions/SourceDebugInfo";
import { CurrentStatementTracker, innermostUserStatement, locateActivations, SourceDebugIndex, type SourceStepKind } from "@emu/machines/SourceStepDecision";
import { adaptLz80nDebugInfo, readLz80nDebugFile, type Lz80nDebugFile } from "@main/lz80n-integration/lz80n-debug-adapter";
import { loadNexFileContents } from "@renderer/appIde/DocumentPanels/Next/nexFileLoader";
import { debugLanguageOf } from "@renderer/appIde/debugger/languages/registry";
import { buildSourceCallStack } from "@renderer/appIde/debugger/source/call-stack-model";
import { dataPagesOf, memoryView, pagedMemoryView } from "@renderer/appIde/debugger/source/value-decoder";
import { buildVariableSections, frameStatement, type VariableNode } from "@renderer/appIde/debugger/source/variables-model";
import { evaluateWatch } from "@renderer/appIde/debugger/source/watch-expression";

import { createSession } from "../harness/zxnext";
import { FIXTURES } from "./lz80ncReplay";

/** A recorded program (`fixtures/README.md`) with its debug information, as `Lz80nCompiler` reads them. */
export function loadProgram(name: string, change?: (dbg: Lz80nDebugFile) => void) {
  const nex = new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(FIXTURES, `${name}.nex.gz`))));
  const text = fs.readFileSync(path.join(FIXTURES, `${name}.dbg.json`), "utf8").replaceAll("@SRC@", FIXTURES.replaceAll("\\", "/"));
  const dbg = readLz80nDebugFile(text, nex);
  if (typeof dbg === "string") throw new Error(dbg);
  change?.(dbg);
  const file = loadNexFileContents(nex).fileInfo!;
  const adapted = adaptLz80nDebugInfo({
    dbg,
    banks: file.bankData,
    entryAddress: file.header.programCounter,
    entryBank: file.header.entryBank,
    readFile: (f) => fs.readFileSync(f, "utf8")
  });
  return { nex, text, dbg, ...adapted };
}

/** `debug.lz80n:27` or `shapes.lz80n:19` for a statement. */
export function whereIs(info: SourceLevelDebugInfo, statement: number | undefined): string {
  const s = info.statements[statement ?? -1];
  return s ? `${path.basename(info.files[s.fileIndex].filename, ".lz80n")}:${s.startLine}` : "runtime";
}

/** A recorded program on the ZX Spectrum Next, driven the way the IDE's debugger drives it. */
export async function startDebugging(name: string, temp: string) {
  const { nex, sourceLevelDebug: info, problems } = loadProgram(name);
  const file = path.join(temp, `${name}.nex`);
  fs.writeFileSync(file, nex);
  const session = await createSession();
  await session.loadProgramFile(file);
  const debug = session.attachDebugSupport();
  const index = new SourceDebugIndex(info, false);
  debug.statementTracker = new CurrentStatementTracker(index);
  const lang = debugLanguageOf(info.language);
  let returned: SourceStopInfo["returned"] = [];

  const stopInfo = (): SourceStopInfo => {
    const view = session.machineView();
    const statementIndex = index.statementAt(view.pc, index.partitionNow(view, view.pc));
    return {
      kind: statementIndex < 0 ? "other" : "statement",
      pc: view.pc,
      statementIndex,
      ...(statementIndex < 0 ? { userStatementIndex: innermostUserStatement(index, view) } : {}),
      returned
    };
  };
  const chain = () => locateActivations(index, session.machineView());
  const memory = () => {
    const pages = dataPagesOf(info.extensions!.variables);
    const base = memoryView(Uint8Array.from({ length: 0x10000 }, (_, a) => session.peek(a)));
    return pagedMemoryView(base, new Map(pages.map((p) => [p, session.machine.getMemoryPartition(p)])));
  };
  const flat = (nodes: VariableNode[] | undefined) => Object.fromEntries((nodes ?? []).map((n) => [n.name, n.value]));

  return {
    session,
    debug,
    info,
    index,
    problems,
    chain,
    /** Runs to the line's first statement (all its copies, in whatever page). */
    runTo(line: number, fileIndex = 0, maxFrames = 200) {
      const first = info.statements.filter((s) => s.fileIndex === fileIndex && s.startLine === line);
      if (!first.length) throw new Error(`no code for line ${line}`);
      const bps = first.map((s) => ({ address: s.startAddress, partition: s.partition, exec: true }));
      bps.forEach((bp) => debug.addBreakpoint(bp));
      session.continueToBreakpoint({ maxFrames });
      bps.forEach((bp) => debug.removeBreakpoint(bp));
      returned = [];
      return whereIs(info, stopInfo().statementIndex);
    },
    step(kind: SourceStepKind, options: { targetFrame?: number; targetCallable?: number; stopInInterrupts?: boolean } = {}) {
      const step = session.sourceStep(index, kind, { maxFrames: 200, ...options });
      returned = step?.returned ?? [];
      const at = whereIs(info, step?.stopStatement);
      return step?.stoppedAt === "returnPoint" ? `back in ${at}` : at;
    },
    /** `factorial 27` rows, innermost first. */
    callStack: () =>
      buildSourceCallStack(info, chain(), stopInfo(), lang).map((r) => ("runtime" in r ? "runtime" : `${r.name} ${r.line ?? "?"}`)),
    sections: (frame = 0) => buildVariableSections(info, chain(), frame, stopInfo(), memory(), lang),
    locals: (frame = 0) => flat(buildVariableSections(info, chain(), frame, stopInfo(), memory(), lang).locals),
    globals: () => flat(buildVariableSections(info, chain(), 0, stopInfo(), memory(), lang).globals),
    returned: () => flat(buildVariableSections(info, chain(), 0, stopInfo(), memory(), lang).returned),
    watch(text: string, frame = 0) {
      const c = chain();
      const r = evaluateWatch(text, { info, chain: c, frame, mem: memory(), lang, at: frameStatement(info, c, frame, stopInfo()) });
      return "error" in r ? `error: ${r.error}` : r.text;
    }
  };
}
