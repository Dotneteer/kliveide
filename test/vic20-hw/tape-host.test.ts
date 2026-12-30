import { describe, expect, it } from "vitest";

import { decodeCbmTapeStatus } from "@common/commodore/tapeStatus";
import { MEDIA_TAPE } from "@common/structs/project-const";
import { FAST_LOAD, REWIND_REQUESTED, SAVED_TO_TAPE } from "@emu/machines/machine-props";
import { readTap, TAP_PLATFORM_VIC20, writeTap, type TapImage } from "@emu/machines/commodore/TapFile";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";

import { bootMachineToBasic, createVic20Machine, machineScreenText, runMachineFrames } from "../harness/vic20/machine";

/*
 * The VIC-20's Datasette in the IDE's host (`dev/plans/commodore/VIC20.md` step 9i; `CbmTape.ts`, shared with the C64, whose
 * tests are `test/c64-hw/tape-host.test.ts`): a SAVE handed over as a VIC-20 `.tap`, and Load and Run with fast load.
 */

function framesUntil(m: Vic20WasmV2Machine, done: () => boolean, limit: number, what: string): number {
  for (let i = 0; i < limit; i++) {
    if (done()) return i;
    runMachineFrames(m, 1);
  }
  throw new Error(`${what}: not after ${limit} frames`);
}

/** SAVEs `10 PRINT"HI"` as MY PROG and gives the file handed over */
async function saved(modelId?: string): Promise<{ name: string; contents: Uint8Array }> {
  const m = bootMachineToBasic(await createVic20Machine({}, modelId));
  m.typeText('10 PRINT"HI"\r');
  runMachineFrames(m, 10);
  await m.executeCustomCommand("tapeRecord");
  m.typeText('SAVE"MY PROG"\r');
  let file: { name: string; contents: Uint8Array } | undefined;
  let files = 0;
  framesUntil(
    m,
    () => {
      const now = m.getMachineProperty(SAVED_TO_TAPE);
      if (now && now !== file) files++;
      file = now;
      return files === 2;
    },
    400,
    "the header and the data handed over"
  );
  return file!;
}

describe("The VIC-20's Datasette in the host", () => {
  it.each([["vic20-pal", 0], ["vic20-ntsc", 1]])("%s: Record hands a SAVE over as a VIC-20's .tap, which Load and Run starts", async (modelId, video) => {
    const file = await saved(modelId);
    expect(file.name).toBe("my prog.tap");
    // --- The platform and the video standard, whose clock the pulses count
    expect([file.contents[13], file.contents[14]]).toEqual([TAP_PLATFORM_VIC20, video]);

    const m = bootMachineToBasic(await createVic20Machine({}, modelId));
    expect(() => m.getTapeLoadFlow()).toThrow("no tape");
    m.setMachineProperty(MEDIA_TAPE, readTap(file.contents, TAP_PLATFORM_VIC20) as TapImage);
    const flow = m.getTapeLoadFlow();
    expect(flow.map((step) => step.type)).toEqual(["Start", "TypeText", "KeepPc"]);
    m.typeText((flow[1] as { text: string }).text);
    // --- Fast load: 16 s of tape in some 60 host frames
    const frames = framesUntil(m, () => /RUN\nHI\n/.test(machineScreenText(m)), 300, "the program's text");
    expect(frames).toBeLessThan(250);
    const { seconds, totalSeconds, motor } = decodeCbmTapeStatus(m.tapeStatus);
    expect(motor).toBe(false);
    expect(seconds).toBeGreaterThan(totalSeconds - 2);
    m.setMachineProperty(REWIND_REQUESTED, true);
    expect(decodeCbmTapeStatus(m.tapeStatus).seconds).toBe(0);
  });

  it("without fast load the tape plays in real time", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    m.setMachineProperty(FAST_LOAD, false);
    m.setMachineProperty(MEDIA_TAPE, readTap((await saved()).contents, TAP_PLATFORM_VIC20) as TapImage);
    m.typeText("LOAD\r");
    framesUntil(m, () => decodeCbmTapeStatus(m.tapeStatus).motor, 100, "the motor");
    runMachineFrames(m, 55);
    expect(decodeCbmTapeStatus(m.tapeStatus).seconds).toBe(1);
  });

  it("leaves a C64's tape out of the deck", async () => {
    const m = await createVic20Machine();
    m.setMachineProperty(MEDIA_TAPE, readTap(writeTap(new Uint8Array(100).fill(0x30))));
    expect(decodeCbmTapeStatus(m.tapeStatus).held).toBe(false);
  });
});
