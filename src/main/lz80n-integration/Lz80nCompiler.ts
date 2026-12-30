import fs from "fs";
import path from "path";
import { execa } from "execa";

import type {
  AssemblerErrorInfo,
  BinarySegment,
  CompileProfile,
  IKliveCompiler,
  KliveCompilerOutput
} from "@abstractions/CompilerInfo";
import { t } from "@common/i18n/i18n";
import { MI_ZXNEXT } from "@common/machines/constants";
import type { AppState } from "@common/state/AppState";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { loadNexFileContents, type NexFileContents } from "@renderer/appIde/DocumentPanels/Next/nexFileLoader";

import { isOlderVersion, LZ80N_DEBUG_VERSION, LZ80N_OPTIMIZE, LZ80N_SETUP_ERROR_CODE } from "./lz80n-config";
import { adaptLz80nDebugInfo, readLz80nDebugFile, type Lz80nDebugAdapterOutput } from "./lz80n-debug-adapter";
import { lz80nError, parseLz80nDiagnostics } from "./lz80n-diagnostics";
import { resolveLz80nExecutable } from "./lz80n-resolver";

/*
 * LZ80N, the Lua-like language for the ZX Spectrum Next, through its own compiler
 * (`dev/plans/LZ80N_INTEGRATION_PLAN.md`). `lz80nc` writes the finished `.nex`, which Run and Export use as it is.
 * From 2.2.0 it also writes debug information (`--debug`, `lz80n-debug-adapter.ts`), without changing the program;
 * a build for debugging is not optimized (`-O0`), so that every statement has code to stop at.
 * Every problem is a returned error: a throw in the background worker would read as success.
 */

export type Lz80nRun = { exitCode?: number; stdout: string; stderr: string; timedOut: boolean; error?: string };
export type Lz80nRunner = (
  executable: string,
  args: string[],
  options: { cwd: string; timeoutMs: number }
) => Promise<Lz80nRun>;

export const runLz80nc: Lz80nRunner = async (executable, args, { cwd, timeoutMs }) => {
  const result = await execa(executable, args, {
    cwd,
    reject: false,
    stdin: "ignore",
    timeout: timeoutMs,
    killSignal: "SIGKILL"
  });
  return {
    exitCode: result.exitCode,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
    timedOut: !!result.timedOut,
    error: result.failed && !result.timedOut && result.exitCode === undefined ? result.message : undefined
  };
};

export const BUILD_TIMEOUT_MS = 60_000;
const VERSION_TIMEOUT_MS = 15_000;

/** What an LZ80N build adds to Klive's output. */
export type Lz80nBuildOutput = KliveCompilerOutput & { prebuiltNex?: number[] };

export class Lz80nCompiler implements IKliveCompiler {
  private state: AppState | undefined;
  /** The versions asked so far, by executable and its modification time. */
  private readonly versions = new Map<string, string>();

  readonly id = "Lz80nCompiler";
  readonly language = "lz80n";
  readonly providesKliveOutput = true;

  constructor(private readonly runner: Lz80nRunner = runLz80nc) {}

  setAppState(state: AppState): void {
    this.state = state;
  }

  async lineCanHaveBreakpoint(line: string): Promise<boolean> {
    return lineCanHaveBreakpoint(line);
  }

  /**
   * The editor's background check: `--check`, or, before 2.2.0, a whole build in a folder of its own, since `-S`
   * stops before the assembler and would miss its errors. A missing setup or another machine is the build's to report, not the editor's.
   */
  async checkFile(filename: string): Promise<KliveCompilerOutput> {
    const result = await this.compile(filename, "check");
    return { errors: result.errors.filter((e) => e.line > 0) };
  }

  async compileFile(filename: string, _options?: Record<string, unknown>, profile?: CompileProfile): Promise<KliveCompilerOutput> {
    return await this.compile(filename, profile ?? "build");
  }

  private async compile(filename: string, folder: string): Promise<Lz80nBuildOutput> {
    try {
      return await this.build(filename, folder);
    } catch (error) {
      return { errors: [lz80nError(filename, t("compiler.lz80n.buildFailed", { error: (error as Error).message }))] };
    }
  }

