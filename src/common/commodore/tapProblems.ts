import { t } from "@common/i18n/i18n";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";
import { TAP_PLATFORM_C64, TAP_PLATFORM_VIC20, type TapProblem } from "@emu/machines/commodore/TapFile";

/** The TAP platform a machine's Datasette plays; undefined for a machine without one */
export function tapPlatformOf(machineId: string | undefined): number | undefined {
  if (machineId === MI_C64) return TAP_PLATFORM_C64;
  return machineId === MI_VIC20 ? TAP_PLATFORM_VIC20 : undefined;
}

/** Why a file `platform`'s Datasette does not play was refused (`readTap`, IDE_INTEGRATION.md step 7m), translated */
export function describeTapProblem(problem: TapProblem, file: string, platform = TAP_PLATFORM_C64): string {
  const vic20 = platform === TAP_PLATFORM_VIC20;
  switch (problem) {
    case "version":
      return t(vic20 ? "emu.media.tape.vic20.version" : "emu.media.tape.c64.version", { file });
    case "platform":
      return t(vic20 ? "emu.media.tape.vic20.platform" : "emu.media.tape.c64.platform", { file });
    case "truncated":
      return t("emu.media.tape.c64.truncated", { file });
    default:
      return t(vic20 ? "emu.media.tape.vic20.notTap" : "emu.media.tape.c64.notTap", { file });
  }
}
