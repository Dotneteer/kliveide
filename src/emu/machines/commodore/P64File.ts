import { HALF_TRACKS, zoneTrackBytes, type GcrDisk } from "./D64File";

/*
 * P64 disk images, read only (`dev/plans/commodore/DRIVE_1541.md` §6, step 6g4; research
 * `dev/research/commodore/DRIVE_1541.md` §6.5).
 *
 * Ported to TypeScript and altered from the P64 reference implementation by Benjamin 'BeRo' Rosseaux, as VICE
 * carries it in `src/lib/p64/p64.c` (zlib licence; THIRD_PARTY_NOTICES.md): the container and its CRC32s, the range
 * decoder of the pulse streams and the pulse-to-bit conversion (`P64PulseStreamConvertToGCR`). This is an altered
 * version: only reading, in TypeScript, and the bit length of a track chosen by Klive (below).
 *
 * A P64 holds per half-track (2 = track 1 ... 85 = track 42.5) the flux reversals of one revolution as positions in
 * 1/3 200 000 of a revolution (one 16 MHz cycle at 300 RPM) with a strength. Klive's tracks are bit streams spread
 * over one revolution, so each half-track becomes one: the bit length is the speed zone whose cell length the
 * reversal intervals fit best (Klive's own rule; the reference takes it from the caller), and the reversals are
 * placed into the cells with the reference's conversion, which takes its bit clock from each reversal.
 *
 * The image's write-protect flag is not used: the IDE's own setting decides. Klive does not write P64: a written disk
 * is offered as a G64 (`cbm-disk-save.ts`).
 *
 * The reference implementation's notice (this file is an altered version of it):
 *
 * Copyright (c) 2011-2012, Benjamin Rosseaux
 *
 * This software is provided 'as-is', without any express or implied warranty. In no event will the authors be held
 * liable for any damages arising from the use of this software.
 *
 * Permission is granted to anyone to use this software for any purpose, including commercial applications, and to
 * alter it and redistribute it freely, subject to the following restrictions:
 *
 *    1. The origin of this software must not be misrepresented; you must not claim that you wrote the original
 *    software. If you use this software in a product, an acknowledgment in the product documentation would be
 *    appreciated but is not required.
 *
 *    2. Altered source versions must be plainly marked as such, and must not be misrepresented as being the original
 *    software.
 *
 *    3. This notice may not be removed or altered from any source distribution.
 */

const SIGNATURE = "P64-1541";
const SAMPLES_PER_ROTATION = 3_200_000;
const FIRST_HALF_TRACK = 2;
const LAST_HALF_TRACK = 85;

/** Whether the bytes are a P64 image */
export function isP64(image: Uint8Array): boolean {
  return image.length >= 24 && String.fromCharCode(...image.subarray(0, 8)) === SIGNATURE;
}

const CRC_TABLE = [
  0x00000000, 0x1db71064, 0x3b6e20c8, 0x26d930ac, 0x76dc4190, 0x6b6b51f4, 0x4db26158, 0x5005713c, 0xedb88320,
  0xf00f9344, 0xd6d6a3e8, 0xcb61b38c, 0x9b64c2b0, 0x86d3d2d4, 0xa00ae278, 0xbdbdf21c
];

/** The reference's CRC32 (the usual polynomial, four bits a step) */
function crc32(data: Uint8Array): number {
  if (!data.length) return 0;
  let value = 0xffffffff;
  for (const byte of data) {
    value = (value ^ byte) >>> 0;
    value = (CRC_TABLE[value & 0xf] ^ (value >>> 4)) >>> 0;
    value = (CRC_TABLE[value & 0xf] ^ (value >>> 4)) >>> 0;
  }
  return (value ^ 0xffffffff) >>> 0;
}

/** The range decoder of the pulse streams (32-bit arithmetic as the reference's) */
class RangeDecoder {
  private code = 0;
  private low = 0;
  private high = 0xffffffff;
  private at = 0;

