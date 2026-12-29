import type { MessageKey } from "@common/i18n/keys.generated";
import { LZ80N_EXECUTABLE_PATH, LZ80N_INSTALL_FOLDER, LZ80N_VERSION } from "@main/lz80n-integration/lz80n-config";
import { SJASMP_EXECUTABLE_PATH, SJASMP_INSTALL_FOLDER, SJASMP_VERSION } from "@main/sjasmp-integration/sjasmp-config";

/*
 * The external command-line tools Klive sets up through one dialog (`dialogs/toolSetup/`) and one set of main
 * process calls (`src/main/tool-install/external-tools.ts`): a single executable, chosen by the user or
 * downloaded from the tool's GitHub releases, tested, and saved to the user's or the project's settings.
 */

export type ExternalToolId = "sjasmplus" | "lz80n";

export type ExternalToolDefinition = {
  /** The product name, as the dialog's texts show it. */
  name: string;
  /** The executable's file name, without Windows' `.exe`. */
  executable: string;
  repositoryUrl: string;
  /** Whether the project publishes programs for Windows only, or for every system Klive runs on. */
  binaries: "windows" | "all";
  settings: { installFolder: string; executablePath: string; version: string };
  /** What the dialog says when nothing is set up. */
  noneText: MessageKey;
  noneHint: MessageKey;
};

export const EXTERNAL_TOOLS: Record<ExternalToolId, ExternalToolDefinition> = {
  sjasmplus: {
    name: "SJASMPLUS",
    executable: "sjasmplus",
    repositoryUrl: "https://github.com/z00m128/sjasmplus",
    binaries: "windows",
    settings: { installFolder: SJASMP_INSTALL_FOLDER, executablePath: SJASMP_EXECUTABLE_PATH, version: SJASMP_VERSION },
    noneText: "dialog.sjasmplus.status.noneText",
    noneHint: "dialog.sjasmplus.status.noneHint"
  },
  lz80n: {
    name: "LZ80N",
    executable: "lz80nc",
    repositoryUrl: "https://github.com/zstarczali/LZ80N",
    binaries: "all",
    settings: { installFolder: LZ80N_INSTALL_FOLDER, executablePath: LZ80N_EXECUTABLE_PATH, version: LZ80N_VERSION },
    noneText: "dialog.lz80n.status.noneText",
    noneHint: "dialog.lz80n.status.noneHint"
  }
};
