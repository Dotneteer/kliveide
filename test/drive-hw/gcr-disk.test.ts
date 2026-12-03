import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it } from "vitest";

import { d64ToGcr, encodeGcr, GCR_CODES, sectorOffset, sectorsOnTrack, speedZone } from "../../src/emu/machines/commodore/D64File";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildGcrBareWasm } = require("../../dev/scripts/build-gcr-bare-wasm.cjs");

/*
 * The 1541's read and write logic (`src/emu/machines/commodore/common/wasm/gcr-disk.c`; DRIVE_1541.md §4.2, steps 6d-6e)
 * on its bare test core: a head run lazily (`gcrAdvance`) and one run a 16 MHz reference cycle at a time (`gcrTick`),
 * each on its own copy of the disk.
 */

let x: any;
const LAZY = 0;
const TICKED = 1;
const FIELDS = ["time", "rot", "acc", "cell", "since", "noiseAt", "rng", "ue7", "uf4", "shift", "bitCount", "byte",
  "byteReady", "sync", "halfTrack", "motor", "ds", "length", "writeMode", "writeReg", "writeStartRot", "writeTicks",
  "written"];
const field = (head: number, name: string) => x.gcrBareField(head, FIELDS.indexOf(name));

beforeEach(() => {
  x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(buildGcrBareWasm().output)), {}).exports;
});

function setTrack(halfTrack: number, bytes: Uint8Array, bits = bytes.length * 8) {
  new Uint8Array(x.memory.buffer).set(bytes, x.gcrBareTrackPtr(halfTrack));
  x.gcrBareSetTrackBits(halfTrack, bits);
}

/** A reproducible generator for the random tracks (mulberry32) */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The port B value that holds the head where it is (its phase) with the motor and density given */
function portB(halfTrack: number, motor: boolean, ds: number): number {
  return (halfTrack & 3) | (motor ? 0x04 : 0) | (ds << 5);
}

