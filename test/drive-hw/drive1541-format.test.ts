import { describe, expect, it } from "vitest";

import { blankDisk, gcrToD64, sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { g64AsD64, gcrToG64 } from "../../src/emu/machines/commodore/G64File";
import { createC64Session } from "../harness/c64";
import { errorChannel, untilDriveIdle } from "./test-disk";

/*
 * FORMAT on the 1541 (DRIVE_1541.md step 6e): the DOS formats a blank disk through the real write logic (35 tracks, ~13 s
 * here: the slow tier, `build/e2e-tests.ts`).
 */

describe("The 1541 formats", () => {
  it("formats a blank disk with N:, which then lists empty with 664 blocks free", () => {
    const c64 = createC64Session();
    c64.mountDisk(blankDisk());
    c64.bootToBasic();
    c64.typeText('OPEN15,8,15,"N:KLIVE NEW,KN":CLOSE15\n');
    untilDriveIdle(c64, 12000);
    expect(errorChannel(c64)).toBe("E: 0 OK 0  0");
    c64.typeText('LOAD"$",8\n');
    untilDriveIdle(c64, 3000);
    c64.typeText("LIST\n");
    c64.runFrames(100);
    const screen = c64.screenText();
    expect(screen).toContain('0 "KLIVE NEW       " KN 2A');
    expect(screen.some((line) => line.startsWith("664 BLOCKS FREE."))).toBe(true);
    // --- All 35 tracks formatted: every sector decodes
    const { image, errors } = gcrToD64(c64.readDisk());
    expect(errors).toEqual([]);
    expect(String.fromCharCode(...image.subarray(sectorOffset(18, 0) + 0x90, sectorOffset(18, 0) + 0x99))).toBe("KLIVE NEW");
    // --- A blank disk goes in as a G64 and comes back as one: as such, it is saved to its .d64 (step 6f)
    expect(g64AsD64(gcrToG64(c64.readDisk()))).toEqual(image);
  });
});
