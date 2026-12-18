import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { createTec1Session, type Tec1TestSession } from "../harness/tec1";

/*
 * Programs from Talking Electronics, keyed in as the magazine tells a reader to (`dev/plans/TEC1_PLAN.md` §11,
 * milestone e). The bytes are typed from the scans and checked against the instructions printed beside them; only
 * the bytes a test needs are here.
 */

/**
 * Types keys under MON-1 as a reader does, pressing a key again when the monitor did not take it. MON-1 drops a key
 * now and then: GETKEY reads I (0138h) and, finding FFh, writes FFh into it again (0131h-0133h), so an NMI accepted
 * between the two loses its code, about one key in 35 at any clock. The monitor beeps for every key it takes, so a
 * key with no beep is pressed again.
 */
function type(s: Tec1TestSession, sequence: string): void {
  const names: Record<string, number> = { AD: Tec1KeyCode.Ad, GO: Tec1KeyCode.Go, "+": Tec1KeyCode.Plus, "-": Tec1KeyCode.Minus };
  for (const word of sequence.trim().split(/\s+/)) {
    const named = names[word.toUpperCase()];
    const codes = named !== undefined ? [named] : [...word].map((c) => parseInt(c, 16));
    for (const code of codes) {
      for (let attempt = 0; ; attempt++) {
        s.keyDown(code);
        let edges = 0;
        for (let f = 0; f < 4; f++) edges += s.runFrames(1).speakerEdges();
        s.keyUp(code).runFrames(4);
        // --- GO leaves the monitor: what it starts need not beep
        if (edges > 0 || code === Tec1KeyCode.Go) break;
        if (attempt === 3) throw new Error(`MON-1 did not take key ${word}`);
      }
    }
  }
}

/** Keys bytes in under MON-1: AD and the address, AD back to data mode, then two digits and + each */
function keyIn(s: Tec1TestSession, address: number, bytes: readonly number[]): void {
  const hex = (n: number, digits: number) => n.toString(16).padStart(digits, "0").split("").join(" ");
  type(s, `AD ${hex(address, 4)} AD`);
  for (const b of bytes) type(s, `${hex(b, 2)} +`);
}

async function mon1(options: { expansionRam?: boolean } = {}): Promise<Tec1TestSession> {
  const s = await createTec1Session({ model: "tec1", monitor: "mon1", ...options });
  s.bootToPrompt().runFrames(5);
  return s;
}

