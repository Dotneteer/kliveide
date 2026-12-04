import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { MEDIA_TAPE } from "@common/structs/project-const";
import { FAST_LOAD, REWIND_REQUESTED, SAVED_TO_TAPE } from "@emu/machines/machine-props";
import { decodeCbmTapeStatus } from "@common/commodore/tapeStatus";
import { cbmBlockPayload, decodeCbmTape, kernalTap, readTap, tapPulses, writeTap, type TapImage } from "@emu/machines/commodore/TapFile";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import type { Channel, RequestMessage } from "@messaging/messages-core";
import { MessengerBase } from "@messaging/MessengerBase";
import { MachineController } from "@emu/machines/MachineController";
import createAppStore from "@state/store";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/** The controller's messages to the main process, answered at once */
class ResolvingMessenger extends MessengerBase {
  protected send(message: RequestMessage): void {
    if (message.correlationId != null) {
      this.processResponse({ type: "ApiMethodResponse", correlationId: message.correlationId, result: undefined });
    }
  }
  get requestChannel(): Channel {
    return "EmuToMain";
  }
  get responseChannel(): Channel {
    return "EmuToMainResponse";
  }
}

/*
 * The C64's Datasette in the IDE's host (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m, D-7.16; `CbmTape.ts`):
 * a TAP from the media store, Load and Run with fast load, Rewind, the status the media strip shows, Record and the
 * `.tap` a SAVE is handed over as, and Eject.
 */

// --- 10 POKE 49152,7
const LINE = [0x0a, 0x00, 0x97, ..."49152,7".split("").map((ch) => ch.charCodeAt(0)), 0x00];
const NEXT = 0x0801 + 2 + LINE.length;
const PRG = Uint8Array.from([0x01, 0x08, NEXT & 0xff, NEXT >> 8, ...LINE, 0x00, 0x00]);

function frame(m: C64WasmV2Machine): void {
  const ctx = m.executionContext;
  ctx.frameTerminationMode = FrameTerminationMode.Normal;
  ctx.debugStepMode = DebugStepMode.NoDebug;
  m.executeMachineFrame();
}

function framesUntil(m: C64WasmV2Machine, done: () => boolean, limit: number, what: string): number {
  for (let i = 0; ; i++) {
    if (done()) return i;
    if (i >= limit) throw new Error(`${what}: not after ${limit} frames`);
    frame(m);
  }
}

