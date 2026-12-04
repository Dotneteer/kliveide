/*
 * The VIC-II's, the CIAs' and the SID's state for the IDE's chip panels and the tests
 * (`dev/plans/commodore/IDE_INTEGRATION.md` §6, steps 7i and 7j), read from the core's exports without side
 * effects: the VIC-II's registers through `c64GetVicRegister` (a read of $D01E/$D01F would clear the collision
 * latches), the CIAs and the SID through `c64GetCiaField`/`c64GetSidField` (a read of an ICR clears it), the
 * rest through the panels' getters in `c64.c`.
 */

type Exports = Record<string, (...args: number[]) => number>;

/** `c64GetVicFlags`'s bits (`c64.c`) */
export const C64_VIC_FLAG_DISPLAY = 0x01;
export const C64_VIC_FLAG_BADLINE = 0x02;
export const C64_VIC_FLAG_BA_LOW = 0x04;
export const C64_VIC_FLAG_AEC_LOW = 0x08;
export const C64_VIC_FLAG_MAIN_BORDER = 0x10;
export const C64_VIC_FLAG_VERTICAL_BORDER = 0x20;
export const C64_VIC_FLAG_IRQ = 0x40;
export const C64_VIC_FLAG_LP_ARMED = 0x80;

/** The VIC-II revisions by the core's chip number (`vic2.c`, VIC2_*); the names are part numbers */
export const C64_VIC_CHIP_NAMES: readonly string[] = [
  "6569",
  "6567R8",
  "6567R56A",
  "8565",
  "8562",
  "6569R1",
  "6572"
];

/** The graphics modes by ECM << 2 | BMM << 1 | MCM (VIC-II §3.7); 5-7 are the invalid modes (black) */
export const C64_VIC_MODE_IDS = [
  "standardText",
  "multicolourText",
  "standardBitmap",
  "multicolourBitmap",
  "ecmText",
  "invalidText",
  "invalidBitmap1",
  "invalidBitmap2"
] as const;

export type C64VicModeId = (typeof C64_VIC_MODE_IDS)[number];

/** One sprite, from the registers and the VIC's own state */
export type C64VicSprite = {
  /** The 9-bit X ($D000 + 2n and bit n of $D010) and Y ($D001 + 2n) */
  x: number;
  y: number;
  /** The last p-access (the pointer the VIC fetched in this sprite's p cycle) and the data it points at */
  pointer: number;
  dataAddress: number;
  enabled: boolean;
  dma: boolean;
  display: boolean;
  mc: number;
  mcbase: number;
  expandX: boolean;
  expandY: boolean;
  /** The Y-expansion flip-flop */
  expFlop: boolean;
  multicolour: boolean;
  /** MxDP: behind the foreground graphics */
  behind: boolean;
  colour: number;
};

export type C64VicDebugState = {
  chip: number;
  chipName: string;
  cyclesPerLine: number;
  linesPerFrame: number;
  /** The raster line (RASTER as read), the 1-based cycle and the X at the start of its phi1 */
  line: number;
  cycle: number;
  x: number;
  rasterCompare: number;
  /** $D000-$D02E as a read returns them (the collision latches not cleared) */
  registers: number[];
  display: boolean;
  badline: boolean;
  baLow: boolean;
  aecLow: boolean;
  mainBorder: boolean;
  verticalBorder: boolean;
  irq: boolean;
  lightPenArmed: boolean;
  vc: number;
  vcBase: number;
  rc: number;
  vmli: number;
  /** ECM << 2 | BMM << 1 | MCM, and its id */
  mode: number;
  modeId: C64VicModeId;
  den: boolean;
  rsel: boolean;
  csel: boolean;
  yscroll: number;
  xscroll: number;
  /** The VIC's 16K bank (0-3, from CIA2's port A) and the addresses $D018 selects in it, as CPU addresses */
  bank: number;
  bankBase: number;
  screenAddress: number;
  charAddress: number;
  /** The character base is the character ROM (banks 0 and 2 see it at $1000-$1FFF) */
  charRom: boolean;
  bitmapAddress: number;
  sprites: C64VicSprite[];
  /** $D019's latch bits (RST, MBC, MMC, LP) and $D01A's mask */
  irqLatch: number;
  irqMask: number;
  /** $D01E (sprite-sprite) and $D01F (sprite-background) */
  spriteCollisions: number;
  backgroundCollisions: number;
  lightPenX: number;
  lightPenY: number;
  border: number;
  backgrounds: number[];
  spriteMulticolours: number[];
  /** The 16 colours as RGBA (the machine's palette stage) */
  paletteRgb: number[];
  frames: number;
};

