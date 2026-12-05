/*
 * A Commodore drive's activity for the emulator's media strip (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step
 * 7k): whether it is on the bus, the motor, the LED and the head's half-track, packed into one number so the
 * machine controller can report a change to the store with the existing numeric action payload.
 */

export type CbmDriveStatus = {
  attached: boolean;
  motor: boolean;
  led: boolean;
  /** Half-track 0 is track 1 */
  halfTrack: number;
};

/** Packs a drive's status: bit 0 the motor, bit 1 the LED, bit 2 on the bus, bits 8-15 the half-track */
export function encodeCbmDriveStatus(s: CbmDriveStatus): number {
  return (s.motor ? 1 : 0) | (s.led ? 2 : 0) | (s.attached ? 4 : 0) | ((s.halfTrack & 0xff) << 8);
}

export function decodeCbmDriveStatus(value: number): CbmDriveStatus {
  return {
    motor: (value & 1) !== 0,
    led: (value & 2) !== 0,
    attached: (value & 4) !== 0,
    halfTrack: (value >> 8) & 0xff
  };
}
