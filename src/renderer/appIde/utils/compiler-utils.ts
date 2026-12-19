import { BasicProgramOutput, CompilerOutput, DebuggableOutput, KliveCompilerOutput, SourceLevelDebugInfo } from "@abstractions/CompilerInfo";

/** A tokenised Sinclair BASIC program, run by the ROM (`SINCLAIR_BASIC_LISTING_PLAN.md` D5) */
export function isBasicProgramOutput(output: KliveCompilerOutput | undefined): output is BasicProgramOutput {
  return !!(output as BasicProgramOutput | undefined)?.basicProgram;
}

/**
 * Type guard that checks if the specified output can be used for code injection
 * @param output
 * @returns
 */
export function isInjectableCompilerOutput(output: KliveCompilerOutput): output is CompilerOutput {
  return (output as any)?.segments;
}

/**
 * Type guard that checks if the specified output can be used for code injection
 * @param output
 * @returns
 */
export function isDebuggableCompilerOutput(output: KliveCompilerOutput): output is CompilerOutput {
  return (output as any)?.segments && (output as any)?.sourceFileList;
}

/**
 * Type guard: checks whether the compiler output contains source-level
 * debug information (SourceLevelDebugInfo), enabling statement-level stepping.
 */
export function hasSourceLevelDebug(
  output: KliveCompilerOutput
): output is DebuggableOutput & { sourceLevelDebug: SourceLevelDebugInfo } {
  return isDebuggableCompilerOutput(output) && !!(output as DebuggableOutput).sourceLevelDebug;
}
