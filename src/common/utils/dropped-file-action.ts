/*
 * What opening a file in the emulator does: dropping it onto the emulator window
 * (`dev/plans/ZX_SPECTRUM_SNAPSHOT_PLAN.md` §4.10, decision D10) and File › Open File…
 * (`dev/plans/MENU_REDESIGN_PLAN.md` §3) both route here. The routing is by extension and is written to
 * take more media types later:
 *  - `.sna`, `.z80`, `.szx`: run the snapshot (`zx-snapshot -r`);
 *  - `.z88`: open the Z88 snapshot (`z88-snapshot -a`, following Autorun);
 *  - `.tap`, `.tzx`: insert the tape, as Machine › Tape › Insert Tape... does;
 *  - `.cas`, `.cmd`: insert the HT-1080Z tape, on the HT-1080Z only (`dev/plans/HT1080Z_PLAN.md` §9);
 *  - `.mgt`, `.sad`, `.sbt`, `.dsk`: insert the disk into drive A, on the SAM Coupé only;
 *    a `.dsk` is the SAM's only because the SAM runs, never by
 *    guessing the machine from the file;
 *  - `.bas`: by its content, which the main process reads (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D6):
 *    a tokenised HT-1080Z program goes in as an HT tape, BASIC source text opens in the IDE;
 *  - `.kls`: load the Klive state and debug it, stopping at its PC (`state-load -d`, asking before a
 *    load that needs `-y`);
 *  - `.rzx`: play the RZX recording (`zx-rzx`, `dev/plans/RZX_PLAN.md`);
 *  - `.prg`, `.p00` (`.pNN`), `.t64`: on the C64 and the VIC-20, load the program into RAM and start it as Run does
 *    (`RUN` or `SYS`, `dev/plans/commodore/IDE_INTEGRATION.md` step 7l); a VIC-20 first gets the RAM it needs (VIC20.md, D-9.5);
 *  - `.d64`, `.g64`: on the C64 and the VIC-20, insert the disk into drive 8 and type `LOAD` and `RUN`;
 *  - `.crt`: on the C64 and the VIC-20, insert the cartridge and power the machine on with it (step 7n);
 *  - `.klr`: open the debug recording (`debug-recording-load`, asking before opening only its end
 *    state, `dev/plans/DEBUG_SESSION_RECORDING_PLAN.md`);
 *  - `.hex`/`.ihx`: an Intel HEX program, loaded into RAM and started on the Southern Cross;
 *  - anything else: refused with a message.
 */

import { spectrumSnapshotCommandText } from "@common/spectrum/snapshot/spectrumSnapshotLoadTypes";
import { z88SnapshotCommandText } from "@common/z88/z88SnapshotLoadTypes";
import { machineStateLoadCommandText } from "@common/machineState/machineStateTypes";
import { rzxPlayCommandText } from "@common/spectrum/rzx/rzxCommandTypes";
import { debugRecordingLoadCommandText } from "@common/debugRecording/debugRecordingTypes";
import { t } from "@common/i18n/i18n";

export type DroppedFileAction =
  | { kind: "command"; command: string }
  | { kind: "tape" }
  | { kind: "htTape" }
  | { kind: "samDisk"; ext: string }
  | { kind: "cbmProgram"; ext: string }
  | { kind: "cbmDisk" }
  | { kind: "cbmCartridge" }
  | { kind: "basic" }
  | { kind: "intelHex" }
  | { kind: "state"; command: string }
  | { kind: "recording"; command: string }
  | { kind: "unsupported"; message: string };

/** The extensions `droppedFileAction` opens, for File › Open File…'s file filter */
export const EMULATOR_FILE_EXTENSIONS = ["sna", "z80", "szx", "z88", "kls", "klr", "rzx", "tap", "tzx", "wav", "cas", "cmd", "bas", "mgt", "sad", "sbt", "dsk", "prg", "p00", "t64", "d64", "g64", "crt", "hex", "ihx"];

/** The action for a dropped (or opened) file's path */
export function droppedFileAction(path: string): DroppedFileAction {
  const lower = path.toLowerCase();
  const ext = lower.includes(".") ? lower.substring(lower.lastIndexOf(".") + 1) : "";
  if (/^p\d\d$/.test(ext)) return { kind: "cbmProgram", ext };
  switch (ext) {
    case "prg":
    case "t64":
      return { kind: "cbmProgram", ext };
    case "d64":
    case "g64":
      return { kind: "cbmDisk" };
    case "crt":
      return { kind: "cbmCartridge" };
    case "sna":
    case "z80":
    case "szx":
      return { kind: "command", command: spectrumSnapshotCommandText(path, "run") };
    case "z88":
      return { kind: "command", command: z88SnapshotCommandText(path, "autorun") };
    case "tap":
    case "tzx":
    // --- An Enterprise tape recording (`EpTapeFile.ts`); the deck checks it is the machine's
    case "wav":
      return { kind: "tape" };
    case "cas":
    case "cmd":
      return { kind: "htTape" };
    case "bas":
      return { kind: "basic" };
    // --- An Intel HEX program: loaded and started where the machine has a route for it (the Southern Cross)
    case "hex":
    case "ihx":
      return { kind: "intelHex" };
    case "mgt":
    case "sad":
    case "sbt":
    case "dsk":
      return { kind: "samDisk", ext };
    case "kls":
      return { kind: "state", command: machineStateLoadCommandText(path, "debug") };
    case "rzx":
      return { kind: "command", command: rzxPlayCommandText(path) };
    case "klr":
      return { kind: "recording", command: debugRecordingLoadCommandText(path) };
    default:
      return {
        kind: "unsupported",
        message: ext ? t("messages.file.unsupportedExt", { ext }) : t("messages.file.unsupported")
      };
  }
}
