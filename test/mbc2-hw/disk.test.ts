import { describe, expect, it } from "vitest";

import { createMbc2Session, Mbc2MemoryCard, patternDisk, type Mbc2SessionOptions } from "../harness/mbc2";

/**
 * The disk operations (`dev/research/z80-mbc2/README.md` §6; plan §3.3): the errors, the sector's place in the file, and the
 * one thing the core must get right: a request for the card is made at an OUT, and a later instruction finds the answer.
 */

/** An operation with its data bytes */
const op = (code: number, ...bytes: number[]) =>
  `  ld a,${code}\n  out (1),a\n` + bytes.map((b) => `  ld a,${b}\n  out (0),a\n`).join("");
/** An operation's one byte into the log at 9000h, IX */
const get = (code: number) => `${op(code)}  in a,(0)\n  ld (ix+0),a\n  inc ix\n`;
const MOUNT = get(0x87);
const ERR = get(0x85);
const disk = (n: number) => op(0x09, n);
const track = (n: number) => op(0x0a, n & 0xff, n >> 8);
const sector = (n: number) => op(0x0b, n);
/** A whole sector to `address` by INIR, and from it by OTIR */
const readTo = (address: number) => `${op(0x86)}  ld hl,${address}\n  ld bc,0\n  inir\n  inir\n`;
const writeFrom = (address: number) => `${op(0x0c)}  ld hl,${address}\n  ld bc,0\n  otir\n  otir\n`;

async function run(source: string, card?: Mbc2MemoryCard, options: Mbc2SessionOptions = {}) {
  const s = await createMbc2Session({ ...options, card });
  await s.bootSource(`  .org 0\nStart:\n  ld sp,8000h\n  ld ix,9000h\n${source}\nDone:\n  jr Done\n`);
  s.runFrames(12);
  const log = Array.from({ length: s.machine.ix - 0x9000 }, (_, i) => s.peek(0x9000 + i));
  return { s, log };
}
const bytesAt = (s: Awaited<ReturnType<typeof run>>["s"], address: number, length = 512) =>
  Uint8Array.from({ length }, (_, i) => s.peek(address + i));

