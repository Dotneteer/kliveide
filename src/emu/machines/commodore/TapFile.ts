/*
 * Commodore TAP tape images (`dev/plans/commodore/C64.md` §7, IDE_INTEGRATION.md step 7m; research
 * `dev/research/commodore/C64_SYSTEM.md` §6.2, §6.4). Klive's own code.
 *
 * A TAP is a 20-byte header ("C64-TAPE-RAW", the version, the platform, the video standard, the data's length)
 * and pulse data: a byte is a pulse's length in units of 8 cycles; $00 is a pulse longer than 255 of them (v0:
 * its length unknown; v1: three bytes, little-endian, give it in cycles). Version 2 (half-waves, the C16's) is
 * refused, and so is a tape of another platform than the machine's (0 C64, 1 VIC-20): `cbm-tape.c` plays v0 and v1.
 *
 * The KERNAL's format at pulse level: three pulse lengths, short, medium and long; a bit is two pulses (0 = S M,
 * 1 = M S), a byte is a marker (L M), eight bits from bit 0 and an odd parity bit. A block is a leader of shorts, a
 * countdown ($89-$81 before the first copy, $09-$01 before the repeat), the payload and an XOR checksum; the first
 * copy ends with L S, the repeat follows after 79 more shorts. A file is a 192-byte header block (type, start, end,
 * the 16-byte name, padding) and the data block. `decodeCbmTape` reads it back; `kernalTape` writes a PRG in it
 * the way the KERNAL's own SAVE writes it on Klive's core (`test/c64-hw/tape.test.ts` records one and checks the
 * leaders, the gap and the layout): 27136 shorts before the header, the header's two copies, 1/3 s with no pulse
 * (the motor runs while the KERNAL sets up the data), 5376 shorts, the data's two copies. The SAVE's pulses vary
 * with the interrupts (about 382, 531 and 701 cycles); the export writes 384, 528 and 696, which a v1 TAP holds
 * exactly ($30, $42, $57).
 */

export const TAP_SIGNATURE = "C64-TAPE-RAW";
export const TAP_HEADER_LENGTH = 20;

/** The platform byte: the computer whose cycles the pulses count */
export const TAP_PLATFORM_C64 = 0;
export const TAP_PLATFORM_VIC20 = 1;

/** The cycles a second of the C64's clock, per the TAP's video byte (0 PAL, 1 NTSC, 2 old NTSC, 3 PAL-N) */
export const TAP_CLOCKS = [985248, 1022730, 1022730, 1023440] as const;

export type TapProblem = "notTap" | "version" | "platform" | "truncated";

export type TapImage = {
  version: 0 | 1;
  /** Whose Datasette it is for (`TAP_PLATFORM_*`) */
  platform: number;
  /** 0 PAL, 1 NTSC, 2 old NTSC, 3 PAL-N */
  video: number;
  /** The pulse data, without the header */
  data: Uint8Array;
};

/** Reads a `.tap` file made for `platform`'s Datasette: a TAP image, or why it is refused */
export function readTap(bytes: Uint8Array, platform = TAP_PLATFORM_C64): TapImage | TapProblem {
  if (bytes.length < TAP_HEADER_LENGTH) return "notTap";
  const signature = String.fromCharCode(...bytes.subarray(0, 12));
  if (signature !== TAP_SIGNATURE) return signature === "C16-TAPE-RAW" ? "platform" : "notTap";
  const version = bytes[12];
  if (version > 1) return "version";
  if (bytes[13] !== platform) return "platform";
  const declared = (bytes[16] | (bytes[17] << 8) | (bytes[18] << 16) | (bytes[19] << 24)) >>> 0;
  const available = bytes.length - TAP_HEADER_LENGTH;
  if (available === 0 && declared > 0) return "truncated";
  // --- A length larger than the file is common: the data the file has is played
  const length = Math.min(declared || available, available);
  return { version: version as 0 | 1, platform, video: bytes[14] & 3, data: bytes.slice(TAP_HEADER_LENGTH, TAP_HEADER_LENGTH + length) };
}

export function isTapProblem(value: TapImage | TapProblem): value is TapProblem {
  return typeof value === "string";
}