/** Reads the VIC-II's state; `palette` is the machine's palette stage (16 RGBA words) */
export function readC64VicDebugState(w: Exports, palette: ArrayLike<number>): C64VicDebugState {
  const registers = Array.from({ length: 0x2f }, (_, i) => w.c64GetVicRegister(i) & 0xff);
  const flags = w.c64GetVicFlags();
  const chip = w.c64GetVicChip();
  const cycle = w.c64GetRasterCycle();
  const d011 = registers[0x11];
  const d016 = registers[0x16];
  const d018 = registers[0x18];
  const mode = ((d011 >> 4) & 0x04) | ((d011 >> 4) & 0x02) | ((d016 >> 4) & 0x01);
  const bank = w.c64GetVicBank() & 3;
  const bankBase = bank * 0x4000;
  const charOffset = ((d018 >> 1) & 7) * 0x800;
  const dma = w.c64GetSpriteDma();
  const display = w.c64GetSpriteDisplay();
  const sprites = Array.from({ length: 8 }, (_, n): C64VicSprite => {
    const bit = 1 << n;
    const pointer = w.c64GetSpritePointer(n) & 0xff;
    return {
      x: registers[2 * n] | ((registers[0x10] & bit) !== 0 ? 0x100 : 0),
      y: registers[2 * n + 1],
      pointer,
      dataAddress: bankBase + pointer * 64,
      enabled: (registers[0x15] & bit) !== 0,
      dma: (dma & bit) !== 0,
      display: (display & bit) !== 0,
      mc: w.c64GetSpriteMc(n),
      mcbase: w.c64GetSpriteMcbase(n),
      expandX: (registers[0x1d] & bit) !== 0,
      expandY: (registers[0x17] & bit) !== 0,
      expFlop: w.c64GetSpriteExpFlop(n) !== 0,
      multicolour: (registers[0x1c] & bit) !== 0,
      behind: (registers[0x1b] & bit) !== 0,
      colour: registers[0x27 + n] & 0x0f
    };
  });
  return {
    chip,
    chipName: C64_VIC_CHIP_NAMES[chip] ?? `#${chip}`,
    cyclesPerLine: w.c64GetScreenWidth() / 8,
    linesPerFrame: w.c64GetScreenHeight(),
    line: w.c64GetRasterLine(),
    cycle,
    x: w.c64GetCycleX(cycle),
    rasterCompare: w.c64GetVicRasterCompare(),
    registers,
    display: (flags & C64_VIC_FLAG_DISPLAY) !== 0,
    badline: (flags & C64_VIC_FLAG_BADLINE) !== 0,
    baLow: (flags & C64_VIC_FLAG_BA_LOW) !== 0,
    aecLow: (flags & C64_VIC_FLAG_AEC_LOW) !== 0,
    mainBorder: (flags & C64_VIC_FLAG_MAIN_BORDER) !== 0,
    verticalBorder: (flags & C64_VIC_FLAG_VERTICAL_BORDER) !== 0,
    irq: (flags & C64_VIC_FLAG_IRQ) !== 0,
    lightPenArmed: (flags & C64_VIC_FLAG_LP_ARMED) !== 0,
    vc: w.c64GetVicVc(),
    vcBase: w.c64GetVicVcBase(),
    rc: w.c64GetVicRc(),
    vmli: w.c64GetVicVmli(),
    mode,
    modeId: C64_VIC_MODE_IDS[mode],
    den: (d011 & 0x10) !== 0,
    rsel: (d011 & 0x08) !== 0,
    csel: (d016 & 0x08) !== 0,
    yscroll: d011 & 7,
    xscroll: d016 & 7,
    bank,
    bankBase,
    screenAddress: bankBase + (d018 >> 4) * 0x400,
    charAddress: bankBase + charOffset,
    charRom: (bank & 1) === 0 && charOffset >= 0x1000 && charOffset < 0x2000,
    bitmapAddress: bankBase + (d018 & 0x08) * 0x400,
    sprites,
    irqLatch: registers[0x19] & 0x0f,
    irqMask: registers[0x1a] & 0x0f,
    spriteCollisions: registers[0x1e],
    backgroundCollisions: registers[0x1f],
    lightPenX: registers[0x13],
    lightPenY: registers[0x14],
    border: registers[0x20] & 0x0f,
    backgrounds: [0x21, 0x22, 0x23, 0x24].map((r) => registers[r] & 0x0f),
    spriteMulticolours: [0x25, 0x26].map((r) => registers[r] & 0x0f),
    paletteRgb: Array.from({ length: 16 }, (_, i) => palette[i] >>> 0),
    frames: w.c64GetFrames()
  };
}

