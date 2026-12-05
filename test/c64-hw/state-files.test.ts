import { describe, expect, it } from "vitest";

import { MEDIA_DISK_A } from "@common/structs/project-const";
import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { readWasmLayout } from "@emu/machines/state/wasmLayout";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";
import { testDisk } from "../drive-hw/test-disk";
import { expectSameBytes } from "../expectBytes";

/*
 * The C64's Klive state files (`dev/plans/commodore/IDE_INTEGRATION.md` step 7e). The machine-wide determinism proof
 * is in `test/wasm/state/machine-state-determinism.test.ts`; here:
 *
 * - trap T9a (`dev/ai/wasm-core-debug.md`): the sound output's host settings - the sample rate, the 6581 filter's
 *   quality and bias, the mixer's gains - never reach a static a state keeps, so two machines that differ only in
 *   them have equal images;
 * - a state loads into another machine and runs on there;
 * - the disk a state brings is detached from any file (state-files plan D11): the guest's writes to it are not
 *   published, so they never land in the file the machine had before.
 */

/** A program at $C000 that plays voice 1 through the filter and sweeps its pitch and the cutoff */
const SID_SWEEP = [
  0xa9, 0x1f, 0x8d, 0x18, 0xd4, // LDA #$1F / STA $D418: volume 15, low-pass
  0xa9, 0xf0, 0x8d, 0x06, 0xd4, // LDA #$F0 / STA $D406: sustain 15
  0xa9, 0xf1, 0x8d, 0x17, 0xd4, // LDA #$F1 / STA $D417: resonance 15, voice 1 filtered
  0xa9, 0x21, 0x8d, 0x04, 0xd4, // LDA #$21 / STA $D404: sawtooth, gate
  0xee, 0x00, 0xc1, // loop: INC $C100
  0xad, 0x00, 0xc1, // LDA $C100
  0x8d, 0x01, 0xd4, // STA $D401: pitch
  0x8d, 0x16, 0xd4, // STA $D416: cutoff
  0x4c, 0x14, 0xc0 // JMP loop
];

async function playing(modelId?: string): Promise<C64WasmV2Machine> {
  const m = bootMachineToBasic(await createC64Machine({}, modelId));
  SID_SWEEP.forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
  m.pc = 0xc000;
  return m;
}

function runFrames(m: C64WasmV2Machine, frames: number): void {
  for (let i = 0; i < frames; i++) m.executeMachineFrame();
}

describe("C64 state files", () => {
  it("are stamped with the core's layout, the sound output volatile", async () => {
    const m = await createC64Machine();
    const layout = readWasmLayout(m.runtime!.module)!;
    expect(layout.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    const volatile = layout.volatile.map((v) => v.symbol);
    expect(volatile).toEqual(expect.arrayContaining(["c64AudioSamples", "c64SidAnalog", "c64SidDecimator", "sidFilterBias", "c64Capture"]));
    // --- The digital SID, the drive and its disk are machine state
    expect(volatile).not.toEqual(expect.arrayContaining(["c64Sid"]));
    expect(volatile).not.toEqual(expect.arrayContaining(["c64Disk8"]));
  });

  it("keep the sound output's host settings out (T9a): changed mid-run, the images stay equal", async () => {
    const a = await playing();
    const b = await playing();
    a.setMachineProperty(AUDIO_SAMPLE_RATE, 48000);
    b.setMachineProperty(AUDIO_SAMPLE_RATE, 44100);
    runFrames(a, 5);
    runFrames(b, 5);
    // --- Only A's settings change, each while the voice plays through the filter
    await a.executeCustomCommand("sidFilter:linear");
    runFrames(a, 3);
    await a.executeCustomCommand("sidFilterBias:-1000");
    runFrames(a, 3);
    const voice = a.audioMixer.getAudioChannels()[0].id;
    a.audioMixer.setAudioChannelGain(voice, 0.25);
    a.audioMixer.setAudioTapsEnabled(true);
    runFrames(a, 3);
    a.setMachineProperty(AUDIO_SAMPLE_RATE, 22050);
    runFrames(a, 6);
    runFrames(b, 15);
    // --- The analog path ran: A heard its voice
    expect(a.getAudioSamples().some((s) => Math.abs(s.left) > 0.001)).toBe(true);
    expect(a.doReadMemory(0xc100)).toBe(b.doReadMemory(0xc100));
    expectSameBytes(a.saveMachineState().image, b.saveMachineState().image, "the images");
  });

  // --- A second model (8d): the C64C NTSC differs from the PAL C64 in every chip and in the timing
  it.each(["c64-pal", "c64c-ntsc"])("load into another machine, which runs on as the first one does (%s)", async (modelId) => {
    const a = await playing(modelId);
    const b = bootMachineToBasic(await createC64Machine({}, modelId));
    runFrames(a, 7);
    const saved = a.saveMachineState();
    runFrames(a, 10);
    b.loadMachineState(saved);
    runFrames(b, 10);
    expect([b.pc, b.a, b.x, b.y, b.s, b.p, b.tacts]).toEqual([a.pc, a.a, a.x, a.y, a.s, a.p, a.tacts]);
    expectSameBytes(b.saveMachineState().image, a.saveMachineState().image, "the images");
  });

  it("bring their disk detached: the guest's writes to it are not written back to any file", async () => {
    // --- A has a disk; B has another one from its own file
    const a = await createC64Machine();
    a.setMachineProperty(MEDIA_DISK_A, testDisk());
    bootMachineToBasic(a);
    const b = await createC64Machine();
    b.setMachineProperty(MEDIA_DISK_A, testDisk());
    bootMachineToBasic(b);
    const save = (m: C64WasmV2Machine) => {
      m.typeText('10 PRINT"SAVED"\rSAVE"NEWPROG",8\r');
      // --- Typing, then the save: the drive's motor runs and stops (~6 s)
      let image: Uint8Array | undefined;
      for (let frame = 0; frame < 900 && !image; frame++) {
        runFrames(m, 1);
        image = (m as unknown as { disks: { publish(force: boolean): Uint8Array | undefined } }).disks.publish(false);
      }
      return image;
    };
    // --- The control: B's own disk is written back when the motor stops
    const control = await createC64Machine();
    control.setMachineProperty(MEDIA_DISK_A, testDisk());
    bootMachineToBasic(control);
    expect(save(control), "the control's write-back").toBeDefined();

    b.loadMachineState(a.saveMachineState());
    expect(save(b), "a detached disk's write-back").toBeUndefined();
    // --- The guest did write: the restored disk in the core has written tracks, which are not published
    const x = b.runtime!.exports;
    x.c64DiskFlush();
    expect(Array.from({ length: 84 }, (_, t) => x.c64DiskIsDirty(t)).some(Boolean), "a written track").toBe(true);
    expect(b.takeDiskImage()).toBeUndefined();
  });
});
