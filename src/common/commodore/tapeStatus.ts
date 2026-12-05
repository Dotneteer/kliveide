/*
 * A Commodore Datasette's state for the emulator's media strip (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m,
 * D-7.16): the key held, the motor, recording, and the tape's position and length in whole seconds, packed into one
 * number so the machine controller can report a change to the store with the existing numeric action payload (as
 * `driveStatus.ts` does for a drive). Whole seconds keep the reports to one a second while the tape moves.
 */

export type CbmTapeStatus = {
  /** A key is held: PLAY on a tape, or RECORD & PLAY on a blank */
  held: boolean;
  motor: boolean;
  recording: boolean;
  /** The tape's time at the head, in seconds */
  seconds: number;
  /** The tape's length in seconds (0 for a blank) */
  totalSeconds: number;
};

/** The most seconds a field holds (over 9 hours) */
const SECONDS = 0x8000;

/** Packs a deck's status: bits 0-2 the key, the motor and recording, then the position and the length */
export function encodeCbmTapeStatus(s: CbmTapeStatus): number {
  const flags = (s.held ? 1 : 0) | (s.motor ? 2 : 0) | (s.recording ? 4 : 0);
  const seconds = Math.min(Math.max(0, Math.floor(s.seconds)), SECONDS - 1);
  const total = Math.min(Math.max(0, Math.floor(s.totalSeconds)), SECONDS - 1);
  return flags + 8 * (seconds + SECONDS * total);
}

export function decodeCbmTapeStatus(value: number): CbmTapeStatus {
  const rest = Math.floor(value / 8);
  return {
    held: (value & 1) !== 0,
    motor: (value & 2) !== 0,
    recording: (value & 4) !== 0,
    seconds: rest % SECONDS,
    totalSeconds: Math.floor(rest / SECONDS)
  };
}

/** A tape time as m:ss (h:mm:ss from an hour) */
export function tapeTimeText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
