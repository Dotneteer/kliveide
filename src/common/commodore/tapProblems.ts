import { t } from "@common/i18n/i18n";
import type { TapProblem } from "@emu/machines/commodore/TapFile";

/** Why a file the C64's Datasette does not play was refused (`readTap`, IDE_INTEGRATION.md step 7m), translated */
export function describeTapProblem(problem: TapProblem, file: string): string {
  switch (problem) {
    case "version":
      return t("emu.media.tape.c64.version", { file });
    case "platform":
      return t("emu.media.tape.c64.platform", { file });
    case "truncated":
      return t("emu.media.tape.c64.truncated", { file });
    default:
      return t("emu.media.tape.c64.notTap", { file });
  }
}
