import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { MC_TEC1G_SERIAL_LOOPBACK } from "@common/machines/constants";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession, type Tec1gSessionOptions, type Tec1gTestSession } from "../harness/tec1g";

/*
 * DIAGs 1.1 (Craig Hart, GPL-3.0, shipped) as the TEC-1G's integration test (`dev/plans/TEC1G_PLAN.md` §8, milestone
 * f): the startup checkpoints and self-tests, then menu tests whose results the LCD shows. DIAGs ships with Klive, so
 * this file needs no MON3 and runs in CI. The menu's order is DIAGs' `menuTable` (Diags_Strings_Variables.asm); the
 * expected results are its readme's (DR) and RP §4.2.
 */

/** DIAGs' main menu, in `menuTable`'s order */
const MENU = {
  ramTest: 10,
  toggleShadow: 13,
  toggleProtect: 14,
  ftdiLoopback: 17,
  hexPad: 18,
  pi: 21
} as const;

/** The first 100 decimals of pi */
const PI_100 =
  "1415926535897932384626433832795028841971693993751058209749445923078164062862089986280348253421170679";

/** A session at DIAGs' main menu, with its cursor on the first entry */
class Diags {
  private position = 0;
  constructor(readonly s: Tec1gTestSession) {}

  static async boot(options: Tec1gSessionOptions = {}): Promise<Diags> {
    const s = await createTec1gSession({ rom: "diags", mon3: false, ...options });
    const d = new Diags(s);
    d.runUntil(() => s.lcdText()[0].trim() === "Diags Main Menu", 1500, "the main menu");
    return d;
  }

  runUntil(done: () => boolean, maxFrames: number, what: string): this {
    for (let f = 0; f < maxFrames; f += 5) {
      if (done()) return this;
      this.s.runFrames(5);
    }
    if (!done()) throw new Error(`DIAGs did not reach ${what}: ${this.s.lcdText().join("|")}`);
    return this;
  }

  /** Moves the cursor with + and - and starts the entry with GO */
  select(index: number): this {
    while (this.position < index) {
      this.s.keysIn("+").runFrames(3);
      this.position++;
    }
    while (this.position > index) {
      this.s.keysIn("-").runFrames(3);
      this.position--;
    }
    this.s.keysIn("GO");
    return this;
  }

  backAtMenu(maxFrames = 600): this {
    return this.runUntil(() => this.s.lcdText()[0].trim() === "Diags Main Menu", maxFrames, "the menu again");
  }

  /** Runs the RAM test and returns its result lines */
  ramTest(): string[] {
    this.select(MENU.ramTest).runUntil(() => /bytes/.test(this.s.lcdText().join("")), 400, "the RAM test's result");
    const result = this.s.lcdText().slice(2).map((l) => l.trim());
    this.backAtMenu();
    return result;
  }
}

describe("DIAGs on the TEC-1G", () => {
  it("passes every startup checkpoint in order and every self-test, then shows its menu", async () => {
    const s = await createTec1gSession({ rom: "diags", mon3: false });
    s.machine.setIoLogRecording(true);
    const d = new Diags(s);
    const screens: string[] = [];
    d.runUntil(
      () => {
        const text = s.lcdText().map((l) => l.trim()).join("|");
        if (screens[screens.length - 1] !== text) screens.push(text);
        return text.startsWith("Diags Main Menu");
      },
      1500,
      "the main menu"
    );
    // --- The checkpoints are the rightmost digit's glyph, set statically (DR "Checkpoint List"): 0, 2 LCD found, 3 LCD
    // --- written, 5 RAM, 6 stack, 7 interrupts, 9 JP to high ROM. 1, 4 and 8 are its error halts.
    const glyphs = decodeIoLog(s.machine.getIoLog())
      .filter((r) => !r.event && !r.read && (r.port & 0xff) === 0x02 && r.value !== 0)
      .map((r) => r.value)
      .filter((v, i, all) => i === 0 || v !== all[i - 1]);
    // --- After checkpoint 9 DIAGs scans the digits for its own displays
    expect(glyphs.slice(0, glyphs.indexOf(0x2f) + 1)).toEqual([0xeb, 0xcd, 0xad, 0xa7, 0xe7, 0x29, 0x2f]);
    expect(s.machine.halted).toBe(false);
    const all = screens.join("\n");
    for (const line of [
      "RAM Check Pass",
      "Stack Test Pass",
      "Interrupts Enabled",
      "CART not found",
      "Program Ctr: C303h",
      "Config Register: C0h",
      "Shadow ROM Off Pass",
      "Bank 1 WrProt Pass"
    ]) {
      expect(all).toContain(line);
    }
  });

  it("sizes the RAM for each SHADOW, PROTECT and U9 combination (RP §4.2, DR L111, L140-153)", async () => {
    const d = await Diags.boot();
    expect(d.ramTest()).toEqual(["RAM Found 0000-7FFFh", "32768 bytes"]);
    d.select(MENU.toggleProtect).s.runFrames(10);
    expect(d.ramTest()).toEqual(["RAM Found 0000-3FFFh", "16384 bytes"]);
    d.select(MENU.toggleShadow).s.runFrames(10);
    expect(d.ramTest()).toEqual(["RAM Found 0800-3FFFh", "14336 bytes"]);
    d.select(MENU.toggleProtect).s.runFrames(10);
    expect(d.ramTest()).toEqual(["RAM Found 0800-7FFFh", "30720 bytes"]);

    const u9 = await Diags.boot({ u9: "ram" });
    expect(u9.ramTest()).toEqual(["RAM Found 0000-BFFFh", "49152 bytes"]);
  });

  it("passes the FTDI loopback with a plug wiring TX to RX, and fails without", async () => {
    for (const [plug, result] of [
      [true, "Pass"],
      [false, "Fail"]
    ] as const) {
      const d = await Diags.boot({ config: { [MC_TEC1G_SERIAL_LOOPBACK]: plug } });
      d.select(MENU.ftdiLoopback).runUntil(() => /Pass|Fail/.test(d.s.lcdText()[2]), 100, "the loopback's result");
      expect(d.s.lcdText()[2].trim()).toBe(result);
    }
  });

  it("calculates pi to 100 decimals", async () => {
    const d = await Diags.boot();
    d.select(MENU.pi);
    // --- The digits fill row 3, then row 4, 19 a row, and scroll up a row at a time: every full row 3 is done, and the
    // --- last row 4 holds the rest
    const rows: string[] = [];
    let tail = "";
    d.runUntil(
      () => {
        const lcd = d.s.lcdText();
        if (lcd[0].trim() === "Diags Main Menu") return true;
        const full = lcd[2].trim();
        if (full.length === 19 && rows[rows.length - 1] !== full) rows.push(full);
        tail = lcd[3].trim();
        return false;
      },
      4000,
      "the menu after pi"
    );
    expect(rows.join("") + tail).toBe(`3.${PI_100}`);
  });

  it("shows the hex pad's scan code, and leaves the test on Fn + AD", async () => {
    const d = await Diags.boot();
    d.select(MENU.hexPad).s.runFrames(20);
    d.s.keysIn("5").runFrames(10);
    expect(d.s.lcdText()[2].trim()).toBe("Scan Code : 05");
    d.s.keyDown(Tec1gKeyCode.Fn);
    d.s.keysIn("AD");
    d.s.keyUp(Tec1gKeyCode.Fn);
    d.backAtMenu(100);
  });
});
