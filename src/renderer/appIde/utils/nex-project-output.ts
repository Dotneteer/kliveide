import type { CompilerOutput, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";
import type { IOutputBuffer } from "@renderer/appIde/ToolArea/abstractions";
import { t } from "@common/i18n/i18n";
import {
  SETTING_IDE_NEX_OUTPUT_FOLDER,
  SETTING_IDE_NEX_TO_PROJECT
} from "@common/settings/setting-const";
import { nexOutputFolderProblem, normalizeNexOutputFolder } from "@common/utils/nex-output-folder";
import { hostFileName } from "@common/utils/nex-launch-paths";
import { NexFileWriter } from "@main/z80-compiler/nex-file-writer";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { getGlobalSetting } from "@renderer/core/RendererProvider";
import { defaultNexFileName, nexFileNameOf } from "./nex-file-name";

/**
 * The bytes of a Next build's NEX file, and the problems the writer worked around (code it drops or
 * may truncate). A compiler that writes its own NEX (zxbc, lz80nc, z88dk) hands over the file's bytes.
 * `extraDataSize` is the size of what `.savenex append` puts after the last bank; `hasPalette` tells whether
 * the palette of `.savenex palette` got into the file.
 */
export async function createNexData(
  context: IdeCommandContext,
  output: KliveCompilerOutput,
  projectFolder: string
): Promise<{ data: Uint8Array; extraDataSize: number; hasPalette: boolean; warnings: string[] }> {
  const prebuiltNex = (output as { prebuiltNex?: number[] }).prebuiltNex;
  if (prebuiltNex) return { data: new Uint8Array(prebuiltNex), extraDataSize: 0, hasPalette: false, warnings: [] };
  const warnings: string[] = [];
  const writer = await NexFileWriter.forAssemblerOutput(
    output as any,
    projectFolder,
    async (filename) => await context.mainApi.readBinaryFile(filename),
    (message) => warnings.push(message)
  );
  return {
    data: writer.write(),
    extraDataSize: writer.extraDataSize,
    hasPalette: writer.hasPalette,
    warnings
  };
}

/**
 * Writes the NEX writer's warnings to the build output, styled and marked like the assembler's
 * own warnings.
 *
 * They go to the output rather than into the command's result text because `run` and `debug`
 * export the NEX too and discard that result: written here, the user sees them on every path.
 */
export function writeNexWarnings(out: IOutputBuffer, warnings: readonly string[]): void {
  for (const warning of warnings) {
    out.severity("warning");
    out.color("yellow");
    out.bold(true);
    out.write(`${t("commands.compile.nexWarningPrefix")} `);
    out.bold(false);
    out.write(warning);
    out.writeLine();
    out.resetStyle();
  }
}

/**
 * Saves the NEX file of a successful Next build in the project folder, when the user's settings ask
 * for it (`SETTING_IDE_NEX_TO_PROJECT`, on by default). Any other build is left alone.
 *
 * The program itself is built, so a file that cannot be written is a warning in the build output and
 * never fails the build or keeps the program from running.
 *
 * @param showNexWarnings Off when the caller exports the same NEX, which shows the writer's warnings
 */
export async function saveNexToProject(
  context: IdeCommandContext,
  output: KliveCompilerOutput | undefined,
  showNexWarnings = true
): Promise<void> {
  const compiled = output as CompilerOutput | undefined;
  if (compiled?.modelType !== SpectrumModelType.Next || !compiled.nexConfig) return;
  if (!getGlobalSetting(context.store, SETTING_IDE_NEX_TO_PROJECT)) return;
  const projectFolder = context.store.getState().project?.folderPath;
  if (!projectFolder) return;

  try {
    const setting = String(getGlobalSetting(context.store, SETTING_IDE_NEX_OUTPUT_FOLDER) ?? "");
    const problem = nexOutputFolderProblem(setting);
    if (problem) throw new Error(t(problem));

    // --- `.savenex file` may carry a path; the folder is the setting's to choose
    const name =
      hostFileName(nexFileNameOf(compiled.nexConfig.filename, projectFolder)) ||
      defaultNexFileName(projectFolder);
    const folder = normalizeNexOutputFolder(setting);
    const file = folder ? `${folder}/${name}` : name;

    const { data, warnings } = await createNexData(context, output!, projectFolder);
    if (showNexWarnings) writeNexWarnings(context.output, warnings);
    // --- The main process creates the missing folders
    await context.mainApi.saveBinaryFile(`${projectFolder}/${file}`, data);
    context.output.color("green");
    context.output.writeLine(t("commands.compile.nexSavedToProject", { file }));
    context.output.resetStyle();
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    writeNexWarnings(context.output, [t("commands.compile.nexNotSavedToProject", { error })]);
  }
}
