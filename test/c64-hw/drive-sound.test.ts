import { describe, expect, it } from "vitest";

import { createC64Session, type C64Session } from "../harness/c64";
import { testDisk } from "../drive-hw/test-disk";

/*
 * Drive 8's motor and head sounds (`dev/plans/commodore/IDE_INTEGRATION.md` step 7k, `drive-sound.c`): off by
 * default; when on, silent while the motor is off and audible while LOAD"$",8 runs it; sound output only, so the
 * machine runs the same with them on or off.
 */

const RATE = 44100;
const ALPHA = Math.exp((-2 * Math.PI * 1.4) / RATE);

/** The heard samples of the last frame */
function frameSamples(c64: C64Session): number[] {
  const count = c64.x.c64GetAudioSampleCount();
  const values = new Float64Array(c64.x.memory.buffer, c64.x.c64AudioSamplesPtr(), count * 2);
  return Array.from({ length: count }, (_, i) => values[i * 2]);
}

/** Boots with the test disk in drive 8 at the host's rate, the drive sounds at `milli` */
function boot(milli: number): C64Session {
  const c64 = createC64Session();
  c64.mountD64(testDisk());
  c64.x.c64SetAudioSampleRate(RATE, ALPHA);
  c64.x.c64SetDriveSound(milli);
  c64.bootToBasic();
  return c64;
}

/** Runs `frames` frames and returns the root mean square of each frame's difference between the two runs */
function difference(on: C64Session, off: C64Session, frames: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < frames; i++) {
    on.runFrames(1);
    off.runFrames(1);
    const a = frameSamples(on);
    const b = frameSamples(off);
    const n = Math.min(a.length, b.length);
    let sum = 0;
    for (let k = 0; k < n; k++) sum += (a[k] - b[k]) ** 2;
    result.push(Math.sqrt(sum / Math.max(1, n)));
  }
  return result;
}

describe("C64 drive sounds", () => {
  it("are off by default, and the level is a host setting", () => {
    const c64 = createC64Session();
    expect(c64.x.c64GetDriveSound()).toBe(0);
    c64.x.c64SetDriveSound(1000);
    expect(c64.x.c64GetDriveSound()).toBe(1000);
    c64.x.c64SetDriveSound(0);
    expect(c64.x.c64GetDriveSound()).toBe(0);
  });

  it("are silent while the motor is off and heard while LOAD\"$\",8 runs it", () => {
    const on = boot(1000);
    const off = boot(0);
    // --- At READY the motor is off: nothing to hear (after the first frame, whose buffer still holds the last of the
    // --- boot's own drive sounds, a faint 3e-5 RMS)
    difference(on, off, 1);
    expect(Math.max(...difference(on, off, 20))).toBe(0);
    on.typeText('LOAD"$",8\n');
    off.typeText('LOAD"$",8\n');
    const loading = difference(on, off, 60);
    // --- The motor runs up within a few frames and is heard from then on (a whir of a few hundredths)
    expect(Math.max(...loading.slice(0, 5))).toBeGreaterThan(0);
    expect(Math.min(...loading.slice(30))).toBeGreaterThan(0.005);
    expect(Math.max(...loading)).toBeLessThan(0.5);
  });

  it("change nothing in the machine: the LOAD runs the same with them on or off", () => {
    const on = boot(1000);
    const off = boot(0);
    on.typeText('LOAD"$",8\n');
    off.typeText('LOAD"$",8\n');
    on.runFrames(300);
    off.runFrames(300);
    expect(on.x.c64GetDriveCycles()).toBe(off.x.c64GetDriveCycles());
    expect(on.x.c64GetDrivePc()).toBe(off.x.c64GetDrivePc());
    expect(on.screenText()).toEqual(off.screenText());
  });
});
