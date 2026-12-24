import { describe, expect, it } from "vitest";

import { RC2014_PARTITION_NONE, rc2014ZedRamPartition, rc2014ZedRomPartition } from "@emu/machines/rc2014/rc2014Partitions";
import { MC_RC2014_ROM, MC_RC2014_ROM_FILE } from "@common/machines/constants";
import { createRc2014Session } from "../harness/rc2014";

/** The Zed's 512K ROM + 512K RAM (RP §6): four windows of 16K, a page number for each, and a latch that turns paging on */

/** A 512K chip whose every 16K page starts with JR $ and its number */
const CHIP = Uint8Array.from({ length: 0x80000 }, (_, i) => [0x18, 0xfe, i >> 14][i & 0x3fff] ?? 0xe5);
const zed = () => createRc2014Session({ model: "zedpro", rom: CHIP });
type Session = Awaited<ReturnType<typeof zed>>;

const WINDOWS = [0x0000, 0x4000, 0x8000, 0xc000];
/** The session's `out` runs from RAM, which the Zed starts without: these are the IDE's writes, which reach the same latches */
const out = (s: Session, port: number, value: number) => (s.machine.rc2014.WritePort(port, value), s);
const select = (s: Session, pages: number[]) => out(pages.reduce((x, page, w) => out(x, 0x78 + w, page), s), 0x7c, 1);
const seen = (s: Session) => WINDOWS.map((at) => s.peek(at + 2));

describe("RC2014 Zed Pro: the pages", () => {
  it("shows ROM page 0 in all four windows until paging is on", async () => {
    const s = await zed();
    expect(seen(s)).toEqual([0, 0, 0, 0]);
    s.poke(0x8002, 0x55);
    expect(seen(s)).toEqual([0, 0, 0, 0]);
    // --- The numbers are taken while paging is off, and count from the moment it is on
    [1, 2, 3, 31].forEach((page, w) => out(s, 0x78 + w, page));
    expect(seen(s)).toEqual([0, 0, 0, 0]);
    expect(seen(out(s, 0x7c, 1))).toEqual([1, 2, 3, 31]);
    // --- Only bit 0 of the latch counts
    expect(seen(out(s, 0x7c, 0xfe))).toEqual([0, 0, 0, 0]);
  });

  it("puts any page in any window, more than once too", async () => {
    const s = select(await zed(), [0x20, 0x20, 0x3f, 5]);
    s.poke(0x0002, 0x11).poke(0x8002, 0x22).poke(0xc002, 0x33);
    expect(seen(s)).toEqual([0x11, 0x11, 0x22, 5]);
    // --- Page numbers 40h-7Fh are nothing, and bit 7 is not looked at
    expect(seen(select(s, [0x40, 0x7f, 0xa0, 0x85]))).toEqual([0xff, 0xff, 0x11, 5]);
    s.poke(0x0002, 0x44);
    expect(s.peek(0x0002)).toBe(0xff);
  });

  it("decodes 70h-7Fh: A3 is left out, A2 is the latch", async () => {
    const s = await zed();
    [0x70, 0x71, 0x7a, 0x73].forEach((port, w) => out(s, port, w + 1));
    for (const port of [0x74, 0x77, 0x7c, 0x7f]) {
      out(s, port, 1);
      expect(seen(s)).toEqual([1, 2, 3, 4]);
      out(s, port, 0);
    }
    // --- Not with A7 set
    out(out(s, 0xf0, 9), 0xfc, 1);
    expect(seen(s)).toEqual([0, 0, 0, 0]);
  });

  it("does nothing on a read, which gives FFh", async () => {
    const s = select(await zed(), [0, 1, 2, 0x3f]);
    expect([0x78, 0x7b, 0x7c].map((port) => s.in(port))).toEqual([0xff, 0xff, 0xff]);
    expect(seen(s).slice(0, 3)).toEqual([0, 1, 2]);
  });

  it("goes back to ROM page 0 at a RESET, and keeps the numbers and the RAM", async () => {
    const s = select(await zed(), [3, 0x21, 0x22, 0x23]);
    s.poke(0x4002, 0x77).pressReset();
    expect(seen(s)).toEqual([0, 0, 0, 0]);
    expect([0, 1, 2, 3].map((w) => s.rc2014.GetWindowPage(w))).toEqual([3, 0x21, 0x22, 0x23]);
    expect(seen(out(s, 0x7c, 1)).slice(0, 2)).toEqual([3, 0x77]);
  });

  it("starts a program from the ROM that pages its own RAM in", async () => {
    // --- LD A,20h / OUT (7Ah),A / XOR A / OUT (78h),A / INC A / OUT (7Ch),A / LD SP,C000h / CALL 0011h / JR $ / LD (8000h),A / RET
    const program = [
      0x3e, 0x20, 0xd3, 0x7a, 0xaf, 0xd3, 0x78, 0x3c, 0xd3, 0x7c, 0x31, 0x00, 0xc0, 0xcd, 0x12, 0x00, 0x18, 0xfe, 0x32, 0x00, 0x80, 0xc9
    ];
    const s = (await createRc2014Session({ model: "zedpro", rom: program })).runFrames(1);
    expect([s.peek(0x8000), s.machine.pc]).toEqual([1, 0x10]);
  });

  it("has the user's file in its socket, or nothing", async () => {
    const config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: "/roms/RCZ80_std.rom" };
    const s = await createRc2014Session({ model: "zedpro", rom: "scm", config, readFile: () => CHIP });
    expect(s.machine.romName).toEqual({ file: "RCZ80_std.rom" });
    // --- The monitor cannot run here, so the setting of another kit does not bring it in
    const empty = await createRc2014Session({ model: "zedpro", rom: "scm" });
    expect([empty.machine.romMissing, empty.machine.romName]).toEqual([true, undefined]);
  });

  it("names its partitions", async () => {
    const s = await zed();
    const m = s.machine;
    expect(m.getCurrentPartitionLabels()).toEqual(Array(8).fill("R0"));
    select(s, [2, 0x20, 0x3f, 0x40]);
    expect(m.getCurrentPartitionLabels()).toEqual(["R2", "R2", "M0", "M0", "M31", "M31", "-", "-"]);
    expect([0x3fff, 0x4000, 0x8000, 0xc000].map((a) => m.getPartition(a))).toEqual([
      rc2014ZedRomPartition(2),
      rc2014ZedRamPartition(0),
      rc2014ZedRamPartition(31),
      undefined
    ]);
    expect([m.parsePartitionLabel("r31"), m.parsePartitionLabel("M0")]).toEqual([rc2014ZedRomPartition(31), rc2014ZedRamPartition(0)]);
    expect(Object.keys(m.getPartitionLabels()).map(Number)).not.toContain(RC2014_PARTITION_NONE);
    m.getMemoryPartition(rc2014ZedRamPartition(31))[5] = 0x5a;
    expect(s.peek(0x8005)).toBe(0x5a);
    expect(m.getMemoryPartition(rc2014ZedRomPartition(9))[2]).toBe(9);
    expect(m.getRomFlags().slice(0, 4)).toEqual([true, true, false, false]);
  });
});
