import { describe, expect, it } from "vitest";

import {
  c64TrackText,
  readC64DriveDebugState,
  readC64ViaDebugState
} from "@emu/machines/commodore/c64/C64DebugState";

import { createC64Session, type C64Session } from "../harness/c64";
import { testDisk } from "../drive-hw/test-disk";

/*
 * The drive panel's state (`dev/plans/commodore/IDE_INTEGRATION.md` step 7k, `C64DebugState.ts`): drive 8's head,
 * disk and mechanics and its two VIAs, at READY and while LOAD"$",8 reads the directory on track 18; read without
 * side effects, so a run that reads the panel every frame is the run that does not.
 */

type Exports = Parameters<typeof readC64DriveDebugState>[0];
const drive = (c64: C64Session) => readC64DriveDebugState(c64.x as unknown as Exports);
const via = (c64: C64Session, index: number) => readC64ViaDebugState(c64.x as unknown as Exports, index);

/**
 * Boots with the test disk in drive 8 and starts LOAD"$",8; runs frames until the LED lights. The DOS turns the
 * motor on first, steps the head to track 18 once the motor has run up, then lights the LED.
 */
function startLoad(): C64Session {
  const c64 = createC64Session();
  c64.mountD64(testDisk());
  c64.bootToBasic();
  c64.typeText('LOAD"$",8\n');
  for (let i = 0; i < 200 && !drive(c64).led; i++) c64.runFrames(1);
  return c64;
}

describe("C64 drive panel state", () => {
  it("shows the drive at READY: on the bus, the disk in, the motor and the LED off", () => {
    const c64 = createC64Session();
    c64.mountD64(testDisk());
    c64.bootToBasic();
    const d = drive(c64);
    expect([d.attached, d.device, d.inserted, d.writeProtected, d.dirtyTracks, d.sense]).toEqual([
      true,
      8,
      true,
      false,
      0,
      "none"
    ]);
    expect([d.motor, d.led, d.writeMode]).toEqual([false, false, false]);
    // --- Power-on puts the head on half-track 34; port B's floating pins (phase 3), then the DOS's first write
    // --- (phase 0) energise the phases one half-track further in each, so READY finds it on track 19
    expect([d.halfTrack, d.track, d.halfStep, d.stepperPhase]).toEqual([36, 19, false, 0]);
    expect(c64TrackText(d.halfTrack)).toBe("19");
    expect(c64TrackText(35)).toBe("18.5");
    // --- The DOS drives the stepper, the motor and the LED from VIA2's port B, the bus lines from VIA1's
    const v1 = via(c64, 0);
    const v2 = via(c64, 1);
    expect([v1.number, v2.number]).toEqual([1, 2]);
    expect(v2.ddrb & 0x0f).toBe(0x0f);
    expect(v1.ddrb & 0x1a).toBe(0x1a);
  });

  it("follows LOAD\"$\",8 on track 18: motor, LED, density, the surface turning under the head", () => {
    const c64 = startLoad();
    const d = drive(c64);
    expect([d.motor, d.led, d.track]).toEqual([true, true, 18]);
    // --- Zone 2 (tracks 18-24): the density the DOS selects there
    expect(d.density).toBe(2);
    expect(d.trackBits).toBeGreaterThan(0);
    expect(d.cell).toBeLessThan(d.trackBits);
    expect(d.angle).toBeGreaterThanOrEqual(0);
    expect(d.angle).toBeLessThan(360);
    expect(via(c64, 1).portB & 0x0c).toBe(0x0c);
    // --- A frame (19 656 cycles at 985 kHz, 19.95 ms) turns the disk a tenth of a revolution at 300 RPM: 36 degrees
    c64.runFrames(1);
    const turned = (drive(c64).angle - d.angle + 360) % 360;
    expect(turned).toBeCloseTo(35.9, 0);
  });

  it("reads without side effects: a run that reads the panel every frame is the same run", () => {
    const quiet = startLoad();
    const watched = startLoad();
    for (let i = 0; i < 300; i++) {
      quiet.runFrames(1);
      watched.runFrames(1);
      drive(watched);
      via(watched, 0);
      via(watched, 1);
    }
    expect(watched.x.c64GetDriveCycles()).toBe(quiet.x.c64GetDriveCycles());
    expect(watched.x.c64GetDrivePc()).toBe(quiet.x.c64GetDrivePc());
    expect(drive(watched)).toEqual(drive(quiet));
    expect(via(watched, 0)).toEqual(via(quiet, 0));
    expect(via(watched, 1)).toEqual(via(quiet, 1));
    expect(watched.screenText()).toEqual(quiet.screenText());
  });
});