describe("The lazy read logic", () => {
  it("shows the drive what the per-cycle run shows, at every drive cycle (16 reference cycles)", () => {
    const next = random(0x6d);
    const bytes = new Uint8Array(6000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = next() < 0.04 ? 0xff : next() < 0.02 ? 0 : Math.floor(next() * 256);
    setTrack(34, bytes);
    x.gcrBareInsert(1);
    x.gcrBarePowerOn();
    for (const [motor, ds] of [[true, 3], [true, 0], [false, 2], [true, 1]] as const) {
      x.gcrBareSetPortB(portB(34, motor, ds));
      for (let cycle = 0; cycle < 30000; cycle++) {
        x.gcrBareRun(16);
        for (const name of ["byte", "byteReady", "sync", "halfTrack"]) {
          if (field(LAZY, name) !== field(TICKED, name)) expect(`${name} ${field(LAZY, name)}`, `cycle ${cycle}`).toBe(`${name} ${field(TICKED, name)}`);
        }
      }
    }
  });

  it("equals the per-cycle run on random tracks, densities, steps, silences and writes", () => {
    const next = random(0x1541);
    let written = 0;
    for (let round = 0; round < 6; round++) {
      // --- Random tracks: GCR-like bytes, SYNC runs, and stretches without flux (noise)
      for (let halfTrack = 30; halfTrack < 40; halfTrack++) {
        if (next() < 0.2) {
          x.gcrBareSetTrackBits(halfTrack, 0);
          continue;
        }
        const bytes = new Uint8Array(5000 + Math.floor(next() * 3000));
        for (let i = 0; i < bytes.length; i++) {
          const kind = next();
          bytes[i] = kind < 0.05 ? 0xff : kind < 0.08 ? 0x00 : Math.floor(next() * 256);
        }
        setTrack(halfTrack, bytes, bytes.length * 8 - Math.floor(next() * 8));
      }
      x.gcrBareInsert(1);
      x.gcrBarePowerOn();
      let halfTrack = field(LAZY, "halfTrack");
      for (let step = 0; step < 400; step++) {
        const action = next();
        if (action < 0.15) {
          // --- A step inward or outward, or a new density, the motor on or off
          const move = next() < 0.5 ? 1 : 3;
          halfTrack = (halfTrack + (next() < 0.3 ? move : 0)) & 3;
          x.gcrBareSetPortB(portB(halfTrack, next() < 0.85, Math.floor(next() * 4)));
          halfTrack = field(LAZY, "halfTrack");
        } else if (action < 0.2) {
          x.gcrBareSetWriteMode(next() < 0.5 ? 1 : 0);
        } else if (action < 0.3) {
          x.gcrBareSetWriteData(next() < 0.3 ? 0xff : Math.floor(next() * 256));
        } else if (action < 0.31) {
          x.gcrBareFlush();
        } else {
          const cycles = next() < 0.1 ? 1 + Math.floor(next() * 200000) : 1 + Math.floor(next() * 400);
          x.gcrBareRun(cycles);
        }
        x.gcrBareSync();
        for (const name of FIELDS) {
          const lazy = field(LAZY, name);
          const ticked = field(TICKED, name);
          if (lazy !== ticked) expect(`${name} ${lazy}`, `round ${round} step ${step}`).toBe(`${name} ${ticked}`);
        }
        expectSameDisks(`round ${round} step ${step}`);
      }
      x.gcrBareFlush();
      expectSameDisks(`round ${round}, flushed`);
      for (let halfTrack = 26; halfTrack < 44; halfTrack++) written += x.gcrBareTrackDirty(LAZY, halfTrack);
    }
    // --- The writes went into tracks (spliced), not only into the heads
    expect(written).toBeGreaterThan(6);
  });
});

/** Both heads' disks hold the same tracks */
function expectSameDisks(where: string) {
  for (let halfTrack = 26; halfTrack < 44; halfTrack++) {
    for (const what of ["Bits", "Dirty", "Hash"]) {
      const lazy = x[`gcrBareTrack${what}`](LAZY, halfTrack);
      const ticked = x[`gcrBareTrack${what}`](TICKED, halfTrack);
      if (lazy !== ticked) expect(`${what} of ${halfTrack}: ${lazy}`, where).toBe(`${what} of ${halfTrack}: ${ticked}`);
    }
  }
}

/** The bytes the read logic frames, a drive cycle (16 reference cycles) at a time, each after a SYNC marked */
function readRevolutions(revolutions: number): (number | "sync")[] {
  const out: (number | "sync")[] = [];
  let ready = 0;
  let sync = 0;
  const cycles = (revolutions * 3200000) / 16;
  for (let i = 0; i < cycles; i++) {
    x.gcrBareAdvance(16);
    const nowSync = field(LAZY, "sync");
    if (nowSync && !sync) out.push("sync");
    sync = nowSync;
    const nowReady = field(LAZY, "byteReady");
    if (nowReady && !ready) out.push(field(LAZY, "byte"));
    ready = nowReady;
  }
  return out;
}

const DECODE = new Map(GCR_CODES.map((code, nibble) => [code, nibble]));

/** Five GCR bytes a group back to four bytes (undefined for an invalid code) */
function decodeGcr(gcr: number[]): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  for (let at = 0; at + 5 <= gcr.length; at += 5) {
    let bits = 0n;
    for (let i = 0; i < 5; i++) bits = (bits << 8n) | BigInt(gcr[at + i]);
    for (let i = 0; i < 4; i++) {
      const high = DECODE.get(Number((bits >> BigInt(35 - i * 10)) & 0x1fn));
      const low = DECODE.get(Number((bits >> BigInt(30 - i * 10)) & 0x1fn));
      out.push(high === undefined || low === undefined ? undefined : (high << 4) | low);
    }
  }
  return out;
}

/** A 35-track D64 whose every sector holds its own track and sector and a pattern */
function testImage(): Uint8Array {
  const image = new Uint8Array(174848);
  let offset = 0;
  for (let track = 1; track <= 35; track++) {
    for (let sector = 0; sector < sectorsOnTrack(track); sector++, offset += 256) {
      for (let i = 0; i < 256; i++) image[offset + i] = (i * 7 + track * 13 + sector) & 0xff;
      image[offset] = track;
      image[offset + 1] = sector;
    }
  }
  return image;
}

