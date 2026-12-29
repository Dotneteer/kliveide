import { describe, expect, it } from "vitest";

import { createTestRomSession, program, stores, VIC20_MAP, VIC20_RAM } from "../harness/vic20";
import { readCbmRom } from "../harness/commodore/roms";

/* The memory map per RAM configuration (`dev/plans/commodore/VIC20.md` step 9c, VIC20 §3), on Klive's test ROM */

const BLOCKS: [name: string, bit: number, from: number, to: number][] = [
  ["3K", VIC20_RAM.k3, 0x0400, 0x1000],
  ["BLK1", VIC20_RAM.blk1, 0x2000, 0x4000],
  ["BLK2", VIC20_RAM.blk2, 0x4000, 0x6000],
  ["BLK3", VIC20_RAM.blk3, 0x6000, 0x8000],
  ["BLK5", VIC20_RAM.blk5, 0xa000, 0xc000]
];

describe("The VIC-20's memory", () => {
  it.each(BLOCKS)("%s is RAM only when it is fitted", (_name, bit, from, to) => {
    const code = program(...stores([from, 0x5a], [to - 1, 0xa5]));
    const fitted = createTestRomSession(code, { ram: bit }).runFrames(1);
    expect([fitted.peek(from), fitted.peek(to - 1)]).toEqual([0x5a, 0xa5]);
    const without = createTestRomSession(code, { ram: 0x1f & ~bit });
    const before = [without.ram[from], without.ram[to - 1]];
    without.runFrames(1);
    expect([without.ram[from], without.ram[to - 1]]).toEqual(before);
    expect(without.x.vic20GetMap(from >> 10)).toBe(VIC20_MAP.open);
    expect(without.x.vic20GetMap((to - 1) >> 10)).toBe(VIC20_MAP.open);
  });

  it("has 1K at $0000 and 4K at $1000 in every configuration, and nothing at $9800-$9FFF", () => {
    for (const ram of [0, 0x1f]) {
      const vic = createTestRomSession(program(...stores([0x03ff, 1], [0x1000, 2], [0x1fff, 3])), { ram }).runFrames(1);
      expect([vic.peek(0x03ff), vic.peek(0x1000), vic.peek(0x1fff)]).toEqual([1, 2, 3]);
      expect([0x9800, 0x9c00].map((a) => vic.x.vic20GetMap(a >> 10))).toEqual([VIC20_MAP.open, VIC20_MAP.open]);
    }
  });

  it("shows the ROMs, which writes do not change", () => {
    const vic = createTestRomSession(program(...stores([0x8008, 0x12], [0xc000, 0x34]))).runFrames(1);
    const chargen = readCbmRom("vic20-chargen-901460-03");
    const basic = readCbmRom("vic20-basic-901486-01");
    expect([vic.peek(0x8008), vic.peek(0x8fff)]).toEqual([chargen[8], chargen[0xfff]]);
    expect([vic.peek(0xc000), vic.peek(0xdfff)]).toEqual([basic[0], basic[0x1fff]]);
    expect(vic.peek(0xe000)).toBe(0xa9);
  });

  it("keeps four bits of a colour RAM byte; the others are the last byte on the VIC's bus", () => {
    // --- No columns: the VIC fetches nothing, so its bus keeps the CPU's last byte there, the $CA written to $97FF
    const vic = createTestRomSession(program(...stores([0x9400, 0x35], [0x97ff, 0xca]))).runFrames(1);
    expect([vic.colorRam[0], vic.colorRam[0x3ff]]).toEqual([0x05, 0x0a]);
    expect([vic.peek(0x9400), vic.peek(0x97ff)]).toEqual([0xc5, 0xca]);
  });

  it("selects VIA1 by A4 and VIA2 by A5, and both together", () => {
    // --- Both direction registers through $9132, then a port B value in each and in both
    const vic = createTestRomSession(program(...stores([0x9132, 0xff], [0x9110, 0x3c], [0x9120, 0xf0]))).runFrames(1);
    expect([vic.peek(0x9112), vic.peek(0x9122)]).toEqual([0xff, 0xff]);
    expect([vic.peek(0x9110), vic.peek(0x9120), vic.peek(0x9130)]).toEqual([0x3c, 0xf0, 0x30]);
  });

  it("a peek of a VIA register leaves its flags", () => {
    // --- VIA2's timer 1 one-shot: the flag sets, and a CPU read of T1C-L would clear it
    const vic = createTestRomSession(program(...stores([0x9124, 0x10], [0x9125, 0x00]))).runFrames(1);
    expect(vic.peek(0x912d) & 0x40).toBe(0x40);
    vic.peek(0x9124);
    expect(vic.peek(0x912d) & 0x40).toBe(0x40);
  });
});