describe("Talking Electronics' programs on the TEC-1", () => {
  it('TE11 p29, "Around the display": the LED runs across the top of the display and HALTs', async () => {
    const s = await mon1();
    // --- LD A,01 / OUT (2),A / LD C,06 / LD A,01 / LOOP: OUT (1),A / LD B,A / CALL DELAY / LD A,B / RLC A / DEC C /
    // --- JP NZ,LOOP / HALT
    keyIn(s, 0x0800, [0x3e, 0x01, 0xd3, 0x02, 0x0e, 0x06, 0x3e, 0x01, 0xd3, 0x01, 0x47, 0xcd, 0x00, 0x09, 0x78, 0xcb, 0x07, 0x0d, 0xc2, 0x08, 0x08, 0x76]);
    // --- DELAY at 0900: LD DE,06FF / DLY: DEC DE / LD A,E / OR D / JP NZ,DLY / RET
    keyIn(s, 0x0900, [0x11, 0xff, 0x06, 0x1b, 0x7b, 0xb2, 0xc2, 0x03, 0x09, 0xc9]);
    expect(s.peek(0x0815)).toBe(0x76);

    // --- "Push RESET, GO."
    s.machine.reset();
    s.bootToPrompt();
    s.machine.setIoLogRecording(true);
    s.keysIn("GO");
    s.runUntil(() => s.halted, { maxFrames: 200 }, "the program to HALT");
    const outs = decodeIoLog(s.ioLog()!).filter((r) => !r.event && !r.read && r.pc >= 0x0800 && r.pc < 0x0900);
    // --- Segment a (bit 0) is set once, then lit on each digit in turn, right to left
    expect(outs.map((r) => `${r.port & 0xff}:${r.value.toString(16)}`)).toEqual([
      "2:1", "1:1", "1:2", "1:4", "1:8", "1:10", "1:20"
    ]);
  });

  describe("TE14 p10, testing a blank 2716 for FFs (James Doran), under MON-1 and MON-2", () => {
    // --- LD DE,0800 / LD HL,1000 / LOOP: LD A,(HL) / CP FF / JR NZ,BAD / INC HL / DEC DE / LD A,D / OR E /
    // --- JR NZ,LOOP / RST 0 / BAD: HALT
    const PROGRAM = [0x11, 0x00, 0x08, 0x21, 0x00, 0x10, 0x7e, 0xfe, 0xff, 0x20, 0x07, 0x23, 0x1b, 0x7a, 0xb3, 0x20, 0xf5, 0xc7, 0x76];

    it("with nothing in the socket at 1000h (the open bus, all FF) MON-1 resets to its start-up address", async () => {
      const s = await mon1();
      keyIn(s, 0x0900, PROGRAM);
      type(s, "AD 0 9 0 0 GO GO");
      s.runFrames(20);
      expect(s.halted).toBe(false);
      expect(s.litText()).toBe("08000.0.");
    });

    it("with RAM in the socket (not FF) the screen goes blank and stays blank", async () => {
      const s = await mon1({ expansionRam: true });
      keyIn(s, 0x0900, PROGRAM);
      type(s, "AD 0 9 0 0 GO GO");
      s.runFrames(20);
      expect(s.halted).toBe(true);
      expect(s.litText()).toBe("      ");
    });

    it("works with MON-2 too, which restarts at 0900h", async () => {
      const s = await createTec1Session({ model: "tec1", monitor: "mon2" });
      s.bootToPrompt().runFrames(5);
      PROGRAM.forEach((b, i) => s.poke(0x0a00 + i, b));
      s.keysIn("AD 0 A 0 0 GO").runFrames(20);
      expect(s.halted).toBe(false);
      expect(s.litText()).toBe("09000.0.");
    });
  });

  it("TE10 p71, the WELCOME message: RESET, D 1 + 0 2, ADdress 0 2 7 0, GO GO", async () => {
    const s = await mon1();
    type(s, "D 1 + 0 2 AD 0 2 7 0 GO GO");
    expect([s.peek(0x0800), s.peek(0x0801)]).toEqual([0xd1, 0x02]);
    const shown: string[] = [];
    for (let f = 0; f < 10; f++) shown.push(s.runFrames(10).litText());
    // --- The text scrolls in from the right, one digit at a time
    for (let i = 1; i < shown.length; i++) expect(shown[i].slice(0, 5)).toBe(shown[i - 1].slice(1));
    expect(new Set(shown).size).toBe(shown.length);
  });

  it("TE10 p72, experiment 4: notes 1 to 6 and back through the tune routine at 01B0h, repeated by 1E", async () => {
    const s = await mon1();
    // --- "2 +8+1 +2+3+4+5+6+5+4+3+2+1+ 1,E Address 1, B, 0, Go, Go."
    type(s, "2 + 8 + 1 + 2 + 3 + 4 + 5 + 6 + 5 + 4 + 3 + 2 + 1 + 1 E AD 1 B 0 GO GO");
    expect(Array.from({ length: 14 }, (_, i) => s.peek(0x0800 + i)).map((b) => b.toString(16))).toEqual([
      0x02, 0x08, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01, 0x1e
    ].map((b) => b.toString(16)));
    // --- Edges per 5 frames: the pitch rises and falls, and the sequence repeats rather than ending
    const counts: number[] = [];
    for (let w = 0; w < 120; w++) {
      let edges = 0;
      for (let f = 0; f < 5; f++) edges += s.runFrames(1).speakerEdges();
      counts.push(edges);
    }
    expect(counts.slice(-20).some((n) => n > 0)).toBe(true);
    expect(new Set(counts.filter((n) => n > 20).map((n) => Math.round(n / 5))).size).toBeGreaterThanOrEqual(4);
  });
});
