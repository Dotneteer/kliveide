import { describe, expect, it } from "vitest";

import { MC_RC2014_ROM, MC_RC2014_ROM_FILE } from "@common/machines/constants";
import { fillRc2014Socket, isRc2014RomSize } from "@emu/machines/rc2014/rc2014Rom";
import { createRc2014Session } from "../harness/rc2014";

/** The Classic II's memory (RP §4): 8K of the ROM chip, nothing up to 7FFFh, and 32K of RAM */

/** A 64K chip whose every 8K bank starts with JR $ and its number */
const BANKED = Uint8Array.from({ length: 0x10000 }, (_, i) => [0x18, 0xfe, i >> 13][i & 0x1fff] ?? 0xe5);

describe("RC2014 Classic II: the memory", () => {
  it("has ROM, a hole, and RAM", async () => {
    const s = await createRc2014Session({ rom: BANKED });
    expect([s.peek(0x0000), s.peek(0x0003), s.peek(0x1fff)]).toEqual([0x18, 0xe5, 0xe5]);
    for (const address of [0x2000, 0x4000, 0x7fff]) {
      s.poke(address, 0x12);
      expect(s.peek(address)).toBe(0xff);
    }
    s.poke(0x8000, 0x34).poke(0xffff, 0x56);
    expect([s.peek(0x8000), s.peek(0xffff), s.peek(0x7fff)]).toEqual([0x34, 0x56, 0xff]);
  });

  it("does not let a program write the ROM or the hole", async () => {
    // --- LD HL,(0000h) / LD (0003h),HL / LD (2000h),HL / LD (9000h),HL / LD DE,(2000h) in RAM
    const s = await createRc2014Session({ rom: BANKED });
    s.poke(0x8000, [0x2a, 0, 0, 0x22, 3, 0, 0x22, 0, 0x20, 0x22, 0, 0x90, 0xed, 0x5b, 0, 0x20]);
    s.machine.pc = 0x8000;
    s.step(5);
    expect([s.peek(3), s.peek(0x9000), s.peek(0x9001), s.rc2014.GetCpuDe()]).toEqual([0xe5, 0x18, 0xfe, 0xffff]);
  });

  it("keeps the RAM over RESET", async () => {
    const s = await createRc2014Session({ rom: BANKED });
    s.poke(0x8000, [1, 2, 3]).runFrames(1).pressReset();
    expect([s.peek(0x8000), s.peek(0x8002)]).toEqual([1, 3]);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])("shows bank %i of the chip as the jumpers say", async (bank) => {
    const s = await createRc2014Session({ rom: BANKED, bank });
    expect(s.peek(2)).toBe(bank);
    expect([s.machine.getPartition(0), s.machine.getPartition(0x1fff)]).toEqual([-1 - bank, -1 - bank]);
    expect(s.machine.getMemoryPartition(-1 - bank)[2]).toBe(bank);
  });

  it("takes moved jumpers at the next RESET", async () => {
    const s = await createRc2014Session({ rom: BANKED });
    s.rc2014.SetRomBank(5);
    s.runFrames(1);
    expect(s.peek(2)).toBe(0);
    s.pressReset();
    expect(s.peek(2)).toBe(5);
  });

  it("names its partitions", async () => {
    const m = (await createRc2014Session({ rom: BANKED, bank: 2 })).machine;
    expect([m.getPartition(0x2000), m.getPartition(0x7fff), m.getPartition(0x8000)]).toEqual([undefined, undefined, 0]);
    expect(m.getCurrentPartitionLabels()).toEqual(["ROM", "-", "-", "-", "RAM", "RAM", "RAM", "RAM"]);
    expect([m.parsePartitionLabel("rom"), m.parsePartitionLabel("RAM"), m.parsePartitionLabel("-")]).toEqual([-3, 0, undefined]);
    expect(m.getMemoryPartition(0).length).toBe(0x8000);
  });
});

describe("RC2014: the ROM socket", () => {
  it("holds a small chip in every bank, and FFh where a file ends", () => {
    const socket = fillRc2014Socket(Uint8Array.of(1, 2, 3), 0x10000);
    for (let bank = 0; bank < 8; bank++) expect(Array.from(socket.subarray(bank * 0x2000, bank * 0x2000 + 4))).toEqual([1, 2, 3, 0xff]);
    const larger = fillRc2014Socket(new Uint8Array(0x2001).fill(7), 0x10000);
    expect([larger[0x2000], larger[0x2001], larger[0x4000], larger[0xc000], larger[0xe001]]).toEqual([7, 0xff, 7, 7, 0xff]);
  });

  it("takes 1 byte to the socket's size", () => {
    expect([0, 1, 0x10000, 0x10001].map((size) => isRc2014RomSize(size, 0x10000))).toEqual([false, true, true, false]);
  });

  it("refuses a configured file that does not fit", async () => {
    const s = await createRc2014Session();
    s.machine.config[MC_RC2014_ROM] = "file";
    s.machine.config[MC_RC2014_ROM_FILE] = "large.bin";
    (s.machine as any).loadRomFromFile = async () => new Uint8Array(0x10001);
    await expect(s.machine.setup()).rejects.toThrow("65537 bytes");
  });
});
