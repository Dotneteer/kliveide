import { HALF_TRACKS, zoneTrackBytes, type GcrDisk } from "./D64File";

/*
 * NIB disk images (MNIB / nibtools raw reads), read only (`dev/plans/commodore/DRIVE_1541.md` §6, step 6g4; research
 * `dev/research/commodore/DRIVE_1541.md` §6.4). Klive's own code, from the format's facts.
 *
 * A NIB is "MNIB-1541-RAW", a 256-byte header whose table from $10 lists the stored tracks as (half-track, density)
 * pairs, then 8192 bytes per stored track in the table's order: the bytes the drive read, from wherever the head
 * happened to be, for more than one revolution. Klive keeps one revolution of each: the length (within 10% of the
 * density's nominal track) at which the bytes repeat best, started just before the first SYNC, so the splice falls
 * in the gap in front of it (Klive's own rule; nibtools' `nibconv` has its own heuristics). The table's half-track
 * numbers count from 2 (track 1), as nibtools stores them; a table of whole tracks (an odd number in it, none above
 * 42) is read as one. NBZ (a compressed NIB) is not read yet.
 *
 * Klive does not write NIB: a written disk is offered as a G64 (`cbm-disk-save.ts`).
 */

const SIGNATURE = "MNIB-1541-RAW";
const HEADER = 256;
const TRACK_SLOT = 8192;

/** Whether the bytes are a NIB image */
export function isNib(image: Uint8Array): boolean {
  return image.length >= HEADER && String.fromCharCode(...image.subarray(0, SIGNATURE.length)) === SIGNATURE;
}

/** The (half-track index from 0, zone) of each stored track, in the file's order */
function trackTable(image: Uint8Array): { halfTrack: number; zone: number }[] {
  const entries: [number, number][] = [];
  for (let at = 0x10; at + 1 < HEADER && image[at]; at += 2) entries.push([image[at], image[at + 1]]);
  const wholeTracks = entries.some(([n]) => n & 1) && entries.every(([n]) => n <= 42);
  return entries.map(([n, density]) => ({ halfTrack: wholeTracks ? (n - 1) * 2 : n - 2, zone: density & 3 }));
}

/** One revolution of a raw read: its start and length */
export function findRevolution(read: Uint8Array, nominal: number): { start: number; length: number } {
  // --- Start two bytes before the first SYNC byte that follows a gap byte, so the splice falls in the gap
  let start = 0;
  for (let i = 1; i < read.length; i++) {
    if (read[i] === 0xff && read[i - 1] !== 0xff) {
      start = Math.max(0, i - 2);
      break;
    }
  }
  let best = Math.min(nominal, read.length - start);
  let bestMatch = -1;
  const lowest = Math.floor(nominal * 0.9);
  const highest = Math.min(Math.ceil(nominal * 1.1), read.length - start - 16);
  for (let length = lowest; length <= highest; length++) {
    const window = Math.min(512, read.length - start - length);
    let match = 0;
    for (let i = 0; i < window; i++) if (read[start + i] === read[start + length + i]) match++;
    // --- The shortest period wins a tie (a repeat of a repeat is a multiple)
    if (match / window > bestMatch + 1e-9) {
      bestMatch = match / window;
      best = length;
    }
  }
  return { start, length: best };
}

/** A NIB image as GCR tracks; throws on an image it cannot read */
export function nibToGcr(image: Uint8Array): GcrDisk {
  if (!isNib(image)) throw new Error("Not a NIB image");
  const table = trackTable(image);
  if (image.length < HEADER + table.length * TRACK_SLOT) throw new Error("The NIB is truncated");
  const halfTracks: GcrDisk["halfTracks"] = new Array(HALF_TRACKS).fill(undefined);
  let tracks = 0;
  table.forEach(({ halfTrack, zone }, n) => {
    if (halfTrack < 0 || halfTrack >= HALF_TRACKS) return;
    const read = image.subarray(HEADER + n * TRACK_SLOT, HEADER + (n + 1) * TRACK_SLOT);
    if (read.every((b) => b === 0)) return;
    const { start, length } = findRevolution(read, zoneTrackBytes(zone));
    const bytes = read.slice(start, start + length);
    halfTracks[halfTrack] = { bytes, bits: bytes.length * 8 };
    if (!(halfTrack & 1)) tracks = Math.max(tracks, halfTrack / 2 + 1);
  });
  return { halfTracks, tracks };
}
