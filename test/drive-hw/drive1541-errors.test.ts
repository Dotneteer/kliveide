import { describe, expect, it } from "vitest";

import { sectorOffset, sectorsOnTrack } from "../../src/emu/machines/commodore/D64File";
import { createC64Session } from "../harness/c64";
import { testDisk } from "./test-disk";

/*
 * A D64's error bytes as the 1541's DOS reports them (DRIVE_1541.md step 6g2). x64sc 3.10 (VICE's true drive) read
 * sector 0 of each track of VICE's `drive/scanner/scan35err.d64` with U1, track n carrying code n: $02 to $05 gave
 * 20 to 23, $09 27, $0B 29, every other code 0 OK. The same program on Klive's own disk with those codes.
 */

/** The test disk, every sector of track `track` carrying error code `code` */
function diskWithCodes(codes: [track: number, code: number][]): Uint8Array {
  const image = new Uint8Array(174848 + 683);
  image.set(testDisk());
  image.fill(1, 174848);
  for (const [track, code] of codes) {
    const first = 174848 + sectorOffset(track, 0) / 256;
    image.fill(code, first, first + sectorsOnTrack(track));
  }
  return image;
}

describe("The 1541's DOS on a D64's error bytes", () => {
  it("reports what x64sc reports for the six codes Klive writes, and OK for the others", () => {
    const codes: [number, number][] = [
      [2, 0x02],
      [3, 0x03],
      [4, 0x04],
      [5, 0x05],
      [6, 0x06],
      [9, 0x09],
      [10, 0x0a],
      [11, 0x0b],
      [15, 0x0f]
    ];
    const c64 = createC64Session();
    c64.mountD64(diskWithCodes(codes));
    c64.bootToBasic();
    c64.typeText(
      '10 OPEN15,8,15:OPEN2,8,2,"#":FORI=1TO10:READT\n' +
        '20 PRINT#15,"U1 2 0";T;0:INPUT#15,A:PRINTT;A:NEXT\n' +
        "30 DATA1,2,3,4,5,6,9,10,11,15\nRUN\n"
    );
    c64.runFrames(3000);
    const answers = c64
      .screenText()
      .map((line) => line.trim().split(/\s+/).map(Number))
      .filter((fields) => fields.length === 2 && fields.every(Number.isInteger));
    expect(answers).toEqual([
      [1, 0],
      [2, 20],
      [3, 21],
      [4, 22],
      [5, 23],
      [6, 0],
      [9, 27],
      [10, 0],
      [11, 29],
      [15, 0]
    ]);
  });
});
