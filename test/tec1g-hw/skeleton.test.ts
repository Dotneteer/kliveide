import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MC_TEC1G_ROM_FILE, MC_TEC1G_U9_FILE } from "@common/machines/constants";
import { createTec1gSession, type Tec1gSessionOptions } from "../harness/tec1g";

/*
 * The TEC-1G's memory system and ports, by hand-assembled probes (`dev/plans/TEC1G_PLAN.md` §8 `skeleton`, milestone
 * b; RP §4, §5). Every probe ends in `JR $` and runs from RAM at 1000h.
 */

const dir = mkdtempSync(join(tmpdir(), "tec1g-skeleton-"));

/** A chip image whose every 2K block starts with its own number and repeats it at offset 7FFh */
function markedImage(size: number, name: string): string {
  const image = new Uint8Array(size).fill(0x00);
  for (let block = 0; block < size / 0x800; block++) {
    image[block * 0x800] = 0x40 + block;
    image[block * 0x800 + 0x7ff] = 0x40 + block;
  }
  const path = join(dir, name);
  writeFileSync(path, image);
  return path;
}

async function withChip(size: number, options: Tec1gSessionOptions = {}) {
  return createTec1gSession({
    rom: "file",
    nmi: "keypad",
    ...options,
    config: { [MC_TEC1G_ROM_FILE]: markedImage(size, `chip-${size}.bin`), ...options.config }
  });
}

/** OUT (FFh),A with A = value, then JR $ */
const setLatch = (value: number) => [0x3e, value, 0xd3, 0xff, 0x18, 0xfe];

describe("TEC-1G memory at RESET (RP §4.2)", () => {
  it("maps the ROM window's first 2K at 0000h, RAM at 0800h-7FFFh and FFh at 8000h with U9 empty", async () => {
    const s = await withChip(0x8000);
    expect(s.systemLatch).toBe(0x00);
    expect([s.peek(0x0000), s.peek(0x07ff)]).toEqual([0x40, 0x40]);
    expect([s.peek(0xc000), s.peek(0xc800), s.peek(0xffff)]).toEqual([0x40, 0x41, 0x47]);
    s.probe([0x3e, 0x99, 0x32, 0x00, 0x08, 0x32, 0xff, 0x7f, 0x32, 0x00, 0x80, 0x18, 0xfe]);
    expect([s.peek(0x0800), s.peek(0x7fff), s.peek(0x8000)]).toEqual([0x99, 0x99, 0xff]);
  });

  it("turns the shadow off with latch bit 0: RAM at 0000h, writable", async () => {
    const s = await withChip(0x8000);
    s.probe([...setLatch(0x01).slice(0, 4), 0x3e, 0x5a, 0x32, 0x00, 0x00, 0x18, 0xfe]);
    expect(s.systemLatch).toBe(0x01);
    expect(s.peek(0x0000)).toBe(0x5a);
    expect(s.peek(0xc000)).toBe(0x40);
  });

  it("PROTECT (bit 1) drops writes to 4000h-7FFFh and keeps bank 0 writable", async () => {
    const s = await withChip(0x8000);
    s.poke(0x4000, 0x11).poke(0x2000, 0x22);
    s.probe([...setLatch(0x02).slice(0, 4), 0x3e, 0x77, 0x32, 0x00, 0x40, 0x32, 0x00, 0x20, 0x18, 0xfe]);
    expect([s.peek(0x4000), s.peek(0x2000)]).toEqual([0x11, 0x77]);
  });

  it("EXPAND (bit 2) picks the half of a 32K RAM in U9, read back at port 03h bit 3", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", u9: "ram" });
    // --- 8000h = 01h with EXPAND low; latch 04h; 8000h = 02h; latch 00h
    s.probe([
      0x3e, 0x01, 0x32, 0x00, 0x80,
      0x3e, 0x04, 0xd3, 0xff, 0x3e, 0x02, 0x32, 0x00, 0x80,
      0xdb, 0x03, 0x32, 0x00, 0x20,
      0x3e, 0x00, 0xd3, 0xff, 0x18, 0xfe
    ]);
    expect(s.peek(0x8000)).toBe(0x01);
    expect(s.peek(0x2000) & 0x08).toBe(0x08);
    s.probe(setLatch(0x04));
    expect(s.peek(0x8000)).toBe(0x02);
  });

  it("shows a ROM in U9 and drops writes to it", async () => {
    const s = await createTec1gSession({
      rom: "mon1b",
      nmi: "keypad",
      u9: "rom",
      config: { [MC_TEC1G_U9_FILE]: markedImage(0x4000, "u9-16k.bin") }
    });
    expect([s.peek(0x8000), s.peek(0x8800), s.peek(0xbfff)]).toEqual([0x40, 0x41, 0x47]);
    s.probe([0x3e, 0x00, 0x32, 0x00, 0x80, 0x18, 0xfe]);
    expect(s.peek(0x8000)).toBe(0x40);
  });
});