// ================================================================================================
// The CIAs and the SID (step 7j)

/** `c64GetCiaField`'s field numbers (`c64.c`); keep the two lists in step */
export const C64_CIA_F = {
  pra: 0,
  prb: 1,
  ddra: 2,
  ddrb: 3,
  portA: 4,
  portB: 5,
  taCounter: 6,
  taLatch: 7,
  taCr: 8,
  tbCounter: 9,
  tbLatch: 10,
  tbCr: 11,
  icr: 12,
  mask: 13,
  irq: 14,
  tod: 15,
  alarm: 19,
  todStopped: 23,
  todLatched: 24,
  sdr: 25,
  sdrBits: 26,
  newModel: 27,
  taToggle: 28,
  tbToggle: 29
} as const;

/** `c64GetSidField`'s field numbers for a voice (0-2) and for the chip (voice index 3) */
export const C64_SID_VOICE_F = {
  freq: 0,
  pw: 1,
  control: 2,
  attackDecay: 3,
  sustainRelease: 4,
  envelope: 5,
  state: 6,
  waveform: 7,
  accumulator: 8
} as const;
export const C64_SID_CHIP_F = { model: 0, cutoff: 1, resFilt: 2, modeVol: 3 } as const;

/** What a timer counts (CRA bit 5; CRB bits 5-6) */
export type C64CiaTimerSource = "phi2" | "cnt" | "timerA" | "timerACnt";

export type C64CiaTimer = {
  counter: number;
  latch: number;
  /** The control register as written (without the force-load strobe) */
  cr: number;
  running: boolean;
  oneShot: boolean;
  /** The underflow appears on PB6 (timer A) or PB7 (timer B), as a toggle or a pulse */
  pbOn: boolean;
  toggleMode: boolean;
  toggle: boolean;
  source: C64CiaTimerSource;
};

export type C64CiaDebugState = {
  /** 1 or 2 */
  number: number;
  /** "6526" or "6526A" */
  model: string;
  pra: number;
  prb: number;
  ddra: number;
  ddrb: number;
  /** The port pins as a read sees them (outputs, pull-ups and what pulls them low) */
  portA: number;
  portB: number;
  timerA: C64CiaTimer;
  timerB: C64CiaTimer;
  /** The ICR's source flags (TA, TB, ALRM, SP, FLG) and the mask; the /IRQ (CIA 2: /NMI) output */
  icr: number;
  mask: number;
  irq: boolean;
  /** BCD tenths, seconds, minutes, hours (bit 7 = PM), and the alarm in the same form */
  tod: number[];
  alarm: number[];
  todText: string;
  alarmText: string;
  todStopped: boolean;
  todLatched: boolean;
  /** CRA bit 7: the TOD counts 50 Hz ticks (set) or 60 Hz */
  tod50Hz: boolean;
  sdr: number;
  /** CRA bit 6: the serial port shifts out */
  sdrOutput: boolean;
  /** CNT edges left for the byte being shifted out (0 = idle) */
  sdrBits: number;
};

const bcd = (value: number) => `${(value >> 4) & 0x0f}${value & 0x0f}`;