  private async build(filename: string, folder: string): Promise<Lz80nBuildOutput> {
    const settings = this.state ? createSettingsReader(this.state) : undefined;
    const executable = settings ? resolveLz80nExecutable(settings) : "";
    if (!executable) return { errors: [lz80nError(filename, t("compiler.lz80n.notSetUp"), LZ80N_SETUP_ERROR_CODE)] };
    if (!fs.existsSync(executable)) {
      return { errors: [lz80nError(filename, t("compiler.lz80n.notWorking", { path: executable }), LZ80N_SETUP_ERROR_CODE)] };
    }
    const machineId = this.state?.emulatorState?.machineId;
    if (machineId && machineId !== MI_ZXNEXT) {
      return { errors: [lz80nError(filename, t("compiler.lz80n.nextOnly"))] };
    }
    if (!fs.existsSync(filename)) {
      return { errors: [lz80nError(filename, t("compiler.lz80n.cannotRead", { file: filename }))] };
    }

    // --- The outputs go under the project's `_klive`: lz80nc writes the assembly next to the .nex
    const cwd = path.dirname(filename);
    const buildFolder = path.join(this.state?.project?.folderPath || cwd, "_klive", "lz80n", folder);
    fs.mkdirSync(buildFolder, { recursive: true });
    const name = programName(filename);
    const nexFile = path.join(buildFolder, `${name}.nex`);
    fs.rmSync(nexFile, { force: true });
    fs.rmSync(path.join(buildFolder, `${name}.asm`), { force: true });

    const version = await this.versionOf(executable, cwd);
    const canDebug = version !== undefined && !isOlderVersion(version, LZ80N_DEBUG_VERSION);
    const forDebugging = folder === "debug" && canDebug;
    const debugFile = path.join(buildFolder, `${name}.dbg.json`);
    fs.rmSync(debugFile, { force: true });

    const setting = settings!.readSetting(LZ80N_OPTIMIZE);
    const optimize = setting !== false && setting !== "false" && !forDebugging;
    const checkOnly = folder === "check" && canDebug;
    const args = checkOnly
      ? [filename, "--check"]
      : [filename, "-o", nexFile, ...(optimize ? [] : ["-O0"]), ...(canDebug ? ["--debug"] : [])];
    const trace = [`LZ80N: lz80nc ${args.join(" ")}`];
    const run = await this.runner(executable, args, { cwd, timeoutMs: BUILD_TIMEOUT_MS });
    if (run.timedOut) {
      return fail(filename, t("compiler.lz80n.timedOut", { seconds: BUILD_TIMEOUT_MS / 1000 }), trace);
    }
    if (run.error) return fail(filename, t("compiler.lz80n.cannotStart", { error: run.error }), trace);

    const errors = parseLz80nDiagnostics(run.stderr, cwd);
    for (const line of run.stdout.split(/\r?\n/)) {
      if (/^note: /.test(line)) trace.push(`LZ80N: ${line.slice("note: ".length)}`);
    }
    if (run.exitCode !== 0 || errors.some((e) => !e.isWarning)) {
      if (!errors.some((e) => !e.isWarning)) {
        const reason = firstLine(run.stderr) || firstLine(run.stdout) || t("compiler.lz80n.exitCode", { code: run.exitCode ?? -1 });
        errors.push(lz80nError(filename, t("compiler.lz80n.buildFailed", { error: reason })));
      }
      return { errors, traceOutput: trace };
    }
    if (checkOnly) return { errors, traceOutput: trace };

    const nex = fs.existsSync(nexFile) ? fs.readFileSync(nexFile) : undefined;
    const loaded = nex ? loadNexFileContents(new Uint8Array(nex)) : undefined;
    if (!nex || !loaded?.fileInfo) {
      return { errors: [...errors, lz80nError(filename, t("compiler.lz80n.noNex"))], traceOutput: trace };
    }
    const segments = nexSegments(loaded.fileInfo.bankData);
    trace.push(t("compiler.lz80n.built", { bytes: nex.length, banks: segments.length }));
    let debug: Lz80nDebugAdapterOutput | undefined;
    if (canDebug) {
      const read = readDebugInfo(filename, debugFile, new Uint8Array(nex), loaded.fileInfo);
      if (typeof read === "string") errors.push(warning(filename, t("compiler.lz80n.noDebugFile", { reason: read })));
      else {
        debug = read;
        const { statements, callables } = debug.sourceLevelDebug;
        trace.push(t("compiler.lz80n.debugInfo", { statements: statements.length, functions: callables.length }));
        for (const problem of debug.problems) trace.push(`LZ80N: ${problem}`);
      }
    } else if (folder === "debug") {
      errors.push(warning(filename, t("compiler.lz80n.oldForDebugging", { version: version ?? "?", needed: LZ80N_DEBUG_VERSION })));
    }
    return {
      errors,
      traceOutput: trace,
      sourceType: "lz80n",
      modelType: SpectrumModelType.Next,
      segments,
      entryAddress: loaded.fileInfo.header.programCounter,
      injectOptions: {},
      sourceFileList: debug?.sourceFileList ?? [],
      sourceMap: debug?.sourceMap ?? {},
      listFileItems: debug?.listFileItems ?? [],
      ...(debug ? { sourceLevelDebug: debug.sourceLevelDebug, compilerName: "LZ80N" } : {}),
      nexConfig: { filename: `${name}.nex` },
      prebuiltNex: Array.from(nex)
    } as unknown as Lz80nBuildOutput;
  }