  constructor(private readonly buffer: Uint8Array) {
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.next()) >>> 0;
  }

  private next(): number {
    return this.at < this.buffer.length ? this.buffer[this.at++] : 0;
  }

  /** One bit with the probability at `index` (12 bits), adapted by `shift` */
  bit(probabilities: Uint32Array, index: number, shift: number): number {
    const probability = probabilities[index];
    const middle = (this.low + Math.floor(((this.high - this.low) >>> 0) / 4096) * probability) >>> 0;
    let bit: number;
    if (this.code <= middle) {
      probabilities[index] = probability + ((0xfff - probability) >>> shift);
      this.high = middle;
      bit = 1;
    } else {
      probabilities[index] = probability - (probability >>> shift);
      this.low = (middle + 1) >>> 0;
      bit = 0;
    }
    while (!((this.low ^ this.high) & 0xff000000)) {
      this.low = (this.low << 8) >>> 0;
      this.high = ((this.high << 8) | 0xff) >>> 0;
      this.code = ((this.code << 8) | this.next()) >>> 0;
    }
    return bit;
  }
}

const MODEL_POSITION = 0;
const MODEL_STRENGTH = 4;
const MODEL_POSITION_FLAG = 8;
const MODEL_STRENGTH_FLAG = 9;
const MODEL_SIZES = [65536, 65536, 65536, 65536, 65536, 65536, 65536, 65536, 4, 4];

/** One half-track's pulse stream: the positions in order (a position once; the strengths are not kept) */
function readPulses(chunk: Uint8Array): number[] {
  const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  if (chunk.length < 8) throw new Error("A P64 pulse stream is truncated");
  const count = view.getUint32(0, true);
  const size = view.getUint32(4, true);
  if (!size) {
    if (count) throw new Error("A P64 pulse stream has pulses but no data");
    return [];
  }
  if (8 + size > chunk.length) throw new Error("A P64 pulse stream is truncated");
  const offsets: number[] = [];
  let total = 0;
  for (const modelSize of MODEL_SIZES) {
    offsets.push(total);
    total += modelSize;
  }
  const probabilities = new Uint32Array(total).fill(2048);
  const states = new Array<number>(MODEL_SIZES.length).fill(0);
  const decoder = new RangeDecoder(chunk.subarray(8, 8 + size));
  const readBit = (model: number) => (states[model] = decoder.bit(probabilities, offsets[model] + states[model], 4));
  const readDword = (model: number) => {
    let result = 0;
    for (let byteIndex = 0; byteIndex < 4; byteIndex++) {
      let context = 1;
      for (let bit = 7; bit >= 0; bit--) {
        const index = offsets[model + byteIndex] + (((states[model + byteIndex] << 8) | context) & 0xffff);
        context = (context << 1) | decoder.bit(probabilities, index, 4);
      }
      const value = context & 0xff;
      states[model + byteIndex] = value;
      result = (result | (value << (byteIndex * 8))) >>> 0;
    }
    return result;
  };
  const positions = new Set<number>();
  let position = 0;
  let delta = 0;
  let read = 0;
  while (read < count) {
    if (readBit(MODEL_POSITION_FLAG)) {
      delta = readDword(MODEL_POSITION);
      if (!delta) break;
    }
    position = (position + delta) >>> 0;
    if (readBit(MODEL_STRENGTH_FLAG)) readDword(MODEL_STRENGTH);
    positions.add(position % SAMPLES_PER_ROTATION);
    read++;
  }
  if (read !== count) throw new Error("A P64 pulse stream ends early");
  return [...positions].sort((a, b) => a - b);
}

