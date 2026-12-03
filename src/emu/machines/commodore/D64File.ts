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
 * Error bytes (step 6g2, DRIVE §6.2): an image with one error byte a sector has six of its codes written into the
 * flux as the defect the DOS reports for them, the six x64sc reproduces (`D64_ERROR_CODES`); every other code is read
 * as OK, as x64sc does. The defects are Klive's own: $02 (20 READ ERROR) the header's marker is not $08; $03 (21) the
 * sector's two SYNCs are gap bytes (a whole track of them has no SYNC); $04 (22) the data block's marker is not $07;
 * $05 (23) its checksum is wrong; $09 (27) the header's checksum is wrong; $0B (29) the header carries another disk
 * ID, its checksum right.
 *
 * Back (step 6e): `gcrToD64` decodes the tracks the drive wrote into a D64's sectors, the way the DOS reads them (a
 * header after a SYNC, its data block after the next), and lists every sector it cannot read, with the error code
 * the defect maps to where it is one of the six (the data is kept where a block still decodes): a disk that is no
 * longer standard GCR cannot be saved as a D64 (the IDE offers G64 then, step 6f), unless its file has error bytes and
 * every defect has a code (`CbmDisks`). One sector's $03 decodes as $02 (its header hides in the sector before).
 * `blankDisk` is a never-formatted disk.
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

/** A track's length in bytes at 300 RPM in a speed zone (0-3) */
export function zoneTrackBytes(zone: number): number {
  return TRACK_BYTES_BY_ZONE[zone];
}

/** The 1541's half-tracks (track 1 to 42.5) */
export const HALF_TRACKS = 84;