  /** The compiler's version (`2.2.0`); undefined when it does not say. */
  private async versionOf(executable: string, cwd: string): Promise<string | undefined> {
    const key = `${executable}|${fs.statSync(executable).mtimeMs}`;
    if (!this.versions.has(key)) {
      const { stdout } = await this.runner(executable, ["--version"], { cwd, timeoutMs: VERSION_TIMEOUT_MS });
      const version = /\b(\d+\.\d+\.\d+)/.exec(stdout)?.[1];
      if (!version) return undefined;
      this.versions.set(key, version);
    }
    return this.versions.get(key);
  }
}

/** The debug information of a build, or why there is none. */
function readDebugInfo(filename: string, debugFile: string, nex: Uint8Array, info: NexFileContents): Lz80nDebugAdapterOutput | string {
  if (!fs.existsSync(debugFile)) return "it was not written";
  const dbg = readLz80nDebugFile(fs.readFileSync(debugFile, "utf8"), nex);
  if (typeof dbg === "string") return dbg;
  // --- lz80nc writes real paths: a project opened through a symbolic link keeps its own names
  const folder = path.dirname(filename);
  const realFolder = fs.realpathSync(folder);
  return adaptLz80nDebugInfo({
    dbg,
    banks: info.bankData,
    entryAddress: info.header.programCounter,
    entryBank: info.header.entryBank,
    sourcePath: (file) => (realFolder === folder || path.relative(realFolder, file).startsWith("..") ? file : path.join(folder, path.relative(realFolder, file))),
    readFile: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined)
  });
}

/**
 * Whether a line may hold a breakpoint, from its text alone: not a blank line or a comment, nor a line that only
 * declares or opens something. The build decides which of the others have code.
 */
export function lineCanHaveBreakpoint(line: string): boolean {
  const text = line.trim();
  if (!text || text.startsWith("--") || text.startsWith(";")) return false;
  return !/^(function|interrupt|struct|class|include|asset|const|far|else|asm|do)\b/.test(text);
}

const warning = (filename: string, message: string): AssemblerErrorInfo => ({ ...lz80nError(filename, message, "LZ80N-W"), isWarning: true });

/** The .nex file's 16K banks as segments at the addresses NextZXOS maps them; trailing zeros are left out. */
function nexSegments(banks: [number, Uint8Array][]): BinarySegment[] {
  return banks.map(([bank, data]) => {
    let length = data.length;
    while (length > 0 && data[length - 1] === 0) length--;
    return {
      bank,
      bankOffset: 0,
      startAddress: bank === 5 ? 0x4000 : bank === 2 ? 0x8000 : 0xc000,
      emittedCode: Array.from(data.subarray(0, length))
    };
  });
}

function fail(filename: string, message: string, traceOutput: string[]): { errors: AssemblerErrorInfo[]; traceOutput: string[] } {
  return { errors: [lz80nError(filename, message)], traceOutput };
}

const firstLine = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";

/** The build root's name, usable as a file name on the SD card. */
function programName(file: string): string {
  return path.basename(file).replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_-]/g, "_") || "program";
}
