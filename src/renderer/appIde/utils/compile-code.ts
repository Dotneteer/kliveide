import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import { CompileProfile, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import { fileContentKindOf, getFileTypeEntry } from "@renderer/appIde/project/project-node";
import {
  endCompileAction,
  incBreakpointsVersionAction,
  startCompileAction
} from "@common/state/actions";
import { refreshSourceCodeBreakpoints } from "@common/utils/breakpoints";
import { outputNavigateAction, writeErrorMessageWithLinks } from "@common/utils/output-utils";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { CbmModelType } from "@main/m6502-compiler/CbmModelTypes";
import { Z88DK_SETUP_ERROR_CODE } from "@main/z88dk-integration/z88dk-config";
import { LZ80N_SETUP_ERROR_CODE } from "@main/lz80n-integration/lz80n-config";
import type { MessageKey } from "@common/i18n/keys.generated";
import { t } from "@common/i18n/i18n";
import type { BuildDiagnostic } from "@common/automation/protocol";

/**
 * Compiling the project's build root, and reporting what went wrong.
 *
 * ## Why this is its own module
 *
 * There were two of these — `CompilerCommand.ts` and `KliveCompilerCommands.ts` each carried a
 * private `compileCode`, reached by `compile` and `klive.compile` respectively, the latter being
 * what the toolbar's Build button runs through `build.ksx`. They had drifted by two lines, and
 * both differences were one copy having been fixed and the other not:
 *
 *   - `result?.errors?.filter` versus `result?.errors.filter`, the second of which throws when a
 *     compiler returns a result with no `errors` array;
 *   - the `releaseLocks()` call below.
 *
 * The drift is also how `out.severity()` came to be added to one and not the other, which is
 * invisible until someone runs the command that uses the copy without it. One function now, so a
 * change reaches every command that compiles.
 *
 * `injectCode` is *not* here, deliberately. The two copies of that one have genuinely diverged —
 * the Klive version exports a NEX file for ZX Spectrum Next builds and locks the compiled source
 * list — so merging them is a design decision about what injection means, not de-duplication.
 */

/** The build errors that say an external compiler is not set up: the link after them and what it runs. */
const SETUP_LINKS: Record<string, { textKey: MessageKey; command: string } | undefined> = {
  [Z88DK_SETUP_ERROR_CODE]: { textKey: "commands.compile.z88dkSetupLink", command: "z88dk-setup" },
  [LZ80N_SETUP_ERROR_CODE]: { textKey: "commands.compile.lz80nSetupLink", command: "lz80n-setup" }
};

export function modelTypeToMachineType(model: SpectrumModelType): string | null {
  switch (model) {
    case SpectrumModelType.Spectrum48:
      return "sp48";
    case SpectrumModelType.Spectrum128:
      return "sp128";
    case SpectrumModelType.SpectrumP3:
      return "spp3e";
    case SpectrumModelType.Next:
      return "next";
    case SpectrumModelType.ZX80:
      return "zx80";
    case SpectrumModelType.ZX81:
      return "zx81";
    case SpectrumModelType.HT1080Z:
      return "ht1080z";
    case SpectrumModelType.TVC:
      return "tvc";
    case SpectrumModelType.Enterprise:
      return "ep";
    case SpectrumModelType.SamCoupe:
      return "sam";
    case SpectrumModelType.SouthernCross:
      return "scross";
    case SpectrumModelType.TEC1:
      return "tec1";
    case SpectrumModelType.TEC1G:
      return "tec1g";
    case SpectrumModelType.Z80MBC2:
      return "mbc2";
    case SpectrumModelType.RC2014:
      return "rc2014";
    // --- The Klive 6502 assembler's models (`CbmModelTypes.ts`: IDs from 101)
    case CbmModelType.C64 as unknown as SpectrumModelType:
      return "c64";
    case CbmModelType.Vic20 as unknown as SpectrumModelType:
      return "vic20";
    default:
      return null;
  }
}

/**
 * A build's diagnostics as the commands' structured result value
 * (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D10): what `compile`, `run`, `debug`, `inject` and
 * `expc` return in `value`, so a script reads the errors without parsing the Build pane's text.
 */
export function buildDiagnosticsValue(result?: KliveCompilerOutput): { errors: BuildDiagnostic[] } {
  return {
    errors: (result?.errors ?? []).map((e) => ({
      file: e.filename,
      line: e.line,
      ...(e.startColumn !== undefined ? { column: e.startColumn } : {}),
      ...(e.errorCode ? { code: e.errorCode } : {}),
      message: e.message,
      ...(e.isWarning ? { warning: true } : {})
    }))
  };
}

/**
 * Compiles the current project's build root.
 *
 * Writes diagnostics to `context.output` — marked with `severity()` so a panel can tell an error
 * from a line that merely happens to be red — and returns the compiler output plus a summary
 * message when the build failed.
 */
export async function compileCode(
  context: IdeCommandContext,
  profile: CompileProfile = "build"
): Promise<{ result?: KliveCompilerOutput; message?: string }> {
  /*
   * Release the files the debugger locked.
   *
   * Only `injectCode` ever calls `setLockedFiles`, and only to lock the source list of the last
   * successful compile so `DocumentAreaPane` can badge those tabs. Releasing them here — before
   * any compile, not just the one the Klive commands used to run — is what the two copies of this
   * function disagreed about, and it means a plain `compile` after an inject no longer leaves the
   * previous build's tabs locked.
   */
  context.service.projectService.releaseLocks();

  // --- Shortcuts
  const out = context.output;

  // --- Check if we have a build root to compile
  const state = context.store.getState();
  if (!state.project?.isKliveProject) {
    return { message: "No Klive project loaded." };
  }
  const buildRoot = state.project.buildRoots?.[0];
  if (!buildRoot) {
    return { message: "No build root selected in the current Klive project." };
  }
  const fullPath = `${state.project.folderPath}/${buildRoot}`;
  // --- A tokenised HT-1080Z .bas is a program to load, not source to build (HT1080Z_TAPE_VIEWERS_PLAN D7)
  if (fileContentKindOf(fullPath) === "ht1080zBasic") {
    return { message: t("commands.compile.tokenisedBasRoot", { file: buildRoot }) };
  }
  const language = getFileTypeEntry(fullPath, context.store)?.subType;

  // --- The compiler reads the files from disk: write what the editors have not saved yet (saving
  // --- as you type is debounced), or a build started right after an edit compiles the old text
  await context.service.projectService.performAllDelayedSavesNow?.();

  // --- Compile the build root
  out.color("bright-blue");
  out.write("Start compiling ");
  outputNavigateAction(context.output, buildRoot);
  out.writeLine();
  out.resetStyle();

  context.store.dispatch(startCompileAction(fullPath));
  let result: KliveCompilerOutput;
  let failedMessage = "";
  try {
    result = await context.mainApi.compileFile(fullPath, language, undefined, { profile });
  } catch (err) {
    failedMessage = err.message;
  } finally {
    context.store.dispatch(endCompileAction(result, undefined, Date.now()));
    await refreshSourceCodeBreakpoints(context.store, context.messenger);
    context.store.dispatch(incBreakpointsVersionAction());
  }

  // --- Display optional trace output
  const traceOutput = result?.traceOutput;
  if (traceOutput?.length > 0) {
    out.resetStyle();
    traceOutput.forEach((msg) => out.writeLine(msg));
  }

  // --- Display optional debug messages (e.g., DISPLAY directives from SjasmPlus)
  const debugMessages = (result as any)?.debugMessages;
  if (debugMessages?.length > 0) {
    out.resetStyle();
    out.color("bright-cyan");
    debugMessages.forEach((msg: string) => {
      out.writeLine(msg);
    });
    out.resetStyle();
  }

  // --- Collect errors
  const errorCount = result?.errors?.filter((m) => !m.isWarning).length ?? 0;

  if (failedMessage) {
    if (!result || errorCount === 0) {
      // --- Some unexpected error with the compilation
      return { message: failedMessage };
    }
  }

  // --- Display the errors
  if ((result.errors?.length ?? 0) > 0) {
    for (let i = 0; i < result.errors.length; i++) {
      const err = result.errors[i];
      // --- The colour says how it looks; this says what it is. A panel can count, mark or filter
      // --- on the second and not on the first.
      out.severity(err.isWarning ? "warning" : "error");
      out.color(err.isWarning ? "yellow" : "bright-red");
      out.bold(true);
      out.write(`${err.errorCode}: `);
      writeErrorMessageWithLinks(
        context.output,
        err.message,
        err.isWarning ? "yellow" : "bright-red"
      );
      // --- An external compiler is not set up: one click opens its setup dialog
      const setup = SETUP_LINKS[err.errorCode];
      if (setup) {
        out.write(" ");
        out.color("bright-cyan");
        out.write(
          t(setup.textKey),
          () => void context.service.ideCommandsService.executeCommand(setup.command),
          true
        );
        out.color(err.isWarning ? "yellow" : "bright-red");
      }
      out.write(" - ");
      out.bold(false);
      out.color("bright-cyan");
      outputNavigateAction(context.output, err.filename, err.line, err.startColumn);
      out.writeLine();
      out.resetStyle();
    }
  }

  // --- Done.
  return errorCount > 0
    ? {
        result,
        message: `Compilation failed with ${errorCount} error${errorCount > 1 ? "s" : ""}.`
      }
    : { result };
}
