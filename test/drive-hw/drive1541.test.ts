import { describe, expect, it } from "vitest";

import { DATA, testDisk } from "./test-disk";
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

  it("has 2K of RAM, not mirrored: $0800-$17FF read the open bus (VICE's drive/openbus on real 1541s)", () => {
    const c64 = createC64Session();
    c64.bootToBasic();
    const ram = new Uint8Array((c64.x.memory as WebAssembly.Memory).buffer, c64.x.c64DriveRamPtr(), 0x800);
    const open = c64.x.c64DrivePeek(0x2000);
    ram[0x10] = open ^ 0xff;
    expect(c64.x.c64DrivePeek(0x0010)).toBe(open ^ 0xff);
    expect(c64.x.c64DrivePeek(0x0810)).toBe(open);
    expect(c64.x.c64DrivePeek(0x1010)).toBe(open);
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
