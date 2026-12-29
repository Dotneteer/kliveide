import { cbmViaDebugState, type CbmViaDebugState } from "../cbmViaState";
import { VIC20_CHIP_6561, VIC20_TIMINGS } from "./vic20MachineInfo";

/*
 * The VIC's and the two VIAs' state for the IDE's chip panels and the tests (`dev/plans/commodore/VIC20.md`, step 9l),
 * read from the core's exports without side effects.
 */

type Exports = Record<
  | "vic20GetVicField"
  | "vic20GetMachineViaField"
  | "vic20GetRasterLine"
  | "vic20GetRasterCycle"
  | "vic20GetFrames"
  | "vic20GetCpuHz"
  | "vic20Peek",
  (...args: number[]) => number
>;

/** `vic6561GetField`'s field numbers (`vic6561.c`); keep the two lists in step */
export const VIC20_VIC_F = {
  chip: 0,
  window: 1,
  columns: 2,
  rowsLeft: 3,
  charLine: 4,
  rowStart: 5,
  fetching: 6,
  fetches: 7,
  code: 8,
  codeColour: 9,
  bus: 10,
  halfField: 11,
  penTaken: 12,
  penLow: 13
} as const;

/** The text window in this field (`VIC6561_WINDOW_*`): its first line is still to come, or it is open, or done */
export const VIC20_WINDOW_STATES = ["waits", "closed", "open", "runs", "spills"] as const;
export type Vic20WindowState = (typeof VIC20_WINDOW_STATES)[number];

/** One of the three voices, or the noise */
export type Vic20Voice = {
  /** The 7-bit value and the on bit of `$900A` + n */
  value: number;
  on: boolean;
  /** A voice's tone; the noise's shift rate */
  frequencyHz: number;
};

export type Vic20VicDebugState = {
  /** "6560" (NTSC) or "6561" (PAL) */
  chipName: string;
  cyclesPerLine: number;
  linesPerFrame: number;
  /** The beam: the raster register and the cycle in its line, both from 0 */
  line: number;
  cycle: number;
  frames: number;
  interlace: boolean;
  /** NTSC: this field started in the middle of a line */
  halfField: boolean;
  /** $9000-$900F as a read returns them */
  registers: number[];
  // --- The text window as the registers ask for it
  originX: number;
  originY: number;
  columns: number;
  rows: number;
  /** Characters of 8 × 16 dots */
  tall: boolean;
  // --- And as the VIC goes through it
  window: Vic20WindowState;
  rowsLeft: number;
  charLine: number;
  rowStart: number;
  fetching: boolean;
  /** The characters whose code was read in this line */
  fetched: number;
  code: number;
  codeColour: number;
  bus: number;
  // --- CPU addresses
  screenAddress: number;
  colourAddress: number;
  charAddress: number;
  /** The character base is in the character ROM */
  charRom: boolean;
  // --- Colours
  background: number;
  border: number;
  auxiliary: number;
  /** `$900F` bit 3 clear: every hi-res character shows reversed */
  reversed: boolean;
  /** The 16 colours as RGBA (the machine's palette) */
  paletteRgb: number[];
  // --- Sound: the low, middle and high voice, the noise
  voices: Vic20Voice[];
  volume: number;
  // --- The control port's inputs
  lightPenX: number;
  lightPenY: number;
  lightPenTaken: boolean;
  lightPenLow: boolean;
  paddleX: number;
  paddleY: number;
};

/** The CPU's address of the VIC's 14-bit one: its lower half is $8000-$9FFF, its upper $0000-$1FFF */
export const vicToCpuAddress = (address: number) => (address & 0x2000 ? address & 0x1fff : 0x8000 | (address & 0x1fff));

/** Cycles of one step of the low, middle and high voice's counter, and of the noise's (`vic20-audio.c`) */
const VOICE_DIVIDERS = [16, 8, 4, 2];
/** The steps of a voice's ring in one period of its tone */
const RING_STEPS = 16;
const NOISE = 3;

