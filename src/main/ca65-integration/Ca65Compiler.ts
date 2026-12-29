import fs from "fs";
import os from "os";
import path from "path";
import { execa } from "execa";

import type { AssemblerErrorInfo, DebuggableOutput, IKliveCompiler, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import type { AppState } from "@common/state/AppState";
import { readViceLabels } from "@common/commodore/viceLabels";
import { t } from "@common/i18n/i18n";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { M6502_ALIASES, M6502_MNEMONICS, M6502_UNDOCUMENTED_MNEMONICS } from "@main/m6502-compiler/m6502-opcodes";
import { stripAnsi } from "@main/cli-integration/ansi";
import { cc65BuildOutput } from "./cc65-debug-info";
import { parseCc65Messages } from "./cc65-messages";
import { CA65_BIN_FOLDER, CA65_LANGUAGE, CA65_LINKER_CONFIG } from "./ca65-config";
import { ca65TargetOf, type Ca65Target } from "./ca65-target";
import { cc65ToolName, resolveCc65Folder } from "./cc65-resolver";

/*
 * The ca65/ld65 integration (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18): a user-installed cc65 builds
 * a C64 or VIC-20 project's `.s` build root. ca65 assembles it for the machine's target (`-t c64`, `-t vic20`; `ca65-target.ts`),
 * debug info on, and ld65 links it with the target's configuration (a PRG where BASIC starts) or the one the project names, writing the
 * `--dbgfile` debug information and the `-Ln` VICE labels. cl65 would do both in one run but leaves its object file
 * beside the source, so the two run apart and everything they write goes to a temporary folder, removed after the
 * build. The output is a build for the machine like the Klive 6502 assembler's: Run, Debug and the exports place it alike.
 */

const NO_COLOUR_ENV = { NO_COLOR: "1", FORCE_COLOR: "0" } as const;

/** The 6502 mnemonics a line can start with, for the editor's breakpoint gutter */
const MNEMONICS = new Set(
  [...M6502_MNEMONICS, ...M6502_UNDOCUMENTED_MNEMONICS, ...Object.keys(M6502_ALIASES)].map((m) => m.toLowerCase())
);

export class Ca65Compiler implements IKliveCompiler {
  private _state: AppState;

  readonly id = "Ca65Compiler";
  readonly language = CA65_LANGUAGE;
  readonly providesKliveOutput = true;

  setAppState(state: AppState): void {
    this._state = state;
  }

  async compileFile(filename: string): Promise<KliveCompilerOutput> {
    const settings = createSettingsReader(this._state);
    const configured = settings.readSetting(CA65_BIN_FOLDER);
    const folder = resolveCc65Folder(typeof configured === "string" ? configured : undefined);
    if (typeof folder !== "string") throw new Error(t("compiler.ca65.folderMissing", { folder: folder.missing }));
    if (!folder) throw new Error(t("compiler.ca65.notFound"));

    const linkerSetting = settings.readSetting(CA65_LINKER_CONFIG);
    const projectFolder = this._state?.project?.folderPath ?? path.dirname(filename);
    const linkerConfig =
      typeof linkerSetting === "string" && linkerSetting.trim()
        ? path.resolve(projectFolder, linkerSetting.trim())
        : undefined;
    const target = ca65TargetOf(this._state?.emulatorState?.machineId, this._state?.emulatorState?.config);

    const work = fs.mkdtempSync(path.join(os.tmpdir(), "klive-ca65-"));
    try {
      return await build(folder, filename, target, linkerConfig, work);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  /** An instruction line: an optional label, then a 6502 mnemonic */
  async lineCanHaveBreakpoint(line: string): Promise<boolean> {
    const match = /^\s*(?:[@A-Za-z_][\w@]*:\s*)?([A-Za-z]{3})(?:\s|;|$)/.exec(line);
    return !!match && MNEMONICS.has(match[1].toLowerCase());
  }
}

/**
 * Runs ca65, then ld65, in `work`
 * @param linkerConfig The project's own linker configuration; without one, the target's
 * @returns the errors, or the build: segments, debug information, symbols
 */
export async function build(
  folder: string,
  filename: string,
  target: Ca65Target,
  linkerConfig: string | undefined,
  work: string
): Promise<KliveCompilerOutput> {
  const sourceDir = path.dirname(filename);
  const objectFile = path.join(work, "main.o");
  const outputFile = path.join(work, "main.bin");
  const dbgFile = path.join(work, "main.dbg");
  const labelFile = path.join(work, "main.lbl");
  const traceOutput: string[] = [];
  const warnings: AssemblerErrorInfo[] = [];

  const run = async (tool: "ca65" | "ld65", args: string[], cwd: string) => {
    const command = path.join(folder, cc65ToolName(tool));
    traceOutput.push(`Executing ${command} ${args.join(" ")}`);
    try {
      const result = await execa(command, args, { cwd, reject: false, env: NO_COLOUR_ENV });
      const output = `${stripAnsi(result.stdout ?? "")}\n${stripAnsi(result.stderr ?? "")}`;
      const messages = parseCc65Messages(output, cwd);
      return { ok: result.exitCode === 0, messages, output };
    } catch (err) {
      return { ok: false, messages: [] as AssemblerErrorInfo[], output: (err as Error).message };
    }
  };

  const assembled = await run("ca65", ["-t", target.name, "-g", "-o", objectFile, filename], sourceDir);
  if (!assembled.ok) return failure(assembled, traceOutput);
  warnings.push(...assembled.messages);

  let config = linkerConfig;
  if (!config) {
    if (typeof target.linkerConfig === "string") {
      config = target.linkerConfig;
    } else {
      config = path.join(work, target.linkerConfig.fileName);
      fs.writeFileSync(config, target.linkerConfig.text);
    }
  }
  const linked = await run(
    "ld65",
    ["-C", config, "-o", outputFile, "--dbgfile", dbgFile, "-Ln", labelFile, objectFile, target.library],
    work
  );
  if (!linked.ok) return failure({ ...linked, messages: [...warnings, ...linked.messages] }, traceOutput);
  warnings.push(...linked.messages);

  const built = cc65BuildOutput(
    fs.readFileSync(dbgFile, "utf8"),
    (oname) => new Uint8Array(fs.readFileSync(path.resolve(work, oname))),
    sourceDir,
    fs.existsSync(labelFile) ? readViceLabels(fs.readFileSync(labelFile, "utf8")) : []
  );
  return {
    traceOutput,
    errors: warnings,
    injectOptions: {},
    // --- Names the compiler in the profiler's routine header
    sourceType: CA65_LANGUAGE,
    compilerName: "ca65",
    modelType: target.modelType,
    ...built
  } as unknown as DebuggableOutput;
}

function failure(step: { messages: AssemblerErrorInfo[]; output: string }, traceOutput: string[]): KliveCompilerOutput {
  const errors = step.messages;
  return errors.some((e) => !e.isWarning)
    ? { traceOutput, errors }
    : { traceOutput, errors, failed: step.output.trim() || t("compiler.ca65.failed") };
}
