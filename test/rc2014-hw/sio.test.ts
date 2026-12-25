import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { createRc2014Session, type Rc2014TestSession } from "../harness/rc2014";

/** The SIO/2 of the Pro (RP §7.2), driven by the CPU through its ports: A at 80h/81h, B at 82h/83h */

const A = 0;
const B = 1;
const data = (channel: number) => 0x81 + 2 * channel;

/** RR0 */
const RX = 0x01;
const INT = 0x02;
const TX_EMPTY = 0x04;
/** CTS and DCD are grounded, and the underrun bit is 1 after a reset */
const PINS = 0x68;
/** RR1 */
const [ALL_SENT, PE, OVRN, FE] = [0x01, 0x10, 0x20, 0x40];

/** The Pro with both channels at x64, 8N1, receiver and transmitter on, RTS low */
async function ready(options: { flow?: "paced" | "none"; wr1?: number } = {}): Promise<Rc2014TestSession> {
  const s = await createRc2014Session({ model: "pro", flow: options.flow });
  for (const channel of [A, B]) {
    s.sio(channel, 0, 0x18).sio(channel, 4, 0xc4).sio(channel, 1, options.wr1 ?? 0).sio(channel, 3, 0xc1).sio(channel, 5, 0x6a);
  }
  return s;
}

describe("SIO/2: the registers", () => {
  it("comes up as programs look for it", async () => {
    const s = await createRc2014Session({ model: "pro" });
    for (const channel of [A, B]) {
      expect(s.sioRead(channel, 0)).toBe(TX_EMPTY | PINS);
      expect(s.sioRead(channel, 1)).toBe(ALL_SENT);
    }
  });

  it("goes back to register 0 after each access", async () => {
    const s = await ready();
    s.out(0x80, 1);
    expect([s.in(0x80), s.in(0x80)]).toEqual([ALL_SENT, TX_EMPTY | PINS]);
    // --- And after a write: the second byte is a command again
    s.out(0x82, 2).out(0x82, 0x40);
    expect([s.rc2014.SioGetRegister(B, 0), s.sioRead(B, 2)]).toEqual([0, 0x40]);
  });

  it("answers RomWBW's search: the vector reads back through channel B, a register 12 does not exist", async () => {
    const s = await createRc2014Session({ model: "pro" });
    for (const vector of [0x00, 0xff, 0x5a]) expect(s.sio(B, 2, vector).sioRead(B, 2)).toBe(vector);
    s.out(0x82, 12).out(0x82, 0xa5);
    expect(s.out(0x82, 12).in(0x82)).not.toBe(0xa5);
  });

  it("does not decode A2", async () => {
    const s = await ready();
    s.out(0x86, 2).out(0x86, 0x33);
    expect(s.sioRead(B, 2)).toBe(0x33);
  });

  it("forgets everything but the vector at a RESET", async () => {
    const s = await ready({ wr1: 0x18 });
    s.sio(B, 2, 0xe0).sendNow("AB").idle(2000);
    expect(s.sioRead(A, 0) & RX).toBe(RX);
    s.pressReset();
    expect([s.sioRead(A, 0), s.sioRead(B, 2), s.rc2014.SioGetRegister(A, 13)]).toEqual([TX_EMPTY | PINS, 0xe0, 1]);
  });
});

