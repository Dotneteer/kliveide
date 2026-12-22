import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createMbc2Session, Mbc2MemoryCard, REPO_ROOT, type Mbc2SessionOptions, type Mbc2TestSession } from "../harness/mbc2";

/**
 * The board's real software from its own SD card (`dev/research/z80-mbc2/README.md` §13): every system IOS starts, to its prompt and
 * through a command. The card is the user's own and never shipped (decision D2), so this runs only where its files are in
 * `.local/z80-mbc2/sd`. The files are read into memory: nothing here writes to that folder.
 */

const CARD = join(REPO_ROOT, ".local/z80-mbc2/sd");
const names = existsSync(CARD) ? readdirSync(CARD) : [];

/** A card with the boot files and one Disk Set, so a session does not read 400 MB */
function cardOf(diskSet = 0): Mbc2MemoryCard {
  const wanted = names.filter((n) => !/^DS\d/i.test(n) || n.toUpperCase().startsWith(`DS${diskSet}N`));
  const files = wanted.map((n) => [n.toUpperCase(), new Uint8Array(readFileSync(join(CARD, n)))] as const);
  return new Mbc2MemoryCard(Object.fromEntries(files));
}

async function start(options: Mbc2SessionOptions): Promise<Mbc2TestSession> {
  return createMbc2Session({ clock: 8_000_000, card: cardOf(options.diskSet), rtc: new Date(2026, 11, 22, 10, 30, 0), ...options });
}

/** Types a line and waits for what it must show */
function say(s: Mbc2TestSession, line: string, wanted: string, maxFrames = 1500): string {
  s.clearText().type(`${line}\n`).waitForText(wanted, maxFrames);
  return s.text();
}

describe.skipIf(names.length === 0)("Z80-MBC2: the board's own software", () => {
  it("Basic: a program, and a warm start after RESET that still has it", async () => {
    const s = await start({ bootMode: "basic" });
    s.waitForText("Memory top?").type("\n").waitForText("Ok");
    s.type("10 PRINT 6*7\n").runFrames(20);
    say(s, "RUN", "42");
    s.clearText().pressReset().waitForText("arm").type("W").waitForText("Ok");
    say(s, "RUN", "42");
  });

  it("Forth: a definition", async () => {
    const s = await start({ bootMode: "forth" });
    s.runFrames(100);
    s.type(": SQ DUP * ;\n").runFrames(20);
    say(s, "12 SQ .", "144");
  });

  it("CP/M 2.2: DIR, a file that is still there after RESET, and drive B:", async () => {
    const s = await start({ bootMode: "os", diskSet: 0 });
    s.waitForText("A>", 1500);
    say(s, "SAVE 2 KLIVE.COM", "\nA>");
    s.clearText().pressReset().waitForText("A>", 1500);
    say(s, "DIR KLIVE.COM", "KLIVE    COM");
    say(s, "B:", "B>");
    expect(s.card!.log.some((l) => l === "open DS0N01.DSK")).toBe(true);
  });

  it("CP/M 2.2: the list device prints once MBASIC SPP has turned the printer port on", async () => {
    const s = await start({ bootMode: "os", diskSet: 0, printer: true });
    s.waitForText("A>", 1500);
    // --- Without SPP mode the BIOS drops the text and does not wait
    say(s, "PIP LST:=SPP.BAS", "\nA>");
    expect(s.machine.takePrinted()).toBeUndefined();
    say(s, "MBASIC SPP", "\nA>");
    say(s, "PIP LST:=SPP.BAS", "\nA>");
    const text = String.fromCharCode(...(s.machine.takePrinted() ?? []));
    expect(text).toContain("\r\n");
    expect(text).toMatch(/SPP/);
    // --- Ctrl+P: what the terminal shows is printed too
    s.machine.typeKey({ key: "p", ctrl: true });
    say(s, "DIR SPP.BAS", "\nA>");
    expect(String.fromCharCode(...(s.machine.takePrinted() ?? []))).toMatch(/SPP {5} ?BAS/);
  });

  it("CP/M 2.2: GPELED blinks the LED on GPA5", async () => {
    const s = await start({ bootMode: "os", diskSet: 0, gpio: true });
    s.waitForText("A>", 1500);
    s.type("MBASIC GPELED\n");
    const seen = new Set<number>();
    for (let i = 0; i < 1500 && seen.size < 2; i++) {
      s.runFrames(1);
      const panel = s.machine.getGpioPanel()!;
      if ((panel.inputs & 0xff) === 0) seen.add(panel.pins & 0x20);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 0x20]);
  });

  it("QP/M", async () => {
    const s = await start({ bootMode: "os", diskSet: 1 });
    s.waitForText("A>", 1500);
    say(s, "DIR", "COM", 1500);
  });

  it("CP/M 3 in banked memory, with the clock module's date", async () => {
    const s = await start({ bootMode: "os", diskSet: 2 });
    s.waitForText("A>", 3000).runFrames(100);
    say(s, "DATE", "12/22/2026");
  });

  it("UCSD Pascal", async () => {
    const s = await start({ bootMode: "os", diskSet: 3 });
    s.waitForText("Command:", 3000);
  });

  it("Collapse OS", async () => {
    const s = await start({ bootMode: "os", diskSet: 4 });
    s.waitForText("CollapseOS", 1500).runFrames(20);
    say(s, "6 7 * .", "42");
  });

  it("AUTOBOOT.BIN, the card's own disk tool", async () => {
    const s = await start({ bootMode: "autoboot" });
    s.waitForText("ViDiT", 1500);
  });

  it("Fuzix: login and a command", async () => {
    const s = await start({ bootMode: "os", diskSet: 5 });
    // --- At a hand's pace: Fuzix's interrupt handler loses characters that come back to back (RP §13)
    const type = (text: string) => [...text].forEach((c) => s.type(c).runFrames(6));
    s.waitForText("bootdev:", 1500).runFrames(20);
    type("hda2\n");
    s.waitForText("login:", 3000).runFrames(50);
    type("root\n");
    s.waitForText("#", 1500).runFrames(50).clearText();
    type("ls /\n");
    s.waitForText("usr", 1000);
    expect(s.text()).toMatch(/bin\s+dev\s+etc/);
  });
});