function readVoice(n: number, register: number, clockHz: number): Vic20Voice {
  const value = register & 0x7f;
  const steps = value === 0x7f ? 128 : 127 - value;
  const rate = clockHz / (VOICE_DIVIDERS[n] * steps);
  return { value, on: (register & 0x80) !== 0, frequencyHz: n === NOISE ? rate : rate / RING_STEPS };
}

/** Reads the VIC's state; `palette` is the machine's (16 RGBA words) */
export function readVic20VicDebugState(w: Exports, palette: ArrayLike<number>): Vic20VicDebugState {
  const f = (field: number) => w.vic20GetVicField(field) >>> 0;
  // --- The core keeps the raster bit, the pen and the paddles apart from the registers as written
  const registers = Array.from({ length: 16 }, (_, i) => w.vic20Peek(0x9000 + i) & 0xff);
  const pal = f(VIC20_VIC_F.chip) === VIC20_CHIP_6561;
  const timing = pal ? VIC20_TIMINGS.pal : VIC20_TIMINGS.ntsc;
  const matrix = ((registers[5] & 0xf0) << 6) | ((registers[2] & 0x80) << 2);
  const charAddress = vicToCpuAddress((registers[5] & 0x0f) << 10);
  const clockHz = w.vic20GetCpuHz();
  return {
    chipName: pal ? "6561" : "6560",
    cyclesPerLine: timing.cyclesPerLine,
    linesPerFrame: timing.lines,
    line: w.vic20GetRasterLine(),
    cycle: w.vic20GetRasterCycle(),
    frames: w.vic20GetFrames(),
    interlace: (registers[0] & 0x80) !== 0,
    halfField: f(VIC20_VIC_F.halfField) !== 0,
    registers,
    originX: registers[0] & 0x7f,
    originY: registers[1],
    columns: registers[2] & 0x7f,
    rows: (registers[3] >> 1) & 0x3f,
    tall: (registers[3] & 1) !== 0,
    window: VIC20_WINDOW_STATES[f(VIC20_VIC_F.window)] ?? "waits",
    rowsLeft: f(VIC20_VIC_F.rowsLeft),
    charLine: f(VIC20_VIC_F.charLine),
    rowStart: f(VIC20_VIC_F.rowStart),
    fetching: f(VIC20_VIC_F.fetching) !== 0,
    // --- Every other fetch reads a code
    fetched: (f(VIC20_VIC_F.fetches) + 1) >> 1,
    code: f(VIC20_VIC_F.code),
    codeColour: f(VIC20_VIC_F.codeColour),
    bus: f(VIC20_VIC_F.bus),
    screenAddress: vicToCpuAddress(matrix),
    colourAddress: 0x9400 | (matrix & 0x3ff),
    charAddress,
    charRom: charAddress >= 0x8000 && charAddress < 0x9000,
    background: registers[0xf] >> 4,
    border: registers[0xf] & 7,
    auxiliary: registers[0xe] >> 4,
    reversed: (registers[0xf] & 8) === 0,
    paletteRgb: Array.from({ length: 16 }, (_, i) => palette[i] >>> 0),
    voices: [0, 1, 2, 3].map((n) => readVoice(n, registers[0xa + n], clockHz)),
    volume: registers[0xe] & 0x0f,
    lightPenX: registers[6],
    lightPenY: registers[7],
    lightPenTaken: f(VIC20_VIC_F.penTaken) !== 0,
    lightPenLow: f(VIC20_VIC_F.penLow) !== 0,
    paddleX: registers[8],
    paddleY: registers[9]
  };
}

/** Reads the VIC-20's VIA `index` (0 = VIA 1, $9110; 1 = VIA 2, $9120) */
export function readVic20ViaDebugState(w: Exports, index: number): CbmViaDebugState {
  return cbmViaDebugState(index, (n, field) => w.vic20GetMachineViaField(n, field));
}
