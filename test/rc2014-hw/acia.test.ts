import { describe, expect, it } from "vitest";

import { createRc2014Session, type Rc2014SessionOptions, type Rc2014TestSession } from "../harness/rc2014";

/** The 68B50 (`common/wasm/mc6850.c`), register by register, driven by the CPU's IN and OUT (RP §7.1) */

const RDRF = 0x01;
const TDRE = 0x02;
const OVRN = 0x20;
const PE = 0x40;
const IRQ = 0x80;

/** A character at /64 and 8N1, and a little more */
const CHAR = 700;

/** A chip reset and set, on an idle line */
async function chip(control: number, options: Rc2014SessionOptions = {}): Promise<Rc2014TestSession> {
  return (await createRc2014Session(options)).out(0x80, 0x03).out(0x80, control);
}

/** Whether /INT is low: EI / NOP / NOP leaves for 0038h then */
function irq(s: Rc2014TestSession): number {
  s.poke(0xffe0, [0xfb, 0x00, 0x00, 0xf3]);
  s.machine.pc = 0xffe0;
  s.step(3);
  if (s.rc2014.GetCpuPc() < 0x8000) return 1;
  s.step(1); // DI
  return 0;
}

describe("the 68B50: master reset", () => {
  it("is in reset after power-on, with RTS high, until the first control byte of any kind", async () => {
    const s = await createRc2014Session();
    expect([s.in(0x80), s.rc2014.AciaGetRtsHigh()]).toEqual([0, 1]);
    s.out(0x81, 0x40);
    // --- The factory BASIC writes 96h and no master reset (RP §7.1)
    s.out(0x80, 0x16).out(0x81, 0x41).idle(CHAR * 2);
    expect([s.in(0x80), s.text(), s.rc2014.AciaGetRtsHigh()]).toEqual([TDRE, "A", 0]);
  });

  it("holds TDRE at 0, and the next control byte starts the chip", async () => {
    const s = await createRc2014Session();
    s.out(0x80, 0x03);
    expect(s.in(0x80)).toBe(0);
    s.out(0x80, 0x02);
    expect(s.in(0x80)).toBe(TDRE);
  });

  it("clears the received character, the overrun and the interrupt", async () => {
    const s = await chip(0x96, { flow: "none" });
    s.sendNow("abc").idle(CHAR * 3);
    expect([s.in(0x80), irq(s)]).toEqual([RDRF | TDRE | IRQ, 1]);
    s.out(0x80, 0x03);
    expect([s.in(0x80), irq(s)]).toEqual([0, 0]);
    s.out(0x80, 0x96);
    expect(s.in(0x80)).toBe(TDRE);
  });

  it("is not done by the machine's RESET: the chip has no pin for it", async () => {
    const s = await chip(0x96);
    s.sendNow("a").idle(CHAR).pressReset();
    expect([s.rc2014.AciaGetControl(), s.rc2014.AciaGetStatus(), irq(s)]).toEqual([0x96, RDRF | TDRE | IRQ, 1]);
    expect(s.in(0x81)).toBe(0x61);
  });
});

describe("the 68B50: transmitting", () => {
  it("frees the data register once the character moves on, and sends two without a gap", async () => {
    const s = await chip(0x16);
    s.out(0x81, 0x41);
    expect(s.in(0x80) & TDRE).toBe(0);
    s.idle(64);
    expect(s.in(0x80) & TDRE).toBe(TDRE);
    s.out(0x81, 0x42);
    expect(s.in(0x80) & TDRE).toBe(0);
    s.idle(640);
    expect([s.in(0x80) & TDRE, s.text()]).toEqual([TDRE, "A"]);
    s.idle(640);
    expect(s.text()).toBe("AB");
  });

  it("loses a character written over one that waits", async () => {
    const s = await chip(0x16);
    s.out(0x81, 0x41).idle(64).out(0x81, 0x42).out(0x81, 0x43).idle(CHAR * 3);
    expect(s.text()).toBe("AC");
  });

  it("asks for an interrupt while the register is free, when told to", async () => {
    const s = await chip(0x36);
    expect([s.in(0x80), irq(s)]).toEqual([TDRE | IRQ, 1]);
    s.out(0x81, 0x41);
    expect([s.in(0x80), irq(s)]).toEqual([0, 0]);
    s.idle(64);
    expect(irq(s)).toBe(1);
    s.out(0x80, 0x16);
    expect(irq(s)).toBe(0);
  });

  it("sends nothing the terminal sees during a break", async () => {
    const s = await chip(0x76);
    s.out(0x81, 0x41).idle(CHAR * 2).out(0x80, 0x16).out(0x81, 0x42).idle(CHAR * 2);
    expect(s.text()).toBe("B");
  });
});

