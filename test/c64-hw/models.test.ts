import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";

import { C64_PROFILES, c64ModelRefusal } from "@emu/machines/commodore/c64/c64Profiles";
import { decodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { C64KeyCode } from "@emu/machines/commodore/c64/C64KeyCode";
import { C64_TIMINGS } from "@emu/machines/commodore/c64/c64MachineInfo";
import { readC64CiaDebugState, readC64SidDebugState } from "@emu/machines/commodore/c64/C64DebugState";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The C64's models (`dev/plans/commodore/C64.md` §11, step 8b, D-8.2): each model's host powers the core on with its
 * profile - the VIC-II and so the timing, the CIAs, the board's SID, the KERNAL - and boots to READY; the screen and
 * the frame follow the video standard (the NTSC window is raster 41 to the frame's last line, one frame).
 */

describe("C64 models", () => {
  it.each(C64_PROFILES.filter((p) => p.modelId !== "c64gs").map((p) => [p.modelId, p] as const))(
    "%s powers on with its profile and boots to READY",
    async (_id, profile) => {
      const machine = await createC64Machine({}, profile.modelId);
      const x = (machine as any).runtime.exports;
      const timing = C64_TIMINGS[profile.timing];
      // --- The chips the profile names
      expect(x.c64GetVicChip()).toBe(profile.chip);
      expect(readC64CiaDebugState(x, 0).model).toBe(profile.newCia ? "6526A" : "6526");
      expect(readC64CiaDebugState(x, 1).model).toBe(profile.newCia ? "6526A" : "6526");
      expect(readC64SidDebugState(x).model).toBe(profile.sid);
      // --- The KERNAL: its ID byte at $FF80 (`cbm-rom-sets.test.ts`) through the CPU's view
      const kernalId = { "c64-kernal-901227-01": 0xaa, "c64-kernal-901227-02": 0x00, "c64-kernal-901227-03": 0x03, "sx64-kernal-251104-04": 0x43 }[
        profile.kernal as string
      ];
      expect(machine.doReadMemory(0xff80)).toBe(kernalId);
      // --- The timing and the screen
      expect(machine.baseClockFrequency).toBe(timing.clockHz);
      expect(machine.tactsInFrame).toBe(timing.cyclesPerLine * timing.lines);
      expect([machine.screenWidthInPixels, machine.screenHeightInPixels]).toEqual([384, timing.height]);
      expect(machine.getPixelBuffer().length).toBe(384 * timing.height);
      bootMachineToBasic(machine);
      // --- The display window's background ($D021) fills the window's middle, the border ($D020) its corner: the TV
      // --- window is cut where the display window is on this chip
      const palette = (machine as any).palette as Uint32Array;
      const pixels = machine.getPixelBuffer();
      const border = machine.doReadMemory(0xd020) & 0x0f;
      const background = machine.doReadMemory(0xd021) & 0x0f;
      // --- The SX-64's KERNAL starts white on cyan (C64_SYSTEM §1.3), the others light blue on blue
      expect([border, background]).toEqual(profile.modelId === "sx64" ? [3, 1] : [14, 6]);
      expect(pixels[(51 - timing.firstLine + 150) * 384 + 32 + 300]).toBe(palette[background]);
      expect(pixels[(51 - timing.firstLine) * 384 + 31]).toBe(palette[border]);
      expect(pixels[(51 - timing.firstLine) * 384 + 32]).toBe(palette[background]);
      expect(pixels[(51 - timing.firstLine - 1) * 384 + 32]).toBe(palette[border]);
      expect(pixels[0]).toBe(palette[border]);
    }
  );

  it("c64gs powers on with its profile and, without a cartridge, shows its title", async () => {
    const machine = await createC64Machine({}, "c64gs");
    const x = (machine as any).runtime.exports;
    expect(x.c64GetVicChip()).toBe(C64_PROFILES.find((p) => p.modelId === "c64gs")!.chip);
    expect(readC64CiaDebugState(x, 0).model).toBe("6526A");
    expect(readC64SidDebugState(x).model).toBe("8580");
    expect(machine.doReadMemory(0xff80)).toBe(0x03);
    for (let i = 0; i < 100; i++) {
      machine.executionContext.frameTerminationMode = FrameTerminationMode.Normal;
      machine.executionContext.debugStepMode = DebugStepMode.NoDebug;
      machine.executeMachineFrame();
    }
    // --- Screen codes of the row the KERNAL writes its title in; it then waits for a cartridge
    const text = [...Array(1000)]
      .map((_, i) => machine.doReadMemory(0x0400 + i) & 0x7f)
      .map((v) => (v < 32 ? String.fromCharCode(v + 64) : String.fromCharCode(v)))
      .join("");
    expect(text).toContain("COMMODORE C64 GAMES SYSTEM");
  });

  it("keeps the PAL C64 for a session saved before the models", async () => {
    const machine = await createC64Machine({});
    expect((machine as any).runtime.exports.c64GetVicChip()).toBe(C64_PROFILES[0].chip);
    expect(machine.screenHeightInPixels).toBe(272);
  });
});

/*
 * The models' ports (C64.md §11, step 8c): the SX-64 has no cassette port, the C64GS no keyboard, no cassette and no
 * serial port (drive 8 is off its bus), and no BASIC to start a program from.
 */
describe("C64 models' ports", () => {
  /** The keys the host put into the core's matrix (`c64SetKey`, RESTORE included) while a key went down and up */
  const keysSent = (machine: Awaited<ReturnType<typeof createC64Machine>>): number => {
    const runtime = (machine as any).runtime;
    const exports = runtime.exports;
    let sent = 0;
    // --- The core's exports are frozen: a stand-in inherits them and counts the key calls
    runtime.exports = Object.create(exports, {
      c64SetKey: { value: (...args: number[]) => (sent++, exports.c64SetKey(...args)) },
      c64SetRestore: { value: (down: number) => (sent++, exports.c64SetRestore(down)) }
    });
    try {
      machine.setKeyStatus(C64KeyCode.A, true);
      machine.setKeyStatus(C64KeyCode.A, false);
    } finally {
      runtime.exports = exports;
    }
    return sent;
  };

  it("puts keys into the matrix on a C64 but not on a C64GS", async () => {
    expect(keysSent(await createC64Machine({}, "c64-pal"))).toBe(2);
    expect(keysSent(await createC64Machine({}, "c64gs"))).toBe(0);
  });

  it.each([
    ["c64-pal", true],
    ["sx64", true],
    ["c64gs", false]
  ])("%s: drive 8 on the serial bus is %s", async (modelId, attached) => {
    const machine = await createC64Machine({}, modelId as string);
    expect(decodeCbmDriveStatus(machine.driveStatus).attached).toBe(attached);
    machine.hardReset();
    expect(decodeCbmDriveStatus(machine.driveStatus).attached).toBe(attached);
  });

  it("refuses Run on the C64GS, which has no BASIC", async () => {
    const machine = await createC64Machine({}, "c64gs");
    await expect(machine.getCodeInjectionFlow("c64")).rejects.toThrow(/no BASIC/);
    const c64 = await createC64Machine({}, "c64-pal");
    await expect(c64.getCodeInjectionFlow("c64")).resolves.toBeDefined();
  });

  it.each([
    ["c64-pal", undefined, undefined, undefined],
    ["sx64", undefined, "cassette", undefined],
    ["c64gs", "BASIC", "cassette", "serial"]
  ])("%s refuses what it lacks", (modelId, basic, datasette, iec) => {
    const check = (part: "basic" | "datasette" | "iec", word?: string) => {
      const refusal = c64ModelRefusal(modelId as string, part);
      if (word) expect(refusal).toContain(word);
      else expect(refusal).toBeUndefined();
    };
    check("basic", basic as string | undefined);
    check("datasette", datasette as string | undefined);
    check("iec", iec as string | undefined);
  });
});
