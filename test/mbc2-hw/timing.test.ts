import { describe, expect, it } from "vitest";

import { createMbc2Session, type Mbc2SessionOptions } from "../harness/mbc2";

/**
 * Time on the Z80-MBC2: memory without wait states, IOS's service time, and the line speed. The service time is an
 * ASSUMED 30 us (`mbc2-ios.c`, RP Q2): these tests pin that it follows the clock, not that a real board has it.
 */

const SERVICE_US = 30;

/** The T-states each instruction of `bytes` takes */
async function tactsOf(bytes: number[], count: number, options: Mbc2SessionOptions = {}): Promise<number[]> {
  const s = (await createMbc2Session(options)).boot(bytes);
  return Array.from({ length: count }, () => {
    const from = s.mbc2.GetTacts() >>> 0;
    s.step(1);
    return (s.mbc2.GetTacts() >>> 0) - from;
  });
}

describe("Z80-MBC2: timing", () => {
  it("runs memory without wait states", async () => {
    // --- nop; ld a,n; ld hl,nn; ld (hl),a; inc (hl); jp nn
    expect(await tactsOf([0x00, 0x3e, 0x01, 0x21, 0x00, 0x90, 0x77, 0x34, 0xc3, 0x00, 0x00], 6)).toEqual([4, 7, 10, 7, 11, 10]);
  });

  it.each([[4_000_000], [8_000_000]])("holds the Z80 for IOS's service at every I/O cycle (%i Hz)", async (clock) => {
    const service = (clock / 1_000_000) * SERVICE_US;
    // --- out (1),a; in a,(0); in a,(1)
    expect(await tactsOf([0xd3, 0x01, 0xdb, 0x00, 0xdb, 0x01], 3, { clock })).toEqual([11 + service, 11 + service, 11 + service]);
  });

  it.each([
    [115200, 4_000_000],
    [115200, 8_000_000],
    [9600, 4_000_000],
    [600, 4_000_000]
  ])("moves a character in 10 bit times (%i baud, %i Hz)", async (baud, clock) => {
    const s = await createMbc2Session({ baud, clock });
    // --- Sends without a pause: the program always has the next character ready
    await s.bootSource("  .org 0\nLoop:\n  ld a,1\n  out (1),a\n  ld a,'U'\n  out (0),a\n  jr Loop\n");
    s.runFrames(20).clearText();
    const from = s.mbc2.GetTacts() >>> 0;
    const free = s.mbc2.SerialGetTxFree();
    // --- Whether the line or the program limits the rate depends on the speeds: the loop takes 48 T and two services
    const loop = 48 + 2 * (clock / 1_000_000) * SERVICE_US;
    const byte = Math.round((clock * 10) / baud);
    const frames = Math.max(10, Math.ceil((byte * 20) / s.machine.tactsInFrame));
    s.runFrames(frames);
    const elapsed = (s.mbc2.GetTacts() >>> 0) - from;
    const count = s.text().length;
    expect(free).toBeLessThanOrEqual(63);
    expect(Math.abs(count - elapsed / Math.max(byte, loop))).toBeLessThanOrEqual(2);
  });

  it("applies a new speed at the next RESET only", async () => {
    const s = (await createMbc2Session()).boot([0x18, 0xfe]);
    s.mbc2.SerialSetBaud(9600);
    s.mbc2.SetClockFrequency(8_000_000);
    s.runFrames(1);
    expect([s.machine.getSerialBaud(), s.mbc2.GetBaseClockFrequency()]).toEqual([115200, 4_000_000]);
    s.pressReset().runFrames(1);
    expect([s.machine.getSerialBaud(), s.mbc2.GetBaseClockFrequency()]).toEqual([9600, 8_000_000]);
  });
});
