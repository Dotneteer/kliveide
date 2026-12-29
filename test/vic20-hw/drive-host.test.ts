import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { AUDIO_SAMPLE_RATE, DISK_A_CHANGES, DISK_A_WP } from "@emu/machines/machine-props";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { DRIVE1541_DOS_PARTITION } from "@common/commodore/drive8Space";
import { decodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { MC_VIC20_DRIVE_SOUND } from "@common/machines/constants";
import { DSK_WHOLE_IMAGE_KEY } from "@emu/machines/disk/disk-changes";
import type { RomSource } from "@common/roms/romIdentity";
import { MEDIA_DISK_A } from "@common/structs/project-const";

import { fileNames, testDisk } from "../drive-hw/test-disk";
import { KERNAL_KEY_WAIT } from "../harness/vic20";
import { bootMachineToBasic, createVic20Machine, machineScreenText, runMachineFrames } from "../harness/vic20/machine";

/*
 * Drive 8 through the VIC-20's IDE host (`dev/plans/commodore/VIC20.md` step 9h), which the C64's shares (`CbmMachineBase.ts`; the
 * C64's own tests go deeper): the disk from the media store, the guest's writes back to it, Load and Run, the panel, the
 * sounds, the DOS ROM, and `drive8:` breakpoints and steps.
 */

type WithSources = { getRomSources(withBytes?: boolean, addressSpace?: string): Record<number, RomSource> };

async function withDisk(config = {}): Promise<Vic20WasmV2Machine> {
  const m = await createVic20Machine(config);
  m.setMachineProperty(MEDIA_DISK_A, testDisk());
  bootMachineToBasic(m);
  // --- The VIC-20 is at READY before the drive has finished its own power-on test, whose motor and LED still run
  for (let i = 0, off = 0; off < 60; i++) {
    if (i > 600) throw new Error("the drive did not finish its power-on test");
    runMachineFrames(m, 1);
    off = decodeCbmDriveStatus(m.driveStatus).motor ? 0 : off + 1;
  }
  return m;
}

/** Types lines through the KERNAL's buffer, as Run does, and runs until `done` */
function typed(m: Vic20WasmV2Machine, text: string, done: () => boolean, maxFrames = 3000): void {
  m.typeText(text);
  for (let i = 0; !done(); i++) {
    if (i > maxFrames) throw new Error(`no end to ${JSON.stringify(text)}`);
    runMachineFrames(m, 1);
  }
}

describe("the VIC-20 host's drive 8", () => {
  it("loads and runs the disk's first program (Machine > Disks > Load and Run)", async () => {
    const m = await withDisk();
    await m.executeCustomCommand("loadAndRunDisk");
    for (let i = 0; i < 3000 && !machineScreenText(m).includes("HELLO FROM DISK"); i++) runMachineFrames(m, 1);
    expect(machineScreenText(m)).toContain("HELLO FROM DISK");
  });

  it("types nothing for the drive before it has started: the KERNAL would wait for ever", async () => {
    const m = await createVic20Machine();
    m.setMachineProperty(MEDIA_DISK_A, testDisk());
    bootMachineToBasic(m);
    expect(decodeCbmDriveStatus(m.driveStatus).motor).toBe(true);
    typed(m, 'LOAD"HELLO",8\rRUN\r', () => machineScreenText(m).includes("HELLO FROM DISK"));
  });

  it("hands the guest's writes over as the disk's new image, once the motor stops; none from a protected disk", async () => {
    const save = async (writeProtected: boolean) => {
      const m = await withDisk();
      m.setMachineProperty(DISK_A_WP, writeProtected);
      let image: Uint8Array | undefined;
      typed(m, '10 PRINT"X"\rSAVE"X",8\r', () => decodeCbmDriveStatus(m.driveStatus).motor);
      for (let i = 0; i < 1500 && !image; i++) {
        runMachineFrames(m, 1);
        m.flushDiskChanges();
        image = (m.getMachineProperty(DISK_A_CHANGES) as Map<number, Uint8Array> | undefined)?.get(DSK_WHOLE_IMAGE_KEY);
      }
      expect(decodeCbmDriveStatus(m.driveStatus).motor).toBe(false);
      return image;
    };
    expect(fileNames((await save(false))!)).toEqual(["HELLO", "DATA", "X"]);
    expect(await save(true)).toBeUndefined();
  });

  it("shows the drive for the media strip and the panel", async () => {
    const m = await withDisk();
    expect(decodeCbmDriveStatus(m.driveStatus)).toMatchObject({ attached: true, motor: false, led: false });
    typed(m, 'LOAD"$",8\r', () => decodeCbmDriveStatus(m.driveStatus).led);
    const { drive, via } = m.getCbmDriveState(1)!;
    expect([drive.device, drive.inserted, drive.motor, drive.led, drive.track, via.number]).toEqual([8, true, true, true, 18, 2]);
  });

  it("sounds only when the setting is on, live, and changes nothing in the machine", async () => {
    const runs = [];
    for (const on of [true, false]) {
      const m = await withDisk({ [MC_VIC20_DRIVE_SOUND]: on });
      m.setMachineProperty(AUDIO_SAMPLE_RATE, 44_100);
      typed(m, 'LOAD"$",8\r', () => decodeCbmDriveStatus(m.driveStatus).led);
      runMachineFrames(m, 5);
      const samples = () => m.getAudioSamples().map((s) => s.left);
      const swing = Math.max(...samples()) - Math.min(...samples());
      await m.executeCustomCommand(`driveSound:${on ? "off" : "on"}`);
      runMachineFrames(m, 30);
      const after = Math.max(...samples()) - Math.min(...samples());
      runs.push({ on: on ? swing : after, off: on ? after : swing, pc: m.pc, drive: m.getCpuStateOf(1)!.tacts, screen: machineScreenText(m) });
    }
    for (const run of runs) expect(run.on).toBeGreaterThan(run.off * 3 + 0.005);
    expect([runs[0].pc, runs[0].drive, runs[0].screen]).toEqual([runs[1].pc, runs[1].drive, runs[1].screen]);
  });

  it("names the DOS ROM for the drive's address space, apart from the computer's", async () => {
    const m = (await createVic20Machine()) as unknown as WithSources;
    const sources = m.getRomSources(true, "drive8");
    expect(Object.keys(sources).map(Number)).toEqual([DRIVE1541_DOS_PARTITION]);
    expect(sources[DRIVE1541_DOS_PARTITION].path).toMatch(/1541-dos-325302-01-901229-05\.rom$/);
  });
});

type Action = "continue" | "stepInto";

function debug(m: Vic20WasmV2Machine, action: Action): void {
  const ctx = m.executionContext;
  ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
  ctx.debugStepMode = action === "continue" ? DebugStepMode.StopAtBreakpoint : DebugStepMode.StepInto;
  try {
    for (let frames = 0; m.executeMachineFrame() !== FrameTerminationMode.DebugEvent; frames++) {
      if (frames > 200) throw new Error(`no stop after 200 frames (${action})`);
    }
  } finally {
    ctx.frameTerminationMode = FrameTerminationMode.Normal;
    ctx.debugStepMode = DebugStepMode.NoDebug;
  }
}

describe("drive 8 in the VIC-20's debugger", () => {
  /** In the idle DOS's loop (the C64's drive-debug-host test) */
  const IDLE = 0xec2d;
  async function debugged() {
    const m = await withDisk();
    const ds = new DebugSupport(undefined, []);
    connectConditionSupport(ds, m as never);
    m.executionContext.debugSupport = ds;
    return { m, ds, drive: () => m.getCpuStateOf(1)! };
  }

  it("a drive8: breakpoint stops the run at the drive's instruction, again and again", async () => {
    const { m, ds, drive } = await debugged();
    ds.addBreakpoint({ address: IDLE, cpuIndex: 1, exec: true });
    debug(m, "continue");
    expect(drive().pc).toBe(IDLE);
    const tacts = drive().tacts;
    debug(m, "continue");
    expect(drive().pc).toBe(IDLE);
    expect(drive().tacts).toBeGreaterThan(tacts);
  });

  it("steps the drive as the debug target, and the computer's breakpoints still stop it", async () => {
    const { m, ds, drive } = await debugged();
    m.setDebugTarget(1);
    for (let i = 0; i < 50; i++) {
      const before = drive().tacts;
      debug(m, "stepInto");
      expect(drive().tacts - before).toBeGreaterThanOrEqual(2);
      // --- With an interrupt's entry when one comes
      expect(drive().tacts - before).toBeLessThanOrEqual(8 + 7);
    }
    for (let pc = KERNAL_KEY_WAIT.from; pc <= KERNAL_KEY_WAIT.to; pc++) ds.addBreakpoint({ address: pc, exec: true });
    debug(m, "continue");
    expect(m.pc).toBeGreaterThanOrEqual(KERNAL_KEY_WAIT.from);
    expect(m.pc).toBeLessThanOrEqual(KERNAL_KEY_WAIT.to);
  });

  it("stops where the drive reads a flagged address of its own", async () => {
    const { m, ds, drive } = await debugged();
    ds.addBreakpoint({ address: 0x0072, cpuIndex: 1, memoryRead: true });
    debug(m, "continue");
    expect(Array.from(drive().lastMemoryReads)).toContain(0x0072);
  });
});
