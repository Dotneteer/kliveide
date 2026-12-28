import { describe, expect, it } from "vitest";

import { MC_RC2014_ROM, MC_RC2014_ROM_FILE } from "@common/machines/constants";
import { createRc2014Session, type Rc2014TestSession } from "../harness/rc2014";

/** The Zed's ROM as the flash chip it is, an SST39SF040 (`common/wasm/sst39sf040.c`, RP §6) */

/** Every byte says which 4K sector it is in */
const CHIP = Uint8Array.from({ length: 0x80000 }, (_, i) => i >> 12);
async function zed(model = "zed2"): Promise<Rc2014TestSession> {
  const config = { [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: "/roms/zed.rom" };
  return (await createRc2014Session({ model, rom: "scm", config, readFile: () => CHIP })).zedRam();
}

/** `LD (nn),A` and `LD A,(nn)`: the CPU's own cycles. The chip shows at 4000h-7FFFh, a 16K page at a time */
function write(s: Rc2014TestSession, chipAddress: number, value: number): void {
  const [page, at] = [chipAddress >> 14, 0x4000 | (chipAddress & 0x3fff)];
  s.rc2014.WritePort(0x79, page);
  s.poke(0xffd0, [0x3e, value, 0x32, at & 0xff, at >> 8]);
  s.machine.pc = 0xffd0;
  s.step(2);
}
function read(s: Rc2014TestSession, chipAddress: number): number {
  const [page, at] = [chipAddress >> 14, 0x4000 | (chipAddress & 0x3fff)];
  s.rc2014.WritePort(0x79, page);
  s.poke(0xffd0, [0x3a, at & 0xff, at >> 8]);
  s.machine.pc = 0xffd0;
  s.step(1);
  return s.rc2014.GetCpuAf() >> 8;
}
function command(s: Rc2014TestSession, ...last: [number, number][]): void {
  for (const [at, value] of last) {
    write(s, 0x5555, 0xaa);
    write(s, 0x2aaa, 0x55);
    write(s, at, value);
  }
}
function program(s: Rc2014TestSession, at: number, value: number): void {
  command(s, [0x5555, 0xa0]);
  write(s, at, value);
}
const US = 7.3728;

describe("the Zed's flash chip", () => {
  it("takes no plain write, and says what it is when asked", async () => {
    const s = await zed();
    write(s, 0x12345, 0);
    expect(read(s, 0x12345)).toBe(0x12);
    command(s, [0x5555, 0x90]);
    expect([read(s, 0x40000), read(s, 0x40001)]).toEqual([0xbf, 0xb7]);
    write(s, 0x100, 0xf0);
    expect([read(s, 0x40000), s.rc2014.FlashGetChanged()]).toEqual([0x40, 0]);
  });

  it("programs a byte in 20 us: 1s to 0s only, and shows meanwhile that it works", async () => {
    const s = await zed();
    program(s, 0x3f123, 0x35);
    const [first, second] = [read(s, 0x3f123), read(s, 0x3f123)];
    // --- Bit 7 is the opposite of the byte's, and bit 6 changes at each read
    expect([first & 0x80, (first ^ second) & 0x40]).toEqual([0x80, 0x40]);
    s.idle(20 * US);
    expect([read(s, 0x3f123), read(s, 0x3f122)]).toEqual([0x3f & 0x35, 0x3f]);
    expect(s.rc2014.FlashGetChanged()).toBe(1);
  });

  it("erases a sector of 4K, and no more", async () => {
    const s = await zed();
    command(s, [0x5555, 0x80], [0x20777, 0x30]);
    expect(read(s, 0x20000) & 0x80).toBe(0);
    s.idle(25_000 * US);
    expect([0x1ffff, 0x20000, 0x20fff, 0x21000].map((at) => read(s, at))).toEqual([0x1f, 0xff, 0xff, 0x21]);
  });

  it("erases the whole chip", async () => {
    const s = await zed();
    command(s, [0x5555, 0x80], [0x5555, 0x10]);
    s.idle(100_000 * US);
    expect(s.machine.wasmV2Runtime!.memory.subarray(0, 0x80000).every((b) => b === 0xff)).toBe(true);
  });

  it("forgets a command after a wrong step, and hears none while it works", async () => {
    const s = await zed();
    write(s, 0x5555, 0xaa);
    write(s, 0x2aab, 0x55);
    write(s, 0x5555, 0xa0);
    write(s, 0x30000, 0);
    expect(read(s, 0x30000)).toBe(0x30);
    program(s, 0x30000, 0x10);
    write(s, 0x5555, 0xaa);
    s.idle(20 * US);
    write(s, 0x2aaa, 0x55);
    write(s, 0x5555, 0x90);
    expect(read(s, 0x30000)).toBe(0x10);
  });

  it("keeps what a program wrote over a RESET and a power-on, and gives it for a file", async () => {
    const s = await zed();
    program(s, 0x7ffff, 0x01);
    s.idle(20 * US).pressReset();
    s.machine.hardReset();
    const chip = (await s.machine.executeCustomCommand("romChip")) as Uint8Array;
    expect([chip.length, chip[0x7ffff], chip[0x7fffe]]).toEqual([0x80000, 0x01, 0x7f]);
    expect(CHIP[0x7ffff]).toBe(0x7f);
  });

  it("has no such chip in the other kits: a write to the ROM is lost", async () => {
    const s = await createRc2014Session({ model: "pro", rom: CHIP.subarray(0, 0x10000) });
    s.poke(0xffd0, [0x3e, 0, 0x32, 0, 0]);
    s.machine.pc = 0xffd0;
    s.step(2);
    expect([s.peek(0), s.rc2014.FlashGetChanged()]).toEqual([0, 0]);
    expect(await s.machine.executeCustomCommand("romChip")).toHaveLength(0x10000);
  });
});