/** A TOD's BCD bytes (tenths, seconds, minutes, hours with PM in bit 7) as "h:mm:ss.t AM" */
export function c64TodText(t: readonly number[]): string {
  const hours = t[3] & 0x1f;
  const h = ((hours >> 4) & 1) * 10 + (hours & 0x0f);
  return `${h}:${bcd(t[2] & 0x7f)}:${bcd(t[1] & 0x7f)}.${t[0] & 0x0f} ${t[3] & 0x80 ? "PM" : "AM"}`;
}

function readTimer(cr: number, counter: number, latch: number, toggle: number, isB: boolean): C64CiaTimer {
  const sources: C64CiaTimerSource[] = ["phi2", "cnt", "timerA", "timerACnt"];
  return {
    counter,
    latch,
    cr,
    running: (cr & 0x01) !== 0,
    oneShot: (cr & 0x08) !== 0,
    pbOn: (cr & 0x02) !== 0,
    toggleMode: (cr & 0x04) !== 0,
    toggle: toggle !== 0,
    source: isB ? sources[(cr >> 5) & 3] : sources[(cr >> 5) & 1]
  };
}

/** Reads CIA `index` (0 = CIA 1, 1 = CIA 2) without side effects */
export function readC64CiaDebugState(w: Exports, index: number): C64CiaDebugState {
  const f = (field: number) => w.c64GetCiaField(index, field) >>> 0;
  const taCr = f(C64_CIA_F.taCr);
  const tod = [0, 1, 2, 3].map((i) => f(C64_CIA_F.tod + i));
  const alarm = [0, 1, 2, 3].map((i) => f(C64_CIA_F.alarm + i));
  return {
    number: index + 1,
    model: f(C64_CIA_F.newModel) ? "6526A" : "6526",
    pra: f(C64_CIA_F.pra),
    prb: f(C64_CIA_F.prb),
    ddra: f(C64_CIA_F.ddra),
    ddrb: f(C64_CIA_F.ddrb),
    portA: f(C64_CIA_F.portA),
    portB: f(C64_CIA_F.portB),
    timerA: readTimer(taCr, f(C64_CIA_F.taCounter), f(C64_CIA_F.taLatch), f(C64_CIA_F.taToggle), false),
    timerB: readTimer(f(C64_CIA_F.tbCr), f(C64_CIA_F.tbCounter), f(C64_CIA_F.tbLatch), f(C64_CIA_F.tbToggle), true),
    icr: f(C64_CIA_F.icr),
    mask: f(C64_CIA_F.mask),
    irq: f(C64_CIA_F.irq) !== 0,
    tod,
    alarm,
    todText: c64TodText(tod),
    alarmText: c64TodText(alarm),
    todStopped: f(C64_CIA_F.todStopped) !== 0,
    todLatched: f(C64_CIA_F.todLatched) !== 0,
    tod50Hz: (taCr & 0x80) !== 0,
    sdr: f(C64_CIA_F.sdr),
    sdrOutput: (taCr & 0x40) !== 0,
    sdrBits: f(C64_CIA_F.sdrBits)
  };
}

/** The envelope's states (`sid.c`, SID_ATTACK...) */
export type C64SidEnvelopeState = "attack" | "decaySustain" | "release";

export type C64SidVoice = {
  freq: number;
  /** The oscillator's frequency: freq × the clock / 2^24 */
  frequencyHz: number;
  /** 12 bits, and the duty cycle in percent */
  pw: number;
  pulsePercent: number;
  control: number;
  gate: boolean;
  sync: boolean;
  ring: boolean;
  test: boolean;
  triangle: boolean;
  sawtooth: boolean;
  pulse: boolean;
  noise: boolean;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** The envelope counter (0-255) and its state */
  envelope: number;
  envelopeState: C64SidEnvelopeState;
  /** The 12-bit waveform output */
  waveform: number;
};

export type C64SidDebugState = {
  /** "6581" or "8580" */
  model: string;
  voices: C64SidVoice[];
  /** The 11-bit cutoff, the resonance (0-15), the voices routed through the filter (bits 0-3: 1, 2, 3, EXT) */
  cutoff: number;
  resonance: number;
  filterRouting: number;
  lowPass: boolean;
  bandPass: boolean;
  highPass: boolean;
  /** 3OFF: voice 3 is off the output (unless it goes through the filter) */
  voice3Off: boolean;
  volume: number;
  /** What a read of $D41B (OSC3) and $D41C (ENV3) returns */
  osc3: number;
  env3: number;
};