describe("Z80-MBC2: disks", () => {
  it("reads the sector at (track * 32 + sector) * 512", async () => {
    const card = new Mbc2MemoryCard({ "DS0N03.DSK": patternDisk(200) });
    const { s, log } = await run(MOUNT + disk(3) + ERR + sector(7) + track(5) + ERR + readTo(0xa000) + ERR, card);
    expect(log).toEqual([0, 0, 0, 0]);
    expect(card.log).toEqual(["mount", "open DS0N03.DSK", "read DS0N03.DSK 167"]);
    expect(bytesAt(s, 0xa000)).toEqual(card.files["DS0N03.DSK"].slice(167 * 512, 168 * 512));
    expect(s.mbc2.GetOpcode()).toBe(0xff);
  });

  it("writes a sector and reads it back", async () => {
    const card = new Mbc2MemoryCard({ "DS2N15.DSK": patternDisk(64) });
    const fill = "  ld hl,0b000h\n  ld de,0b001h\n  ld bc,511\n  ld (hl),0a5h\n  ldir\n";
    const { s, log } = await run(
      fill + MOUNT + disk(15) + track(1) + sector(2) + writeFrom(0xb000) + ERR + readTo(0xa000) + ERR,
      card,
      { diskSet: 2 }
    );
    expect(log).toEqual([0, 0, 0]);
    expect(card.log.slice(-2)).toEqual(["write DS2N15.DSK 34", "read DS2N15.DSK 34"]);
    expect(bytesAt(s, 0xa000)).toEqual(new Uint8Array(512).fill(0xa5));
    // --- Its neighbours are as they were
    const pattern = patternDisk(64);
    expect(card.files["DS2N15.DSK"].slice(0, 34 * 512)).toEqual(pattern.slice(0, 34 * 512));
    expect(card.files["DS2N15.DSK"].slice(35 * 512)).toEqual(pattern.slice(35 * 512));
  });

  it("gives an error for each thing that can be wrong", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log } = await run(
      ERR + // after a RESET
        disk(0) + ERR + // no card mounted: a program that IOS did not load from it must do it
        MOUNT + disk(100) + ERR + disk(42) + ERR + disk(0) + ERR +
        track(512) + ERR + sector(32) + ERR + track(0) + ERR + sector(1) + ERR,
      card
    );
    expect(log).toEqual([19, 5, 0, 16, 3, 0, 17, 18, 18, 0]);
  });

  it("answers SDMOUNT with the card's absence, and leaves ERRDISK alone", async () => {
    expect((await run(MOUNT + ERR)).log).toEqual([2, 19]);
  });

  it("loses a failed SELDISK when a track or sector follows, and finds no open file then", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log, s } = await run(MOUNT + disk(1) + track(0) + ERR + readTo(0xa000) + ERR, card);
    expect(log).toEqual([0, 0, 4]);
    expect(bytesAt(s, 0xa000)).toEqual(new Uint8Array(512));
    expect(card.log).toEqual(["mount", "open DS0N01.DSK"]);
  });

  it("closes the open file at a mount", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log } = await run(MOUNT + disk(0) + MOUNT + sector(0) + readTo(0xa000) + ERR, card);
    expect(log).toEqual([0, 0, 4]);
  });

  it("transfers nothing after an error: READSECT ends at its 512th byte, WRITESECT stays", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const read = await run(MOUNT + disk(0) + sector(99) + readTo(0xa000) + ERR, card);
    expect(read.log).toEqual([0, 18]);
    expect(read.s.mbc2.GetOpcode()).toBe(0xff);
    const write = await run(MOUNT + disk(0) + sector(99) + writeFrom(0xa000), card);
    expect(write.s.mbc2.GetOpcode()).toBe(0x0c);
    expect(card.files["DS0N00.DSK"]).toEqual(patternDisk(4));
  });

  it("reads and writes nothing after the end of a short file", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log, s } = await run(
      MOUNT + disk(0) + sector(4) + readTo(0xa000) + ERR + sector(4) + writeFrom(0xa000) + ERR + sector(3) + readTo(0xa200) + ERR,
      card
    );
    expect(log).toEqual([0, 19, 19, 0]);
    expect(card.log).toEqual(["mount", "open DS0N00.DSK", "read DS0N00.DSK 3"]);
    expect(bytesAt(s, 0xa000)).toEqual(new Uint8Array(512));
    expect(card.files["DS0N00.DSK"].length).toBe(4 * 512);
  });

  it("gives the 32-byte pieces that are there of a file that ends inside a sector", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(1).slice(0, 100) });
    const { log, s } = await run(MOUNT + disk(0) + sector(0) + readTo(0xa000) + ERR, card);
    expect(log).toEqual([0, 19]);
    expect(bytesAt(s, 0xa000)).toEqual(Uint8Array.from({ length: 512 }, (_, i) => (i < 96 ? i : 0)));
  });

  it("reads where the file stands with an illegal track and no error, as SELDISK leaves it", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log } = await run(MOUNT + track(600) + disk(0) + ERR + readTo(0xa000) + ERR + readTo(0xa200), card);
    expect(log).toEqual([0, 0, 0]);
    expect(card.log.slice(-2)).toEqual(["read DS0N00.DSK 0", "read DS0N00.DSK 1"]);
  });

  it("finds a failed read at the first IN, not at the STORE", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    card.broken.add("DS0N00.DSK");
    const { log } = await run(MOUNT + disk(0) + sector(0) + op(0x86) + ERR + op(0x86) + "  in a,(0)\n" + ERR + sector(0) + readTo(0xa000) + ERR, card);
    // --- Petit FatFs has no open file after a failure
    expect(log).toEqual([0, 0, 1, 4]);
  });

  it("gives a write-protected card's writes a disk error", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    card.writeProtected = true;
    const { log } = await run(MOUNT + disk(0) + sector(0) + writeFrom(0xa000) + ERR, card);
    expect(log).toEqual([0, 1]);
    expect(card.files["DS0N00.DSK"]).toEqual(patternDisk(4));
  });

  it("asks once for a READSECT that is stored and not read", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { log } = await run(MOUNT + disk(0) + sector(1) + op(0x86) + ERR + readTo(0xa000) + ERR, card);
    expect(log).toEqual([0, 0, 0]);
    expect(card.log.filter((l) => l.startsWith("read"))).toEqual(["read DS0N00.DSK 1", "read DS0N00.DSK 1"]);
  });

  it("leaves the boot file open for a program that came from the card", async () => {
    // --- No SDMOUNT and no SELDISK: SELSECT clears the error, and the file is the one IOS loaded
    const body = [0x31, 0, 0x80, 0x3e, 0x0b, 0xd3, 1, 0x3e, 0, 0xd3, 0, 0x3e, 0x86, 0xd3, 1, 0xdb, 0, 0x32, 0, 0x90, 0x76];
    const card = new Mbc2MemoryCard({ "AUTOBOOT.BIN": Uint8Array.from({ length: 1024 }, (_, i) => body[i] ?? 0) });
    const s = await createMbc2Session({ bootMode: "autoboot", card });
    s.runUntil(() => s.halted);
    expect(s.peek(0x9000)).toBe(0x31);
  });

  it("forgets the file when the user changes the card", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { s } = await run(MOUNT + disk(0) + sector(0) + "Again:\n" + op(0x0c) + "  halt\n  jr Again\n", card);
    s.machine.card.changed();
    expect(s.mbc2.GetDiskFile() >>> 0).toBe(0xffffffff);
  });

  it("lights SD while a sector moves", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const loop = MOUNT + disk(0) + "Again:\n" + sector(0) + readTo(0xa000) + "  jr Again\n";
    const { s } = await run(loop, card);
    expect(s.indicators("persisted")[4]).toBeGreaterThan(0);
    expect((await run("")).s.indicators("persisted")[4]).toBe(0);
  });
});

