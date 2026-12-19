import { describe, expect, it } from "vitest";

import { characterLcdCellRows } from "@common/frontPanel/frontPanelGeometry";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession } from "../harness/tec1g";

/*
 * The TEC-1G's LCD (`dev/plans/TEC1G_PLAN.md` §3.5, D11; RP §7.2): the shared HD44780 on port 04h (RS = 0) and 84h
 * (RS = 1). Every test drives it through the ports from a probe at 1000h, as a program does.
 */

const LCD_IR = 0x04;
const LCD_DR = 0x84;
const SINK = 0x2000;

const out = (port: number, value: number) => [0x3e, value, 0xd3, port];
/** IN A,(port) then LD (at),A */
const inTo = (port: number, at: number) => [0xdb, port, 0x32, at & 0xff, at >> 8];
const text = (s: string) => [...s].flatMap((ch) => out(LCD_DR, ch.charCodeAt(0)));
const JR_SELF = [0x18, 0xfe];
/** MON3's initialisation (M3 1051-1061, 3526-3530), without its delays */
const INIT = [...out(LCD_IR, 0x38), ...out(LCD_IR, 0x01), ...out(LCD_IR, 0x06), ...out(LCD_IR, 0x0c)];

/** A session whose LCD has been initialised and has finished the clear */
async function initialised() {
  const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
  s.probe([...INIT, ...JR_SELF]);
  s.runFrames(1);
  return s;
}

describe("TEC-1G LCD: the HD44780 on 04h and 84h", () => {
  it("MON3's initialisation clears the display and switches it on, two lines, cursor off", async () => {
    const s = await initialised();
    const state = s.lcdState();
    expect(state.displayOn).toBe(true);
    expect(state.cursorOn).toBe(false);
    expect(state.blinkOn).toBe(false);
    expect(s.lcdText()).toEqual(["", "", "", ""].map(() => " ".repeat(20)));
    expect(s.lcdStatus).toBe(0x00);
  });

  it("is busy for 1.52 ms after a clear and 37 us after a data write, at the CPU clock", async () => {
    const s = await initialised();
    const clock = s.machine.baseClockFrequency;
    s.probe([...out(LCD_IR, 0x01), ...JR_SELF]);
    // --- The JR $ has run once since the OUT: its 12 tacts are gone from the deadline
    const afterClear = s.tec1g.LcdGetBusyTacts();
    expect(afterClear).toBeGreaterThan(Math.ceil((clock * 1520) / 1e6) - 30);
    expect(afterClear).toBeLessThanOrEqual(Math.ceil((clock * 1520) / 1e6));
    expect(s.lcdStatus & 0x80).toBe(0x80);
    s.runFrames(1);
    expect(s.lcdStatus & 0x80).toBe(0);

    s.probe([...out(LCD_DR, 0x41), ...JR_SELF]);
    const afterData = s.tec1g.LcdGetBusyTacts();
    expect(afterData).toBeGreaterThan(Math.ceil((clock * 37) / 1e6) - 30);
    expect(afterData).toBeLessThanOrEqual(Math.ceil((clock * 37) / 1e6));
  });

  it("DIAGs' check: port 84h read one NOP after the last init byte gives 20h (DS L167-175)", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.probe([...INIT, 0x00, ...out(LCD_IR, 0x80), 0x00, ...inTo(LCD_DR, SINK), ...JR_SELF]);
    expect(s.peek(SINK)).toBe(0x20);
  });

  it("counts a write made while busy and executes it", async () => {
    const s = await initialised();
    // --- INIT's own back-to-back writes were early too; this counts only the new one
    const before = s.tec1g.LcdGetWritesWhileBusy();
    s.probe([...out(LCD_IR, 0x01), ...text("Q"), ...JR_SELF]);
    expect(s.tec1g.LcdGetWritesWhileBusy() - before).toBe(1);
    expect(s.lcdText()[0]).toBe("Q" + " ".repeat(19));
  });

  it("shows the rows MON3 addresses at 80h, C0h, 94h and D4h", async () => {
    const s = await initialised();
    s.probe([
      ...out(LCD_IR, 0x80),
      ...text("one"),
      ...out(LCD_IR, 0xc0),
      ...text("two"),
      ...out(LCD_IR, 0x94),
      ...text("three"),
      ...out(LCD_IR, 0xd4),
      ...text("four"),
      ...JR_SELF
    ]);
    expect(s.lcdText().map((row) => row.trimEnd())).toEqual(["one", "two", "three", "four"]);
  });

  it("moves the address counter from 27h to 40h in two-line mode", async () => {
    const s = await initialised();
    s.probe([...out(LCD_IR, 0xa7), ...text("XY"), ...JR_SELF]);
    s.runFrames(1);
    expect(s.lcdStatus).toBe(0x41);
    expect(s.lcdText()[1][0]).toBe("Y");
    // --- 27h is the last cell of line 1, shown at the end of the third row (94h-A7h)
    expect(s.lcdText()[2][19]).toBe("X");
  });

  it("reads DDRAM back through port 84h, as MON3 does around a breakpoint (M3 2418-2455)", async () => {
    const s = await initialised();
    s.probe([...out(LCD_IR, 0xc5), ...text("HI"), ...out(LCD_IR, 0xc5), ...inTo(LCD_DR, SINK), ...inTo(LCD_DR, SINK + 1), ...JR_SELF]);
    expect([s.peek(SINK), s.peek(SINK + 1)]).toEqual([0x48, 0x49]);
  });

  it("draws a CGRAM character a program defines", async () => {
    const s = await initialised();
    const glyph = [0x04, 0x0e, 0x1f, 0x0e, 0x04, 0x00, 0x1f, 0x00];
    s.probe([...out(LCD_IR, 0x48), ...glyph.flatMap((b) => out(LCD_DR, b)), ...out(LCD_IR, 0x80), ...out(LCD_DR, 0x09), ...JR_SELF]);
    const state = s.lcdState();
    expect(Array.from(state.cgram.slice(8, 16))).toEqual(glyph);
    expect(state.cells[0]).toBe(0x09);
    // --- 09h shows CGRAM character 1, as 01h does
    expect(characterLcdCellRows(state, 0)).toEqual(glyph);
  });

  it("takes each byte as two nibbles in 4-bit mode, the high one first", async () => {
    const s = await initialised();
    // --- Function set DL = 0 (one 8-bit write), then everything in two halves
    s.probe([...out(LCD_IR, 0x28), ...out(LCD_IR, 0x80), ...out(LCD_IR, 0x00), ...out(LCD_DR, 0x50), ...out(LCD_DR, 0xa0), ...JR_SELF]);
    expect(s.lcdText()[0][0]).toBe("Z");
  });

  it("keeps its contents through the RESET key and clears them at power-on", async () => {
    const s = await initialised();
    s.probe([...text("KEEP"), ...JR_SELF]);
    s.machine.setKeyStatus(Tec1gKeyCode.Reset, true);
    s.machine.setKeyStatus(Tec1gKeyCode.Reset, false);
    expect(s.lcdText()[0].startsWith("KEEP")).toBe(true);
    await s.machine.hardReset();
    expect(s.lcdState().displayOn).toBe(false);
    expect(Array.from(s.lcdState().cells).every((c) => c === 0x20)).toBe(true);
  });

  it("puts what the LCD shows into the panel's pixels", async () => {
    const s = await initialised();
    const blank = s.machine.getPixelBuffer().slice();
    s.probe([...text("A"), ...JR_SELF]);
    const lit = s.machine.getPixelBuffer();
    expect(lit.some((p, i) => p !== blank[i])).toBe(true);
  });
});