describe("Reading a D64's tracks", () => {
  for (const track of [1, 17, 18, 24, 25, 30, 31, 35]) {
    it(`reads every sector of track ${track} (zone ${speedZone(track)}) at its own density`, () => {
      const image = testImage();
      const disk = d64ToGcr(image);
      const halfTrack = (track - 1) * 2;
      const gcr = disk.halfTracks[halfTrack]!;
      setTrack(halfTrack, gcr.bytes, gcr.bits);
      x.gcrBareInsert(1);
      x.gcrBarePowerOn();
      // --- Step to the track (the head starts on track 18), the motor on, the zone's density
      let at = field(LAZY, "halfTrack");
      while (at !== halfTrack) {
        at += at < halfTrack ? 1 : -1;
        x.gcrBareSetPortB(portB(at, true, speedZone(track)));
      }
      x.gcrBareSetPortB(portB(at, true, speedZone(track)));
      const stream = readRevolutions(1.2);
      // --- The blocks after each SYNC
      const blocks: number[][] = [];
      for (const item of stream) {
        if (item === "sync") blocks.push([]);
        else blocks.at(-1)?.push(item);
      }
      const headers = new Set<number>();
      const data = new Set<number>();
      for (const block of blocks.slice(1)) {
        const bytes = decodeGcr(block);
        if (bytes[0] === 0x08) {
          expect(bytes[3], "the header's track").toBe(track);
          expect(bytes[1]).toBe(bytes[2]! ^ bytes[3]! ^ bytes[4]! ^ bytes[5]!);
          headers.add(bytes[2]!);
        } else if (bytes[0] === 0x07 && bytes.length >= 258) {
          const sector = bytes[2]!;
          expect(bytes[1], "the data block's track byte").toBe(track);
          let checksum = 0;
          for (let i = 1; i <= 256; i++) checksum ^= bytes[i]!;
          expect(checksum).toBe(bytes[257]);
          const offset = sectorOffset(track, sector);
          expect(bytes.slice(1, 257)).toEqual([...image.subarray(offset, offset + 256)]);
          data.add(sector);
        }
      }
      expect(headers.size).toBe(sectorsOnTrack(track));
      expect(data.size).toBe(sectorsOnTrack(track));
    });
  }

  it("frames a byte every 8 bit cells: 26, 28, 30, 32 drive cycles in zones 3 to 0", () => {
    const image = testImage();
    const disk = d64ToGcr(image);
    for (const [track, expected] of [[1, 26], [18, 28], [25, 30], [31, 32]]) {
      x.gcrBarePowerOn();
      const halfTrack = (track - 1) * 2;
      setTrack(34, disk.halfTracks[halfTrack]!.bytes); // --- under the head
      x.gcrBareInsert(1);
      x.gcrBareSetPortB(portB(34, true, speedZone(track)));
      // --- Inside a data block: the distance between BYTE READY edges, in drive cycles
      const edges: number[] = [];
      let ready = 0;
      for (let cycle = 0; cycle < 20000; cycle++) {
        x.gcrBareAdvance(16);
        const now = field(LAZY, "byteReady");
        if (now && !ready) edges.push(cycle);
        ready = now;
      }
      // --- Between two bytes of a block (a SYNC frames none: those gaps are longer than two bytes)
      const gaps = edges.slice(1).map((edge, i) => edge - edges[i]).filter((gap) => gap < expected * 2);
      const average = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      expect(Math.abs(average - expected)).toBeLessThan(0.1);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(expected - 1);
      expect(Math.max(...gaps)).toBeLessThanOrEqual(expected + 1);
    }
  });
});

describe("No flux", () => {
  it("reads noise from the read amplifier: random bits, no SYNC, different on every pass", () => {
    x.gcrBareInsert(0);
    x.gcrBarePowerOn();
    x.gcrBareSetPortB(portB(34, true, 3));
    const first = readRevolutions(0.05).filter((item) => item !== "sync");
    const second = readRevolutions(0.05).filter((item) => item !== "sync");
    expect(first.length).toBeGreaterThan(100);
    expect(new Set(first).size).toBeGreaterThan(16);
    expect(first.slice(0, 50)).not.toEqual(second.slice(0, 50));
  });

  it("starts the same noise after every power-on (Klive's generator, a fixed seed)", () => {
    x.gcrBareInsert(0);
    x.gcrBarePowerOn();
    const first = readRevolutions(0.02);
    x.gcrBarePowerOn();
    expect(readRevolutions(0.02)).toEqual(first);
  });
});

describe("The stepper", () => {
  it("moves a half-track per phase step and stops at track 1", () => {
    x.gcrBarePowerOn();
    expect(field(LAZY, "halfTrack")).toBe(34);
    let phase = 34 & 3;
    for (let i = 0; i < 4; i++) x.gcrBareSetPortB((phase = (phase + 1) & 3));
    expect(field(LAZY, "halfTrack")).toBe(38);
    for (let i = 0; i < 60; i++) x.gcrBareSetPortB((phase = (phase + 3) & 3));
    expect(field(LAZY, "halfTrack")).toBe(0);
    // --- Against the stop the phases ran ahead; the head follows once they come round to it
    x.gcrBareSetPortB(1);
    expect(field(LAZY, "halfTrack")).toBe(1);
  });

  it("does not move for the opposite phase", () => {
    x.gcrBarePowerOn();
    x.gcrBareSetPortB((34 + 2) & 3);
    expect(field(LAZY, "halfTrack")).toBe(34);
  });
});

