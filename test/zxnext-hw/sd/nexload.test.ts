import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { NexFileWriter } from "@main/z80-compiler/nex-file-writer";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";

import { bootNextZxos, type NextTestSession, type NextZxosBoot } from "../../harness/zxnext";

/*
 * SPI-015 - What Klive's NEX writer makes, loaded by the real `.nexload` of NextZXOS.
 *
 * The expectations come from the loader's source (the distribution's `src/asm/nexload/nexload.asm`): it reads the file front to
 * back, the blocks the header names, and jumps to PC; what the file holds after the last bank it leaves
 * alone. With a file handle address of 1 it leaves the file open there and passes the handle in BC.
 *
 * NextZXOS boots once, with every program on the card; each test starts from a checkpoint of its menu.
 */

const RTC = { year: 26, month: 9, date: 18, day: 6, hours: 12, minutes: 34, seconds: 56 };
const ENTRY = 0x8000;

/** Bytes that differ from their neighbours and from a shifted copy of themselves */
const pattern = (length: number, seed: number) =>
  Uint8Array.from({ length }, (_, i) => (i * 7 + (i >> 8) * 13 + seed) & 0xff);

const EXTRA = pattern(1_883, 5);
const ULA = pattern(6_912, 1);
const TIMEX = pattern(12_288, 1);
const LAYER2 = pattern(49_152, 11);
const FILES: Record<string, Uint8Array> = {
  // --- Two files, so the read also shows that they follow one another with nothing between them
  "one.bin": EXTRA.slice(0, 1_000),
  "two.bin": EXTRA.slice(1_000),
  "ula.bin": ULA,
  "timex.bin": TIMEX,
  "layer2.bin": LAYER2,
  "palette.bin": pattern(512, 99),
  "copper.bin": pattern(2_048, 3)
};

const APPEND_PROGRAM = `
        .model next
        .savenex filehandle "open"
        .savenex append "one.bin"
        .savenex append "two.bin"
        .savenex stackaddr $C000
        .org $8000
        jr Start
Handle:
        .defb 0
Count:
        .defw 0
CloseError:
        .defb $FF
Start:
        ld a,c
        ld (Handle),a
        ld ix,$9000
        ld bc,$2000             ; more than there is: BC comes back with what was read
        rst $08
        .defb $9D               ; F_READ
        ld (Count),bc
        ld a,(Handle)
        rst $08
        .defb $9B               ; F_CLOSE
        ld a,0
        adc a,a
        ld (CloseError),a
        nextreg $7F,$A5
        jr $
`;

/** A program that only waits, so the picture stays as the loader left it */
const waiting = (...pragmas: string[]) =>
  [".model next", ...pragmas.map((p) => `.savenex ${p}`), ".org $8000", "jr $"].join("\n");

const PROGRAMS: Record<string, string> = {
  append: APPEND_PROGRAM,
  ula: waiting(`screen "ula", "ula.bin"`),
  hires: waiting(`screen "hires-mono", "timex.bin"`),
  ulapal: waiting(`screen "ula", "ula.bin"`, `palette "palette.bin"`),
  hirespal: waiting(`screen "hires-mono", "timex.bin"`, `palette "palette.bin"`),
  hicol: waiting(`screen "hires-color", "timex.bin"`),
  hicolpal: waiting(`screen "hires-color", "timex.bin"`, `palette "palette.bin"`),
  pal: waiting(`palette "palette.bin"`),
  lorespal: waiting(`screen "lores", "timex.bin"`, `palette "palette.bin"`),
  l2pal: waiting(`screen "layer2", "layer2.bin"`, `palette "palette.bin"`),
  copper: waiting(`copper "copper.bin"`)
};

