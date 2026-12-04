import { t } from "@common/i18n/i18n";
import type { CrtProblem } from "@emu/machines/commodore/CrtFile";

/** Why a file the C64's expansion port does not take was refused (`readCrt`, IDE_INTEGRATION.md step 7n), translated */
export function describeCrtProblem(problem: CrtProblem, file: string): string {
  switch (problem.problem) {
    case "unsupported":
      return t("emu.media.cartridge.c64.unsupported", { file, type: problem.hardwareType ?? 0 });
    case "truncated":
      return t("emu.media.cartridge.c64.truncated", { file });
    case "empty":
      return t("emu.media.cartridge.c64.empty", { file });
    case "tooBig":
      return t("emu.media.cartridge.c64.tooBig", { file });
    case "rawSize":
      return t("emu.media.cartridge.c64.rawSize", { file });
    default:
      return t("emu.media.cartridge.c64.notCrt", { file });
  }
}
