import { describe, expect, it } from "vitest";

import { MC_RC2014_RTC, MC_RC2014_RTC_RAM } from "@common/machines/constants";
import { bootRomWbw, createRc2014Session, hasRomWbw, type Rc2014SessionOptions, type Rc2014TestSession } from "../harness/rc2014";

/** The clock module: a DS1302 on three wires of the latch at C0h (`common/wasm/ds1302.c`, RP §13) */

const PORT = 0xc0;
const DATA = 0x80;
const CLOCK = 0x40;
const READ = 0x20;
const CE = 0x10;

/** 2026-12-25 23:59:58, a Friday */
const NOW = new Date(2026, 11, 25, 23, 59, 58).getTime();
const FRAME = 147_456;

const session = (options: Rc2014SessionOptions = {}) =>
  createRc2014Session({ now: NOW, ...options, config: { [MC_RC2014_RTC]: true, ...options.config } });

function sendByte(s: Rc2014TestSession, value: number): void {
  for (let bit = 0; bit < 8; bit++) {
    const data = (value >> bit) & 1 ? DATA : 0;
    s.out(PORT, CE | data).out(PORT, CE | CLOCK | data);
  }
}
function readByte(s: Rc2014TestSession): number {
  let value = 0;
  for (let bit = 0; bit < 8; bit++) {
    s.out(PORT, CE | READ);
    value |= (s.in(PORT) & 1) << bit;
    s.out(PORT, CE | READ | CLOCK);
  }
  return value;
}
function write(s: Rc2014TestSession, command: number, ...values: number[]): void {
  s.out(PORT, 0).out(PORT, CE);
  for (const value of [command, ...values]) sendByte(s, value);
  s.out(PORT, 0);
}
function read(s: Rc2014TestSession, command: number, count = 1): number[] {
  s.out(PORT, 0).out(PORT, CE);
  sendByte(s, command);
  const values = Array.from({ length: count }, () => readByte(s));
  s.out(PORT, 0);
  return values;
}
const CLOCK_BURST = 0xbf;
const RAM_BURST = 0xff;

describe("the clock module", () => {
  it("is not there unless it is plugged in", async () => {
    const s = await createRc2014Session();
    expect(s.in(PORT)).toBe(0xff);
  });

  it("has this computer's time at power-on, and carries it over midnight", async () => {
    const s = await session();
    expect(read(s, CLOCK_BURST, 8)).toEqual([0x58, 0x59, 0x23, 0x25, 0x12, 0x06, 0x26, 0x00]);
    s.runFrames(101);
    expect(read(s, CLOCK_BURST, 7)).toEqual([0x00, 0x00, 0x00, 0x26, 0x12, 0x07, 0x26]);
    expect(FRAME).toBe(s.rc2014.GetTactsInFrame());
  });

  it("goes over the ends of months and years, leap years with them", async () => {
    const s = await session();
    const after = (...burst: number[]) => {
      write(s, 0xbe, ...burst, 0);
      s.runFrames(51);
      return read(s, CLOCK_BURST, 7).slice(2);
    };
    expect(after(0x59, 0x59, 0x23, 0x31, 0x12, 1, 0x99)).toEqual([0, 1, 1, 2, 0]);
    expect(after(0x59, 0x59, 0x23, 0x28, 0x02, 7, 0x28)).toEqual([0, 0x29, 2, 1, 0x28]);
    expect(after(0x59, 0x59, 0x23, 0x28, 0x02, 7, 0x27)).toEqual([0, 1, 3, 1, 0x27]);
  });

  it("counts twelve hours with AM and PM when a program asks for them", async () => {
    const s = await session();
    const hourAfter = (hour: number) => {
      write(s, 0xbe, 0x59, 0x59, hour, 1, 1, 1, 0, 0);
      s.runFrames(51);
      return read(s, 0x85)[0];
    };
    // --- 11 AM to 12 PM, 12 PM to 1 PM, 11 PM to 12 AM
    expect([0x91, 0xb2, 0xb1].map(hourAfter)).toEqual([0xb2, 0xa1, 0x92]);
  });

  it("stops with bit 7 of the seconds", async () => {
    const s = await session();
    write(s, 0x80, 0x80 | 0x30);
    s.runFrames(120);
    expect(read(s, 0x81)).toEqual([0xb0]);
  });

  it("takes a burst into the clock only whole, and shows a read the time at its start", async () => {
    const s = await session();
    write(s, 0xbe, 0x11, 0x22);
    expect(read(s, 0x81)).toEqual([0x58]);
    s.out(PORT, 0).out(PORT, CE);
    sendByte(s, 0x81);
    s.runFrames(60);
    expect(readByte(s)).toBe(0x58);
  });

  it("has 31 bytes of RAM, one at a time or in a burst, and protects them", async () => {
    const s = await session();
    const bytes = Array.from({ length: 31 }, (_, i) => i * 7 + 1);
    write(s, 0xfe, ...bytes);
    expect(read(s, RAM_BURST, 31)).toEqual(bytes);
    write(s, 0xc4, 0xaa);
    expect(read(s, 0xc5)).toEqual([0xaa]);
    write(s, 0x8e, 0x80);
    write(s, 0xc4, 0x55);
    write(s, 0x84, 0x01);
    expect([read(s, 0xc5), read(s, 0x85), read(s, 0x8f)]).toEqual([[0xaa], [0x23], [0x80]]);
    write(s, 0x8e, 0);
    write(s, 0xc4, 0x55);
    expect(read(s, 0xc5)).toEqual([0x55]);
  });

  it("ends a transfer at a RESET and keeps its time and RAM", async () => {
    const s = await session();
    write(s, 0xc0, 0x77);
    s.out(PORT, CE).pressReset();
    expect([read(s, 0xc1), read(s, 0x8d)]).toEqual([[0x77], [0x26]]);
  });

  it("gives its RAM to the configuration once a program is done with it, and has it back at the next start", async () => {
    const s = await session();
    expect(s.machine.takeConfigChanges()).toBeUndefined();
    write(s, 0xc0, 0x57);
    write(s, 0xfc, 0x9a);
    expect(s.machine.takeConfigChanges()).toBeUndefined();
    s.runFrames(60);
    const config = s.machine.takeConfigChanges()!;
    expect(config[MC_RC2014_RTC_RAM]).toBe(`57${"00".repeat(29)}9a`);
    expect(s.machine.takeConfigChanges()).toBeUndefined();
    const again = await session({ config });
    expect([read(again, 0xc1), read(again, 0xfd)]).toEqual([[0x57], [0x9a]]);
  });
});

describe.skipIf(!hasRomWbw)("RomWBW with the clock module", () => {
  it("finds it and reads its time", async () => {
    const s = await bootRomWbw(undefined, { config: { [MC_RC2014_RTC]: true }, now: NOW - 3_600_000 });
    s.waitForText("Boot [H=Help]:", 3000);
    expect(s.text()).toMatch(/DSRTC: MODE=STD IO=0xC0 Fri 2026-12-25 (22:59:5[89]|23:00:0\d)/);
  });
});