const ENVELOPE_STATES: C64SidEnvelopeState[] = ["attack", "decaySustain", "release"];

/** Reads the SID without side effects; the frequencies in Hz come from the CPU clock (`c64GetCpuHz`) */
export function readC64SidDebugState(w: Exports): C64SidDebugState {
  const clockHz = w.c64GetCpuHz() >>> 0;
  const voices = [0, 1, 2].map((v): C64SidVoice => {
    const f = (field: number) => w.c64GetSidField(v, field) >>> 0;
    const freq = f(C64_SID_VOICE_F.freq);
    const pw = f(C64_SID_VOICE_F.pw) & 0x0fff;
    const control = f(C64_SID_VOICE_F.control);
    const ad = f(C64_SID_VOICE_F.attackDecay);
    const sr = f(C64_SID_VOICE_F.sustainRelease);
    return {
      freq,
      frequencyHz: (freq * clockHz) / 0x1000000,
      pw,
      pulsePercent: (pw / 4095) * 100,
      control,
      gate: (control & 0x01) !== 0,
      sync: (control & 0x02) !== 0,
      ring: (control & 0x04) !== 0,
      test: (control & 0x08) !== 0,
      triangle: (control & 0x10) !== 0,
      sawtooth: (control & 0x20) !== 0,
      pulse: (control & 0x40) !== 0,
      noise: (control & 0x80) !== 0,
      attack: ad >> 4,
      decay: ad & 0x0f,
      sustain: sr >> 4,
      release: sr & 0x0f,
      envelope: f(C64_SID_VOICE_F.envelope),
      envelopeState: ENVELOPE_STATES[f(C64_SID_VOICE_F.state)] ?? "release",
      waveform: f(C64_SID_VOICE_F.waveform) & 0x0fff
    };
  });
  const chip = (field: number) => w.c64GetSidField(3, field) >>> 0;
  const resFilt = chip(C64_SID_CHIP_F.resFilt);
  const modeVol = chip(C64_SID_CHIP_F.modeVol);
  return {
    model: chip(C64_SID_CHIP_F.model) ? "8580" : "6581",
    voices,
    cutoff: chip(C64_SID_CHIP_F.cutoff) & 0x7ff,
    resonance: resFilt >> 4,
    filterRouting: resFilt & 0x0f,
    lowPass: (modeVol & 0x10) !== 0,
    bandPass: (modeVol & 0x20) !== 0,
    highPass: (modeVol & 0x40) !== 0,
    voice3Off: (modeVol & 0x80) !== 0,
    volume: modeVol & 0x0f,
    osc3: voices[2].waveform >> 4,
    env3: voices[2].envelope
  };
}

// ================================================================================================
// Drive 8 (step 7k)