/** The sizes a D64 can have: 35, 40 or 42 tracks, each with or without one error byte a sector */
export function d64Geometry(size: number): { tracks: number; sectors: number; errors: boolean } | undefined {
  for (const tracks of [35, 40, 42]) {
    let sectors = 0;
    for (let t = 1; t <= tracks; t++) sectors += sectorsOnTrack(t);
    if (size === sectors * 256) return { tracks, sectors, errors: false };
    if (size === sectors * 257) return { tracks, sectors, errors: true };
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

/** The error codes a D64's error bytes can carry that Klive writes into the flux (the others read as OK) */
export const D64_ERROR_CODES = [0x02, 0x03, 0x04, 0x05, 0x09, 0x0b] as const;

/** A sector's error byte that reads as OK (0 is OK too) */
export const D64_SECTOR_OK = 0x01;

const SYNC_BYTES = 5; // 40 one-bits (DRIVE §3.3)
const HEADER_GAP = 9; // $55 bytes after the header (DOS 2.6)

export type GcrDisk = {
  /** Per half-track its bytes (`bits` long), or undefined where nothing is recorded */
  halfTracks: ({ bytes: Uint8Array; bits: number } | undefined)[];
  tracks: number;
};

/** A D64 image as GCR tracks */
export function d64ToGcr(image: Uint8Array): GcrDisk {
  const shape = d64Geometry(image.length);
  if (!shape) throw new Error(`Not a D64 image (${image.length} bytes)`);
  // --- The disk ID as the BAM records it (track 18, sector 0, $A2-$A3); every header carries it
  const bamOffset = sectorOffset(18, 0);
  const id1 = image[bamOffset + 0xa2];
  const id2 = image[bamOffset + 0xa3];
  const errorBytes = shape.errors ? image.subarray(shape.sectors * 256) : undefined;
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  for (let track = 1; track <= shape.tracks; track++) {
    const codes = errorBytes?.subarray(sectorOffset(track, 0) / 256, sectorOffset(track, 0) / 256 + sectorsOnTrack(track));
    const bytes = buildTrack(image, track, id1, id2, codes);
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

/** One track as DOS formats it, each sector with the defect its error code (`codes`) asks for */
function buildTrack(image: Uint8Array, track: number, id1: number, id2: number, codes?: Uint8Array): Uint8Array {
  const sectors = sectorsOnTrack(track);
  const length = trackBytes(track);
  const out = new Uint8Array(length).fill(0x55);
  // --- What the sectors take without their tail gaps; the gaps share the rest, the first ones a byte more
  const sectorBytes = SYNC_BYTES + 10 + HEADER_GAP + SYNC_BYTES + 325;
  const spare = length - sectors * sectorBytes;
  let at = 0;
  for (let sector = 0; sector < sectors; sector++) {
    const code = codes?.[sector] ?? D64_SECTOR_OK;
    const sync = code === 0x03 ? 0x55 : 0xff;
    out.fill(sync, at, at + SYNC_BYTES);
    at += SYNC_BYTES;
    // --- $0B: another ID, both bytes inverted, so the checksum stays right
    const [hid1, hid2] = code === 0x0b ? [id1 ^ 0xff, id2 ^ 0xff] : [id1, id2];
    const header = [0x08, sector ^ track ^ hid2 ^ hid1, sector, track, hid2, hid1, 0x0f, 0x0f];
    if (code === 0x02) header[0] = 0x00;
    if (code === 0x09) header[1] ^= 0xff;
    out.set(encodeGcr(header), at);
    at += 10 + HEADER_GAP;
    out.fill(sync, at, at + SYNC_BYTES);
    at += SYNC_BYTES;
    const data = image.subarray(sectorOffset(track, sector), sectorOffset(track, sector) + 256);
    let checksum = 0;
    for (const byte of data) checksum ^= byte;
    const block = new Uint8Array(260);
    block[0] = code === 0x04 ? 0x00 : 0x07;
    block.set(data, 1);
    block[257] = code === 0x05 ? checksum ^ 0xff : checksum;
    out.set(encodeGcr(block), at);
    at += 325;
    at += Math.floor(spare / sectors) + (sector < spare % sectors ? 1 : 0);
  }
  return out;
}

/** A never-formatted disk: tracks 1-42 at their zone's length, no flux (the head reads noise) */
export function blankDisk(): GcrDisk {
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  for (let track = 1; track <= 42; track++) {
    const bytes = new Uint8Array(trackBytes(track));
    halfTracks[(track - 1) * 2] = { bytes, bits: bytes.length * 8 };
  }
  return { halfTracks, tracks: 42 };
}

const GCR_DECODE = new Map<number, number>(GCR_CODES.map((code, nibble) => [code, nibble]));

/** Five GCR bytes a group to four bytes; undefined where a code is not GCR */
export function decodeGcr(gcr: ArrayLike<number>): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  for (let at = 0; at + 5 <= gcr.length; at += 5) {
    let bits = 0n;
    for (let i = 0; i < 5; i++) bits = (bits << 8n) | BigInt(gcr[at + i]);
    for (let i = 0; i < 4; i++) {
      const high = GCR_DECODE.get(Number((bits >> BigInt(35 - i * 10)) & 0x1fn));
      const low = GCR_DECODE.get(Number((bits >> BigInt(30 - i * 10)) & 0x1fn));
      out.push(high === undefined || low === undefined ? undefined : (high << 4) | low);
    }
  }
  return out;
}

/** What follows each SYNC on a circular track, as bytes framed from the SYNC's end (at most `length` bytes each) */
function blocksAfterSyncs(track: { bytes: Uint8Array; bits: number }, length: number): number[][] {
  const bit = (i: number) => (track.bytes[(i % track.bits) >> 3] >> (7 - ((i % track.bits) & 7))) & 1;
  // --- Start after a 0, so a SYNC that wraps the track's end is seen whole, and go round once and a block more, so
  // --- the block after the first header is seen too (a sector can be found twice: the caller keeps the first)
  let start = 0;
  while (start < track.bits && bit(start)) start++;
  if (start === track.bits) return [];
  const blocks: number[][] = [];
  let ones = 0;
  for (let i = start + 1; i <= start + track.bits + (length + 20) * 8; i++) {
    if (bit(i)) {
      ones++;
      continue;
    }
    if (ones >= 10) {
      const block: number[] = [];
      for (let b = 0; b < length; b++) {
        let byte = 0;
        for (let k = 0; k < 8; k++) byte = (byte << 1) | bit(i + b * 8 + k);
        block.push(byte);
      }
      blocks.push(block);
    }
    ones = 0;
  }
  return blocks;
}

export type D64Decoded = {
  image: Uint8Array;
  /**
   * The sectors the DOS cannot read, with why, and the error code (`D64_ERROR_CODES`) where the defect is one of the
   * six; a sector without a code is not standard GCR any more
   */
  errors: { track: number; sector: number; reason: string; code?: number }[];
};

const REASONS: Record<number, string> = {
  0x02: "header not found",
  0x03: "no sync",
  0x04: "data block not found",
  0x05: "data checksum wrong",
  0x09: "header checksum wrong",
  0x0b: "disk ID mismatch"
};

type SectorRead = { data?: Uint8Array; code?: number; reason?: string };

/** One track's sectors as the DOS reads them; `id` is the disk's ID (`[id1, id2]`), when known */
function readTrack(gcr: GcrDisk["halfTracks"][number], track: number, id?: number[]): Map<number, SectorRead> {
  const sectors = sectorsOnTrack(track);
  const found = new Map<number, SectorRead>();
  const blocks = gcr && gcr.bits ? blocksAfterSyncs(gcr, 325) : [];
  if (!blocks.length) {
    for (let sector = 0; sector < sectors; sector++) found.set(sector, { code: 0x03 });
    return found;
  }
  // --- A sector's first good copy wins; else the first one seen
  const keep = (sector: number, read: SectorRead) => {
    const had = found.get(sector);
    if (!had || (had.code !== D64_SECTOR_OK && read.code === D64_SECTOR_OK)) found.set(sector, read);
  };
  const defined = (bytes: (number | undefined)[]) => bytes.every((b) => b !== undefined);
  let pending: { sector: number; code?: number; reason?: string } | undefined;
  for (const block of blocks) {
    const bytes = decodeGcr(block);
    const fields = bytes.slice(1, 6);
    const checksumOk = defined(fields) && bytes[1] === (bytes[2]! ^ bytes[3]! ^ bytes[4]! ^ bytes[5]!);
    const ownSector = defined(fields) && bytes[3] === track && bytes[2]! < sectors;
    if (bytes[0] === 0x08) {
      if (!ownSector) {
        pending = undefined;
        if (defined(fields) && bytes[3] === track) keep(bytes[2]!, { reason: "header not readable" });
        continue;
      }
      const idOk = !id || (bytes[5] === id[0] && bytes[4] === id[1]);
      pending = { sector: bytes[2]!, code: !checksumOk ? 0x09 : !idOk ? 0x0b : D64_SECTOR_OK };
      continue;
    }
    if (pending) {
      // --- The data block after a header: its defects count only when the header read well
      const data = bytes.slice(1, 258);
      let code = pending.code;
      let reason: string | undefined;
      if (!defined(data)) {
        code = undefined;
        reason = "data block not readable";
      } else if (code === D64_SECTOR_OK) {
        let checksum = 0;
        for (let i = 0; i < 256; i++) checksum ^= data[i]!;
        code = bytes[0] !== 0x07 ? 0x04 : checksum !== data[256] ? 0x05 : D64_SECTOR_OK;
      }
      keep(pending.sector, {
        data: defined(data) ? Uint8Array.from(data.slice(0, 256) as number[]) : undefined,
        code,
        reason
      });
      pending = undefined;
      continue;
    }
    // --- A header but for its marker ($02)
    pending = bytes[0] !== 0x07 && checksumOk && ownSector ? { sector: bytes[2]!, code: 0x02 } : undefined;
  }
  // --- A header with no data block after it, or none at all, is a header the DOS does not find
  for (let sector = 0; sector < sectors; sector++) if (!found.has(sector)) found.set(sector, { code: 0x02 });
  return found;
}

/** The tracks back to a D64 (35 tracks, or 40 / 42 when `tracks` says so) */
export function gcrToD64(disk: GcrDisk, tracks = 35): D64Decoded {
  let sectors = 0;
  for (let t = 1; t <= tracks; t++) sectors += sectorsOnTrack(t);
  const image = new Uint8Array(sectors * 256);
  const errors: D64Decoded["errors"] = [];
  // --- The DOS takes the disk's ID from a header on track 18 when it initialises: the one most of them carry
  const id = diskId(disk);
  for (let track = 1; track <= tracks; track++) {
    const read = readTrack(disk.halfTracks[(track - 1) * 2], track, id);
    for (let sector = 0; sector < sectorsOnTrack(track); sector++) {
      const { data, code, reason } = read.get(sector)!;
      if (data) image.set(data, sectorOffset(track, sector));
      if (code !== D64_SECTOR_OK) {
        errors.push(code === undefined ? { track, sector, reason: reason! } : { track, sector, reason: REASONS[code], code });
      }
    }
  }
  return { image, errors };
}

/** The ID (`[id1, id2]`) most of track 18's good headers carry */
function diskId(disk: GcrDisk): number[] | undefined {
  const gcr = disk.halfTracks[34];
  if (!gcr || !gcr.bits) return undefined;
  const counts = new Map<number, number>();
  for (const block of blocksAfterSyncs(gcr, 10)) {
    const b = decodeGcr(block);
    if (b[0] !== 0x08 || b.slice(1, 6).some((x) => x === undefined) || b[3] !== 18) continue;
    if (b[1] !== (b[2]! ^ b[3]! ^ b[4]! ^ b[5]!)) continue;
    const key = (b[5]! << 8) | b[4]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: number | undefined;
  for (const [key, count] of counts) if (best === undefined || count > counts.get(best)!) best = key;
  return best === undefined ? undefined : [best >> 8, best & 0xff];
}
