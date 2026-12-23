import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { writeIntelHex } from "@common/utils/intelHex";
import { createMbc2Session, REPO_ROOT, type Mbc2TestSession } from "../harness/mbc2";

/**
 * Klive's Intel HEX loader, boot mode 5 (`mbc2-iload.kz80.asm`; plan §0.2): the image in the core is exactly what Klive's
 * assembler makes of its source, and it keeps the board's rules (RP §8). `MBC2_ILOAD_UPDATE=1` writes the image; the core
 * is built from it, so run the tests once more after that.
 */
const FOLDER = join(REPO_ROOT, "src/emu/machines/mbc2/wasm/mbc2");
const HEADER = join(FOLDER, "mbc2-iload.h");
const ORIGIN = 0xfcf0;

function headerText(image: number[]): string {
  const lines: string[] = [];
  for (let i = 0; i < image.length; i += 16) {
    lines.push("  " + image.slice(i, i + 16).map((b) => `0x${b.toString(16).padStart(2, "0")}u`).join(", "));
  }
  return (
    "/* Klive's Intel HEX loader, assembled from `mbc2-iload.kz80.asm`. Generated: `MBC2_ILOAD_UPDATE=1` with\n" +
    " * `test/mbc2-hw/iload.test.ts`; do not edit. */\n" +
    `#define MBC2_ILOAD_ADDRESS 0x${ORIGIN.toString(16)}u\n` +
    `static const uint8_t mbc2ILoadImage[] = {\n${lines.join(",\n")}\n};\n`
  );
}

describe("Klive's Intel HEX loader", () => {
  it("is its source, assembled", async () => {
    const source = readFileSync(join(FOLDER, "mbc2-iload.kz80.asm"), "utf8");
    const output = await new Z80Assembler().compile(source, new AssemblerOptions());
    expect(output.errors.map((e) => `${e.line}: ${e.message}`)).toEqual([]);
    const segments = output.segments.filter((s) => s.emittedCode.length > 0);
    expect(segments.map((s) => s.startAddress)).toEqual([ORIGIN]);
    const image = segments[0].emittedCode;
    expect(ORIGIN + image.length).toBeLessThanOrEqual(0x10000);
    if (process.env.MBC2_ILOAD_UPDATE) writeFileSync(HEADER, headerText(image));
    expect(readFileSync(HEADER, "utf8")).toBe(headerText(image));
  });

  /** A board waiting for a file */
  async function waiting(): Promise<Mbc2TestSession> {
    const s = await createMbc2Session({ bootMode: "iload" });
    return s.waitForText("Send an Intel HEX file:\r\n").clearText();
  }

  /** `ld sp,8000h`, sends `!`, halts */
  const PROGRAM = [0x31, 0x00, 0x80, 0x3e, 0x01, 0xd3, 0x01, 0x3e, 0x21, 0xd3, 0x00, 0x76];

  it("loads a file and starts its first address", async () => {
    const s = await waiting();
    s.send(writeIntelHex([{ address: 0x4000, data: PROGRAM }, { address: 0x2000, data: [1, 2, 3] }]));
    s.waitForText("Loaded, starting\r\n!");
    expect(s.halted).toBe(true);
    expect([s.peek(0x4000), s.peek(0x2002)]).toEqual([0x31, 3]);
    expect(s.screenText().join("\n")).toContain("Loaded, starting");
  });

  it("takes lower case digits, and skips what is not a record", async () => {
    const s = await waiting();
    s.send(`; a comment\r\n${writeIntelHex([{ address: 0x4000, data: PROGRAM }]).toLowerCase()}`);
    s.waitForText("starting\r\n!");
  });

  it.each([
    ["a bad checksum", ":0140000000C0\r\n", "Bad checksum"],
    ["a digit that is none", ":01400000G0BF\r\n", "Not a hex digit"],
    ["a record type it does not know", ":020000040000FA\r\n", "Unknown record type"],
    ["an address of its own", ":01FCF0000013\r\n", "Address FCF0h or above"],
    ["a record that runs into it", ":02FCEF00000013\r\n", "Address FCF0h or above"],
    ["a file with no data", ":00000001FF\r\n", "Nothing to start"]
  ])("halts on %s", async (_, data, message) => {
    const s = await waiting();
    s.send(data).waitForText(message);
    s.runUntil(() => s.halted);
  });
});
