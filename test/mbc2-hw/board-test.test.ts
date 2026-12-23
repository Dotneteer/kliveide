import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { writeIntelHex } from "@common/utils/intelHex";
import { createMbc2Session, REPO_ROOT, type Mbc2SessionOptions } from "../harness/mbc2";
import { Mbc2MemoryCard, patternDisk } from "../harness/mbc2/memoryCard";
import { decode } from "../../dev/research/z80-mbc2/board-test/decode.cjs";

/**
 * The program for owners of a real board (`dev/research/z80-mbc2/board-test/`), on Klive's: the HEX file is its source, and
 * the decoder finds in its output the times Klive assumes. `MBC2_BOARD_TEST_UPDATE=1` writes the HEX file.
 */
const FOLDER = join(REPO_ROOT, "dev/research/z80-mbc2/board-test");
const HEX = join(FOLDER, "mbc2-board-test.hex");
const SERVICE_US = 30;

async function run(options: Mbc2SessionOptions) {
  const s = await createMbc2Session({ bootMode: "iload", ...options });
  s.waitForText("Send an Intel HEX file:\r\n").send(readFileSync(HEX, "utf8"));
  const from = s.mbc2.GetTacts() >>> 0;
  s.waitForText("Done.", 150_000); // every sector the program asks for ends a frame
  const seconds = ((s.mbc2.GetTacts() >>> 0) - from) / (options.clock ?? 4_000_000);
  return { text: s.text(), screen: s.screenText().join("\n"), seconds, result: decode(s.text()) };
}

describe("The test program for a real board", () => {
  it("is its source, assembled", async () => {
    const source = readFileSync(join(FOLDER, "mbc2-board-test.kz80.asm"), "utf8");
    const output = await new Z80Assembler().compile(source, new AssemblerOptions());
    expect(output.errors.map((e) => `${e.line}: ${e.message}`)).toEqual([]);
    const segments = output.segments.filter((s) => s.emittedCode.length > 0);
    expect(segments.map((s) => s.startAddress)).toEqual([0x8000]);
    const hex = writeIntelHex([{ address: 0x8000, data: segments[0].emittedCode }]);
    if (process.env.MBC2_BOARD_TEST_UPDATE) writeFileSync(HEX, hex);
    expect(readFileSync(HEX, "utf8")).toBe(hex);
  });

  it.each([[4_000_000], [8_000_000]])("measures the times Klive's board has (%i Hz)", async (clock) => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(64) });
    const { screen, seconds, result } = await run({ clock, card });
    if (process.env.MBC2_BOARD_TEST_SHOW) writeFileSync(process.env.MBC2_BOARD_TEST_SHOW, `${screen}\n${seconds} s`);
    // --- What is copied off the screen has every line too
    expect(decode(screen).times).toEqual(result.times);
    expect(result.clock).toBeCloseTo(clock / 1_000_000, 1);
    expect(result.txFree).toBe(63);
    expect(result.vectors).toEqual([0xff, 0xff]);
    expect(Object.keys(result.times)).toHaveLength(17);
    for (const [name, { average }] of Object.entries(result.times)) {
      expect(Math.abs(average - SERVICE_US), `${name}: ${average} us`).toBeLessThan(1);
    }
    expect(result.times.READ512.error).toBe(0);
    expect(card.log.filter((entry) => entry.startsWith("write"))).toEqual([]);
  });

  it("skips the disk without a card, and still finds the vector", async () => {
    const { text, result } = await run({});
    expect(text).toContain("(no disk, skipped)");
    expect(Object.keys(result.times)).toHaveLength(11);
    expect(result.vectors).toEqual([0xff, 0xff]);
  });
});