describe("SPI-015: .nexload loads what the NEX writer makes", () => {
  const dir = mkdtempSync(join(tmpdir(), "klive-nexload-"));
  const nexOf = (name: string) => join(dir, "nex", `${name}.nex`);
  let boot: NextZxosBoot | undefined;

  beforeAll(async () => {
    mkdirSync(join(dir, "nex"));
    for (const [name, data] of Object.entries(FILES)) writeFileSync(join(dir, name), data);
    const card: Record<string, string> = {};
    for (const [name, source] of Object.entries(PROGRAMS)) {
      const output = await new Z80Assembler().compile(source, new AssemblerOptions());
      expect(output.errors.filter((e) => !e.isWarning).map((e) => `${e.line}: ${e.message}`), name).toEqual([]);
      writeFileSync(nexOf(name), await NexFileWriter.fromAssemblerOutput(output, dir, async (f) => readFileSync(f)));
      card[`${name}.nex`] = nexOf(name);
    }
    boot = await bootNextZxos(RTC, undefined, card);
    boot.s.captureCheckpoint("menu");
  }, 300_000);

  afterAll(() => {
    boot?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** The session with the program loaded, before its first instruction */
  async function load(name: string): Promise<NextTestSession> {
    const { s } = boot!;
    s.restoreCheckpoint("menu");
    return await s.nexload(`${name}.nex`, ENTRY);
  }

  const expectBytes = (s: NextTestSession, address: number, bytes: Uint8Array, what: string) =>
    expect(Array.from(s.peekBytes(address, 64)), what).toEqual(Array.from(bytes.slice(0, 64)));
  const expectProgram = (s: NextTestSession) =>
    expect(Array.from(s.peekBytes(ENTRY, 2)), "the program: jr $").toEqual([0x18, 0xfe]);

  it(".savenex append: the program reads the data from the handle in C", async () => {
    // --- The header, bank 2, the data
    expect(readFileSync(nexOf("append")).length).toBe(16_896 + 1_883);
    const s = await load("append");
    await s.runUntilReadyAsync({ maxFrames: 200 });
    expect(s.peekWord(ENTRY + 3), "bytes read").toBe(EXTRA.length);
    expect(s.peek(ENTRY + 5), "F_CLOSE's carry").toBe(0);
    expect(Array.from(s.peekBytes(0x9000, EXTRA.length))).toEqual(Array.from(EXTRA));
  }, 60_000);

  it("a ULA screen", async () => {
    const s = await load("ula");
    expectBytes(s, 0x4000, ULA, "the picture");
    expectProgram(s);
  }, 60_000);

  it("a hi-res screen", async () => {
    const s = await load("hires");
    expectBytes(s, 0x4000, TIMEX, "the first half");
    expectBytes(s, 0x6000, TIMEX.slice(0x1800), "the second half");
    expectProgram(s);
  }, 60_000);

  /*
   * The palette: the loader reads the block only when none of the flags 2 (ULA), 8 (HiRes) and 16 (HiColour)
   * is set, whatever flag 128 says, and none at all without a loading screen. The writer leaves the block out
   * then; written, it would shift all that follows by 512 bytes.
   */
  it.each([
    ["a ULA screen", "ulapal", ULA],
    ["a hi-res screen", "hirespal", TIMEX],
    ["a hi-colour screen", "hicolpal", TIMEX]
  ])("%s with a palette", async (_what, name, picture) => {
    const s = await load(name);
    expectBytes(s, 0x4000, picture, "the picture");
    expectProgram(s);
  }, 60_000);

  it("a palette without a loading screen", async () => {
    expectProgram(await load("pal"));
  }, 60_000);

  it("a LoRes screen with a palette, which the loader reads", async () => {
    expect(readFileSync(nexOf("lorespal")).length).toBe(512 + 512 + 12_288 + 16_384);
    const s = await load("lorespal");
    expectBytes(s, 0x4000, TIMEX, "the first half");
    expectBytes(s, 0x6000, TIMEX.slice(0x1800), "the second half");
    expectProgram(s);
  }, 60_000);

  it("a Layer 2 screen with a palette, which the loader reads", async () => {
    expect(readFileSync(nexOf("l2pal")).length).toBe(512 + 512 + 49_152 + 16_384);
    const s = await load("l2pal");
    expect(Array.from(s.ramPages(18).slice(0, 64)), "the picture").toEqual(Array.from(LAYER2.slice(0, 64)));
    expectProgram(s);
  }, 60_000);

  // --- The loader reads a 12,288-byte screen for each of the flags 8 and 16: hi-colour has only 16
  it("a hi-colour screen", async () => {
    const s = await load("hicol");
    expectBytes(s, 0x4000, TIMEX, "the pixels");
    expectBytes(s, 0x6000, TIMEX.slice(0x1800), "the colours");
    expectProgram(s);
  }, 60_000);

  // --- The loader has no code for a Copper block; written, it would be the start of the first bank
  it("a program with .savenex copper", async () => {
    expectProgram(await load("copper"));
  }, 60_000);
});