describe("Z80-MBC2: the debugger over a disk operation", () => {
  it("steps over the STORE, and the first IN has the sector", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(4) });
    const { s } = await run("", card);
    await s.bootSource(
      `  .org 0\n  ld ix,9000h\n${MOUNT}${disk(0)}${sector(1)}  ld a,86h\n  jp Store\n  .org 1000h\nStore:\n  out (1),a\n  in a,(0)\n  ld (0a000h),a\n  jr $\n`
    );
    s.breakpoint(0x1000);
    expect(s.debug("continue")).toBe(0x1000);
    expect(s.debug("stepInto")).toBe(0x1002);
    expect(s.debug("stepInto")).toBe(0x1004);
    expect(s.machine.a).toBe(patternDisk(4)[512]);
  });

  it("stops at a breakpoint between the requests", async () => {
    const card = new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(64) });
    const { s } = await run("", card);
    await s.bootSource(
      `  .org 0\n  ld sp,8000h\n  ld ix,9000h\n${MOUNT}${disk(0)}Next:\n  ld a,(9100h)\n  inc a\n  ld (9100h),a\n  call Sector\n  jr Next\nSector:\n  ld b,a\n  ld a,0bh\n  out (1),a\n  ld a,b\n  out (0),a\n${readTo(0xa000)}  jp Got\n  .org 1000h\nGot:\n  ret\n`
    );
    s.breakpoint(0x1000);
    for (const n of [1, 2, 3]) {
      expect(s.debug("continue")).toBe(0x1000);
      expect(s.peek(0xa000)).toBe(n);
    }
  });
});
