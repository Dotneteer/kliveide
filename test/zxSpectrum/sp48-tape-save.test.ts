import { describe, expect, it } from "vitest";

import { spectrumChordsOf } from "@common/headless/keyboard";
import { BinaryReader } from "@common/utils/BinaryReader";
import { SAVED_TO_TAPE } from "@emu/machines/machine-props";
import { TzxReader } from "@emu/machines/tape/TzxReader";
import { createSp48Session } from "../harness/sp48";
import { createTimexSession } from "../harness/timex";

/*
 * SAVE to tape on the 48K, with the real ROM. The ROM waits 50 frames between the header and the data,
 * which are as many times more T-states as the clock is faster.
 */
describe("SAVE to tape on the 48K", () => {
  it.each([
    { machine: "48K", multiplier: 1 },
    { machine: "48K", multiplier: 2 },
    { machine: "48K", multiplier: 8 },
    // --- A TC2048 with the 48K's ROM: its core is built on the 48K's
    { machine: "Timex", multiplier: 2 }
  ])("$machine: a SAVE at $multiplier x has its header and its data", async ({ machine, multiplier }) => {
    const s = machine === "Timex" ? await createTimexSession() : await createSp48Session();
    const type = (text: string) => s.typeKeys(spectrumChordsOf(text));
    s.runFrames(150);
    s.machine.targetClockMultiplier = multiplier;
    // --- Keyword entry: P is PRINT, S is SAVE
    type("10 p7\n").runFrames(20);
    type('s"abc"\n').runFrames(50);
    type("\n").runFrames(900);

    const file = s.machine.getMachineProperty(SAVED_TO_TAPE) as { name: string; contents: Uint8Array } | undefined;
    expect(file).toBeDefined();
    expect(file!.name).toBe("abc.tzx");
    const reader = new TzxReader(new BinaryReader(file!.contents));
    expect(reader.readContent()).toBeNull();
    const blocks = reader.dataBlocks.map((b) => b.getDataBlock()!.data);
    expect(blocks.map((b) => b[0])).toEqual([0x00, 0xff]);
    for (const block of blocks) expect(block.reduce((x, b) => x ^ b, 0)).toBe(0);
    // --- The data is the program in memory
    const [header, data] = blocks;
    expect(data).toHaveLength(header[12] + header[13] * 256 + 2);
    const prog = s.peek(0x5c53) + s.peek(0x5c54) * 256;
    expect([...data.subarray(1, -1)]).toEqual(Array.from({ length: data.length - 2 }, (_, i) => s.peek(prog + i)));
  }, 120_000);
});
