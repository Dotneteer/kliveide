/*
 * A MOS 6522's state for the IDE's panels and the tests: drive 8's two VIAs (`cbmDriveState.ts`) and the VIC-20's own
 * (`vic20/Vic20DebugState.ts`), read from a core's field getter without side effects.
 */

/** `via6522GetField`'s field numbers (`common/wasm/via6522.c`); keep the two lists in step */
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
  /** 1 or 2: a drive's (the serial bus, $1800; the disk, $1C00), or a VIC-20's ($9110, $9120) */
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

/** VIA `index` (0 = VIA1, 1 = VIA2) from a core's field getter, without side effects */
export function cbmViaDebugState(index: number, getField: (index: number, field: number) => number): CbmViaDebugState {
  const f = (field: number) => getField(index, field) >>> 0;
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