describe("C64 Datasette in the host", () => {
  it("Load and Run through the controller resets, types LOAD, presses C= after FOUND and types RUN; fast load plays the tape in a fraction of its time", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    expect(m.tapeStatus).toBe(0);
    const tap = readTap(kernalTap(PRG, "POKE")) as TapImage;
    m.setMachineProperty(MEDIA_TAPE, tap);
    const status = decodeCbmTapeStatus(m.tapeStatus);
    expect(status).toMatchObject({ held: true, motor: false, recording: false, seconds: 0 });
    // --- The header's 10 s leader, the gap and the blocks: about 13 s of tape
    expect(status.totalSeconds).toBeGreaterThanOrEqual(12);

    // --- As the IDE runs it: the flow's Start resets the machine, which drops typing queued before it
    expect(m.getTapeLoadFlow().map((step) => step.type)).toEqual(["Start", "TypeText", "KeepPc"]);
    const controller = new MachineController(createAppStore("test-c64-tape"), new ResolvingMessenger(), m as never);
    const started = Date.now();
    try {
      await controller.runTapeLoad(false);
      for (let i = 0; i < 300 && m.doReadMemory(0xc000) !== 7; i++) await new Promise((r) => setTimeout(r, 100));
      const seconds = (Date.now() - started) / 1000;
      expect(m.doReadMemory(0xc000), "the program's POKE").toBe(7);
      // --- The controller runs in real time: 13 s of tape and the KERNAL's ~12 s FOUND wait in a few seconds
      expect(seconds).toBeLessThan(10);
      const after = decodeCbmTapeStatus(m.tapeStatus);
      expect(after.motor).toBe(false);
      expect(after.seconds).toBeGreaterThan(after.totalSeconds - 2);
      m.setMachineProperty(REWIND_REQUESTED, true);
      expect(decodeCbmTapeStatus(m.tapeStatus).seconds).toBe(0);
    } finally {
      // --- (the controller attaches its store's media again: this store has no tape)
      await controller.stop();
    }
  });

  it("without fast load the tape plays in real time", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    m.setMachineProperty(FAST_LOAD, false);
    m.setMachineProperty(MEDIA_TAPE, readTap(kernalTap(PRG, "POKE")) as TapImage);
    m.typeText("LOAD\r");
    framesUntil(m, () => decodeCbmTapeStatus(m.tapeStatus).motor, 100, "the motor");
    for (let i = 0; i < 50; i++) frame(m);
    // --- 50 frames of PAL: one second of tape
    expect(decodeCbmTapeStatus(m.tapeStatus).seconds).toBe(1);
    // --- A LOAD typed by hand: the KERNAL's FOUND wait is not cut short (no C= from the host)
    framesUntil(m, () => !decodeCbmTapeStatus(m.tapeStatus).motor, 700, "FOUND");
    for (let i = 0; i < 300; i++) frame(m);
    expect(decodeCbmTapeStatus(m.tapeStatus).motor).toBe(false);
  });

  it("PLAY held at READY runs the motor at the machine's own speed; the counter stops at the tape's end", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    // --- Two seconds of tape: pulses of 255 * 8 cycles
    const pulses = Math.round((2 * 985248) / 2040);
    const tap = readTap(writeTap(new Uint8Array(pulses).fill(0xff))) as TapImage;
    m.setMachineProperty(MEDIA_TAPE, tap);
    expect(decodeCbmTapeStatus(m.tapeStatus).totalSeconds).toBe(2);
    // --- The KERNAL's interrupt runs the motor while a key is held, its interlock ($C0) clear: no fast load
    framesUntil(m, () => decodeCbmTapeStatus(m.tapeStatus).motor, 10, "the motor");
    for (let i = 0; i < 50; i++) frame(m);
    expect(decodeCbmTapeStatus(m.tapeStatus).seconds).toBe(1);
    // --- Past the tape's end the motor runs on; the counter does not
    for (let i = 0; i < 150; i++) frame(m);
    expect(decodeCbmTapeStatus(m.tapeStatus)).toMatchObject({ motor: true, seconds: 2, totalSeconds: 2 });
  });

  it("Record hands a SAVE over as a .tap named after the program; a start's empty tape keeps it recording", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    m.typeText("10 POKE49152,7\r");
    for (let i = 0; i < 10; i++) frame(m);
    await m.executeCustomCommand("tapeRecord");
    // --- The controller attaches the media store's (empty) tape at every start: the recording goes on
    m.setMachineProperty(MEDIA_TAPE, []);
    expect(decodeCbmTapeStatus(m.tapeStatus)).toMatchObject({ held: true, recording: true });
    m.typeText('SAVE"MY PROG"\r');
    const saves: { name: string; contents: Uint8Array }[] = [];
    framesUntil(
      m,
      () => {
        const saved = m.getMachineProperty(SAVED_TO_TAPE);
        if (saved && saves[saves.length - 1] !== saved) saves.push(saved);
        return saves.length === 2;
      },
      400,
      "the header and the data handed over"
    );
    // --- The header's stop hands over a header; the data's stop the whole file, under the same name
    expect(saves.map((s) => s.name)).toEqual(["my prog.tap", "my prog.tap"]);
    const tap = readTap(saves[1].contents) as TapImage;
    const payloads = decodeCbmTape(tapPulses(tap.data, tap.version)).map((block) => cbmBlockPayload(block));
    expect(payloads[2]).toEqual(Array.from(PRG.subarray(2)));

    await m.executeCustomCommand("tapeEject");
    expect(decodeCbmTapeStatus(m.tapeStatus).held).toBe(false);
  });
});
