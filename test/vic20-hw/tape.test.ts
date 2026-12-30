import { describe, expect, it } from "vitest";

import {
  cbmBlockPayload,
  decodeCbmTape,
  KERNAL_DATA_LEADER,
  KERNAL_HEADER_LEADER,
  KERNAL_REPEAT_LEADER,
  tapPulses,
  TAP_PLATFORM_VIC20,
  writeTap
} from "@emu/machines/commodore/TapFile";

import { createVic20Session, VIC20_RAM, type Vic20Model, type Vic20Session } from "../harness/vic20/session";

/*
 * The VIC-20's Datasette on the real core (`dev/plans/commodore/VIC20.md` step 9i; `vic20-tape.c`): SAVE and LOAD by the KERNAL,
 * its format and pulse widths, and the port's lines. `dev/scripts/vic20-tape-oracle.ts` exchanges such tapes with xvic both ways.
 */

const PROGRAM = '10 PRINT"HI"';
// --- The line as BASIC keeps it: number, PRINT, the string, the end of the program
const LINE = [0x0a, 0x00, 0x99, 0x22, 0x48, 0x49, 0x22, 0x00, 0x00, 0x00];
const VIDEO = { pal: 0, ntsc: 1, vic1001: 1 };

function save(s: Vic20Session, name = "PROBE"): Vic20Session {
  s.typeText(`${PROGRAM}\n`).runFrames(10);
  return s.recordTape().command(`SAVE"${name}"`);
}
const tapOf = (s: Vic20Session) => writeTap(s.recording(), { platform: TAP_PLATFORM_VIC20, video: VIDEO[s.model] });
/** The screen's lines, the empty ones left out */
const text = (s: Vic20Session) => s.screenText().filter(Boolean).join("\n");

describe("The VIC-20's Datasette", () => {
  it.each(["pal", "ntsc", "vic1001"] as Vic20Model[])("%s: SAVE records the KERNAL's format, and LOAD on another VIC-20 runs it", (model) => {
    const s = save(createVic20Session(model).bootToBasic());
    expect(text(s)).toContain("SAVING PROBE");
    // --- The motor stops after the header and after the data: each stop hands the recording over
    expect(s.tape).toMatchObject({ mode: 2, motor: false, revision: 2 });

    const pulses = tapPulses(s.recording());
    const blocks = decodeCbmTape(pulses);
    const [header, headerRepeat, data, dataRepeat] = blocks.map((block) => cbmBlockPayload(block));
    expect(headerRepeat).toEqual(header);
    expect(dataRepeat).toEqual(data);
    // --- A BASIC program from $1001
    expect(header!.slice(0, 5)).toEqual([0x01, 0x01, 0x10, 0x0d, 0x10]);
    expect(String.fromCharCode(...header!.slice(5, 10))).toBe("PROBE");
    expect(data!.slice(2)).toEqual(LINE);
    // --- The leaders are the C64's; the pulses are shorter, and the same number of cycles on both chips (VIC20 OQ9)
    expect(blocks.map((block) => block.leader)).toEqual([KERNAL_HEADER_LEADER, KERNAL_REPEAT_LEADER, KERNAL_DATA_LEADER, KERNAL_REPEAT_LEADER]);
    const mean = (from: number, to: number) => {
      const band = pulses.filter((cycles) => cycles >= from && cycles < to);
      return band.reduce((sum, cycles) => sum + cycles, 0) / band.length;
    };
    // --- A TAP rounds a pulse down to 8 cycles
    expect(mean(300, 440) + 4).toBeCloseTo(357, -1);
    expect(mean(440, 592) + 4).toBeCloseTo(508, -1);
    expect(mean(640, 760) + 4).toBeCloseTo(676, -1);

    const other = createVic20Session(model).bootToBasic().insertTap(tapOf(s)).command("LOAD");
    expect(text(other)).toContain("FOUND PROBE\nLOADING\nREADY.");
    expect(text(other.command("RUN"))).toContain("RUN\nHI\n");
  });

  it("a program SAVEd at $1001 loads at $1201 with 8K of RAM", () => {
    const tap = tapOf(save(createVic20Session().bootToBasic()));
    const s = createVic20Session("pal", VIC20_RAM.blk1).bootToBasic().insertTap(tap).command("LOAD");
    expect(Array.from(s.ram.subarray(0x1203, 0x1203 + LINE.length))).toEqual(LINE);
  });

  it("goes on as soon as a program is found: the KERNAL does not wait for C= as the C64's does", () => {
    const s = createVic20Session().bootToBasic().insertTap(tapOf(save(createVic20Session().bootToBasic())));
    s.typeText("LOAD\n").runUntil(() => text(s).includes("LOADING"), { maxFrames: 1000 }, "LOADING");
    s.runUntil(() => s.tape.motor, { maxFrames: 5 }, "the motor for the data");
  });

  it("VIA1's PA6 reads low while a key is held, and the motor follows VIA1's CA2", () => {
    const s = createVic20Session().bootToBasic();
    const sense = () => (s.peek(0x911f) >> 6) & 1;
    expect(sense()).toBe(1);
    expect(s.tape).toMatchObject({ mode: 0, motor: false });
    // --- The KERNAL's interrupt starts the motor when it sees a key
    s.recordTape().runFrames(3);
    expect(sense()).toBe(0);
    expect(s.tape.motor).toBe(true);
    s.ejectTape().runFrames(3);
    expect(sense()).toBe(1);
    expect(s.tape.motor).toBe(false);
  });

  it("a tape in the deck stays through a reset and a power-on, where it stood", () => {
    const s = createVic20Session().bootToBasic();
    s.insertTap(writeTap(new Uint8Array(20_000).fill(0x30), { platform: TAP_PLATFORM_VIC20 })).runFrames(100);
    const { cycles } = s.tape;
    expect(cycles).toBeGreaterThan(1_000_000);
    s.powerOn();
    expect(s.tape).toMatchObject({ mode: 1, cycles });
  });
});