/** The reversals into `bits` cells: the reference's conversion, its bit clock taken from each reversal */
export function pulsesToBits(pulses: number[], bits: number): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits / 8));
  if (!bits) return out;
  const incrementHi = Math.floor(SAMPLES_PER_ROTATION / bits);
  const incrementLo = SAMPLES_PER_ROTATION % bits;
  let current = pulses.length ? 0 : -1;
  let positionHi = current >= 0 ? (pulses[0] - 1) >>> 0 : 0;
  let positionLo = bits - 1;
  for (let cell = 0; cell < bits; cell++) {
    positionHi = (positionHi + incrementHi) >>> 0;
    positionLo += incrementLo;
    while (positionLo >= bits) {
      positionLo -= bits;
      positionHi = (positionHi + 1) >>> 0;
    }
    for (;;) {
      if (current >= 0 && pulses[current] < positionHi) {
        // --- 20 samples (1.25 us) of headroom, as the reference
        positionHi = (pulses[current] + incrementHi - 20) >>> 0;
        positionLo = incrementLo;
        current = current + 1 < pulses.length ? current + 1 : -1;
        out[cell >> 3] |= 0x80 >> (cell & 7);
      } else if (positionHi >= SAMPLES_PER_ROTATION) {
        positionHi -= SAMPLES_PER_ROTATION;
        current = pulses.length ? 0 : -1;
        continue;
      }
      break;
    }
  }
  return out;
}

/** The zone (0-3) whose cell length the intervals between reversals fit best (GCR has 1-3 cells between them) */
export function bestZone(pulses: number[]): number {
  let best = 3;
  let bestError = Infinity;
  for (let zone = 3; zone >= 0; zone--) {
    const cell = SAMPLES_PER_ROTATION / (zoneTrackBytes(zone) * 8);
    let error = 0;
    for (let i = 1; i < pulses.length; i++) {
      const cells = (pulses[i] - pulses[i - 1]) / cell;
      const nearest = Math.min(3, Math.max(1, Math.round(cells)));
      error += Math.abs(cells - nearest);
    }
    if (error < bestError) {
      bestError = error;
      best = zone;
    }
  }
  return best;
}

/** A P64 image as GCR tracks; throws on an image it cannot read */
export function p64ToGcr(image: Uint8Array): GcrDisk {
  if (!isP64(image)) throw new Error("Not a P64 image");
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (view.getUint32(8, true) !== 0) throw new Error(`Unknown P64 version ${view.getUint32(8, true)}`);
  const flags = view.getUint32(12, true);
  if (flags & 2) throw new Error("The P64 has two sides; the 1541 reads one");
  const size = view.getUint32(16, true);
  if (24 + size > image.length) throw new Error("The P64 is truncated");
  const chunks = image.subarray(24, 24 + size);
  if (crc32(chunks) !== view.getUint32(20, true)) throw new Error("The P64's checksum is wrong");
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  let tracks = 0;
  for (let at = 0; at + 12 <= chunks.length; ) {
    const signature = String.fromCharCode(...chunks.subarray(at, at + 3));
    const number = chunks[at + 3];
    const length = view.getUint32(24 + at + 4, true);
    const checksum = view.getUint32(24 + at + 8, true);
    const data = chunks.subarray(at + 12, at + 12 + length);
    at += 12 + length;
    if (data.length !== length) throw new Error("A P64 chunk is truncated");
    if (length && crc32(data) !== checksum) throw new Error("A P64 chunk's checksum is wrong");
    if (signature === "DON" && number === "E".charCodeAt(0)) break;
    if (signature !== "HTP" || !length) continue;
    const halfTrack = number & 0x7f;
    if (number & 0x80 || halfTrack < FIRST_HALF_TRACK || halfTrack > LAST_HALF_TRACK) continue;
    const pulses = readPulses(data);
    if (!pulses.length) continue;
    const zone = bestZone(pulses);
    const bits = zoneTrackBytes(zone) * 8;
    const index = halfTrack - FIRST_HALF_TRACK;
    halfTracks[index] = { bytes: pulsesToBits(pulses, bits), bits };
    if (!(index & 1)) tracks = Math.max(tracks, index / 2 + 1);
  }
  return { halfTracks, tracks };
}
