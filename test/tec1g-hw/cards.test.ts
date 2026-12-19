import { describe, expect, it } from "vitest";

import { MC_TEC1G_CARD_RTC } from "@common/machines/constants";
import { ds1302ClockRegisters, TEC1G_TEST_CARD_BIT } from "@emu/machines/tec1g/cards/tec1gCards";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession, tec1gMon3Path, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The card hooks (`dev/plans/TEC1G_PLAN.md` §3.9, D16) and the GPIO RTC card (a DS1302 on port FCh). The DS1302 is
 * driven here the way MON3's `rtc_wr`/`rtc_rd` drive it (MON3 rtc.z80: 10h raises CE, bit 7 the data with /WE low,
 * 40h the clock; a read sets /WE high, 30h, and samples D0 after each falling edge), through the CPU's port path.
 * Facts: DS1302 datasheet (command byte, data transfer, burst, CH, WP, Table 3) and the GPIO RTC schematic v1.3.
 */

const RTC = 0xfc;
type Core = Record<string, (...a: number[]) => number>;

/** A session on the shipped MON-1B (no MON3 needed), cards as given */
async function session(cards: { rtc?: boolean } = {}): Promise<Tec1gTestSession> {
  return createTec1gSession({
    rom: "mon1b",
    nmi: "keypad",
    mon3: false,
    config: { [MC_TEC1G_CARD_RTC]: !!cards.rtc }
  });
}

/** One DS1302 transfer driver over the board's latch */
class Ds1302 {
  constructor(private readonly s: Tec1gTestSession) {}
  private out(v: number) {
    this.s.machine.doWritePort(RTC, v);
  }
  private writeByte(b: number) {
    for (let i = 0; i < 8; i++) {
      const bit = ((b >> i) & 1) << 7;
      this.out(0x10 | bit);
      this.out(0x10 | bit | 0x40);
    }
  }
  private readByte(): number {
    let v = 0;
    for (let i = 0; i < 8; i++) {
      this.out(0x70);
      this.out(0x30);
      v |= (this.s.machine.doReadPort(RTC) & 1) << i;
    }
    return v;
  }
  write(command: number, ...data: number[]) {
    this.out(0x10);
    this.writeByte(command);
    data.forEach((d) => this.writeByte(d));
    this.out(0x00);
  }
  read(command: number, count = 1): number[] {
    this.out(0x10);
    this.writeByte(command);
    const result: number[] = [];
    for (let i = 0; i < count; i++) result.push(this.readByte());
    this.out(0x00);
    return result;
  }
  /** Seconds, minutes, hours, date, month, day, year */
  time(): number[] {
    return [0x81, 0x83, 0x85, 0x87, 0x89, 0x8b, 0x8d].map((c) => this.read(c)[0]);
  }
  setTime(regs: number[]) {
    this.write(0x8e, 0x00);
    regs.forEach((v, i) => this.write(0x80 + i * 2, v));
  }
}

/** The board's RESET key: the CPU restarts and U5D clears the latches, the cards' among them */
function pressReset(s: Tec1gTestSession): void {
  s.machine.setKeyStatus(Tec1gKeyCode.Reset, true);
  s.machine.setKeyStatus(Tec1gKeyCode.Reset, false);
}

const runSeconds = (s: Tec1gTestSession, seconds: number) => s.runFrames(Math.ceil(seconds * 50) + 1);

describe("TEC-1G cards: the hooks", () => {
  it("leaves port F8h to the open bus until the test card is fitted, which reads back its register inverted", async () => {
    const s = await session();
    const core = s.machine.tec1g as unknown as Core;
    s.machine.doWritePort(0xf8, 0x5a);
    expect(s.machine.doReadPort(0xf8)).toBe(0xff);
    core.SetCards(TEC1G_TEST_CARD_BIT);
    expect(core.GetCards()).toBe(TEC1G_TEST_CARD_BIT);
    s.machine.doWritePort(0xf8, 0x5a);
    expect(s.machine.doReadPort(0xf8)).toBe(0xa5);
    // --- The CPU's IN reaches it too
    s.probe([0xdb, 0xf8, 0x32, 0x00, 0x30, 0x18, 0xfe], 0x2000, 1000);
    expect(s.peek(0x3000)).toBe(0xa5);
  });

  it("clears the test card's register at RESET", async () => {
    const s = await session();
    const core = s.machine.tec1g as unknown as Core;
    core.SetCards(TEC1G_TEST_CARD_BIT);
    s.machine.doWritePort(0xf8, 0x0f);
    pressReset(s);
    expect(s.machine.doReadPort(0xf8)).toBe(0xff);
  });
});

