import { describe, expect, it } from "vitest";

import { BinaryReader } from "@common/utils/BinaryReader";
import { SAVED_TO_TAPE } from "@emu/machines/machine-props";
import { TzxReader } from "@emu/machines/tape/TzxReader";
import { createSp128Session } from "../harness/sp128";

/*
 * SAVE to tape on the 128K, with the real ROMs. The ROM waits 50 frames between the header and the data:
 * 3,545,400 T on the 128K, 3,584,000 T on a Pentagon, and as many times more as the clock is faster.
 */
describe("SAVE to tape on the 128K", () => {
  it.each([
    { model: "sp128", basic: "128 BASIC", multiplier: 1 },
    { model: "sp128", basic: "128 BASIC", multiplier: 2 },
    { model: "sp128", basic: "128 BASIC", multiplier: 8 },
    { model: "sp128", basic: "48 BASIC", multiplier: 1 },
    { model: "pentagon", basic: "128 BASIC", multiplier: 1 }
  ] as const)("$model: a SAVE from $basic at $multiplier x has its header and its data", async ({ model, basic, multiplier }) => {
    const s = await createSp128Session(model);
    s.runFrames(200);
    s.machine.targetClockMultiplier = multiplier;
    // --- The start-up menu: Tape Loader, 128 BASIC, Calculator, 48 BASIC
    for (let i = 0; i < (basic === "128 BASIC" ? 1 : 3); i++) s.typeKeys([["CShift", "N6"]]).runFrames(10);
    s.typeKeys([["Enter"]]).runFrames(100);
    // --- 48 BASIC's keyword entry: P is PRINT, S is SAVE
    const [program, save] = basic === "128 BASIC" ? ["10 PRINT 7\n", 'SAVE "abc"\n'] : ["10 p7\n", 's"abc"\n'];
    s.typeText(program).runFrames(60).typeText(save).runFrames(60).typeKeys([["Enter"]]).runFrames(900);

    const file = s.machine.getMachineProperty(SAVED_TO_TAPE) as { name: string; contents: Uint8Array } | undefined;
    expect(file, s.screenText()).toBeDefined();
    expect(file!.name).toBe("abc.tzx");
    const reader = new TzxReader(new BinaryReader(file!.contents));
    expect(reader.readContent()).toBeNull();
    const blocks = reader.dataBlocks.map((b) => b.getDataBlock()!.data);
    expect(blocks.map((b) => b[0])).toEqual([0x00, 0xff]);
    for (const block of blocks) expect(block.reduce((x, b) => x ^ b, 0)).toBe(0);
    // --- The data is the program in memory
    const [header, data] = blocks;
    expect(data).toHaveLength(header[12] + header[13] * 256 + 2);
    const prog = s.peekWord(0x5c53);
    expect([...data.subarray(1, -1)]).toEqual(Array.from({ length: data.length - 2 }, (_, i) => s.peek(prog + i)));
  }, 120_000);
});
