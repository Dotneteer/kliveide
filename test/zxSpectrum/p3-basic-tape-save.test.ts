import { describe, expect, it } from "vitest";

import { BinaryReader } from "@common/utils/BinaryReader";
import { SAVED_TO_TAPE } from "@emu/machines/machine-props";
import { TzxReader } from "@emu/machines/tape/TzxReader";
import { p3ModelRomSet, type P3ModelId } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { createSp128Session, type Sp128TestSession } from "../harness/sp128";

/*
 * SAVE to tape on the +2A/+3, with the real ROMs. +3 BASIC does not enter ROM 3's SA-BYTES at $04C2 as
 * 48 BASIC does, but at $04C6, with a return address of its own; the end of a block goes through its
 * ROM switching; and the ROM waits 50 frames, over 3,500,000 T, between the header and the data.
 */

const MODELS: P3ModelId[] = ["plus2a", "plus3-v40-fdd1", "plus3-fdd1", "plus2a-es", "nofdd"];

/** The start-up menu, `downs` items down, then ENTER */
async function startBasic(model: P3ModelId, downs: number): Promise<Sp128TestSession> {
  const s = await createSp128Session(model);
  s.runTo(p3ModelRomSet(model).mainWaitingLoop, { maxFrames: 600 });
  s.runFrames(5);
  for (let i = 0; i < downs; i++) s.typeKeys([["CShift", "N6"]]).runFrames(5);
  return s.typeKeys([["Enter"]]).runFrames(100);
}

const saved = (s: Sp128TestSession) =>
  s.machine.getMachineProperty(SAVED_TO_TAPE) as { name: string; contents: Uint8Array } | undefined;

function savedBlocks(contents: Uint8Array): Uint8Array[] {
  const reader = new TzxReader(new BinaryReader(contents));
  expect(reader.readContent()).toBeNull();
  return reader.dataBlocks.map((b) => b.getDataBlock()!.data);
}

/** The header and the program's block of a one-line program called "abc" */
function expectSavedProgram(s: Sp128TestSession): void {
  const file = saved(s);
  expect(file, s.screenText()).toBeDefined();
  expect(file!.name).toBe("abc.tzx");
  const blocks = savedBlocks(file!.contents);
  expect(blocks.map((b) => b[0])).toEqual([0x00, 0xff]);
  const [header, data] = blocks;
  expect(header).toHaveLength(19);
  expect(data).toHaveLength(header[12] + header[13] * 256 + 2);
  // --- Every byte counts: the blocks' parities are right, and the data is the program in memory
  for (const block of blocks) expect(block.reduce((x, b) => x ^ b, 0)).toBe(0);
  const prog = s.peekWord(0x5c53);
  expect([...data.subarray(1, -1)]).toEqual(Array.from({ length: data.length - 2 }, (_, i) => s.peek(prog + i)));
}

/** After a report the first key only brings the editor back */
const backToEditor = (s: Sp128TestSession) => s.typeKeys([["Enter"]]).runFrames(60);

/** Types the program and SAVE "abc", up to the key the ROM waits for */
function startPlus3Save(s: Sp128TestSession, model: P3ModelId): void {
  s.typeText("10 PRINT 7\n").runFrames(50);
  // --- A machine with a drive, and the +3E's ROMs, save to the disk until they are told otherwise
  if (model !== "plus2a" && model !== "plus2a-es") {
    s.typeText('SAVE "t:"\n').runFrames(100);
    backToEditor(s);
  }
  s.typeText('SAVE "abc"\n').runFrames(50).typeKeys([["Enter"]]);
}

describe("SAVE to tape on the +2A/+3", () => {
  it.each(MODELS)("%s: a SAVE from +3 BASIC has its header and its data", async (model) => {
    const s = await startBasic(model, 1);
    startPlus3Save(s, model);
    s.runFrames(800);
    expectSavedProgram(s);
  }, 120_000);

  it("a second SAVE from +3 BASIC is a file of its own", async () => {
    const s = await startBasic("plus2a", 1);
    startPlus3Save(s, "plus2a");
    s.runFrames(800);
    backToEditor(s).typeText('SAVE "xyz"\n').runFrames(50).typeKeys([["Enter"]]).runFrames(800);
    expect(saved(s)!.name).toBe("xyz.tzx");
    expect(savedBlocks(saved(s)!.contents)).toHaveLength(2);
  }, 120_000);

  it("BREAK in the middle of a SAVE from +3 BASIC saves no block", async () => {
    const s = await startBasic("plus2a", 1);
    startPlus3Save(s, "plus2a");
    // --- The header's pilot takes about 246 frames from the key, and its 19 bytes 5: this is among them
    s.runFrames(242);
    s.typeKeys([["CShift", "Space"]]).runFrames(200);
    expect(s.screenText()).toContain("BREAK");
    expect(saved(s)).toBeUndefined();
  }, 120_000);

  it("a SAVE from 48 BASIC has its header and its data", async () => {
    const s = await startBasic("plus2a", 3);
    // --- Keyword entry: P is PRINT, S is SAVE
    s.typeText("10 p7\n").runFrames(20).typeText('s"abc"\n').runFrames(50).typeKeys([["Enter"]]).runFrames(800);
    expectSavedProgram(s);
  }, 120_000);
});