describe("TEC-1G cards: the GPIO RTC (DS1302 on FCh)", () => {
  it("reads FFh without the card, so MON3's detection finds no clock", async () => {
    const s = await session();
    expect(new Ds1302(s).read(0x81)[0]).toBe(0xff);
    expect(s.machine.doReadPort(RTC)).toBe(0xff);
  });

  it("passes MON3's detection: write protect and trickle cleared, seconds below 5Ah, day below 8", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.write(0x8e, 0x00);
    rtc.write(0x90, 0x00);
    expect(rtc.read(0x81)[0]).toBeLessThan(0x5a);
    expect(rtc.read(0x8b)[0]).toBeLessThan(0x08);
    expect(rtc.read(0x8f)[0]).toBe(0x00);
    expect(rtc.read(0x91)[0]).toBe(0x00);
  });

  it("powers on at the host's time, write protected", async () => {
    const before = ds1302ClockRegisters(new Date());
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    const [, minutes, hours, date, month, day, year] = rtc.time();
    expect([year, month, date, day]).toEqual([before[6], before[4], before[3], before[5]]);
    expect(hours).toBe(before[2]);
    expect(Math.abs((minutes >> 4) * 10 + (minutes & 15) - ((before[1] >> 4) * 10 + (before[1] & 15))) % 59).toBeLessThanOrEqual(1);
    expect(rtc.read(0x8f)[0]).toBe(0x80);
    rtc.write(0x82, 0x33); // --- refused: WP is set
    expect(rtc.read(0x83)[0]).toBe(minutes);
  });

  it("counts machine seconds through midnight at the year's end, in BCD (24-hour)", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x58, 0x59, 0x23, 0x31, 0x12, 0x07, 0x99]);
    runSeconds(s, 3);
    expect(rtc.time()).toEqual([0x01, 0x00, 0x00, 0x01, 0x01, 0x01, 0x00]);
  });

  it("goes from 11:59:59 PM to 12:00:00 AM and the next date in 12-hour mode", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x59, 0x59, 0x80 | 0x20 | 0x11, 0x14, 0x03, 0x02, 0x25]);
    runSeconds(s, 1);
    expect(rtc.time()).toEqual([0x00, 0x00, 0x80 | 0x12, 0x15, 0x03, 0x03, 0x25]);
    // --- 11:59:59 AM -> 12:00:00 PM, the same date
    rtc.setTime([0x59, 0x59, 0x80 | 0x11, 0x15, 0x03, 0x03, 0x25]);
    runSeconds(s, 1);
    expect(rtc.time().slice(0, 4)).toEqual([0x00, 0x00, 0x80 | 0x20 | 0x12, 0x15]);
  });

  it("knows February's length in leap and common years", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x59, 0x59, 0x23, 0x28, 0x02, 0x03, 0x24]);
    runSeconds(s, 1);
    expect(rtc.time().slice(3, 5)).toEqual([0x29, 0x02]);
    rtc.setTime([0x59, 0x59, 0x23, 0x28, 0x02, 0x03, 0x23]);
    runSeconds(s, 1);
    expect(rtc.time().slice(3, 5)).toEqual([0x01, 0x03]);
  });

  it("stops while the CH flag is set and runs again when it is cleared", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x80 | 0x10, 0x00, 0x12, 0x01, 0x01, 0x01, 0x25]);
    runSeconds(s, 2);
    expect(rtc.read(0x81)[0]).toBe(0x90);
    rtc.write(0x80, 0x10);
    runSeconds(s, 2);
    expect(rtc.read(0x81)[0]).toBe(0x12);
  });

  it("keeps 31 bytes of RAM, single and burst, refused while write protected", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.write(0x8e, 0x00);
    rtc.write(0xc0 + 5 * 2, 0x42);
    expect(rtc.read(0xc1 + 5 * 2)[0]).toBe(0x42);
    const bytes = Array.from({ length: 31 }, (_, i) => (i * 7 + 1) & 0xff);
    rtc.write(0xfe, ...bytes);
    expect(rtc.read(0xff, 31)).toEqual(bytes);
    rtc.write(0x8e, 0x80);
    rtc.write(0xc0, 0x99);
    expect(rtc.read(0xc1)[0]).toBe(bytes[0]);
  });

  it("reads the clock in one burst, and writes it only when all eight registers come in", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.write(0x8e, 0x00);
    rtc.write(0xbe, 0x30, 0x45, 0x10, 0x20, 0x06, 0x05, 0x26, 0x00);
    expect(rtc.read(0xbf, 8)).toEqual([0x30, 0x45, 0x10, 0x20, 0x06, 0x05, 0x26, 0x00]);
    rtc.write(0xbe, 0x00, 0x00, 0x00); // --- three of eight: not transferred
    expect(rtc.read(0x83)[0]).toBe(0x45);
  });

  it("retransmits a single register while the clock keeps running, as the datasheet's extra SCLK cycles do", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x30, 0x45, 0x10, 0x20, 0x06, 0x05, 0x26]);
    expect(rtc.read(0x83, 3)).toEqual([0x45, 0x45, 0x45]);
  });

  it("keeps the time and RAM across RESET, which ends a transfer", async () => {
    const s = await session({ rtc: true });
    const rtc = new Ds1302(s);
    rtc.setTime([0x00, 0x30, 0x08, 0x10, 0x10, 0x04, 0x26]);
    rtc.write(0xc0, 0x77);
    s.machine.doWritePort(RTC, 0x10); // --- CE high, left there
    pressReset(s);
    expect(s.machine.doReadPort(RTC) & 1).toBe(0);
    expect(rtc.read(0x83)[0]).toBe(0x30);
    expect(rtc.read(0xc1)[0]).toBe(0x77);
  });

  it("peeks without moving the time base, and pokes as host input", async () => {
    const s = await session({ rtc: true });
    const core = s.machine.tec1g as unknown as Core;
    core.RtcPoke(0, 0x10);
    core.RtcPoke(0x20 + 3, 0xab);
    s.runFrames(51);
    expect(core.RtcPeek(0)).toBe(0x11);
    expect(core.RtcPeek(0)).toBe(0x11);
    expect(core.RtcPeek(0x23)).toBe(0xab);
    expect(new Ds1302(s).read(0x81)[0]).toBe(0x11);
  });
});

