import { cbmCoreOf } from "./cbmCore";

/*
 * Drive 8's state for the IDE's drive panel, the media strip and the tests (`dev/plans/commodore/IDE_INTEGRATION.md`
 * §6, step 7k), read from any Commodore core's exports (`cbmCore.ts`) without side effects.
 */

/** `<prefix>GetViaField`'s field numbers (`common/wasm/drive8-exports.c`); keep the two lists in step */
export const CBM_VIA_F = {
  ora: 0,
  orb: 1,
  ddra: 2,
  ddrb: 3,
  portA: 4,
  portB: 5,
  t1Counter: 6,
  t1Latch: 7,
  t2Counter: 8,
  t2LatchLow: 9,
  acr: 10,
  pcr: 11,
  ifr: 12,
  ier: 13,
  sr: 14,
  srCount: 15,
  irq: 16,
  ca1: 17,
  ca2: 18,
  cb1: 19,
  cb2: 20,
  t1Armed: 21,
  t2Armed: 22
} as const;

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

/** What timer 1 does after an underflow (ACR bits 6-7) */
export type CbmViaT1Mode = "oneShot" | "continuous" | "oneShotPb7" | "squareWave";

/** The shift register's mode (ACR bits 2-4) */
export const CBM_VIA_SR_MODES = [
  "off",
  "inT2",
  "inPhi2",
  "inCb1",
  "outFreeT2",
  "outT2",
  "outPhi2",
  "outCb1"
] as const;
export type CbmViaSrMode = (typeof CBM_VIA_SR_MODES)[number];

export type CbmViaDebugState = {
  /** 1 (the serial bus, $1800) or 2 (the disk, $1C00) */
  number: number;
  ora: number;
  orb: number;
  ddra: number;
  ddrb: number;
  /** The pins as a read sees them */
  portA: number;
  portB: number;
  t1Counter: number;
  t1Latch: number;
  t1Mode: CbmViaT1Mode;
  /** Timer 2: the counter, its latch's low byte; it counts PB6 pulses rather than φ2 */
  t2Counter: number;
  t2LatchLow: number;
  t2Pulses: boolean;
  acr: number;
  pcr: number;
  /** PA and PB latch their pins on a CA1/CB1 edge (ACR bits 0-1) */
  paLatching: boolean;
  pbLatching: boolean;
  srMode: CbmViaSrMode;
  sr: number;
  /** As a read of IFR returns it (bit 7: any enabled flag set), and IER without its bit 7 */
  ifr: number;
  ier: number;
  irq: boolean;
  /** The handshake lines' levels (1 = high) */
  ca1: number;
  ca2: number;
  cb1: number;
  cb2: number;
};

/** Reads drive 8's VIA `index` (0 = VIA1, 1 = VIA2) without side effects */
export function readCbmViaDebugState(exports: object, index: number): CbmViaDebugState {
  const core = cbmCoreOf(exports);
  const f = (field: number) => core.getViaField(index, field) >>> 0;
  const acr = f(CBM_VIA_F.acr);
  const t1Modes: CbmViaT1Mode[] = ["oneShot", "continuous", "oneShotPb7", "squareWave"];
  return {
    number: index + 1,
    ora: f(CBM_VIA_F.ora),
    orb: f(CBM_VIA_F.orb),
    ddra: f(CBM_VIA_F.ddra),
    ddrb: f(CBM_VIA_F.ddrb),
    portA: f(CBM_VIA_F.portA),
    portB: f(CBM_VIA_F.portB),
    t1Counter: f(CBM_VIA_F.t1Counter),
    t1Latch: f(CBM_VIA_F.t1Latch),
    t1Mode: t1Modes[(acr >> 6) & 3],
    t2Counter: f(CBM_VIA_F.t2Counter),
    t2LatchLow: f(CBM_VIA_F.t2LatchLow),
    t2Pulses: (acr & 0x20) !== 0,
    acr,
    pcr: f(CBM_VIA_F.pcr),
    paLatching: (acr & 0x01) !== 0,
    pbLatching: (acr & 0x02) !== 0,
    srMode: CBM_VIA_SR_MODES[(acr >> 2) & 7],
    sr: f(CBM_VIA_F.sr),
    ifr: f(CBM_VIA_F.ifr),
    ier: f(CBM_VIA_F.ier) & 0x7f,
    irq: f(CBM_VIA_F.irq) !== 0,
    ca1: f(CBM_VIA_F.ca1),
    ca2: f(CBM_VIA_F.ca2),
    cb1: f(CBM_VIA_F.cb1),
    cb2: f(CBM_VIA_F.cb2)
  };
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
