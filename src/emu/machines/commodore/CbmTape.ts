import { encodeCbmTapeStatus } from "@common/commodore/tapeStatus";

import {
  cbmBlockPayload,
  decodeCbmTape,
  isTapProblem,
  tapDuration,
  tapPulses,
  writeTap,
  type TapImage
} from "./TapFile";

/*
 * The C64's Datasette as the host sees it (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16; the core's
 * `cbm-tape.c`): a TAP image from the media store goes into the core's deck with PLAY held, Record holds RECORD &
 * PLAY on a blank, and a recording the core finished (a new revision) is handed over as a `.tap` file named after
 * the first program SAVEd on it. The tape's bytes live in the core's volatile buffer: a checkpoint, a Step Back or a
 * state file keeps what the live core holds; the deck's mode and position travel with the machine.
 */

/** The core's tape exports (`c64-tape.c`) */
export type CbmTapeCore = {
  memory: WebAssembly.Memory;
  c64TapeDataPtr: () => number;
  c64TapeGetCapacity: () => number;
  c64TapeInsert: (length: number, version: number) => void;
  c64TapeRewind: () => void;
  c64TapeRecord: () => void;
  c64TapeEject: () => void;
  c64TapeGetMode: () => number;
  c64TapeGetMotor: () => number;
  c64TapeGetCycles: () => number;
  c64TapeGetEnded: () => number;
  c64TapeRecordingPtr: () => number;
  c64TapeGetRecordingLength: () => number;
  c64TapeGetRecordingRevision: () => number;
};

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
    private readonly core: () => CbmTapeCore,
    private readonly clockHz: () => number
  ) {
    this.publishedRevision = core().c64TapeGetRecordingRevision();
  }

  /**
   * A tape (a TAP image) in the deck with PLAY held, from its start. Anything else takes a tape out, but leaves a
   * recording running: the controller attaches the media store's (empty) tape at every start, and Run starts the
   * machine; only `eject` (Machine › Tape › Eject, the strip) ends a recording.
   */
  insert(value: unknown): void {
    const core = this.core();
    if (!isTapImage(value) || isTapProblem(value)) {
      if (core.c64TapeGetMode() !== TAPE_RECORD) this.eject();
      return;
    }
    const capacity = core.c64TapeGetCapacity();
    if (value.data.length > capacity) throw new Error(`The tape is too long: ${value.data.length} bytes (at most ${capacity}).`);
    new Uint8Array(core.memory.buffer, core.c64TapeDataPtr(), value.data.length).set(value.data);
    core.c64TapeInsert(value.data.length, value.version);
    this.totalCycles = tapDuration(value);
  }

  rewind(): void {
    this.core().c64TapeRewind();
  }

  /** RECORD & PLAY on a blank tape */
  record(): void {
    this.core().c64TapeRecord();
    this.totalCycles = 0;
  }

  eject(): void {
    this.core().c64TapeEject();
    this.totalCycles = 0;
  }

  get mode(): number {
    return this.core().c64TapeGetMode();
  }

  /** The tape moves: a key held, the motor on, and on a tape, tape left to play */
  get isMoving(): boolean {
    const core = this.core();
    const mode = core.c64TapeGetMode();
    if (mode === TAPE_EMPTY || core.c64TapeGetMotor() === 0) return false;
    return mode !== TAPE_PLAY || core.c64TapeGetEnded() === 0;
  }

  /** The deck's state for the media strip (`encodeCbmTapeStatus`) */
  get status(): number {
    const core = this.core();
    const mode = core.c64TapeGetMode();
    const hz = this.clockHz();
    // --- The motor can run on at a tape's end (PLAY held at READY); the counter stops there
    const cycles = core.c64TapeGetCycles() >>> 0;
    return encodeCbmTapeStatus({
      held: mode !== TAPE_EMPTY,
      motor: core.c64TapeGetMotor() !== 0,
      recording: mode === TAPE_RECORD,
      seconds: (mode === TAPE_PLAY ? Math.min(cycles, this.totalCycles) : cycles) / hz,
      totalSeconds: this.totalCycles / hz
    });
  }

  /**
   * The recording as a `.tap` file when the core has finished more of it since the last call: its name is the first
   * program's (`<name>.tap`), else `c64-tape.tap`. Each SAVE stops the motor twice: the same file grows.
   */
  takeRecording(): { name: string; contents: Uint8Array } | undefined {
    const core = this.core();
    const revision = core.c64TapeGetRecordingRevision();
    // --- A Step Back or a state can bring an earlier revision: nothing new to hand over
    if (revision <= this.publishedRevision) {
      this.publishedRevision = revision;
      return undefined;
    }
    this.publishedRevision = revision;
    const length = core.c64TapeGetRecordingLength();
    if (!length) return undefined;
    const data = new Uint8Array(core.memory.buffer, core.c64TapeRecordingPtr(), length).slice();
    return { name: `${recordedName(data) || "c64-tape"}.tap`, contents: writeTap(data) };
  }

  /** After a state file or a timeline position: the recording's revision there is not new */
  afterStateLoad(): void {
    this.publishedRevision = this.core().c64TapeGetRecordingRevision();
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
