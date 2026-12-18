import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { MC_TEC1_JMON_FILE, MC_TEC1_UTIL_FILE } from "@common/machines/constants";
import { createTec1Session, type Tec1SessionOptions } from "../harness/tec1";

/*
 * The TEC-1's monitors on every model that takes them (`dev/plans/TEC1_PLAN.md` §3.5, milestone e): each boots to
 * its key loop with its own display, the 2732 runs the half MON SELECT picks, MON-1's built-in programs start from
 * the keys TE10 p74 gives, MON-1A's sequencer drives ports 3 and 4, and JMON (the user's image) sees keys only
 * where the JMON resistor is fitted.
 */

/** JMON is the user's file (D2): its tests run when TEC1_JMON names an image, and are skipped otherwise */
const JMON = process.env.TEC1_JMON;
const hasJmon = !!JMON && existsSync(JMON);

describe("TEC-1 monitors", () => {
  // --- What each shows after boot, and after the keys 1 2 in data mode: the address, then the byte, with the data
  // --- mode's decimal points on the two data digits
  const BOOTS: [string, Tec1SessionOptions, string, string, string][] = [
    ["MON-1 on the TEC-1", { model: "tec1", monitor: "mon1" }, "mon1", "08000.0.", "08001.2."],
    ["MON-1A on the TEC-1", { model: "tec1", monitor: "mon1a" }, "mon1a", "08000.0.", "08001.2."],
    ["MON-1B on the TEC-1B", { model: "tec1b", monitor: "mon1b" }, "mon1b", "08000.0.", "08001.2."],
    ["MON-2 on the TEC-1B", { model: "tec1b", monitor: "mon2" }, "mon2", "09000.0.", "09001.2."],
    ["MON-1 on the TEC-1D", { model: "tec1d", monitor: "mon1" }, "mon1", "08000.0.", "08001.2."],
    ["the 2732 on the TEC-1D, MON SELECT high", { model: "tec1d", monitor: "mon1b2" }, "mon1b", "08000.0.", "08001.2."],
    [
      "the 2732 on the TEC-1D, MON SELECT low",
      { model: "tec1d", monitor: "mon1b2", monSelect: false },
      "mon2",
      "09000.0.",
      "09001.2."
    ],
    ["SCM 1.8 on the TEC-1F", { model: "tec1f", monitor: "scm18" }, "scm18", "20000.0.", "20001.2."]
  ];
  for (const [name, options, active, boot, typed] of BOOTS) {
    it(`boots ${name} to its key loop, showing ${boot}`, async () => {
      const s = await createTec1Session(options);
      s.bootToPrompt().runFrames(5);
      expect(s.machine.activeMonitorId).toBe(active);
      expect(s.litText()).toBe(boot);
      s.keysIn("1 2").runFrames(5);
      expect(s.litText()).toBe(typed);
    });
  }

  it("boots every model's default monitor", async () => {
    const shown: Record<string, string> = {};
    for (const model of ["tec1", "tec1b", "tec1d", "tec1f"] as const) {
      const s = await createTec1Session({ model });
      s.bootToPrompt().runFrames(5);
      shown[model] = `${s.machine.activeMonitorId} ${s.litText()}`;
    }
    expect(shown).toEqual({
      tec1: "mon1 08000.0.",
      tec1b: "mon1b 08000.0.",
      tec1d: "mon1b 08000.0.",
      tec1f: "scm18 20000.0."
    });
  });

  describe("MON-1's built-in programs (TE10 p74)", () => {
    async function start(address: string): Promise<string[]> {
      const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
      s.bootToPrompt().runFrames(10);
      s.keysIn(`AD ${address.split("").join(" ")} GO GO`);
      const shown: string[] = [];
      for (let f = 0; f < 15; f++) shown.push(s.runFrames(10).litText());
      return shown;
    }

    it("Invaders (AD 0008 GO GO) marches its invaders across the display", async () => {
      const shown = await start("0008");
      expect(shown).toContain("040404");
      expect(new Set(shown).size).toBeGreaterThan(4);
    });

    it("Nim (AD 0010 GO GO) shows the 23 matches", async () => {
      expect((await start("0010"))[0]).toBe("  0 23");
    });

    it("Lunar Lander (AD 0018 GO GO) counts the height down from 50, with 20 units of fuel", async () => {
      const shown = (await start("0018")).filter((text) => text.trim());
      // --- The first sample is ten frames in: the fall has begun
      expect(shown[0]).toMatch(/^(50|49|48)  20$/);
      const heights = shown.map((text) => parseInt(text.slice(0, 2), 10));
      for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeLessThanOrEqual(heights[i - 1]);
      expect(heights[heights.length - 1]).toBeLessThan(10);
    });

    it("the scrolling text (AD 0038 GO GO) moves one digit to the left at a time", async () => {
      const shown = await start("0038");
      for (let i = 1; i < shown.length; i++) expect(shown[i].slice(0, 5)).toBe(shown[i - 1].slice(1));
    });
  });

  it("MON-1A's sequencer (05B0h) writes 0800h's bytes to port 3 and 0B00h's to port 4 at twice the rate", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1a" });
    s.bootToPrompt().runFrames(10);
    [0x01, 0x02, 0x04, 0xff].forEach((b, i) => s.poke(0x0800 + i, b));
    [0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0xff].forEach((b, i) => s.poke(0x0b00 + i, b));
    s.keysIn("AD 0 5 B 0 GO GO");
    s.machine.setIoLogRecording(true);
    s.runFrames(60);
    const writes = decodeIoLog(s.ioLog()!)
      .filter((r) => !r.event && !r.read && [3, 4].includes(r.port & 0xff))
      .map((r) => `${r.port & 0xff}:${r.value.toString(16)}`);
    // --- The recording starts while the sequence runs: compare from its first lap's start
    const lap = writes.indexOf("3:1");
    expect(writes.slice(lap, lap + 18)).toEqual([
      ..."3:1 4:10 4:20 3:2 4:30 4:40 3:4 4:50 4:60".split(" "),
      ..."3:1 4:10 4:20 3:2 4:30 4:40 3:4 4:50 4:60".split(" ")
    ]);
  });

  describe("MON-2's Shift functions (TEC-1B and later; JHL `MON2_JH.asm` header)", () => {
    // --- GETKEY (0360h) adds 14h to a key's code while port 0's bit 5 is low; 04C0h dispatches the shifted codes
    async function shifted(key: number) {
      const s = await createTec1Session({ model: "tec1b", monitor: "mon2" });
      s.bootToPrompt().runFrames(5);
      [0x11, 0x22, 0x33, 0x44].forEach((b, i) => s.poke(0x0900 + i, b));
      s.poke(0x0fff, 0x99);
      s.keyDown(Tec1KeyCode.Shift).runFrames(1);
      s.press(key);
      s.keyUp(Tec1KeyCode.Shift);
      // --- Both walk to the top of a 16K map, 0900h-3FFFh, byte by byte: well over a second at 1 MHz
      s.runFrames(150);
      return { s, bytes: [0x0900, 0x0901, 0x0902, 0x0903, 0x0904, 0x0ffe, 0x0fff].map((a) => s.peek(a)) };
    }

    it("Shift + inserts a 00 at the address, moving the rest up; the top byte falls off", async () => {
      const { s, bytes } = await shifted(Tec1KeyCode.Plus);
      expect(bytes).toEqual([0x00, 0x11, 0x22, 0x33, 0x44, 0x00, 0x00]);
      expect(s.litText()).toBe("09000.0.");
    });

    it("Shift - deletes the byte at the address, moving the rest down; the top reads the open bus", async () => {
      const { s, bytes } = await shifted(Tec1KeyCode.Minus);
      expect(bytes).toEqual([0x22, 0x33, 0x44, 0x00, 0x00, 0x99, 0xff]);
      expect(s.litText()).toBe("09002.2.");
    });
  });

  it("the 2732 changes monitor at RESET after MON SELECT is flipped, not before (TE14 p9)", async () => {
    const s = await createTec1Session({ model: "tec1d", monitor: "mon1b2" });
    s.bootToPrompt().runFrames(5);
    await s.machine.executeCustomCommand("monSelect:0");
    s.runFrames(5);
    expect(s.litText()).toBe("08000.0.");
    s.machine.reset();
    s.runTo(0x0360, { maxFrames: 200 }).runFrames(5);
    expect(s.machine.activeMonitorId).toBe("mon2");
    expect(s.litText()).toBe("09000.0.");
  });

  it("puts the user's utilities ROM at 3800h, beside a 2K monitor", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tec1-util-"));
    const file = join(dir, "util.bin");
    writeFileSync(file, Uint8Array.from({ length: 0x800 }, (_, i) => (i * 7) & 0xff));
    const s = await createTec1Session({ model: "tec1d", monitor: "mon1", config: { [MC_TEC1_UTIL_FILE]: file } });
    expect([0x3800, 0x3801, 0x3fff].map((a) => s.peek(a))).toEqual([0x00, 0x07, (0x7ff * 7) & 0xff]);
    const none = await createTec1Session({ model: "tec1d", monitor: "mon1" });
    expect(none.peek(0x3800)).toBe(0xff);
  });

  describe.skipIf(!hasJmon)("JMON (the user's image, TEC1_JMON)", () => {
    it("boots to its key poll (06ADh) and takes keys on the TEC-1D, which has the JMON resistor", async () => {
      const s = await createTec1Session({ model: "tec1d", monitor: "jmon", config: { [MC_TEC1_JMON_FILE]: JMON } });
      s.bootToPrompt().runFrames(100);
      // --- JMON marks data mode with points on the data digits, and once a nibble is typed only the last one
      expect(s.litText()).toBe("09000.0.");
      s.keysIn("1 2").runFrames(5);
      expect(s.litText()).toBe("090012.");
    });

    it("sees no key on the first TEC-1, which has no resistor (JMON reads /DA on bit 6)", async () => {
      const s = await createTec1Session({ model: "tec1", monitor: "jmon", config: { [MC_TEC1_JMON_FILE]: JMON } });
      s.bootToPrompt().runFrames(100);
      s.keysIn("1 2").runFrames(5);
      expect(s.peek(0x0900)).toBe(0x00);
    });
  });
});