/*
 * MON3 with the card (MON3 mon3.z80 L376-385, rtc.z80 L74-100 and L1022-1050): the cold start detects the DS1302, sets
 * bit 6 of its control byte MCB (0888h: STACK_TOP 0880h + 8), and checks a checksum over the first 16 bytes of the RAM
 * kept in byte 30. A RAM that fails it (a fresh one) makes MON3 reset the RAM and the clock (2000-01-01, 12-hour); the
 * battery's RAM, carried to the next machine, passes it, and the host's time stays.
 */
describe.skipIf(!tec1gMon3Path())("TEC-1G cards: the RTC under MON3", () => {
  it("is detected at the cold start; a fresh RAM resets the clock, the battery's RAM keeps the time", async () => {
    const first = await createTec1gSession({ config: { [MC_TEC1G_CARD_RTC]: true } });
    first.runFrames(120);
    expect(first.peek(0x0888) & 0x40).toBe(0x40);
    const core = first.machine.tec1g as unknown as Core;
    const ram = Array.from({ length: 31 }, (_, i) => core.RtcPeek(0x20 + i));
    const sum = ram.slice(0, 16).reduce((a, b) => a + b, 0);
    expect((sum + ram[30]) & 0xff).toBe(0);
    expect([core.RtcPeek(6), core.RtcPeek(4), core.RtcPeek(3)]).toEqual([0x00, 0x01, 0x01]);

    const host = ds1302ClockRegisters(new Date());
    const second = await createTec1gSession({ config: { [MC_TEC1G_CARD_RTC]: true } });
    second.runFrames(120);
    const again = second.machine.tec1g as unknown as Core;
    expect(again.RtcPeek(0x20 + 30)).toBe(ram[30]);
    expect([again.RtcPeek(6), again.RtcPeek(4), again.RtcPeek(3)]).toEqual([host[6], host[4], host[3]]);
  });

  it("is not detected without the card", async () => {
    const s = await createTec1gSession();
    s.runFrames(120);
    expect(s.peek(0x0888) & 0x40).toBe(0);
  });
});

/*
 * DIAGs' GPIO RTC Test (DIAGs Diags_RTC.asm L100-170): it reads the DS1302 through the same port and shows the time
 * and the date, with the day of week from a table that starts on Monday (Diags_Strings_Variables.asm L136) and the
 * year register added to 2023 (L155-163; MON3 counts from 2000, so DIAGs shows a 2026 clock as 2049).
 */
describe("TEC-1G cards: DIAGs' GPIO RTC Test", () => {
  it("shows the card's time ticking", async () => {
    const s = await createTec1gSession({ rom: "diags", mon3: false, config: { [MC_TEC1G_CARD_RTC]: true } });
    const core = s.machine.tec1g as unknown as Core;
    // --- Saturday 19 December 2026, 11:23:02 (24-hour)
    [0x02, 0x23, 0x11, 0x19, 0x12, 0x06, 0x26].forEach((v, i) => core.RtcPoke(i, v));
    s.runFrames(650);
    for (let i = 0; i < 22; i++) s.keysIn("+").runFrames(3);
    s.keysIn("GO").runFrames(20);
    expect(s.lcdText()[2]).toContain("GPIO RTC Test");
    s.keysIn("+").runFrames(3);
    s.keysIn("GO").runFrames(10);
    const first = s.lcdText();
    expect(first[1]).toContain("GPIO RTC Test");
    expect(first[3]).toContain("Saturday 19/12/2049");
    expect(first[2]).toMatch(/11:2[34]\.\d\d/);
    const seconds = (row: string) => Number(row.match(/\.(\d\d)/)![1]);
    const before = seconds(first[2]);
    s.runFrames(101);
    expect((seconds(s.lcdText()[2]) - before + 60) % 60).toBe(2);
  });
});
