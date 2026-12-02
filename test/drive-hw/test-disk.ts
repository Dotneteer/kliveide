import { sectorOffset, sectorsOnTrack } from "../../src/emu/machines/commodore/D64File";
import type { C64Session } from "../harness/c64";

/* --- A D64 written here (the 1541's file system, DRIVE §6.7): "HELLO", a BASIC program, and "DATA", 600 bytes at $C000 */

/** 10 PRINT"HELLO FROM DISK" at $0801 */
export const HELLO = (() => {
  const text = [...'"HELLO FROM DISK"'].map((c) => c.charCodeAt(0));
  const line = [0x0a, 0x00, 0x99, ...text, 0x00];
  const next = 0x0801 + 2 + line.length;
  return new Uint8Array([0x01, 0x08, next & 0xff, next >> 8, ...line, 0x00, 0x00]);
})();

export const DATA = Uint8Array.from({ length: 600 }, (_, i) => (i * 37 + (i >> 8) * 11) & 0xff);

export function testDisk(): Uint8Array {
  return diskWith([
    ["HELLO", HELLO, 17],
    ["DATA", Uint8Array.from([0x00, 0xc0, ...DATA]), 19]
  ]);
}

/** A D64 with these PRG files (name, contents with the load address, the track its chain starts on at sector 0) */
export function diskWith(contents: readonly (readonly [string, Uint8Array, number])[]): Uint8Array {
  const image = new Uint8Array(174848);
  const used = new Set<string>(["18/0", "18/1"]);
  /* A file's chain of sectors from `track`/`first` on, every 10th sector (the DOS's interleave) */
  const writeFile = (contents: Uint8Array, track: number, first: number): [number, number, number] => {
    const sectors: number[] = [];
    for (let at = 0, sector = first; at < contents.length; at += 254) {
      sectors.push(sector);
      sector = (sector + 10) % sectorsOnTrack(track);
    }
    sectors.forEach((sector, n) => {
      const offset = sectorOffset(track, sector);
      const chunk = contents.subarray(n * 254, n * 254 + 254);
      const last = n === sectors.length - 1;
      image[offset] = last ? 0 : track;
      image[offset + 1] = last ? chunk.length + 1 : sectors[n + 1];
      image.set(chunk, offset + 2);
      used.add(`${track}/${sector}`);
    });
    return [track, first, sectors.length];
  };
  const files = contents.map(([name, data, track]) => [name, writeFile(data, track, 0)] as const);
  const petscii = (text: string, length: number) =>
    Array.from({ length }, (_, i) => (i < text.length ? text.charCodeAt(i) : 0xa0));
  // --- The directory (18/1): one entry a file
  const directory = sectorOffset(18, 1);
  image[directory + 1] = 0xff;
  files.forEach(([name, [track, sector, blocks]], n) => {
    const entry = directory + n * 32;
    image[entry + 2] = 0x82; // a closed PRG
    image[entry + 3] = track;
    image[entry + 4] = sector;
    image.set(petscii(name, 16), entry + 5);
    image[entry + 30] = blocks;
  });
  // --- The BAM (18/0): the directory's link, the format, a free count and bitmap a track, the name and the ID
  const bam = sectorOffset(18, 0);
  image.set([18, 1, 0x41, 0], bam);
  for (let track = 1; track <= 35; track++) {
    let free = 0;
    let bits = 0;
    for (let sector = 0; sector < sectorsOnTrack(track); sector++) {
      if (used.has(`${track}/${sector}`) || track === 18) continue;
      free++;
      bits |= 1 << sector;
    }
    image.set([free, bits & 0xff, (bits >> 8) & 0xff, bits >> 16], bam + track * 4);
  }
  image.set(petscii("KLIVE TEST", 16), bam + 0x90);
  image.set([0xa0, 0xa0, 0x4b, 0x4c, 0xa0, 0x32, 0x41, 0xa0, 0xa0, 0xa0, 0xa0], bam + 0xa0);
  return image;
}

/* --- Running the drive tests */

/** Runs until drive 8's motor has been off for a second (the DOS has finished), at most `maxFrames` */
export function untilDriveIdle(c64: C64Session, maxFrames: number): void {
  let off = 0;
  for (let frame = 0; frame < maxFrames && off < 50; frame += 10) {
    c64.runFrames(10);
    off = c64.x.c64GetDriveVia2PortB() & 0x04 ? 0 : off + 10;
  }
}

/** The directory's file names from a D64 (18/1 on, following the chain) */
export function fileNames(image: Uint8Array): string[] {
  const names: string[] = [];
  let [track, sector] = [18, 1];
  while (track) {
    const at = sectorOffset(track, sector);
    for (let entry = 0; entry < 8; entry++) {
      const e = at + entry * 32;
      if (!image[e + 2]) continue;
      const name = [...image.subarray(e + 5, e + 21)].filter((c) => c !== 0xa0).map((c) => String.fromCharCode(c));
      names.push(name.join(""));
    }
    [track, sector] = [image[at], image[at + 1]];
  }
  return names;
}

/** The error channel's message, read by a one-line program */
export function errorChannel(c64: C64Session): string | undefined {
  c64.typeText("NEW\n");
  c64.runFrames(10);
  c64.typeText("10 OPEN15,8,15:INPUT#15,A,B$,C,D:PRINT\"E:\";A;B$;C;D\n");
  c64.runFrames(10);
  c64.typeText("RUN\n");
  c64.runFrames(300);
  return c64.screenText().find((line) => line.startsWith("E:"));
}