/** A `.tap` file of pulse data */
export function writeTap(
  data: Uint8Array,
  { version = 1, platform = TAP_PLATFORM_C64, video = 0 }: { version?: 0 | 1; platform?: number; video?: number } = {}
): Uint8Array {
  const file = new Uint8Array(TAP_HEADER_LENGTH + data.length);
  for (let i = 0; i < 12; i++) file[i] = TAP_SIGNATURE.charCodeAt(i);
  file[12] = version;
  file[13] = platform;
  file[14] = video;
  file[16] = data.length & 0xff;
  file[17] = (data.length >> 8) & 0xff;
  file[18] = (data.length >> 16) & 0xff;
  file[19] = (data.length >>> 24) & 0xff;
  file.set(data, TAP_HEADER_LENGTH);
  return file;
}

/** The pulses' lengths in cycles (v0's $00 as 256 x 8, as the Datasette plays it) */
export function tapPulses(data: Uint8Array, version: 0 | 1 = 1): number[] {
  const pulses: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const value = data[i];
    if (value !== 0) pulses.push(value * 8);
    else if (version === 0) pulses.push(2048);
    else {
      if (i + 3 >= data.length) break;
      pulses.push(data[i + 1] | (data[i + 2] << 8) | (data[i + 3] << 16) || 1);
      i += 3;
    }
  }
  return pulses;
}

/** Pulse data (v1) for pulses given in cycles */
export function tapData(pulses: number[]): Uint8Array {
  const out: number[] = [];
  for (const cycles of pulses) {
    if (cycles >= 8 && cycles < 256 * 8) out.push(Math.floor(cycles / 8));
    else out.push(0, cycles & 0xff, (cycles >> 8) & 0xff, (cycles >> 16) & 0xff);
  }
  return Uint8Array.from(out);
}

/** The tape's length in cycles */
export function tapDuration(image: TapImage): number {
  return tapPulses(image.data, image.version).reduce((sum, cycles) => sum + cycles, 0);
}

// --- The KERNAL's three pulses as its SAVE writes them, in cycles, and the classes a reader puts them in
// --- (`C64_SYSTEM.md` §6.2: VICE's bands, in 8-cycle units, short $24-$36, medium $37-$49, long $4A-$64)
export const KERNAL_SHORT = 384;
export const KERNAL_MEDIUM = 528;
export const KERNAL_LONG = 696;
const MEDIUM_FROM = 0x37 * 8;
const LONG_FROM = 0x4a * 8;
const LONG_TO = 0x65 * 8;

type PulseClass = "S" | "M" | "L" | "?";

function classOf(cycles: number): PulseClass {
  if (cycles < 0x24 * 8) return "?";
  if (cycles < MEDIUM_FROM) return "S";
  if (cycles < LONG_FROM) return "M";
  if (cycles < LONG_TO) return "L";
  return "?";
}

/** A block of the KERNAL's format read back: the shorts before it, its bytes, and whether its parity held */
export type CbmTapeBlock = { leader: number; bytes: number[]; parityErrors: number; ended: boolean };

/** Reads the KERNAL's blocks from pulses: each a leader, then marked bytes until L S */
export function decodeCbmTape(pulses: number[]): CbmTapeBlock[] {
  const classes = pulses.map(classOf);
  const blocks: CbmTapeBlock[] = [];
  let i = 0;
  let leader = 0;
  let block: CbmTapeBlock | undefined;
  const bitAt = (at: number): number | undefined => {
    const a = classes[at];
    const b = classes[at + 1];
    if (a === "S" && b === "M") return 0;
    if (a === "M" && b === "S") return 1;
    return undefined;
  };
  while (i < classes.length) {
    const c = classes[i];
    if (c === "L" && classes[i + 1] === "M") {
      // --- A byte: the marker, eight bits, the parity
      let value = 0;
      let ones = 0;
      let ok = true;
      for (let bit = 0; bit < 9; bit++) {
        const b = bitAt(i + 2 + bit * 2);
        if (b === undefined) {
          ok = false;
          break;
        }
        if (bit < 8) value |= b << bit;
        ones += b;
      }
      if (!ok) {
        i++;
        continue;
      }
      if (!block) {
        block = { leader, bytes: [], parityErrors: 0, ended: false };
        blocks.push(block);
      }
      block.bytes.push(value);
      if ((ones & 1) === 0) block.parityErrors++;
      i += 20;
      leader = 0;
      continue;
    }
    if (c === "L" && classes[i + 1] === "S" && block) {
      block.ended = true;
      block = undefined;
      i += 2;
      leader = 0;
      continue;
    }
    if (c === "S") leader++;
    else if (block) block = undefined;
    i++;
  }
  return blocks;
}

