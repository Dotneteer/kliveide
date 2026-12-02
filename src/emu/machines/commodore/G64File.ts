import { gcrToD64, HALF_TRACKS, speedZone, type GcrDisk } from "./D64File";

/*
 * G64 disk images (`dev/plans/commodore/DRIVE_1541.md` §6; research `dev/research/commodore/DRIVE_1541.md` §6.3, from Peter
 * Schepers' format description). Klive's own code.
 *
 * A G64 holds each half-track's GCR bytes as the head reads them: "GCR-1541", a version byte (0), the number of
 * half-track entries, the largest track's size (16 bits), then a 32-bit file offset a half-track (0 = none) and a
 * 32-bit speed entry a half-track (0-3 = the zone; a larger value points at a per-byte table, which Klive reads as the
 * track's nominal zone, as MAME does). Each track is a 16-bit length and its bytes, in a slot of the largest size.
 *
 * Klive writes it when a disk the guest wrote is no longer standard GCR (DRIVE_1541.md step 6f): every half-track
 * with flux, the speed entry its track's nominal zone. A G64 stores whole bytes: a track whose length in bits is not
 * a multiple of eight is stored with its last byte filled out, and reads back that much longer.
 */

const SIGNATURE = "GCR-1541";
/** The usual slot size (7692 bytes of zone 3, and room for a slower drive's longer track) */
const NOMINAL_TRACK_SIZE = 7928;

/** Whether the bytes are a G64 image */
export function isG64(image: Uint8Array): boolean {
  return image.length >= 12 && String.fromCharCode(...image.subarray(0, 8)) === SIGNATURE;
}

/** A G64 image as GCR tracks; throws on an image it cannot read */
export function g64ToGcr(image: Uint8Array): GcrDisk {
  if (!isG64(image)) throw new Error("Not a G64 image");
  if (image[8] !== 0) throw new Error(`Unknown G64 version ${image[8]}`);
  const entries = image[9];
  if (entries > HALF_TRACKS) throw new Error(`The G64 has ${entries} half-tracks; the 1541 has ${HALF_TRACKS}`);
  if (12 + entries * 8 > image.length) throw new Error("The G64's track table is truncated");
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  let tracks = 0;
  for (let halfTrack = 0; halfTrack < entries; halfTrack++) {
    const offset = view.getUint32(12 + halfTrack * 4, true);
    if (!offset) continue;
    if (offset + 2 > image.length) throw new Error(`Half-track ${halfTrack} lies beyond the G64's end`);
    const length = view.getUint16(offset, true);
    if (offset + 2 + length > image.length) throw new Error(`Half-track ${halfTrack} lies beyond the G64's end`);
    if (!length) continue;
    halfTracks[halfTrack] = { bytes: image.slice(offset + 2, offset + 2 + length), bits: length * 8 };
    if (!(halfTrack & 1)) tracks = halfTrack / 2 + 1;
  }
  return { halfTracks, tracks };
}

const bitAt = (bytes: Uint8Array, bit: number) => (bytes[bit >> 3] >> (7 - (bit & 7))) & 1;

/**
 * A track's bits as whole bytes, which is all a G64 can store. A track the drive wrote is rarely a whole number of
 * bytes long, and the spare bits cannot go at the end: the bitstream wraps there, and a sector lying across that point
 * would no longer decode. So the stored track starts eight bits before a SYNC, and the 1-7 spare bits are dropped from
 * the gap in front of that SYNC, which no reader decodes. A track without a SYNC is padded as it is.
 */
function wholeBytes(track: { bytes: Uint8Array; bits: number }): Uint8Array {
  const { bytes, bits } = track;
  const spare = bits & 7;
  if (!spare) return bytes.subarray(0, bits >> 3);
  // --- The first SYNC (ten 1 bits) that follows a 0 bit
  let sync = -1;
  for (let bit = 0, ones = 0; bit < bits + 10 && sync < 0; bit++) {
    if (bitAt(bytes, bit % bits)) {
      if (++ones === 10 && !bitAt(bytes, (bit - 10 + bits) % bits)) sync = (bit - 9 + bits) % bits;
    } else ones = 0;
  }
  if (sync < 0) return bytes.subarray(0, Math.ceil(bits / 8));
  const start = (sync - 8 + bits) % bits;
  const out = new Uint8Array(bits >> 3);
  for (let i = 0; i < out.length * 8; i++) if (bitAt(bytes, (start + i) % bits)) out[i >> 3] |= 0x80 >> (i & 7);
  return out;
}

/** GCR tracks as a G64 image (every half-track with flux) */
export function gcrToG64(disk: GcrDisk): Uint8Array {
  const stored = disk.halfTracks.map((track) => (track && track.bits ? wholeBytes(track) : undefined));
  const slot = Math.max(NOMINAL_TRACK_SIZE, ...stored.map((bytes) => bytes?.length ?? 0));
  const tableEnd = 12 + HALF_TRACKS * 8;
  const used = stored.filter(Boolean).length;
  const image = new Uint8Array(tableEnd + used * (2 + slot));
  const view = new DataView(image.buffer);
  image.set([...SIGNATURE].map((c) => c.charCodeAt(0)), 0);
  image[8] = 0;
  image[9] = HALF_TRACKS;
  view.setUint16(10, slot, true);
  let at = tableEnd;
  stored.forEach((bytes, halfTrack) => {
    view.setUint32(12 + HALF_TRACKS * 4 + halfTrack * 4, speedZone((halfTrack >> 1) + 1), true);
    if (!bytes) return;
    view.setUint32(12 + halfTrack * 4, at, true);
    view.setUint16(at, bytes.length, true);
    image.set(bytes, at + 2);
    at += 2 + slot;
  });
  return image;
}

/**
 * A G64's 35 tracks as a D64, when every sector decodes; otherwise undefined. A blank disk goes into the drive as a
 * G64, and once the DOS has formatted it, it is saved to its `.d64` file this way.
 */
export function g64AsD64(image: Uint8Array): Uint8Array | undefined {
  try {
    const decoded = gcrToD64(g64ToGcr(image));
    return decoded.errors.length === 0 ? decoded.image : undefined;
  } catch {
    return undefined;
  }
}