describe("the 68B50: receiving", () => {
  it("shows a character when it has come in full, until it is read", async () => {
    const s = await chip(0x16);
    s.sendNow("a").idle(600);
    expect(s.in(0x80)).toBe(TDRE);
    s.idle(60);
    expect([s.in(0x80), irq(s)]).toEqual([RDRF | TDRE, 0]);
    expect([s.in(0x81), s.in(0x80), s.in(0x81)]).toEqual([0x61, TDRE, 0x61]);
  });

  it("asks for an interrupt until the character is read, when told to", async () => {
    const s = await chip(0x96);
    s.sendNow("a").idle(CHAR);
    expect(irq(s)).toBe(1);
    s.in(0x81);
    expect(irq(s)).toBe(0);
  });

  it("keeps the first of three characters, and tells of the loss once it is read", async () => {
    const s = await chip(0x96, { flow: "none" });
    s.sendNow("abc").idle(CHAR * 3);
    expect(s.in(0x80)).toBe(RDRF | TDRE | IRQ);
    expect(s.in(0x81)).toBe(0x61);
    expect([s.in(0x80), irq(s)]).toEqual([RDRF | OVRN | TDRE | IRQ, 1]);
    s.in(0x81);
    expect([s.in(0x80), irq(s)]).toEqual([TDRE, 0]);
    expect(s.rc2014.SerialGetRxLost()).toBe(2);
  });

  it("loses nothing on a paced line", async () => {
    const s = await chip(0x16);
    s.sendNow("abc").idle(CHAR * 4);
    let text = "";
    for (let i = 0; i < 3; i++) {
      text += String.fromCharCode(s.in(0x81));
      s.idle(CHAR);
    }
    expect([text, s.rc2014.SerialGetRxLost()]).toEqual(["abc", 0]);
  });

  it.each(["paced" as const, "none" as const])("holds the terminal with RTS high (%s)", async (flow) => {
    const s = await chip(0x56, { flow });
    s.send("a").idle(CHAR * 4);
    expect([s.in(0x80), s.rc2014.AciaGetRtsHigh(), s.machine.serialPending()]).toEqual([TDRE, 1, 1]);
    s.out(0x80, 0x16).idle(CHAR);
    expect(s.in(0x81)).toBe(0x61);
  });
});

describe("the 68B50: the word formats, against a terminal of 8 bits and no parity", () => {
  const parity = (value: number) => [...(value & 0x7f).toString(2)].filter((bit) => bit === "1").length & 1;
  // --- [control bits 4-2, the seventh bit's parity to add: 0 even, 1 odd, none]
  it.each([
    [0, "7E2", 0],
    [1, "7O2", 1],
    [2, "7E1", 0],
    [3, "7O1", 1]
  ])("%i, %s: sends the parity where the terminal reads bit 7, and checks it there", async (format, _name, odd) => {
    const s = await chip(0x02 | (format << 2));
    s.out(0x81, 0x41).idle(CHAR * 2).out(0x81, 0xc3).idle(CHAR * 2);
    const sent = [0x41, 0x43].map((c) => c | ((parity(c) ^ odd) << 7));
    expect(Array.from(s.text(), (c) => c.charCodeAt(0))).toEqual(sent);
    for (const bit7 of [0, 0x80]) {
      s.sendNow([0x43 | bit7]).idle(CHAR * 2);
      const wrong = (parity(0x43) ^ odd) !== bit7 >> 7;
      expect([s.in(0x80) & PE, s.in(0x81)]).toEqual([wrong ? PE : 0, 0x43]);
    }
  });

  it.each([
    [4, "8N2"],
    [5, "8N1"],
    [6, "8E1"],
    [7, "8O1"]
  ])("%i, %s: carries 8 bits", async (format) => {
    const s = await chip(0x02 | (format << 2));
    s.out(0x81, 0xe9).sendNow([0xc7]).idle(CHAR * 2);
    expect([s.text(), s.in(0x81)]).toEqual(["\xe9", 0xc7]);
  });

  it("reads the terminal's stop bit as the parity of 8E1 and 8O1", async () => {
    for (const [control, wanted] of [[0x1a, 0], [0x1e, PE]]) {
      const s = await chip(control);
      s.sendNow([0x01]).idle(CHAR * 2); // one 1: even parity is 1, as the stop bit
      expect(s.in(0x80) & PE).toBe(wanted);
    }
  });
});
