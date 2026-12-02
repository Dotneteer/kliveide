import { describe, expect, it } from "vitest";

import { sectorOffset, sectorsOnTrack } from "../../src/emu/machines/commodore/D64File";
import { createC64Session } from "../harness/c64";

/*
 * The 1541 on the C64's serial bus (`src/emu/machines/commodore/common/wasm/drive1541.c`, `iec.c`; DRIVE_1541.md step
 * 6c): its DOS 2.6 boots on its own 6502 and answers the C64's KERNAL over the IEC bus (ATN, the auto-acknowledge,
 * the CLK/DATA handshake of every byte). Step 6d: a D64 in the drive, read through the GCR read logic.
 */

/* Boots, types a program reading the error channel, runs it and returns the screen's text */
function errorChannel(attached: boolean): string[] {
  const c64 = createC64Session();
  c64.x.c64SetDrive8(attached ? 1 : 0);
  c64.bootToBasic();
  c64.typeText("10 OPEN 15,8,15:INPUT#15,A,B$,C,D:PRINT A;B$;C;D\n");
  c64.runFrames(10);
  c64.typeText("RUN\n");
  c64.runFrames(400);
  return c64.screenText();
}

describe("The 1541 on the C64's bus", () => {
  it("boots its DOS and reports it on the error channel", () => {
    const screen = errorChannel(true);
    expect(screen.some((line) => line.includes(" 73 CBM DOS V2.6 1541 0  0"))).toBe(true);
  });

  /* LOAD"$",8 and the screen's text after it */
  function loadDirectory(attached: boolean): string[] {
    const c64 = createC64Session();
    c64.x.c64SetDrive8(attached ? 1 : 0);
    c64.bootToBasic();
    c64.typeText('LOAD"$",8\n');
    c64.runFrames(300);
    return c64.screenText();
  }

  it("is not present when taken off the bus", () => {
    expect(loadDirectory(false).some((line) => line.includes("?DEVICE NOT PRESENT"))).toBe(true);
  });

  it("finds no directory without a disk (it has no disk sensor: it tries to read and gives up)", () => {
    const screen = loadDirectory(true);
    expect(screen.some((line) => line.includes("?FILE NOT FOUND"))).toBe(true);
    expect(screen.some((line) => line.includes("?DEVICE NOT PRESENT"))).toBe(false);
  });

  it("runs its 6502 at 1 MHz against the PAL host's 985 248.6 Hz", () => {
    const c64 = createC64Session();
    c64.runFrames(10);
    const start = c64.x.c64GetDriveCycles();
    c64.runFrames(50);
    // --- 50 PAL frames = 50 x 19 656 host cycles = 982 800 cycles of 1 / (17 734 475 / 18) s
    const expected = (50 * 19656 * 18 * 1000000) / 17734475;
    expect(Math.abs(c64.x.c64GetDriveCycles() - start - expected)).toBeLessThan(2);
  });

  it("lists a D64's directory with LOAD\"$\",8", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    c64.typeText('LOAD"$",8\n');
    c64.runFrames(600);
    c64.typeText("LIST\n");
    c64.runFrames(100);
    const screen = c64.screenText();
    expect(screen).toContain('0 "KLIVE TEST      " KL 2A');
    expect(screen.some((line) => line.startsWith('1    "HELLO"            PRG'))).toBe(true);
    expect(screen.some((line) => line.startsWith('3    "DATA"             PRG'))).toBe(true);
    expect(screen.some((line) => line.startsWith("660 BLOCKS FREE."))).toBe(true);
  });

  it("loads and runs the first program with LOAD\"*\",8,1", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    c64.typeText('LOAD"*",8,1\n');
    c64.runFrames(600);
    c64.typeText("RUN\n");
    c64.runFrames(50);
    expect(c64.screenText().some((line) => line.startsWith("HELLO FROM DISK"))).toBe(true);
  });

  it("loads a three-block file to its own address, every byte", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    c64.typeText('LOAD"DATA",8,1\n');
    c64.runFrames(700);
    expect(c64.screenText().some((line) => line.includes("?"))).toBe(false);
    const loaded = Array.from({ length: DATA.length }, (_, i) => c64.peek(0xc000 + i));
    expect(loaded).toEqual([...DATA]);
  });
});

/* --- A D64 written here (the 1541's file system, DRIVE §6.7): "HELLO", a BASIC program, and "DATA", 600 bytes at $C000 */

/** 10 PRINT"HELLO FROM DISK" at $0801 */
const HELLO = (() => {
  const text = [...'"HELLO FROM DISK"'].map((c) => c.charCodeAt(0));
  const line = [0x0a, 0x00, 0x99, ...text, 0x00];
  const next = 0x0801 + 2 + line.length;
  return new Uint8Array([0x01, 0x08, next & 0xff, next >> 8, ...line, 0x00, 0x00]);
})();

const DATA = Uint8Array.from({ length: 600 }, (_, i) => (i * 37 + (i >> 8) * 11) & 0xff);

function testDisk(): Uint8Array {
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
  const files = [
    ["HELLO", writeFile(HELLO, 17, 0)],
    ["DATA", writeFile(Uint8Array.from([0x00, 0xc0, ...DATA]), 19, 0)]
  ] as const;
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