/** The payload of a block read back (the countdown and checksum taken off), or undefined when it does not check */
export function cbmBlockPayload(block: CbmTapeBlock): number[] | undefined {
  if (block.bytes.length < 10 || block.parityErrors) return undefined;
  const payload = block.bytes.slice(9, -1);
  const checksum = payload.reduce((sum, value) => sum ^ value, 0);
  return checksum === block.bytes[block.bytes.length - 1] ? payload : undefined;
}

/** The leaders (in shorts) the KERNAL writes: before a file's header, before its data, and before a repeat */
export const KERNAL_HEADER_LEADER = 27136;
export const KERNAL_DATA_LEADER = 5376;
export const KERNAL_REPEAT_LEADER = 79;
/** The time between a header's repeat and the data's leader, in cycles (one pulse in a v1 TAP) */
export const KERNAL_HEADER_GAP = 327128;

/**
 * A PRG in the KERNAL's format (a header block, then the program's block; each written twice), as pulse lengths in
 * cycles. The header's type is `$01` (relocatable: `LOAD` puts it at BASIC's start), as SAVE writes a BASIC program,
 * for a program at one of `basicStarts`, else `$03` (loaded at its own address)
 */
export function kernalTapePulses(prg: Uint8Array, name: string, basicStarts: readonly number[] = [0x0801]): number[] {
  const start = prg[0] | (prg[1] << 8);
  const type = basicStarts.includes(start) ? 1 : 3;
  const program = Array.from(prg.subarray(2));
  const end = start + program.length;
  const header = new Array<number>(192).fill(0x20);
  header[0] = type;
  header[1] = start & 0xff;
  header[2] = start >> 8;
  header[3] = end & 0xff;
  header[4] = (end >> 8) & 0xff;
  const petscii = petsciiName(name);
  for (let i = 0; i < 16; i++) header[5 + i] = petscii[i] ?? 0x20;

  const pulses: number[] = [];
  const shorts = (n: number) => {
    for (let i = 0; i < n; i++) pulses.push(KERNAL_SHORT);
  };
  const byte = (value: number) => {
    pulses.push(KERNAL_LONG, KERNAL_MEDIUM);
    let ones = 0;
    for (let bit = 0; bit < 8; bit++) {
      const one = (value >> bit) & 1;
      ones += one;
      pulses.push(one ? KERNAL_MEDIUM : KERNAL_SHORT, one ? KERNAL_SHORT : KERNAL_MEDIUM);
    }
    const parity = (ones & 1) ^ 1;
    pulses.push(parity ? KERNAL_MEDIUM : KERNAL_SHORT, parity ? KERNAL_SHORT : KERNAL_MEDIUM);
  };
  const copy = (payload: number[], first: boolean) => {
    for (let n = 9; n >= 1; n--) byte(first ? 0x80 | n : n);
    for (const value of payload) byte(value);
    byte(payload.reduce((sum, value) => sum ^ value, 0));
  };
  const block = (payload: number[], leader: number) => {
    shorts(leader);
    copy(payload, true);
    pulses.push(KERNAL_LONG, KERNAL_SHORT);
    shorts(KERNAL_REPEAT_LEADER);
    copy(payload, false);
  };
  block(header, KERNAL_HEADER_LEADER);
  pulses.push(KERNAL_HEADER_GAP);
  block(program, KERNAL_DATA_LEADER);
  return pulses;
}

/** A PRG as a `.tap` file (v1, PAL) in the KERNAL's format, the C64's or another machine's (`platform`) */
export function kernalTap(prg: Uint8Array, name: string, platform = TAP_PLATFORM_C64, basicStarts?: readonly number[]): Uint8Array {
  return writeTap(tapData(kernalTapePulses(prg, name, basicStarts)), { platform, video: 0 });
}

/** A file name in PETSCII's upper case (the 16 characters the header holds) */
function petsciiName(name: string): number[] {
  return Array.from(name.toUpperCase().slice(0, 16), (ch) => {
    const code = ch.charCodeAt(0);
    return code >= 0x20 && code <= 0x5f ? code : 0x20;
  });
}