describe("SIO/2: receiving", () => {
  it.each([A, B])("takes a character on channel %i", async (channel) => {
    const s = await ready();
    s.sendNow("K", channel).idle(700);
    expect(s.sioRead(channel, 0) & RX).toBe(RX);
    expect([s.in(data(channel)), s.sioRead(channel, 0) & RX]).toEqual([0x4b, 0]);
    // --- An empty buffer reads the last character again
    expect(s.in(data(channel))).toBe(0x4b);
  });

  it("keeps three characters, and puts a fourth over the third with an overrun", async () => {
    const s = await ready({ flow: "none" });
    s.sendNow("1234").idle(3000);
    expect(s.machine.wasmV2Runtime!.core.SerialGetRxLost()).toBe(1);
    // --- RR1 before the data: the first two are good
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81)]).toEqual([0, 0x31]);
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81)]).toEqual([0, 0x32]);
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81)]).toEqual([OVRN, 0x34]);
    // --- It stays until the error reset
    expect(s.sioRead(A, 1) & 0x70).toBe(OVRN);
    expect(s.sio(A, 0, 0x30).sioRead(A, 1) & 0x70).toBe(0);
  });

  it("holds a paced line while it is full, and loses nothing", async () => {
    const s = await ready();
    s.sendNow("12345678").idle(10_000);
    const got: number[] = [];
    while (got.length < 8) {
      if (s.sioRead(A, 0) & RX) got.push(s.in(0x81));
      else s.idle(100);
    }
    expect(String.fromCharCode(...got)).toBe("12345678");
    expect(s.sioRead(A, 1) & 0x70).toBe(0);
  });

  it("takes nothing with the receiver off or RTS high", async () => {
    const s = await ready();
    s.sio(A, 3, 0xc0).sendNow("x").idle(5000);
    expect([s.sioRead(A, 0) & RX, s.machine.serialPending()]).toEqual([0, 1]);
    s.sio(A, 5, 0x68).sio(A, 3, 0xc1).idle(5000);
    expect(s.sioRead(A, 0) & RX).toBe(0);
    s.sio(A, 5, 0x6a).idle(147_456 * 2);
    expect(s.in(0x81)).toBe(0x78);
  });

  it("sees a terminal of 8 data bits through another format", async () => {
    // --- x64, 7 data bits, even parity: the eighth bit of the line is taken for the parity
    const s = await ready({ flow: "none" });
    s.sio(A, 4, 0xc7).sio(A, 3, 0x41).sendNow([0x41, 0x43]).idle(2000);
    // --- 41h has an even number of ones, so a 0 is its parity; 43h has not
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81) & 0x7f]).toEqual([0, 0x41]);
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81) & 0x7f]).toEqual([PE, 0x43]);
    expect(s.sioRead(A, 1) & 0x70).toBe(PE);
    // --- 7 data bits without parity: bit 7 is where the stop bit should be
    s.sio(A, 0, 0x18).sio(A, 4, 0xc4).sio(A, 3, 0x41).sio(A, 5, 0x6a).sendNow([0x41]).idle(1000);
    expect([s.sioRead(A, 1) & 0x70, s.in(0x81) & 0x7f, s.sioRead(A, 1) & 0x70]).toEqual([FE, 0x41, 0]);
  });

  it("does not work in a synchronous mode, and counts it", async () => {
    const s = await ready();
    s.sio(A, 4, 0x00).sendNow("x").out(0x81, 0x55).idle(5000);
    expect([s.sioRead(A, 0) & (RX | TX_EMPTY), s.text(), s.rc2014.SioGetRegister(A, 15)]).toEqual([0, "", 1]);
  });
});

describe("SIO/2: sending", () => {
  it.each([A, B])("sends a buffered stream on channel %i in 640 T-states a character", async (channel) => {
    const s = await ready();
    const received = () => s.machine.serialReceive(channel).length;
    const ends: number[] = [];
    while (ends.length < 50) {
      if (s.rc2014.SioGetRegister(channel, 8) & TX_EMPTY) s.out(data(channel), 0x55);
      s.idle(12);
      if (received()) ends.push(s.tacts);
    }
    expect(Math.abs((ends[49] - ends[0]) / 49 - 640)).toBeLessThan(1);
  });

  it("says when the buffer is empty, and when all is sent", async () => {
    const s = await ready();
    s.out(0x81, 0x41);
    expect([s.sioRead(A, 0) & TX_EMPTY, s.sioRead(A, 1) & ALL_SENT]).toEqual([0, 0]);
    s.idle(100);
    expect([s.sioRead(A, 0) & TX_EMPTY, s.sioRead(A, 1) & ALL_SENT]).toEqual([TX_EMPTY, 0]);
    s.idle(700);
    expect([s.sioRead(A, 1) & ALL_SENT, s.text()]).toEqual([ALL_SENT, "A"]);
  });

  it("keeps its two ports apart", async () => {
    const s = await ready();
    s.out(0x81, 0x41).out(0x83, 0x42).idle(1000);
    expect([s.text(), s.machine.serialReceive(1).map((b) => b.value)]).toEqual(["A", [0x42]]);
    expect(s.screenText()[0]).toBe("A");
  });

  it("raises RTS only when the transmitter is empty", async () => {
    const s = await ready();
    s.out(0x81, 0x41).sio(A, 5, 0x68);
    expect(s.rc2014.SioGetRegister(A, 13)).toBe(0);
    s.idle(1000);
    expect(s.rc2014.SioGetRegister(A, 13)).toBe(1);
  });

  it("holds the character while the transmitter is off", async () => {
    const s = await ready();
    s.sio(A, 5, 0x62).out(0x81, 0x41).idle(2000);
    expect(s.text()).toBe("");
    s.sio(A, 5, 0x6a).idle(1000);
    expect(s.text()).toBe("A");
  });

  it.each([
    // --- WR4, T-states: x16, x32, x1 with two stop bits, x64 with 1.5 and parity
    [0x44, 160],
    [0x84, 320],
    [0x0c, 11],
    [0xc9, 736]
  ])("times a character with WR4 = %i at %i T-states", async (wr4, tacts) => {
    const s = await ready();
    s.sio(A, 4, wr4);
    s.out(0x81, 0x55);
    const start = s.tacts;
    while (!(s.rc2014.SioGetRegister(A, 9) & ALL_SENT)) s.idle(12);
    // --- After the one bit time in which the buffer moves on
    const bit = { 0x44: 16, 0x84: 32, 0x0c: 1, 0xc9: 64 }[wr4]!;
    expect(Math.abs(s.tacts - start - tacts - bit)).toBeLessThan(26);
  });
});

