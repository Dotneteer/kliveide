import { encodeCbmTapeStatus } from "@common/commodore/tapeStatus";

import { cbmCoreOf, type CbmCore } from "./cbmCore";
import {
  cbmBlockPayload,
  decodeCbmTape,
  tapDuration,
  tapPulses,
  writeTap,
  type TapImage
} from "./TapFile";

/*
 * A Commodore's Datasette as the host sees it (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16; the core's
 * `cbm-tape.c`): a TAP image from the media store goes into the core's deck with PLAY held, Record holds RECORD &
 * PLAY on a blank, and a recording the core finished (a new revision) is handed over as a `.tap` file named after
 * the first program SAVEd on it. The tape's bytes live in the core's volatile buffer: a checkpoint, a Step Back or a
 * state file keeps what the live core holds; the deck's mode and position travel with the machine.
 */

export const TAPE_EMPTY = 0;
export const TAPE_PLAY = 1;
export const TAPE_RECORD = 2;

export function isTapImage(value: unknown): value is TapImage {
  return (
    !!value &&
    typeof value === "object" &&
    (value as TapImage).data instanceof Uint8Array &&
    ((value as TapImage).version === 0 || (value as TapImage).version === 1)
  );
}

export class CbmTape {
  /** The tape's length in cycles (0 for a blank or an empty deck) */
  private totalCycles = 0;
  /** The recording's revision the host has handed over */
  private publishedRevision: number;

  constructor(
    private readonly exportsOf: () => object,
    private readonly clockHz: () => number,
    private readonly defaultName: string,
    /** The header of the tapes it records, whose platform is the one it plays */
    private readonly header: { platform: number; video: number }
  ) {
    this.publishedRevision = this.core().tapeGetRecordingRevision();
  }

  private core(): CbmCore {
    return cbmCoreOf(this.exportsOf());
  }

  /**
   * A tape (a TAP image) in the deck with PLAY held, from its start. Anything else takes a tape out, but leaves a
   * recording running: the controller attaches the media store's (empty) tape at every start, and Run starts the
   * machine; only `eject` (Machine › Tape › Eject, the strip) ends a recording.
   */
  insert(value: unknown): void {
    const core = this.core();
    // --- (another Commodore's tape stays in the media store when the machine changes)
    if (!isTapImage(value) || value.platform !== this.header.platform) {
      if (core.tapeGetMode() !== TAPE_RECORD) this.eject();
      return;
    }
    const capacity = core.tapeGetCapacity();
    if (value.data.length > capacity) throw new Error(`The tape is too long: ${value.data.length} bytes (at most ${capacity}).`);
    new Uint8Array(core.memory.buffer, core.tapeDataPtr(), value.data.length).set(value.data);
    core.tapeInsert(value.data.length, value.version);
    this.totalCycles = tapDuration(value);
  }

  rewind(): void {
    this.core().tapeRewind();
  }

  /** RECORD & PLAY on a blank tape */
  record(): void {
    this.core().tapeRecord();
    this.totalCycles = 0;
  }

  eject(): void {
    this.core().tapeEject();
    this.totalCycles = 0;
  }

  get mode(): number {
    return this.core().tapeGetMode();
  }

  /** The tape moves: a key held, the motor on, and on a tape, tape left to play */
  get isMoving(): boolean {
    const core = this.core();
    const mode = core.tapeGetMode();
    if (mode === TAPE_EMPTY || core.tapeGetMotor() === 0) return false;
    return mode !== TAPE_PLAY || core.tapeGetEnded() === 0;
  }

  /** The deck's state for the media strip (`encodeCbmTapeStatus`) */
  get status(): number {
    const core = this.core();
    const mode = core.tapeGetMode();
    const hz = this.clockHz();
    // --- The motor can run on at a tape's end (PLAY held at READY); the counter stops there
    const cycles = core.tapeGetCycles() >>> 0;
    return encodeCbmTapeStatus({
      held: mode !== TAPE_EMPTY,
      motor: core.tapeGetMotor() !== 0,
      recording: mode === TAPE_RECORD,
      seconds: (mode === TAPE_PLAY ? Math.min(cycles, this.totalCycles) : cycles) / hz,
      totalSeconds: this.totalCycles / hz
    });
  }

  /**
   * The recording as a `.tap` file when the core has finished more of it since the last call: its name is the first
   * program's (`<name>.tap`), else the machine's own (`c64-tape.tap`). Each SAVE stops the motor twice: the same file grows.
   */
  takeRecording(): { name: string; contents: Uint8Array } | undefined {
    const core = this.core();
    const revision = core.tapeGetRecordingRevision();
    // --- A Step Back or a state can bring an earlier revision: nothing new to hand over
    if (revision <= this.publishedRevision) {
      this.publishedRevision = revision;
      return undefined;
    }
    this.publishedRevision = revision;
    const length = core.tapeGetRecordingLength();
    if (!length) return undefined;
    const data = new Uint8Array(core.memory.buffer, core.tapeRecordingPtr(), length).slice();
    return { name: `${recordedName(data) || this.defaultName}.tap`, contents: writeTap(data, this.header) };
  }

  /** After a state file or a timeline position: the recording's revision there is not new */
  afterStateLoad(): void {
    this.publishedRevision = this.core().tapeGetRecordingRevision();
  }
}

/** The first header's file name on a recording (the KERNAL's format), trimmed; a host file name's safe characters */
function recordedName(data: Uint8Array): string {
  const blocks = decodeCbmTape(tapPulses(data, 1));
  for (const block of blocks) {
    const payload = cbmBlockPayload(block);
    if (!payload || payload.length !== 192 || ![1, 3, 4].includes(payload[0])) continue;
    const name = String.fromCharCode(...payload.slice(5, 21))
      .replace(/[^A-Za-z0-9 _.-]/g, "")
      .trim();
    return name.toLowerCase();
  }
  return "";
}
