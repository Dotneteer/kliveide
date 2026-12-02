import { describe, expect, it } from "vitest";

import { createC64Session } from "../harness/c64";

/*
 * The 1541 on the C64's serial bus (`src/emu/machines/commodore/common/wasm/drive1541.c`, `iec.c`; DRIVE_1541.md step
 * 6c): its DOS 2.6 boots on its own 6502 and answers the C64's KERNAL over the IEC bus (ATN, the auto-acknowledge,
 * the CLK/DATA handshake of every byte). No disk yet (step 6d).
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
});
