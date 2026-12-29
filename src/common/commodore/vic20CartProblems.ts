import { t } from "@common/i18n/i18n";
import type { Vic20CartProblem } from "@emu/machines/commodore/vic20/Vic20CartFile";

/** Why a file the VIC-20's expansion port does not take was refused (`readVic20Cartridge`), translated */
export function describeVic20CartProblem(problem: Vic20CartProblem, file: string): string {
  switch (problem.problem) {
    case "unsupported":
      return t("emu.media.cartridge.vic20.unsupported", { file, type: problem.hardwareType ?? 0 });
    case "c64Crt":
      return t("emu.media.cartridge.vic20.c64Crt", { file });
    case "truncated":
      return t("emu.media.cartridge.c64.truncated", { file });
    case "empty":
      return t("emu.media.cartridge.c64.empty", { file });
    case "address":
      return t("emu.media.cartridge.vic20.address", { file });
    case "rawSize":
      return t("emu.media.cartridge.vic20.rawSize", { file });
    default:
      return t("emu.media.cartridge.vic20.notCrt", { file });
  }
}
