/*
 * D64 disk images to the 1541's canonical track model (`dev/plans/commodore/DRIVE_1541.md` §4.2, §6; research
 * `dev/research/commodore/DRIVE_1541.md` §3.1-§3.3, §6.2). Klive's own code.
 *
 * A D64 holds the sectors' 256 data bytes in track order; the drive reads GCR bit streams. Each track is written as
 * DOS formats it: per sector a header SYNC, the header block, a gap, a data SYNC, the data block and a tail gap, the
 * track's length fixed by its speed zone (7692 / 7142 / 6666 / 6250 bytes at 300 RPM), the tail gaps sharing what is
 * left. The core spreads each track over one revolution (`gcr-disk.c`). Tracks sit on the whole-track half-tracks
 * (track n on half-track 2n - 2); the half-tracks between stay empty.
 *
 * Images with error bytes are read, their codes not applied yet (a later step synthesises the errors in the GCR,
 * DRIVE §6.2).
 */

/** The 4-to-5 GCR code of each nibble (DRIVE §3.2) */
export const GCR_CODES = [
  0x0a, 0x0b, 0x12, 0x13, 0x0e, 0x0f, 0x16, 0x17, 0x09, 0x19, 0x1a, 0x1b, 0x0d, 0x1d, 0x1e, 0x15
] as const;

/** The speed zone of a track (1-based): 3 for 1-17, 2 for 18-24, 1 for 25-30, 0 beyond */
export function speedZone(track: number): number {
  return track <= 17 ? 3 : track <= 24 ? 2 : track <= 30 ? 1 : 0;
}

/** Sectors per track by zone, and the track's length in bytes at 300 RPM (DRIVE §3.1) */
const SECTORS_BY_ZONE = [17, 18, 19, 21];
const TRACK_BYTES_BY_ZONE = [6250, 6666, 7142, 7692];

export function sectorsOnTrack(track: number): number {
  return SECTORS_BY_ZONE[speedZone(track)];
}

export function trackBytes(track: number): number {
  return TRACK_BYTES_BY_ZONE[speedZone(track)];
}

/** The 1541's half-tracks (track 1 to 42.5) */
export const HALF_TRACKS = 84;

/** The sizes a D64 can have: 35, 40 or 42 tracks, each with or without one error byte a sector */
function geometry(size: number): { tracks: number; errors: boolean } | undefined {
  for (const tracks of [35, 40, 42]) {
    let sectors = 0;
    for (let t = 1; t <= tracks; t++) sectors += sectorsOnTrack(t);
    if (size === sectors * 256) return { tracks, errors: false };
    if (size === sectors * 257) return { tracks, errors: true };
  }
  return undefined;
}

/** Four bytes to five GCR bytes */
export function encodeGcr(bytes: ArrayLike<number>): Uint8Array {
  if (bytes.length % 4) throw new Error("GCR encodes groups of four bytes");
  const out = new Uint8Array((bytes.length / 4) * 5);
  for (let group = 0; group < bytes.length / 4; group++) {
    // --- Eight 5-bit codes into 40 bits, MSB first
    let bits = 0n;
    for (let i = 0; i < 4; i++) {
      const byte = bytes[group * 4 + i];
      bits = (bits << 10n) | (BigInt(GCR_CODES[byte >> 4]) << 5n) | BigInt(GCR_CODES[byte & 15]);
    }
    for (let i = 0; i < 5; i++) out[group * 5 + i] = Number((bits >> BigInt(32 - i * 8)) & 0xffn);
  }
  return out;
}

const SYNC_BYTES = 5; // 40 one-bits (DRIVE §3.3)
const HEADER_GAP = 9; // $55 bytes after the header (DOS 2.6)

export type GcrDisk = {
  /** Per half-track its bytes (`bits` long), or undefined where nothing is recorded */
  halfTracks: ({ bytes: Uint8Array; bits: number } | undefined)[];
  tracks: number;
};

/** A D64 image as GCR tracks */
export function d64ToGcr(image: Uint8Array): GcrDisk {
  const shape = geometry(image.length);
  if (!shape) throw new Error(`Not a D64 image (${image.length} bytes)`);
  // --- The disk ID as the BAM records it (track 18, sector 0, $A2-$A3); every header carries it
  const bamOffset = sectorOffset(18, 0);
  const id1 = image[bamOffset + 0xa2];
  const id2 = image[bamOffset + 0xa3];
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  for (let track = 1; track <= shape.tracks; track++) {
    const bytes = buildTrack(image, track, id1, id2);
    halfTracks[(track - 1) * 2] = { bytes, bits: bytes.length * 8 };
  }
  return { halfTracks, tracks: shape.tracks };
}

/** The image offset of a sector's data */
export function sectorOffset(track: number, sector: number): number {
  let sectors = 0;
  for (let t = 1; t < track; t++) sectors += sectorsOnTrack(t);
  return (sectors + sector) * 256;
}

/** One track as DOS formats it */
function buildTrack(image: Uint8Array, track: number, id1: number, id2: number): Uint8Array {
  const sectors = sectorsOnTrack(track);
  const length = trackBytes(track);
  const out = new Uint8Array(length).fill(0x55);
  // --- What the sectors take without their tail gaps; the gaps share the rest, the first ones a byte more
  const sectorBytes = SYNC_BYTES + 10 + HEADER_GAP + SYNC_BYTES + 325;
  const spare = length - sectors * sectorBytes;
  let at = 0;
  for (let sector = 0; sector < sectors; sector++) {
    out.fill(0xff, at, at + SYNC_BYTES);
    at += SYNC_BYTES;
    const header = [0x08, sector ^ track ^ id2 ^ id1, sector, track, id2, id1, 0x0f, 0x0f];
    out.set(encodeGcr(header), at);
    at += 10 + HEADER_GAP;
    out.fill(0xff, at, at + SYNC_BYTES);
    at += SYNC_BYTES;
    const data = image.subarray(sectorOffset(track, sector), sectorOffset(track, sector) + 256);
    let checksum = 0;
    for (const byte of data) checksum ^= byte;
    const block = new Uint8Array(260);
    block[0] = 0x07;
    block.set(data, 1);
    block[257] = checksum;
    out.set(encodeGcr(block), at);
    at += 325;
    at += Math.floor(spare / sectors) + (sector < spare % sectors ? 1 : 0);
  }
  return out;
}
