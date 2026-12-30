import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { gcrToD64 } from "@emu/machines/commodore/D64File";

import { DATA, diskWith, fileNames, HELLO, testDisk } from "../drive-hw/test-disk";
import { createVic20Session, type Vic20Session } from "../harness/vic20";
import { DISK_CASES, diskBefore, diskHashes, type DiskHashes, XVIC_DISKS } from "../harness/vic20/vicDisk";

/*
 * Drive 8 on the VIC-20 (`dev/plans/commodore/VIC20.md` step 9h): the C64's 1541, unchanged, on this machine's serial lines (ATN,
 * CLK and DATA in on VIA1, CLK and DATA out on VIA2) and against its clocks, driven by the KERNAL and the real DOS.
 */

/** The screen without its line ends: the 22 columns break the DOS's lines */
const text = (vic: Vic20Session) => vic.screenText().map((line) => line.padEnd(22)).join("");

describe.each(["pal", "ntsc"] as const)("drive 8 on the VIC-20 (%s)", (model) => {
  it("answers on the error channel with its power-on message", () => {
    const vic = createVic20Session(model).bootToBasic();
    vic.command("10 OPEN15,8,15:INPUT#15,A,B$,C,D:PRINTA;B$;C;D").command("RUN");
    expect(text(vic)).toContain(" 73 CBM DOS V2.6 1541 0  0");
  });

  it("lists the directory, loads and runs a program, and loads machine code where its file says", () => {
    const disk = diskWith([
      // --- The VIC-20's LOAD moves a BASIC program to BASIC's start ($1001), so the C64's ($0801) runs too
      ["HELLO", HELLO, 17],
      ["DATA", Uint8Array.from([0x00, 0x14, ...DATA]), 19]
    ]);
    const vic = createVic20Session(model).mountD64(disk).bootToBasic();
    vic.command('LOAD"$",8').command("LIST");
    expect(text(vic)).toMatch(/0 "KLIVE TEST {6}" KL 2A/);
    expect(text(vic)).toMatch(/1 {4}"HELLO" +PRG/);
    expect(text(vic)).toMatch(/3 {4}"DATA" +PRG/);
    expect(text(vic)).toContain("660 BLOCKS FREE.");
    vic.command('LOAD"HELLO",8').command("RUN");
    expect(text(vic)).toContain("HELLO FROM DISK");
    vic.command('LOAD"DATA",8,1');
    expect(text(vic)).not.toContain("?");
    expect(Array.from(DATA, (_, i) => vic.peek(0x1400 + i))).toEqual([...DATA]);
  });

  it("runs the drive at 1 MHz against this machine's clock", () => {
    const vic = createVic20Session(model);
    vic.runFrames(10);
    const [host, drive] = [vic.cycles, vic.x.vic20GetDriveCycles()];
    vic.runFrames(100);
    // --- 16 000 000 / 17 734 475 on PAL (its clock is the crystal's 4 433 618.75 Hz / 4), 14 000 000 / 14 318 181 on NTSC
    const rate = model === "pal" ? 16_000_000 / 17_734_475 : 14_000_000 / 14_318_181;
    expect(Math.abs(vic.x.vic20GetDriveCycles() - drive - (vic.cycles - host) * rate)).toBeLessThan(2);
  });
});

describe("drive 8 on the VIC-20", () => {
  it("is not present when off the bus", () => {
    const vic = createVic20Session();
    vic.x.vic20SetDrive8(0);
    vic.bootToBasic().command('LOAD"$",8');
    expect(text(vic)).toContain("?DEVICE NOT PRESENT");
  });

  it("leaves the KERNAL waiting when it calls the drive during the DOS's power-on test, as xvic does", () => {
    const line = [...'LOAD"$",8\r'].map((c) => c.charCodeAt(0));
    const loads = (frames: number) => {
      const vic = createVic20Session().mountD64(testDisk()).bootToBasic().runFrames(frames);
      vic.poke(0x0277, line).poke(0xc6, line.length).runFrames(1000);
      return text(vic).includes("LOADING");
    };
    // --- xvic 3.9 with the same line in the keyboard buffer at READY (`-initbreak 0xe5e8`) also stops at SEARCHING FOR $
    expect(loads(0)).toBe(false);
    expect(loads(30)).toBe(true);
  });

  it("saves a program that loads and runs again", () => {
    const vic = createVic20Session().mountD64(testDisk()).bootToBasic();
    vic.command('10 PRINT"SAVED ON KLIVE"').command('SAVE"NEWPROG",8').command("NEW").command('LOAD"NEWPROG",8').command("RUN");
    expect(text(vic)).toMatch(/RUN +SAVED ON KLIVE +READY/);
    expect(fileNames(gcrToD64(vic.untilDriveIdle().readDisk()).image)).toEqual(["HELLO", "DATA", "NEWPROG"]);
  });

  it("leaves a write-protected disk as it was", () => {
    const vic = createVic20Session().mountD64(testDisk(), true).bootToBasic();
    vic.command('10 PRINT"X"').command('SAVE"X",8').untilDriveIdle();
    vic.command("NEW").command("10 OPEN15,8,15:INPUT#15,A,B$,C,D:PRINTA;B$;C;D").command("RUN");
    expect(text(vic)).toContain(" 26 WRITE PROTECT ON 18  1");
    expect(gcrToD64(vic.readDisk()).image).toEqual(testDisk());
  });

  const references = JSON.parse(readFileSync(XVIC_DISKS, "utf8")) as Record<string, DiskHashes>;
  it.each(DISK_CASES)("writes the D64 xvic writes for the same commands: $name", ({ name, chip, commands }) => {
    const vic = createVic20Session(chip).mountD64(diskBefore()).bootToBasic();
    for (const command of commands) vic.command(command);
    const { image, errors } = gcrToD64(vic.untilDriveIdle().readDisk());
    expect(errors).toEqual([]);
    expect(diskHashes(image)).toEqual(references[name]);
  });
});