describe("D64 images", () => {
  it("put 35 tracks on the whole-track half-tracks, each as long as its zone's", () => {
    const disk = d64ToGcr(testImage());
    expect(disk.tracks).toBe(35);
    expect(disk.halfTracks.filter(Boolean).length).toBe(35);
    expect(disk.halfTracks[1]).toBeUndefined();
    expect(disk.halfTracks[0]!.bytes.length).toBe(7692);
    expect(disk.halfTracks[34]!.bytes.length).toBe(7142);
    expect(disk.halfTracks[48]!.bytes.length).toBe(6666);
    expect(disk.halfTracks[60]!.bytes.length).toBe(6250);
  });

  it("refuses a file of another size", () => {
    expect(() => d64ToGcr(new Uint8Array(1000))).toThrow();
  });
});

/* --- Writing */

/** Puts the head on `halfTrack` with the motor on and the density given */
function seek(halfTrack: number, ds: number) {
  let at = field(LAZY, "halfTrack");
  while (at !== halfTrack) {
    at += at < halfTrack ? 1 : -1;
    x.gcrBareSetPortB(portB(at, true, ds));
  }
  x.gcrBareSetPortB(portB(at, true, ds));
}

/** The sectors of the track under the head, read over a revolution and a bit: headers and data blocks by sector */
function readSectors(): { headers: Set<number>; data: Map<number, number[]> } {
  const blocks: number[][] = [];
  for (const item of readRevolutions(1.2)) {
    if (item === "sync") blocks.push([]);
    else blocks.at(-1)?.push(item);
  }
  const headers = new Set<number>();
  const data = new Map<number, number[]>();
  let lastHeader = -1;
  for (const block of blocks.slice(1)) {
    const bytes = decodeGcr(block);
    if (bytes[0] === 0x08 && bytes[1] === (bytes[2]! ^ bytes[3]! ^ bytes[4]! ^ bytes[5]!)) {
      headers.add(bytes[2]!);
      lastHeader = bytes[2]!;
    } else if (bytes[0] === 0x07 && bytes.length >= 258 && lastHeader >= 0) {
      let checksum = 0;
      for (let i = 1; i <= 256; i++) checksum ^= bytes[i]!;
      if (checksum === bytes[257]) data.set(lastHeader, bytes.slice(1, 257) as number[]);
      lastHeader = -1;
    }
  }
  return { headers, data };
}

/** A data block's GCR bytes: $07, the data, its checksum, $00 $00 */
function dataBlockGcr(data: number[]): number[] {
  const block = [0x07, ...data, data.reduce((a, b) => a ^ b, 0), 0, 0];
  return [...encodeGcr(block)];
}

/**
 * Writes `bytes` as the DOS writes a data block: it finds the header of `sector`, lets 8 bytes of the gap pass, switches
 * to write mode and hands the write logic a byte at each BYTE READY, then switches back after the last one has gone out
 */
function writeAfterHeader(sector: number, bytes: number[]) {
  let state: "seek" | "header" | "gap" | "write" = "seek";
  let header: number[] = [];
  let count = 0;
  let sync = 0;
  let ready = 0;
  for (let cycle = 0; cycle < 400000; cycle++) {
    x.gcrBareAdvance(16);
    const nowSync = field(LAZY, "sync");
    const nowReady = field(LAZY, "byteReady");
    const syncEdge = nowSync && !sync;
    const readyEdge = nowReady && !ready;
    sync = nowSync;
    ready = nowReady;
    if (state === "seek" && syncEdge) {
      state = "header";
      header = [];
    } else if (state === "header" && readyEdge) {
      header.push(field(LAZY, "byte"));
      if (header.length === 10) {
        const decoded = decodeGcr(header);
        state = decoded[0] === 0x08 && decoded[2] === sector ? "gap" : "seek";
        count = 0;
      }
    } else if (state === "gap" && readyEdge && ++count === 8) {
      x.gcrBareSetWriteData(bytes[0]);
      x.gcrBareSetWriteMode(1);
      state = "write";
      count = 0;
    } else if (state === "write" && readyEdge) {
      // --- This boundary loaded bytes[count]; the next one takes bytes[count + 1]
      count++;
      if (count < bytes.length) x.gcrBareSetWriteData(bytes[count]);
      else if (count === bytes.length + 1) {
        x.gcrBareSetWriteMode(0);
        return;
      }
    }
  }
  throw new Error(`sector ${sector}'s header was not found`);
}

