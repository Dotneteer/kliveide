import { describe, expect, it } from "vitest";

import { MC_RC2014_CLOCK, MC_RC2014_ROM_PAGE } from "@common/machines/constants";
import { RC2014_PROFILES } from "@emu/machines/rc2014/rc2014Profiles";
import { createRc2014Session } from "../harness/rc2014";

/** The Pro's Pageable ROM and 64K RAM (RP §5): one bit takes the ROM out and puts the lower half of the RAM in */

/** A chip whose every 8K bank starts with JR $ and its number */
const banked = (size: number) => Uint8Array.from({ length: size }, (_, i) => [0x18, 0xfe, i >> 13][i & 0x1fff] ?? 0xe5);

const pro = (options: { bank?: number; page?: number } = {}) =>
  createRc2014Session({
    model: "pro",
    rom: banked(0x10000),
    bank: options.bank,
    config: options.page ? { [MC_RC2014_ROM_PAGE]: options.page } : undefined
  });

describe("RC2014 Pro: the page register", () => {
  it("starts with the ROM in, and loses what is written under it", async () => {
    const s = await pro();
    expect([s.rc2014.GetPage(), s.peek(2)]).toEqual([0, 0]);
    s.poke(0x0002, 0x99).poke(0x4000, 0x77).poke(0x8000, 0x55);
    expect([s.peek(2), s.peek(0x4000), s.peek(0x8000)]).toEqual([0, 0xff, 0x55]);
    // --- Not in the RAM behind it either
    s.out(0x38, 0);
    expect([s.peek(2), s.peek(0x4000), s.peek(0x8000)]).toEqual([0, 0, 0x55]);
  });

  it("flips on port 38h whatever the byte, and 30h puts the ROM back", async () => {
    const s = await pro();
    const pages = [0x00, 0xff, 0x01].map((value) => s.out(0x38, value).rc2014.GetPage());
    expect(pages).toEqual([1, 0, 1]);
    s.poke(0, [1, 2, 3]);
    expect([s.peek(0), s.peek(2)]).toEqual([1, 3]);
    expect([s.out(0x30, 0xff).rc2014.GetPage(), s.peek(2)]).toEqual([0, 0]);
    expect(s.out(0x30, 0xff).rc2014.GetPage()).toBe(0);
    // --- The RAM kept what it had
    s.out(0x38, 0);
    expect(s.peek(2)).toBe(3);
  });

  it("does the same for a read, which gives FFh, and at every mirror", async () => {
    const s = await pro();
    for (const port of [0x38, 0x3f, 0xb8, 0xbf]) {
      const before = s.rc2014.GetPage();
      expect(s.in(port)).toBe(0xff);
      expect(s.rc2014.GetPage()).toBe(before ^ 1);
    }
    for (const port of [0x30, 0x37, 0xb0, 0xb7]) {
      if (!s.rc2014.GetPage()) s.out(0x38, 0);
      expect([s.in(port), s.rc2014.GetPage()]).toEqual([0xff, 0]);
    }
    // --- Not in between
    for (const port of [0x28, 0x40, 0x78, 0xa8, 0xc0]) s.in(port);
    expect(s.rc2014.GetPage()).toBe(0);
  });

  it("does not flip when the IDE looks at the port", async () => {
    const s = await pro();
    expect([s.machine.doReadPort(0x38), s.rc2014.GetPage()]).toEqual([0xff, 0]);
  });

  it("lets a program copy the ROM into RAM and run on, as the CP/M loader does", async () => {
    // --- LD HL,0 / LD DE,A000h / LD BC,100h / LDIR / JP A00Eh, then from the copy: OUT (38h),A / LD HL,A000h / LD DE,0 /
    // --- LD BC,100h / LDIR / LD A,1 / LD (0005h),A / JR $
    const program = [
      0x21, 0, 0, 0x11, 0, 0xa0, 0x01, 0, 1, 0xed, 0xb0, 0xc3, 0x0e, 0xa0, 0xd3, 0x38, 0x21, 0, 0xa0, 0x11, 0, 0, 0x01, 0, 1, 0xed,
      0xb0, 0x3e, 1, 0x32, 5, 0, 0x18, 0xfe
    ];
    const s = (await createRc2014Session({ model: "pro", rom: program })).runFrames(1);
    expect([s.rc2014.GetPage(), s.peek(0), s.peek(5)]).toEqual([1, 0x21, 1]);
    s.out(0x30, 0);
    expect(s.peek(5)).toBe(0xa0);
  });

  it("puts the ROM back at a RESET and keeps the RAM", async () => {
    const s = await pro();
    s.out(0x38, 0).poke(0, 0x42).pressReset();
    expect([s.rc2014.GetPage(), s.peek(0)]).toEqual([0, 0x18]);
    expect(s.out(0x38, 0).peek(0)).toBe(0x42);
  });

  it("names its partitions", async () => {
    const m = (await pro({ bank: 3 })).machine;
    expect(m.getPartitionLabels()).toEqual({ [-4]: "ROM", 0: "H", 1: "L" });
    expect([m.getPartition(0), m.getPartition(0x2000), m.getPartition(0x8000)]).toEqual([-4, undefined, 0]);
    m.rc2014.WritePort(0x38, 0);
    expect([m.getPartition(0), m.getPartition(0x7fff), m.getPartition(0x8000)]).toEqual([1, 1, 0]);
    expect(m.getCurrentPartitionLabels()).toEqual(["L", "L", "L", "L", "H", "H", "H", "H"]);
    m.getMemoryPartition(1)[5] = 0x5a;
    expect(m.doReadMemory(5)).toBe(0x5a);
  });

  it("lights RAM while the ROM is out", async () => {
    const s = await pro();
    s.out(0x38, 0).idle(147_456 * 40);
    const lights = Array.from(s.indicators("persisted"), (v) => (v > 200 ? 1 : 0));
    expect(lights.slice(0, 3)).toEqual([0, 0, 1]);
  });
});

