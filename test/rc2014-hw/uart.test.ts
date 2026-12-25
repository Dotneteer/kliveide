import { describe, expect, it } from "vitest";

import { bootRomWbw, createRc2014Session, hasRomWbw, romWbwCard, type Rc2014SessionOptions } from "../harness/rc2014";

/** The 16C550 of the Zed II (`common/wasm/uart16550.c`), register by register, driven by the CPU's IN and OUT (RP §7.3) */

const DATA = 0;
const IER = 1;
const IIR = 2;
const FCR = 2;
const LCR = 3;
const MCR = 4;
const LSR = 5;
const MSR = 6;
const SCR = 7;
const EMPTY = 0x60;
/** A character at 115,200 and 8N1: ten bits of 64 T-states */
const CHAR = 640;

/** A Zed with RAM, 8N1 at 115,200 and RTS low */
async function chip(options: Rc2014SessionOptions = {}) {
  const s = (await createRc2014Session({ model: "zed2", rom: new Array(0x80000).fill(0xff), ...options })).zedRam();
  return s.uart(0, LCR, 0x83).uart(0, 0, 1).uart(0, 1, 0).uart(0, LCR, 3).uart(0, MCR, 2);
}

describe("the 16C550: registers", () => {
  it("comes up as the datasheet's master reset, which leaves the scratch register and the divisor alone", async () => {
    const s = (await createRc2014Session({ model: "zed2" })).zedRam();
    expect([IER, IIR, LCR, MCR, LSR].map((r) => s.uartRead(0, r))).toEqual([0, 1, 0, 0, EMPTY]);
    s.uart(0, SCR, 0x5a).uart(0, LCR, 0x80).uart(0, 0, 0x34).uart(0, 1, 0x12).uart(0, LCR, 0x1b).uart(0, IER, 0xff).uart(0, MCR, 0xff);
    expect([SCR, LCR, IER, MCR].map((r) => s.uartRead(0, r))).toEqual([0x5a, 0x1b, 0x0f, 0x3f]);
    s.pressReset().zedRam();
    expect([SCR, LCR, IER, MCR].map((r) => s.uartRead(0, r))).toEqual([0x5a, 0, 0, 0]);
    s.uart(0, LCR, 0x80);
    expect([s.uartRead(0, 0), s.uartRead(0, 1)]).toEqual([0x34, 0x12]);
  });

  it("shows CTS, DSR and DCD, which the board ties, and says once what the test loop changed", async () => {
    const s = await chip();
    expect(s.uartRead(0, MSR)).toBe(0xb0);
    // --- In the loop the inputs are DTR, RTS, OUT1 and OUT2: all off here
    s.uart(0, MCR, 0x10);
    expect([s.uartRead(0, MSR), s.uartRead(0, MSR)]).toEqual([0x0b, 0x00]);
  });

  it("makes the line's speed from its divisor", async () => {
    const s = await chip();
    expect(s.machine.getSerialBaud()).toBe(115_200);
    s.uart(0, LCR, 0x83).uart(0, 0, 12).uart(0, LCR, 3);
    expect(s.machine.getSerialBaud()).toBe(9600);
  });
});

describe("the 16C550: transmitting", () => {
  it("sends a character in its ten bits, and is empty after the last", async () => {
    const s = await chip();
    s.uart(0, DATA, 0x41);
    expect(s.uartRead(0, LSR)).toBe(0x20);
    s.idle(CHAR);
    expect([s.uartRead(0, LSR), s.text()]).toEqual([EMPTY, "A"]);
  });

  it("takes sixteen into its FIFO, one more in the shift register, and loses the rest", async () => {
    const s = await chip();
    s.uart(0, FCR, 1);
    // --- About 24 T-states a character here: far less than the line takes for one
    for (const c of "ABCDEFGHIJKLMNOPQRST") s.uart(0, DATA, c.charCodeAt(0));
    expect(s.uartRead(0, LSR)).toBe(0);
    s.idle(CHAR * 18);
    expect(s.text()).toBe("ABCDEFGHIJKLMNOPQ");
  });

  it("asks for more at once when the transmitter is empty, and is quiet after IIR was read", async () => {
    const s = await chip();
    s.uart(0, IER, 2);
    expect([s.uartRead(0, IIR), s.uartRead(0, IIR)]).toEqual([2, 1]);
    s.uart(0, DATA, 0x41);
    expect(s.uartRead(0, IIR)).toBe(2);
  });

  it("puts what a seven-bit format means on the line", async () => {
    // --- 7E1: "A" has an even number of ones, so its parity bit is 0
    const s = await chip();
    s.uart(0, LCR, 0x1a).uart(0, DATA, 0x41).idle(CHAR).uart(0, DATA, 0x43).idle(CHAR);
    expect(Array.from(s.text(), (c) => c.charCodeAt(0))).toEqual([0x41, 0xc3]);
  });
});