describe("TEC-1G ROM chips and SW3/SW4 (RP §4.3)", () => {
  // --- [size, A14, A15, the block numbers seen at C000h and FFFFh's block]
  const CASES: [number, boolean, boolean, number, number][] = [
    [0x0800, false, false, 0x40, 0x40],
    [0x0800, true, true, 0x40, 0x40],
    [0x1000, false, false, 0x40, 0x40],
    [0x1000, true, false, 0x41, 0x41],
    [0x2000, false, false, 0x40, 0x43],
    [0x4000, true, true, 0x40, 0x47],
    [0x8000, false, false, 0x40, 0x47],
    [0x8000, true, false, 0x48, 0x4f],
    [0x10000, false, true, 0x50, 0x57],
    [0x10000, true, true, 0x58, 0x5f]
  ];
  for (const [size, a14, a15, first, last] of CASES) {
    it(`a ${size / 1024}K chip with SW3 ${a14 ? "high" : "low"}, SW4 ${a15 ? "high" : "low"}`, async () => {
      const s = await withChip(size, { romA14: a14, romA15: a15 });
      expect(s.peek(0xc000).toString(16)).toBe(first.toString(16));
      expect(s.peek(0xffff).toString(16)).toBe(last.toString(16));
      expect(s.peek(0x0000)).toBe(first);
    });
  }

  it("applies a switch change at the next RESET, not at once (D9)", async () => {
    const s = await withChip(0x8000);
    await s.machine.executeCustomCommand("romA14:1");
    expect(s.peek(0xc000)).toBe(0x40);
    expect(s.tec1g.GetPendingRomA14()).toBe(1);
    s.machine.reset();
    expect(s.peek(0xc000)).toBe(0x48);
  });
});

describe("TEC-1G ports (RP §5)", () => {
  it("answers 00h-07h at 80h-87h, nothing at 08h, 88h, F7h, and ignores A8-A15", async () => {
    const s = await withChip(0x8000);
    // --- LD BC,5A81h / LD A,3Ch / OUT (C),A: the digit latch through a mirror with a high byte
    s.probe([0x01, 0x81, 0x5a, 0x3e, 0x3c, 0xed, 0x79, 0x18, 0xfe]);
    expect(s.digitLatch).toBe(0x3c);
    for (const port of [0x08, 0x88, 0xf7]) expect(s.readPort(port)).toBe(0xff);
  });

  it("port 03h reports the CONFIG switches, CART, G.INPUT and /KDA", async () => {
    const s = await withChip(0x8000);
    expect(s.readPort(0x03) & 0x7f).toBe(0x40);
    await s.machine.executeCustomCommand("config:5");
    await s.machine.executeCustomCommand("gInput:1");
    expect(s.readPort(0x03) & 0x7f).toBe(0x40 | 0x20 | 0x05);
    s.keyDown(0x07).runFrames(2);
    expect(s.readPort(0x03) & 0x40).toBe(0);
  });

  it("an IN from 01h, 02h or FFh loads FFh into that latch (Q6)", async () => {
    const s = await withChip(0x8000);
    s.probe([0xdb, 0x01, 0xdb, 0x02, 0x18, 0xfe]);
    expect([s.digitLatch, s.segmentLatch]).toEqual([0xff, 0xff]);
    s.probe([0xdb, 0xff, 0x18, 0xfe]);
    // --- Shadow off, PROTECT and EXPAND on, CAPS on
    expect(s.systemLatch).toBe(0xff);
  });

  it("an OUT to 03h or FEh stores nothing", async () => {
    const s = await withChip(0x8000);
    const before = s.readPort(0x03);
    s.probe([0x3e, 0x00, 0xd3, 0x03, 0xd3, 0xfe, 0x18, 0xfe]);
    expect(s.readPort(0x03)).toBe(before);
  });

  it("RESET clears the system latch and both display latches", async () => {
    const s = await withChip(0x8000);
    s.probe([0x3e, 0x07, 0xd3, 0xff, 0xd3, 0x01, 0xd3, 0x02, 0x18, 0xfe]);
    expect([s.systemLatch, s.digitLatch, s.segmentLatch]).toEqual([0x07, 0x07, 0x07]);
    s.machine.reset();
    expect([s.systemLatch, s.digitLatch, s.segmentLatch]).toEqual([0, 0, 0]);
    expect(s.peek(0x0000)).toBe(0x40);
  });
});