describe("RC2014: the ROM window", () => {
  it.each([
    ["pro", 8, 5, [5, 0xff, 0xff, 0xff]],
    ["pro", 16, 5, [4, 5, 0xff, 0xff]],
    ["pro", 32, 5, [4, 5, 6, 7]],
    // --- With 8K the Mini II does not look at A13, so its ROM shows twice (RP §4)
    ["mini2", 8, 13, [13, 13, 0xff, 0xff]],
    ["mini2", 16, 13, [12, 13, 0xff, 0xff]],
    ["mini2", 32, 13, [12, 13, 0xff, 0xff]],
    ["classic2", 16, 5, [5, 0xff, 0xff, 0xff]]
  ])("%s with %iK and the jumpers at bank %i", async (model, page, bank, seen) => {
    const { romSocketSize } = RC2014_PROFILES.find((p) => p.modelId === model)!;
    const s = await createRc2014Session({
      model,
      rom: banked(romSocketSize),
      bank,
      config: { [MC_RC2014_ROM_PAGE]: page }
    });
    expect([0, 1, 2, 3].map((slot) => s.peek(slot * 0x2000 + 2))).toEqual(seen);
    const labels = s.machine.getCurrentPartitionLabels().slice(0, 4);
    expect(labels.map((l) => l !== "-")).toEqual(seen.map((v) => v !== 0xff));
    // --- A partition is the chip's bank, whatever window shows it
    seen.forEach((v, slot) => expect(s.machine.getPartition(slot * 0x2000)).toBe(v === 0xff ? undefined : -1 - v));
  });
});

describe("RC2014 Pro: the clock module", () => {
  const { clocks } = RC2014_PROFILES.find((p) => p.modelId === "pro")!;

  it.each(clocks.map((c) => [c]))("runs at %i Hz in frames of 20 ms, and the serial line follows", async (clock) => {
    const s = await createRc2014Session({ model: "pro", rom: [0x18, 0xfe], config: { [MC_RC2014_CLOCK]: clock } });
    expect([s.machine.baseClockFrequency, s.machine.tactsInFrame]).toEqual([clock, clock / 50]);
    const from = s.tacts;
    s.runFrames(10);
    expect(Math.abs(s.tacts - from - clock / 5)).toBeLessThan(24);
    s.sio(0, 4, 0xc4);
    expect(s.machine.getSerialBaud()).toBe(clock / 64);
  });

  it("is not on the other kits", async () => {
    const s = await createRc2014Session({ model: "mini2", config: { [MC_RC2014_CLOCK]: 3_686_400 } });
    expect(s.machine.baseClockFrequency).toBe(7_372_800);
  });
});
