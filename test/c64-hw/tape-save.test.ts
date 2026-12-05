import { describe, expect, it } from "vitest";

import {
  KERNAL_DATA_LEADER,
  KERNAL_HEADER_LEADER,
  KERNAL_REPEAT_LEADER,
  decodeCbmTape,
  kernalTapePulses,
  tapPulses,
  writeTap
} from "@emu/machines/commodore/TapFile";

import { createC64Session } from "../harness/c64";
import { BASIC, load, saved, screen } from "./tape-helpers";

/*
 * The C64's Datasette recording on the real core (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16;
 * `cbm-tape.c`): the KERNAL's own SAVE records a tape whose blocks read back, whose layout the TAP export copies,
 * and which loads again; the recording is handed over when the motor stops or the tape is ejected.
 */

describe("C64 Datasette recording", () => {
  it("SAVE records the KERNAL's format: the blocks read back, the export copies its layout, and it loads again", () => {
    const c64 = createC64Session().bootToBasic();
    c64.typeText('10 PRINT"HI"\n');
    c64.runFrames(10);
    c64.recordTape();
    expect(c64.tape.mode).toBe(2);
    c64.typeText('SAVE"PROBE"\n');
    c64.runUntil(() => c64.tape.motor, { maxFrames: 300 }, "the motor");
    c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 4000 }, "READY after the SAVE");
    expect(screen(c64)).toContain("SAVING PROBE");
    // --- The motor stops after the header and after the data: each stop hands the recording over
    expect(c64.tape.revision).toBe(2);

    const { recording, payloads } = saved(c64);
    expect(payloads).toHaveLength(4);
    const [header, headerRepeat, data, dataRepeat] = payloads;
    expect(headerRepeat).toEqual(header);
    expect(dataRepeat).toEqual(data);
    expect(header.slice(0, 5)).toEqual([0x01, 0x01, 0x08, 0x0d, 0x08]);
    expect(String.fromCharCode(...header.slice(5, 10))).toBe("PROBE");
    expect(data).toEqual(BASIC.slice(2));

    // --- The export writes the same layout: the leaders and the blocks
    const recorded = decodeCbmTape(tapPulses(recording, 1));
    const exported = decodeCbmTape(kernalTapePulses(Uint8Array.from(BASIC), "PROBE"));
    expect(recorded.map((b) => b.leader)).toEqual([KERNAL_HEADER_LEADER, KERNAL_REPEAT_LEADER, KERNAL_DATA_LEADER, KERNAL_REPEAT_LEADER]);
    expect(exported.map((b) => b.leader)).toEqual(recorded.map((b) => b.leader));
    expect(exported.map((b) => b.bytes)).toEqual(recorded.map((b) => b.bytes));

    // --- The recording loads on a new machine
    const other = createC64Session().bootToBasic();
    other.insertTap(writeTap(recording));
    load(other);
    expect(screen(other)).toContain("FOUND PROBE");
    expect(Array.from(other.ram.subarray(0x0801, 0x0801 + BASIC.length - 2))).toEqual(BASIC.slice(2));
  });

  it("ejecting while recording hands the recording over; the motor off records nothing", () => {
    const c64 = createC64Session().bootToBasic();
    c64.recordTape();
    c64.runFrames(20);
    expect(c64.recording()).toHaveLength(0);
    expect(c64.tape.revision).toBe(0);
    c64.ejectTape();
    expect(c64.tape.revision).toBe(0);
  });
});