describe("Writing", () => {
  for (const track of [1, 18, 25, 31]) {
    it(`rewrites a sector's data block on track ${track} (zone ${speedZone(track)}); the other sectors keep theirs`, () => {
      const image = testImage();
      const halfTrack = (track - 1) * 2;
      const gcr = d64ToGcr(image).halfTracks[halfTrack]!;
      setTrack(halfTrack, gcr.bytes, gcr.bits);
      x.gcrBareInsert(1, 0);
      x.gcrBarePowerOn();
      seek(halfTrack, speedZone(track));
      const sector = 5;
      const fresh = Array.from({ length: 256 }, (_, i) => (i * 91 + 17) & 0xff);
      writeAfterHeader(sector, [0xff, 0xff, 0xff, 0xff, 0xff, ...dataBlockGcr(fresh)]);
      expect(x.gcrBareTrackDirty(LAZY, halfTrack)).toBe(1);
      // --- The splice keeps every written bit: the track is longer or shorter by the clocks' drift, a few bits
      expect(Math.abs(x.gcrBareTrackBits(LAZY, halfTrack) - gcr.bits)).toBeLessThan(4);
      const { headers, data } = readSectors();
      expect(headers.size).toBe(sectorsOnTrack(track));
      expect(data.size).toBe(sectorsOnTrack(track));
      for (const [s, bytes] of data) {
        const offset = sectorOffset(track, s);
        expect(bytes, `sector ${s}`).toEqual(s === sector ? fresh : [...image.subarray(offset, offset + 256)]);
      }
    });
  }

  it("changes nothing on a write-protected disk", () => {
    const image = testImage();
    const gcr = d64ToGcr(image).halfTracks[34]!;
    setTrack(34, gcr.bytes, gcr.bits);
    x.gcrBareInsert(1, 1);
    x.gcrBarePowerOn();
    seek(34, 2);
    const before = x.gcrBareTrackHash(LAZY, 34);
    writeAfterHeader(3, [0xff, 0xff, 0xff, 0xff, 0xff, ...dataBlockGcr(new Array(256).fill(0x42))]);
    expect(x.gcrBareTrackHash(LAZY, 34)).toBe(before);
    expect(x.gcrBareTrackDirty(LAZY, 34)).toBe(0);
    const offset = sectorOffset(18, 3);
    expect(readSectors().data.get(3)).toEqual([...image.subarray(offset, offset + 256)]);
  });

  it("formats an empty half-track: a write round more than once keeps the last revolution, at the drive's own clock", () => {
    // --- Track 19's sectors, written over and over onto a blank half-track at zone 2's rate, as FORMAT does
    const stream = [...d64ToGcr(testImage()).halfTracks[36]!.bytes];
    x.gcrBareSetTrackBits(36, 0);
    x.gcrBareInsert(1, 0);
    x.gcrBarePowerOn();
    seek(36, 2);
    let ready = 0;
    let index = 0;
    let loaded = 0;
    x.gcrBareSetWriteData(stream[0]);
    x.gcrBareSetWriteMode(1);
    for (let cycle = 0; cycle < 600000; cycle++) {
      x.gcrBareAdvance(16);
      const now = field(LAZY, "byteReady");
      if (now && !ready) {
        loaded++;
        index = (index + 1) % stream.length;
        // --- Past a revolution, stop inside the last sector's tail gap (the splice's seam lands there)
        if (loaded > stream.length + 10 && index === stream.length - 3) break;
        x.gcrBareSetWriteData(stream[index]);
      }
      ready = now;
    }
    x.gcrBareSetWriteMode(0);
    // --- One revolution at 4 x 14 reference cycles a cell
    expect(Math.abs(x.gcrBareTrackBits(LAZY, 36) - 3200000 / 56)).toBeLessThan(2);
    const { headers, data } = readSectors();
    expect(headers.size).toBe(19);
    expect(data.size).toBe(19);
    const image = testImage();
    for (const [s, bytes] of data) {
      const offset = sectorOffset(19, s);
      expect(bytes, `sector ${s}`).toEqual([...image.subarray(offset, offset + 256)]);
    }
  });
});