/** `c64GetViaField`'s field numbers (`c64.c`); keep the two lists in step */
export const C64_VIA_F = {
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

/** `c64GetDriveField`'s field numbers (`c64.c`) */
export const C64_DRIVE_F = {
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
export const C64_DRIVE_REV = 3_200_000;

/** The disk-change sequence on the write-protect sensor (`drive1541.c`, DRIVE1541_SENSE_*) */
export type C64DriveSense = "none" | "detach" | "between" | "attach";

/** What timer 1 does after an underflow (ACR bits 6-7) */
export type C64ViaT1Mode = "oneShot" | "continuous" | "oneShotPb7" | "squareWave";

/** The shift register's mode (ACR bits 2-4) */
export const C64_VIA_SR_MODES = [
  "off",
  "inT2",
  "inPhi2",
  "inCb1",
  "outFreeT2",
  "outT2",
  "outPhi2",
  "outCb1"
] as const;
export type C64ViaSrMode = (typeof C64_VIA_SR_MODES)[number];

export type C64ViaDebugState = {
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
  t1Mode: C64ViaT1Mode;
  /** Timer 2: the counter, its latch's low byte; it counts PB6 pulses rather than φ2 */
  t2Counter: number;
  t2LatchLow: number;
  t2Pulses: boolean;
  acr: number;
  pcr: number;
  /** PA and PB latch their pins on a CA1/CB1 edge (ACR bits 0-1) */
  paLatching: boolean;
  pbLatching: boolean;
  srMode: C64ViaSrMode;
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
export function readC64ViaDebugState(w: Exports, index: number): C64ViaDebugState {
  const f = (field: number) => w.c64GetViaField(index, field) >>> 0;
  const acr = f(C64_VIA_F.acr);
  const t1Modes: C64ViaT1Mode[] = ["oneShot", "continuous", "oneShotPb7", "squareWave"];
  return {
    number: index + 1,
    ora: f(C64_VIA_F.ora),
    orb: f(C64_VIA_F.orb),
    ddra: f(C64_VIA_F.ddra),
    ddrb: f(C64_VIA_F.ddrb),
    portA: f(C64_VIA_F.portA),
    portB: f(C64_VIA_F.portB),
    t1Counter: f(C64_VIA_F.t1Counter),
    t1Latch: f(C64_VIA_F.t1Latch),
    t1Mode: t1Modes[(acr >> 6) & 3],
    t2Counter: f(C64_VIA_F.t2Counter),
    t2LatchLow: f(C64_VIA_F.t2LatchLow),
    t2Pulses: (acr & 0x20) !== 0,
    acr,
    pcr: f(C64_VIA_F.pcr),
    paLatching: (acr & 0x01) !== 0,
    pbLatching: (acr & 0x02) !== 0,
    srMode: C64_VIA_SR_MODES[(acr >> 2) & 7],
    sr: f(C64_VIA_F.sr),
    ifr: f(C64_VIA_F.ifr),
    ier: f(C64_VIA_F.ier) & 0x7f,
    irq: f(C64_VIA_F.irq) !== 0,
    ca1: f(C64_VIA_F.ca1),
    ca2: f(C64_VIA_F.ca2),
    cb1: f(C64_VIA_F.cb1),
    cb2: f(C64_VIA_F.cb2)
  };
}

export type C64DriveDebugState = {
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
  sense: C64DriveSense;
};

/** The head's position for people: "18", or "18.5" between tracks 18 and 19 */
export const c64TrackText = (halfTrack: number) => `${(halfTrack >> 1) + 1}${halfTrack & 1 ? ".5" : ""}`;

/** Reads drive 8's head, disk and mechanics without side effects */
export function readC64DriveDebugState(w: Exports): C64DriveDebugState {
  const f = (field: number) => w.c64GetDriveField(field) >>> 0;
  const halfTrack = f(C64_DRIVE_F.halfTrack);
  const senses: C64DriveSense[] = ["none", "detach", "between", "attach"];
  return {
    attached: f(C64_DRIVE_F.attached) !== 0,
    device: f(C64_DRIVE_F.device),
    halfTrack,
    track: (halfTrack >> 1) + 1,
    halfStep: (halfTrack & 1) !== 0,
    stepperPhase: f(C64_DRIVE_F.stepperPhase),
    motor: f(C64_DRIVE_F.motor) !== 0,
    led: f(C64_DRIVE_F.led) !== 0,
    density: f(C64_DRIVE_F.density),
    sync: f(C64_DRIVE_F.sync) !== 0,
    byte: f(C64_DRIVE_F.byte),
    byteReady: f(C64_DRIVE_F.byteReady) !== 0,
    soe: f(C64_DRIVE_F.soe) !== 0,
    writeMode: f(C64_DRIVE_F.writeMode) !== 0,
    trackBits: f(C64_DRIVE_F.trackBits),
    cell: f(C64_DRIVE_F.cell),
    angle: (f(C64_DRIVE_F.angle) * 360) / C64_DRIVE_REV,
    inserted: f(C64_DRIVE_F.inserted) !== 0,
    writeProtected: f(C64_DRIVE_F.writeProtected) !== 0,
    dirtyTracks: f(C64_DRIVE_F.dirtyTracks),
    sense: senses[f(C64_DRIVE_F.sensePhase)] ?? "none"
  };
}

/** The drive panel's state: the drive and one of its VIAs */
export type C64DrivePanelState = { drive: C64DriveDebugState; via: C64ViaDebugState };
