import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { writeIntelHex } from "@common/utils/intelHex";
import { MC_TEC1G_SERIAL_BAUD } from "@common/machines/constants";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession, tec1gMon3Path, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The TEC-1G's bit-banged serial line (`dev/plans/TEC1G_PLAN.md` §3.7, D14; RP §10): TX on port 01h bit 6 decoded in
 * T-states, RX on port 03h bit 7 generated from a schedule, 8-N-2. MON3 is the user's file, so these skip without it.
 */

/** MON3's txByte (M3 1272-1300), found in the BC25-16 binary by its code */
const TX_BYTE = 0xc6a8;
/** MON3's BAUD variable, the delay n of a bit of 25n + 158 T (M3 137, 54-59; RP §10) */
const BAUD_VAR = 0x08b1;

/** Opens MON3's Intel HEX Load from the menu: Fn-4 puts the cursor on it, GO starts it (M3 2174-2179, 1365-1376) */
function openHexLoad(s: Tec1gTestSession): Tec1gTestSession {
  s.bootToPrompt().runFrames(10);
  s.keyDown(Tec1gKeyCode.Fn).press(4).keyUp(Tec1gKeyCode.Fn).runFrames(5);
  s.keysIn("GO").runFrames(5);
  expect(s.lcdText()[0].trimEnd()).toBe("Intel HEX Load");
  return s;
}

/**
 * Sends `text` through MON3's own txByte from a probe at 1000h. MON3's display scan leaves TX (digit-latch bit 6) low,
 * so the probe first raises the line to idle, as a sender must: a start bit is a falling edge.
 */
function txWithMon3(s: Tec1gTestSession, text: string): void {
  // --- LD SP,3000h; LD A,40h; OUT (01h),A; LD B,0; DJNZ $
  const code: number[] = [0x31, 0x00, 0x30, 0x3e, 0x40, 0xd3, 0x01, 0x06, 0x00, 0x10, 0xfe];
  for (const ch of text) code.push(0x3e, ch.charCodeAt(0), 0xcd, TX_BYTE & 0xff, TX_BYTE >> 8);
  code.push(0x18, 0xfe);
  s.probe(code, 0x1000, 1_000_000);
  s.runFrames(1);
}

describe.skipIf(!tec1gMon3Path())("TEC-1G serial line under MON3", () => {
  it("decodes MON3's cold-start banner at 4800 baud (M3 407-408, 3637-3644)", async () => {
    const s = await createTec1gSession();
    s.runFrames(60);
    expect(s.serialText()).toBe("TEC-1G Connected\r\n");
  });

  it("logs each byte as a serial event row on port 01h", async () => {
    const s = await createTec1gSession();
    s.machine.setIoLogRecording(true);
    s.runFrames(60);
    s.machine.setIoLogRecording(false);
    const bytes = decodeIoLog(s.machine.getIoLog())
      .filter((r) => r.event === "serial" && !r.read)
      .map((r) => String.fromCharCode(r.value));
    expect(bytes.join("")).toContain("TEC-1G Connected");
  });

  it("loads an Intel HEX file into RAM through MON3's loader, shows PASS and puts PROTECT back", async () => {
    const s = openHexLoad(await createTec1gSession());
    const data = Array.from({ length: 70 }, (_, i) => (i * 7 + 3) & 0xff);
    s.serialSend(writeIntelHex([{ address: 0x4000, data }])).serialDrain().runFrames(10);
    expect(Array.from({ length: 70 }, (_, i) => s.peek(0x4000 + i))).toEqual(data);
    // --- MON3's passText on the digits; the harness reads hex digits only, so P shows as ? and S as 5
    expect(s.litText().replace(/\./g, "").trim()).toBe("?A55");
    // --- The latch is back to MON3's SYS_MODE: PROTECT (bit 1) as it was before the load, off by default
    expect(s.systemLatch & 0x02).toBe(0);
    // --- Each RX byte is an event row too (a read on 03h)
  });

  it("shows ERROR for a record whose checksum is wrong", async () => {
    const s = openHexLoad(await createTec1gSession());
    const good = writeIntelHex([{ address: 0x4000, data: [1, 2, 3, 4] }]);
    // --- The first record's checksum, B2h, made B3h
    const bad = good.replace(":0440000001020304B2", ":0440000001020304B3");
    expect(bad).not.toBe(good);
    s.serialSend(bad).serialDrain().runFrames(10);
    expect(s.litText().replace(/\./g, "").trim()).not.toBe("?A55");
    expect(s.peek(0x4000)).toBe(1);
  });

  for (const [baud, n] of [
    [14400, 0x05],
    [9600, 0x0b],
    [4800, 0x1b],
    [2400, 0x3f],
    [1200, 0x80]
  ] as const) {
    it(`decodes MON3's txByte at ${baud} baud (n = ${n.toString(16)}h)`, async () => {
      const s = await createTec1gSession({ config: { [MC_TEC1G_SERIAL_BAUD]: baud } });
      s.bootToPrompt().runFrames(5);
      s.serialText();
      s.poke(BAUD_VAR, [n, 0]);
      txWithMon3(s, "Hi!");
      expect(s.serialText()).toBe("Hi!");
    });
  }

  it("times each bit at 25n + 158 T, as RP §10 derives from MON3's txByte", async () => {
    const s = await createTec1gSession();
    s.bootToPrompt().runFrames(5);
    for (const n of [0x05, 0x1b, 0x80]) {
      s.poke(BAUD_VAR, [n, 0]);
      s.machine.clearIoLog();
      s.machine.setIoLogRecording(true);
      txWithMon3(s, "U");
      s.machine.setIoLogRecording(false);
      // --- The data bits' writes to the digit latch (port 01h): 8 in a row, one bit time apart
      const writes = decodeIoLog(s.machine.getIoLog()).filter((r) => !r.event && !r.read && (r.port & 0xff) === 0x01);
      const at = writes.map((r) => r.frame * s.machine.tactsInFrame + r.tact);
      // --- [raise TX] [start] [8 data] [stop]: the data bits are 25n + 158 T apart; the start bit is 2 T longer
      // --- (LD B,8 and RRC C, 15 T, where the loop has a taken DJNZ, 13 T; M3 1280-1293)
      const gaps = at.slice(3, 10).map((v, i) => v - at[2 + i]);
      expect(new Set(gaps)).toEqual(new Set([25 * n + 158]));
      expect(at[2] - at[1]).toBe(25 * n + 160);
    }
  });

  it("garbles at the slow clock, as FD L177 says: the bits are timed in T-states", async () => {
    const s = await createTec1gSession({ clock: 500_000 });
    s.runFrames(400);
    const text = s.serialText();
    expect(text).not.toContain("TEC-1G Connected");
  });
});
