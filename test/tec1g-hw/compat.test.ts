import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession, type Tec1gSessionOptions, type Tec1gTestSession } from "../harness/tec1g";

/** Types keys as a reader does, pressing again when MON-1 did not beep (`test/tec1-hw/magazine.test.ts`) */
function type(s: Tec1gTestSession, sequence: string): void {
  const names: Record<string, number> = { AD: Tec1gKeyCode.Ad, GO: Tec1gKeyCode.Go, "+": Tec1gKeyCode.Plus };
  for (const word of sequence.trim().split(/\s+/)) {
    const named = names[word.toUpperCase()];
    const codes = named !== undefined ? [named] : [...word].map((c) => parseInt(c, 16));
    for (const code of codes) {
      for (let attempt = 0; ; attempt++) {
        s.keyDown(code);
        let edges = 0;
        for (let f = 0; f < 4; f++) edges += s.runFrames(1).speakerEdges();
        s.keyUp(code).runFrames(4);
        if (edges > 0 || code === Tec1gKeyCode.Go) break;
        if (attempt === 3) throw new Error(`MON-1 did not take key ${word}`);
      }
    }
  }
}

function keyIn(s: Tec1gTestSession, address: number, bytes: readonly number[]): void {
  const hex = (n: number, digits: number) => n.toString(16).padStart(digits, "0").split("").join(" ");
  type(s, `AD ${hex(address, 4)} AD`);
  for (const b of bytes) type(s, `${hex(b, 2)} +`);
}

/*
 * The TEC-1's monitors on the TEC-1G (`dev/plans/TEC1G_PLAN.md` §4.2, milestone a): with JP1 on the keypad, a 2K or
 * 4K chip in the socket and the shadow at 0000h, the 1G runs them as a TEC-1 does (RP §11, §14). What each shows
 * after boot and after typing 1 2 in data mode is what the TEC-1's own tests pin (`test/tec1-hw/monitors.test.ts`).
 */

describe("TEC-1 monitors on the TEC-1G", () => {
  const BOOTS: [string, Tec1gSessionOptions, string, string, string][] = [
    ["MON-1", { rom: "mon1", nmi: "keypad" }, "mon1", "08000.0.", "08001.2."],
    ["MON-1A", { rom: "mon1a", nmi: "keypad" }, "mon1a", "08000.0.", "08001.2."],
    ["MON-1B", { rom: "mon1b", nmi: "keypad" }, "mon1b", "08000.0.", "08001.2."],
    ["MON-2", { rom: "mon2", nmi: "keypad" }, "mon2", "09000.0.", "09001.2."],
    ["the 2732, SW3 low: MON-2", { rom: "mon1b2", nmi: "keypad" }, "mon2", "09000.0.", "09001.2."],
    ["the 2732, SW3 high: MON-1B", { rom: "mon1b2", nmi: "keypad", romA14: true }, "mon1b", "08000.0.", "08001.2."]
  ];
  for (const [name, options, active, boot, typed] of BOOTS) {
    it(`boots ${name} to its key loop, showing ${boot}`, async () => {
      const s = await createTec1gSession(options);
      expect(s.machine.activeMonitorId).toBe(active);
      s.bootToPrompt().runFrames(5);
      expect(s.litText()).toBe(boot);
      s.keysIn("1 2").runFrames(5);
      expect(s.litText()).toBe(typed);
    });
  }

  it('runs TE11 p29, "Around the display", keyed in under MON-1 as the TEC-1 test does', async () => {
    const s = await createTec1gSession({ rom: "mon1", nmi: "keypad" });
    s.bootToPrompt().runFrames(5);
    // --- The bytes of `test/tec1-hw/magazine.test.ts`, from the scan
    keyIn(s, 0x0800, [0x3e, 0x01, 0xd3, 0x02, 0x0e, 0x06, 0x3e, 0x01, 0xd3, 0x01, 0x47, 0xcd, 0x00, 0x09, 0x78, 0xcb, 0x07, 0x0d, 0xc2, 0x08, 0x08, 0x76]);
    keyIn(s, 0x0900, [0x11, 0xff, 0x06, 0x1b, 0x7b, 0xb2, 0xc2, 0x03, 0x09, 0xc9]);
    expect(s.peek(0x0815)).toBe(0x76);
    s.machine.reset();
    s.bootToPrompt();
    s.machine.setIoLogRecording(true);
    s.keysIn("GO");
    s.runUntil(() => s.halted, { maxFrames: 200 }, "the program to HALT");
    const outs = decodeIoLog(s.ioLog()).filter((r) => !r.event && !r.read && r.pc >= 0x0800 && r.pc < 0x0900);
    expect(outs.map((r) => `${r.port & 0xff}:${r.value.toString(16)}`)).toEqual([
      "2:1", "1:1", "1:2", "1:4", "1:8", "1:10", "1:20"
    ]);
  });

  it("runs the monitor from the shadow: the copy at 0000h is the window's first 2K", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    for (const a of [0x0000, 0x0066, 0x0400, 0x07ff]) expect(s.peek(a)).toBe(s.peek(0xc000 + a));
    // --- The system latch's /SHADOW bit is 0 after RESET (RP §4.2)
    expect(s.systemLatch & 0x01).toBe(0);
  });

  it("loses writes to the shadow and keeps the RAM above it", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    const before = s.peek(0x0010);
    s.probe([0x3e, 0x5a, 0x32, 0x10, 0x00, 0x32, 0x00, 0x08, 0x32, 0x00, 0x70, 0x18, 0xfe]);
    expect(s.peek(0x0010)).toBe(before);
    expect(s.peek(0x0800)).toBe(0x5a);
    expect(s.peek(0x7000)).toBe(0x5a);
  });

  it("with JP1 off the keypad, a key raises no NMI and MON-1B does not see it", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.bootToPrompt().runFrames(5);
    s.keysIn("1 2").runFrames(5);
    expect(s.litText()).toBe("08000.0.");
  });
});

describe("the TEC-1G's own ROMs", () => {
  it("falls back to DIAGs alone without the user's MON3 (D2)", async () => {
    const s = await createTec1gSession({ mon3: false });
    expect(s.machine.mon3Missing).toBe(true);
    expect(s.machine.activeMonitorId).toBe("diags");
    // --- DIAGs starts XOR A / OUT (FFh),A (RP §11)
    expect([s.peek(0xc000), s.peek(0xc001), s.peek(0xc002)]).toEqual([0xaf, 0xd3, 0xff]);
    s.runFrames(20);
    expect(s.machine.pc).not.toBe(0);
  });

  it("puts MON3 in the window with SW3 low and DIAGs with SW3 high", async () => {
    const s = await createTec1gSession();
    expect(s.machine.activeMonitorId).toBe("mon3");
    expect(s.peek(0xc000)).toBe(s.peek(0x0000));
    const d = await createTec1gSession({ romA14: true });
    expect(d.machine.activeMonitorId).toBe("diags");
    expect([d.peek(0xc000), d.peek(0xc001)]).toEqual([0xaf, 0xd3]);
  });
});
