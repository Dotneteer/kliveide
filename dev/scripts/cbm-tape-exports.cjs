/*
 * What a Commodore core's build script lists for the Datasette (`src/emu/machines/commodore/common/wasm/cbm-tape.c`,
 * `cbm-tape-exports.c`), under the core's prefix: the exports, and the buffers a Klive state file leaves out.
 */
function tapeExports(prefix) {
  return [
    "TapeDataPtr",
    "TapeGetCapacity",
    "TapeInsert",
    "TapeRewind",
    "TapeRecord",
    "TapeEject",
    "TapeGetMode",
    "TapeGetMotor",
    "TapeGetCycles",
    "TapeGetPosition",
    "TapeGetEnded",
    "TapeRecordingPtr",
    "TapeGetRecordingCapacity",
    "TapeGetRecordingLength",
    "TapeGetRecordingRevision"
  ].map((name) => `${prefix}${name}`);
}

/** The tape and the recording: the host's medium, like the file behind a disk; the deck's mode, position and pulse are machine state */
const TAPE_VOLATILE_SYMBOLS = ["cbmTapeData", "cbmTapeRecording"];

module.exports = { tapeExports, TAPE_VOLATILE_SYMBOLS };