/** A program at 9000h-, IM 2 handlers that store their vector's low byte, and a main loop */
describe("SIO/2: interrupts", () => {
  const VECTORS = 0xb000;

  /** Handlers for the eight causes at B100h, B110h, ...: LD A,n / LD (C000h),A / EI / RETI, without reading the data */
  function handlers(s: Rc2014TestSession): Rc2014TestSession {
    for (let i = 0; i < 8; i++) {
      const at = 0xb100 + 16 * i;
      s.poke(VECTORS + 2 * i, [at & 0xff, at >> 8]);
      s.poke(at, [0x3e, i, 0x32, 0x00, 0xc0, 0x76]);
    }
    s.poke(0xc000, 0xff);
    s.sio(B, 2, 0x00);
    return s;
  }
  /** LD A,B0h / LD I,A / IM 2 / EI / NOP / JR $ */
  function enable(s: Rc2014TestSession): Rc2014TestSession {
    s.poke(0xa000, [0x3e, 0xb0, 0xed, 0x47, 0xed, 0x5e, 0xfb, 0x00, 0x18, 0xfe]);
    s.machine.pc = 0xa000;
    return s.step(8);
  }

  it.each([
    ["B transmit", 0, (s: Rc2014TestSession) => s.out(0x83, 0x41).idle(100)],
    ["B receive", 2, (s: Rc2014TestSession) => s.sendNow("x", B).idle(700)],
    ["A transmit", 4, (s: Rc2014TestSession) => s.out(0x81, 0x41).idle(100)],
    ["A receive", 6, (s: Rc2014TestSession) => s.sendNow("x", A).idle(700)],
    ["A receive with an error", 7, (s: Rc2014TestSession) => s.sio(A, 3, 0x41).sendNow("\x05", A).idle(1000)]
  ])("puts the cause into the vector: %s", async (_name, cause, raise) => {
    const s = handlers(await ready({ wr1: 0x1e }));
    raise(s);
    enable(s).step(6);
    expect(s.peek(0xc000)).toBe(cause);
  });

  it("reads the vector through RR2, 011 with nothing pending", async () => {
    const s = await ready({ wr1: 0x1c });
    s.sio(B, 2, 0x10);
    expect(s.sioRead(B, 2)).toBe(0x16);
    s.sendNow("x").idle(700);
    expect([s.sioRead(B, 2), s.sioRead(A, 0) & INT, s.sioRead(B, 0) & INT]).toEqual([0x1c, INT, 0]);
  });

  it("gives the plain vector without status affects vector", async () => {
    const s = await ready({ wr1: 0x18 });
    s.sio(B, 2, 0xe0).sendNow("x").idle(700);
    expect(s.sioRead(B, 2)).toBe(0xe0);
  });

  it("serves the causes by priority, and RETI lets the next one in", async () => {
    const s = await ready({ wr1: 0x1c });
    // --- The handler reads A's character and returns
    s.sio(B, 2, 0x00);
    s.poke(VECTORS + 12, [0x00, 0xb1]).poke(0xb100, [0xdb, 0x81, 0x32, 0x00, 0xc0, 0xfb, 0xed, 0x4d]);
    s.poke(VECTORS + 4, [0x00, 0xb2]).poke(0xb200, [0xdb, 0x83, 0x32, 0x01, 0xc0, 0xfb, 0xed, 0x4d]);
    s.poke(0xc000, [0, 0]);
    s.sendNow("b", B).sendNow("a", A).idle(1500);
    enable(s);
    while (!s.peek(0xc000)) s.step();
    // --- A first; B's request waits under it
    expect([s.peek(0xc000), s.peek(0xc001), s.rc2014.SioGetRegister(A, 14)]).toEqual([0x61, 0, 1]);
    while (!s.peek(0xc001)) s.step();
    expect(s.rc2014.SioGetRegister(A, 14)).toBe(4);
    s.step(2);
    expect([s.peek(0xc001), s.rc2014.SioGetRegister(A, 14)]).toEqual([0x62, 0]);
  });

  it("holds a lower cause until RETI: a plain RET does not release it", async () => {
    const s = await ready({ wr1: 0x1c });
    s.sio(B, 2, 0x00);
    s.poke(VECTORS + 12, [0x00, 0xb1]).poke(0xb100, [0xdb, 0x81, 0xfb, 0xc9]);
    s.poke(VECTORS + 4, [0x00, 0xb2]).poke(0xb200, [0x3e, 1, 0x32, 0x01, 0xc0, 0x76]);
    s.poke(0xc001, 0).sendNow("b", B).sendNow("a", A).idle(1500);
    enable(s).step(40);
    expect([s.peek(0xc001), s.rc2014.SioGetRegister(A, 14)]).toEqual([0, 1]);
    // --- Command 7 on channel A does what RETI does
    s.sio(A, 0, 0x38);
    expect(s.rc2014.SioGetRegister(A, 14)).toBe(0);
  });

  it("interrupts on the first character only, until it is armed again", async () => {
    const s = await ready({ wr1: 0x08 });
    const asks = () => (s.sioRead(A, 0) & INT) !== 0;
    s.sendNow("1").idle(700);
    expect(asks()).toBe(true);
    s.in(0x81);
    s.sendNow("2").idle(700);
    expect([asks(), s.in(0x81)]).toEqual([false, 0x32]);
    s.sio(A, 0, 0x20).sendNow("3").idle(700);
    expect(asks()).toBe(true);
  });

  it("asks for a transmit interrupt when the buffer empties, until it is written or reset", async () => {
    const s = await ready({ wr1: 0x02 });
    const asks = () => (s.sioRead(A, 0) & INT) !== 0;
    expect(asks()).toBe(false);
    s.out(0x81, 0x41);
    expect(asks()).toBe(false);
    s.idle(100);
    expect(asks()).toBe(true);
    s.sio(A, 0, 0x28);
    expect(asks()).toBe(false);
    s.idle(2000);
    expect(asks()).toBe(false);
  });

  it("leaves IM 1 programs alone: any vector goes to 38h", async () => {
    // --- IM 1 / EI / JR $, and at 38h the character to C000h
    const rom = new Uint8Array(0x100).fill(0);
    rom.set([0x31, 0, 0, 0xc3, 0x00, 0x90]);
    rom.set([0xdb, 0x81, 0x32, 0x00, 0xc0, 0xfb, 0xed, 0x4d], 0x38);
    const s = await createRc2014Session({ model: "pro", rom });
    s.sio(A, 4, 0xc4).sio(A, 1, 0x18).sio(A, 3, 0xc1).sio(A, 5, 0x6a).sendNow("m").idle(700);
    s.poke(0xa000, [0xed, 0x56, 0xfb, 0x18, 0xfe]);
    s.machine.pc = 0xa000;
    s.step(10);
    expect([s.peek(0xc000), s.rc2014.SioGetRegister(A, 14)]).toEqual([0x6d, 0]);
  });
});

describe("SIO/2: the I/O log", () => {
  it("names the register an access reached", async () => {
    const s = await createRc2014Session({ model: "pro" });
    s.machine.setIoLogRecording(true);
    s.sio(A, 4, 0xc4).sioRead(B, 1);
    s.out(0x83, 0x41);
    const devices = decodeIoLog(s.ioLog()!).map((r) => s.machine.getIoPortMap().operations!.find((o) => o.device === r.device)?.name);
    expect(devices).toEqual(["SIO A WR0", "SIO A WR4", "SIO B WR0", "SIO B RR1", "SIO B DATA"]);
  });
});