describe("the 16C550: receiving", () => {
  it("loses the older character without its FIFOs, and says so once", async () => {
    const s = await chip({ flow: "none" });
    s.sendNow("ab").idle(CHAR * 3);
    expect([s.uartRead(0, LSR), s.uartRead(0, LSR)]).toEqual([EMPTY | 3, EMPTY | 1]);
    expect(s.uartRead(0, DATA)).toBe(0x62);
  });

  it("keeps sixteen with its FIFOs, and loses the newest", async () => {
    const s = await chip({ flow: "none" });
    s.uart(0, FCR, 1).sendNow("0123456789abcdefXYZ").idle(CHAR * 20);
    expect(s.uartRead(0, LSR)).toBe(EMPTY | 3);
    expect(String.fromCharCode(...Array.from({ length: 16 }, () => s.uartRead(0, DATA)))).toBe("0123456789abcdef");
    expect(s.uartRead(0, LSR)).toBe(EMPTY);
  });

  it("interrupts at the trigger level, and after four characters' time for fewer", async () => {
    const s = await chip();
    s.uart(0, FCR, 0x41).uart(0, IER, 1).sendNow("abcd").idle(CHAR * 3);
    expect([s.uartRead(0, IIR), s.rc2014.UartGetRegister(0, 13)]).toEqual([0xc1, 0]);
    s.idle(CHAR + 100);
    expect([s.uartRead(0, IIR), s.rc2014.UartGetRegister(0, 13)]).toEqual([0xc4, 1]);
    s.uartRead(0, DATA);
    expect(s.uartRead(0, IIR)).toBe(0xc1);
    s.idle(CHAR * 4);
    expect(s.uartRead(0, IIR)).toBe(0xcc);
    s.uartRead(0, DATA);
    expect(s.uartRead(0, IIR)).toBe(0xc1);
  });

  it("holds the terminal with RTS by itself at the trigger level, until its FIFO is empty", async () => {
    const s = await chip({ flow: "none" });
    s.uart(0, FCR, 0x81).uart(0, MCR, 0x22).sendNow("0123456789abcdefghijklmnopqrstuvwxyz").idle(CHAR * 30);
    const held = s.rc2014.UartGetRegister(0, 10);
    // --- The eighth raises RTS; what is on the line then still comes
    expect([held >= 8 && held <= 9, s.rc2014.UartGetRegister(0, 12)]).toEqual([true, 1]);
    let text = "";
    for (let i = 0; i < 3000 && text.length < 36; i++) {
      if (s.uartRead(0, LSR) & 1) text += String.fromCharCode(s.uartRead(0, DATA));
      else s.idle(300);
    }
    expect([text, s.rc2014.SerialGetRxLost()]).toEqual(["0123456789abcdefghijklmnopqrstuvwxyz", 0]);
  });

  it("finds a wrong parity bit, and interrupts for it first", async () => {
    // --- 7E1 against the terminal's 8N1: the eighth bit is 0, which is wrong for "C"
    const s = await chip();
    s.uart(0, LCR, 0x1a).uart(0, IER, 5).sendNow("C").idle(CHAR + 100);
    expect([s.uartRead(0, IIR), s.uartRead(0, LSR) & 0x04, s.uartRead(0, IIR), s.uartRead(0, DATA)]).toEqual([6, 4, 4, 0x43]);
  });

  it("hears itself in the test loop, and the terminal hears nothing", async () => {
    const s = await chip();
    s.uart(0, MCR, 0x10).uart(0, DATA, 0x5a).idle(CHAR + 100);
    expect([s.uartRead(0, LSR) & 1, s.uartRead(0, DATA), s.text()]).toEqual([1, 0x5a, ""]);
  });
});

describe("the Zed Pro II's second 16C550", () => {
  it("has a line of its own, and shares /INT", async () => {
    const s = (await createRc2014Session({ model: "zedpro2" })).zedRam();
    expect(s.machine.serialPorts).toEqual(["A", "B"]);
    for (const n of [0, 1]) s.uart(n, LCR, 3).uart(n, MCR, 2);
    s.uart(1, IER, 1).sendNow("q", 1).idle(CHAR + 100);
    expect([s.uartRead(0, LSR) & 1, s.uartRead(1, IIR), s.rc2014.UartGetRegister(0, 13)]).toEqual([0, 4, 1]);
    expect(s.uartRead(1, DATA)).toBe(0x71);
    s.uart(1, DATA, 0x42).idle(CHAR);
    expect([s.machine.serialReceive(1).map((b) => b.value), s.text()]).toEqual([[0x42], ""]);
  });
});

describe.skipIf(!hasRomWbw)("RomWBW on the 16C550s", () => {
  it.each([
    ["zed2", 1],
    ["zedpro2", 2]
  ])("finds the chips of the %s, and starts CP/M", async (model, count) => {
    const s = (await bootRomWbw(romWbwCard(), { model })).waitForText("Boot [H=Help]:", 3000);
    expect(s.text().match(/UART\d: IO=0x8[08] 16550C MODE=115200,8,N,1 FIFO AFC/g)).toHaveLength(count);
    s.type("C\n").waitForText("B>", 2000);
    s.clearText().type("DIR\n").waitForText("ZAP      COM").waitForText("B>");
  });
});
