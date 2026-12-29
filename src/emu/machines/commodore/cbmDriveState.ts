import { cbmCoreOf } from "./cbmCore";
import { cbmViaDebugState, type CbmViaDebugState } from "./cbmViaState";

/*
 * Drive 8's state for the IDE's drive panel, the media strip and the tests (`dev/plans/commodore/IDE_INTEGRATION.md`
 * §6, step 7k), read from any Commodore core's exports (`cbmCore.ts`) without side effects.
 */

/** `<prefix>GetDriveField`'s field numbers (`common/wasm/drive8-exports.c`) */
export const CBM_DRIVE_F = {
  attached: 0,
  halfTrack: 1,
  motor: 2,
  led: 3,
  density: 4,
  sync: 5,
  byte: 6,
  byteReady: 7,
  writeMode: 8,
  trackBits: 9,
  angle: 10,
  cell: 11,
  inserted: 12,
  writeProtected: 13,
  dirtyTracks: 14,
  sensePhase: 15,
  soe: 16,
  device: 17,
  stepperPhase: 18
} as const;

/** 16 MHz reference cycles per revolution at 300 RPM (`gcr-disk.c`, GCR_REV) */
export const CBM_DRIVE_REV = 3_200_000;

/** The disk-change sequence on the write-protect sensor (`drive1541.c`, DRIVE1541_SENSE_*) */
export type CbmDriveSense = "none" | "detach" | "between" | "attach";

/** Reads drive 8's VIA `index` (0 = VIA1, 1 = VIA2) without side effects */
export function readCbmViaDebugState(exports: object, index: number): CbmViaDebugState {
  const core = cbmCoreOf(exports);
  return cbmViaDebugState(index, (n, field) => core.getViaField(n, field));
}

export type CbmDriveDebugState = {
  attached: boolean;
  /** The device number (8 + the jumpers) */
  device: number;
  /** The head: half-track 0 is track 1; `track` is 1-based, `halfStep` when it is between two tracks */
  halfTrack: number;
  track: number;
  halfStep: boolean;
  /** The stepper's energised phase (VIA2 PB0-PB1) */
  stepperPhase: number;
  motor: boolean;
  led: boolean;
  /** The density (VIA2 PB5-PB6, 0-3): the bit rate's divider, zone 3 for tracks 1-17 */
  density: number;
  /** The read logic: SYNC found, the latched byte, BYTE READY, SOE (BYTE READY reaches SO), write mode */
  sync: boolean;
  byte: number;
  byteReady: boolean;
  soe: boolean;
  writeMode: boolean;
  /** The surface under the head: the half-track's length in bits (0: no flux), the bit cell, the angle in degrees */
  trackBits: number;
  cell: number;
  angle: number;
  /** The disk: in the drive, write-protected, the half-tracks written since the image came in */
  inserted: boolean;
  writeProtected: boolean;
  dirtyTracks: number;
  /** A disk change in progress on the write-protect sensor */
  sense: CbmDriveSense;
};

/** The head's position for people: "18", or "18.5" between tracks 18 and 19 */
export const cbmTrackText = (halfTrack: number) => `${(halfTrack >> 1) + 1}${halfTrack & 1 ? ".5" : ""}`;

/** Reads drive 8's head, disk and mechanics without side effects */
export function readCbmDriveDebugState(exports: object): CbmDriveDebugState {
  const core = cbmCoreOf(exports);
  const f = (field: number) => core.getDriveField(field) >>> 0;
  const halfTrack = f(CBM_DRIVE_F.halfTrack);
  const senses: CbmDriveSense[] = ["none", "detach", "between", "attach"];
  return {
    attached: f(CBM_DRIVE_F.attached) !== 0,
    device: f(CBM_DRIVE_F.device),
    halfTrack,
    track: (halfTrack >> 1) + 1,
    halfStep: (halfTrack & 1) !== 0,
    stepperPhase: f(CBM_DRIVE_F.stepperPhase),
    motor: f(CBM_DRIVE_F.motor) !== 0,
    led: f(CBM_DRIVE_F.led) !== 0,
    density: f(CBM_DRIVE_F.density),
    sync: f(CBM_DRIVE_F.sync) !== 0,
    byte: f(CBM_DRIVE_F.byte),
    byteReady: f(CBM_DRIVE_F.byteReady) !== 0,
    soe: f(CBM_DRIVE_F.soe) !== 0,
    writeMode: f(CBM_DRIVE_F.writeMode) !== 0,
    trackBits: f(CBM_DRIVE_F.trackBits),
    cell: f(CBM_DRIVE_F.cell),
    angle: (f(CBM_DRIVE_F.angle) * 360) / CBM_DRIVE_REV,
    inserted: f(CBM_DRIVE_F.inserted) !== 0,
    writeProtected: f(CBM_DRIVE_F.writeProtected) !== 0,
    dirtyTracks: f(CBM_DRIVE_F.dirtyTracks),
    sense: senses[f(CBM_DRIVE_F.sensePhase)] ?? "none"
  };
}

/** The drive panel's state: the drive and one of its VIAs */
export type CbmDrivePanelState = { drive: CbmDriveDebugState; via: CbmViaDebugState };
