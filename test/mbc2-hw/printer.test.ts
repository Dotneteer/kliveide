import { describe, expect, it } from "vitest";

import { createMbc2Session, type Mbc2SessionOptions, type Mbc2TestSession } from "../harness/mbc2";

/**
 * The printer port on the port expander's pins (`dev/research/z80-mbc2/README.md` §11.1): SETSPP, WRSPP and GETSPP, what
 * the adapter prints, and the panel of switches that takes its place without it.
 */

const write = (opcode: number, value: number) => `  ld a,${opcode}\n  out (1),a\n  ld a,${value}\n  out (0),a`;
const read = (opcode: number, address: number) => `  ld a,${opcode}\n  out (1),a\n  in a,(0)\n  ld (${address}),a`;

async function run(lines: string[], options: Mbc2SessionOptions = { printer: true }): Promise<Mbc2TestSession> {
  const s = await createMbc2Session(options);
  await s.bootSource(`  .org 0\n${lines.join("\n")}\n  jr $\n`);
  return s.runFrames(2);
}

const printed = (s: Mbc2TestSession) => {
  const data = s.machine.takePrinted();
  return data && Array.from(data);
};

describe("Z80-MBC2: the printer port", () => {
  it("prints after SETSPP, and says that the printer is ready", async () => {
    const s = await run([write(0x11, 0), read(0x8a, 0x4000), write(0x12, 0x48), write(0x12, 0x69), write(0x12, 0x0d)]);
    // --- What CP/M's list device waits for
    expect(s.peek(0x4000)).toBe(0xc9);
    expect(printed(s)).toEqual([0x48, 0x69, 0x0d]);
    expect(printed(s)).toBeUndefined();
  });

  it("adds a line feed to a carriage return with AUTOFD, which any value but 0 asks for", async () => {
    for (const value of [1, 2]) {
      const s = await run([write(0x11, value), write(0x12, 0x41), write(0x12, 0x0d)]);
      expect(printed(s)).toEqual([0x41, 0x0d, 0x0a]);
    }
  });

  it("does nothing before SETSPP and after a RESET", async () => {
    const s = await run([read(0x8a, 0x4000), write(0x12, 0x41)]);
    expect(s.peek(0x4000)).toBe(0);
    expect(printed(s)).toBeUndefined();
    const on = await run([write(0x11, 0)]);
    expect(on.mbc2.GetPrinterMode()).toBe(1);
    on.pressReset();
    expect(on.mbc2.GetPrinterMode()).toBe(0);
    on.runFrames(2);
    expect(printed(on)).toBeUndefined();
  });

  it("does nothing without the port expander", async () => {
    const s = await run([write(0x11, 0), read(0x8a, 0x4000), write(0x12, 0x41)], {});
    expect(s.peek(0x4000)).toBe(0);
    expect(printed(s)).toBeUndefined();
  });

  it("prints for a program that moves STROBE itself", async () => {
    // --- Port B out with the byte, GPA0 out: high, low, high
    const s = await run([write(0x06, 0), write(0x03, 1), write(0x05, 0xfe), write(0x04, 0x5a), write(0x03, 0), write(0x03, 1)]);
    expect(printed(s)).toEqual([0x5a]);
  });

  it("without the adapter, the status is what the pins say", async () => {
    // --- Pull-ups and nothing connected: busy and out of paper
    const s = await run([write(0x11, 0), read(0x8a, 0x4000)], { gpio: true });
    expect(s.peek(0x4000)).toBe(0xf9);
    expect(printed(s)).toBeUndefined();
  });
});

describe("Z80-MBC2: the panel on the port expander's pins", () => {
  it("connects a pin to ground, and lets it go", async () => {
    const s = await run([write(0x07, 0xff)], { gpio: true });
    expect(s.machine.getGpioPanel()).toEqual({ pins: 0x00ff, inputs: 0xffff, grounded: 0 });
    s.machine.toggleGpioSwitch(7);
    s.machine.toggleGpioSwitch(8);
    expect(s.machine.getGpioPanel()).toEqual({ pins: 0x007f, inputs: 0xffff, grounded: 0x0180 });
    s.machine.toggleGpioSwitch(7);
    expect(s.machine.getGpioPanel()!.pins).toBe(0x00ff);
  });

  it("is there only with the expander and without the printer adapter", async () => {
    expect((await createMbc2Session()).machine.getGpioPanel()).toBeUndefined();
    expect((await createMbc2Session({ printer: true })).machine.getGpioPanel()).toBeUndefined();
  });
});

describe("Z80-MBC2: history while IOS holds the Z80", () => {
  it("counts the steps in reset, so an input there has a position of its own", async () => {
    const s = await createMbc2Session();
    const history = s.machine.wasmV2Runtime!.exports as unknown as Record<string, (...args: number[]) => number>;
    history.z80HistorySetEnabled(1);
    s.step(1);
    const first = history.z80HistoryGetSub();
    s.step(5);
    expect(history.z80HistoryGetSub()).toBe(first + 5);
  });
});
