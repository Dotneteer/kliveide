import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createRc2014Session, ECHO, type Rc2014SessionOptions, type Rc2014TestSession } from "../harness/rc2014";

/**
 * The terminal on the RC2014: that its bytes come through the 68B50, its answers go back the same way, and its settings.
 * The VT100's sequences one by one are `test/mbc2-hw/terminal.test.ts`, on the same source (`common/wasm/vt-terminal.c`).
 * `RC2014_SHOTS_PNG=<dir>` writes the pictures the hashes pin.
 */

const CSI = "\x1b[";

async function terminal(options: Rc2014SessionOptions = {}): Promise<Rc2014TestSession> {
  const s = await (await createRc2014Session(options)).bootSource(ECHO);
  return s.waitForText(">").runFrames(1);
}

/** Sends `data` to the screen through the machine and waits until the line is quiet */
function show(s: Rc2014TestSession, data: string): Rc2014TestSession {
  return s.send(data).runUntil(() => s.machine.serialPending() === 0).runFrames(2);
}

describe("RC2014: the terminal", () => {
  it("shows what the program sends", async () => {
    const s = show(await terminal(), `${CSI}2J${CSI}3;5Hthird${CSI}Hfirst\r\nsecond`);
    expect(s.screenText().slice(0, 4)).toEqual(["first", "second", "    third", ""]);
    expect(s.machine.keyboardMode).toBe("characters");
  });

  it("answers over the line", async () => {
    // --- The echo sends the question to the terminal, whose answer comes back as if it were typed and is echoed too
    const s = (await terminal()).clearText();
    s.send(`${CSI}5n`).waitForText(`${CSI}5n${CSI}0n`);
    expect(s.rc2014.SerialGetRxLost()).toBe(0);
  });

  it("types what the user types, and Backspace as it is set", async () => {
    const s = (await terminal()).clearText();
    s.type("ab\n").waitForText("ab\r");
    s.machine.typeKey({ key: "Backspace" });
    s.waitForText("ab\r\b");
    await s.machine.executeCustomCommand("backspace:del");
    s.machine.typeKey({ key: "Backspace" });
    s.waitForText("ab\r\b\x7f");
  });

  it("pastes a long text without losing a character", async () => {
    const s = (await terminal()).clearText();
    const text = Array.from({ length: 60 }, (_, i) => `Line ${i} of a pasted listing`).join("\r");
    s.machine.pasteText(text);
    s.waitForText(text);
    expect(s.rc2014.SerialGetRxLost()).toBe(0);
  });

  it("changes its flow control while it runs", async () => {
    const s = await createRc2014Session({ rom: [0x3e, 3, 0xd3, 0x80, 0x3e, 0x16, 0xd3, 0x80, 0x18, 0xfe] });
    s.runFrames(1).send("abc").runFrames(2);
    expect([s.machine.serialPending(), s.rc2014.SerialGetRxLost()]).toEqual([2, 0]);
    await s.machine.executeCustomCommand("flow:none");
    s.runFrames(2);
    expect([s.machine.serialPending(), s.rc2014.SerialGetRxLost()]).toEqual([0, 2]);
  });

  const SAMPLE =
    `${CSI}2J${CSI}HKlive RC2014 Classic II\r\n\r\n` +
    `Normal ${CSI}1mBold${CSI}m ${CSI}4mUnderline${CSI}m ${CSI}7mInverse${CSI}m\r\n` +
    `ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789\r\n>`;

  it.each([
    [24 as const, "686e838d1ee572a179fd6ce0f61672685e64afc7"],
    [30 as const, "450ed4392b5ea5e76bc53e2f235f769458fecdf3"]
  ])("draws the sample screen with %i rows", async (rows, hash) => {
    const s = show(await terminal({ rows }), SAMPLE);
    expect(s.screenText()).toHaveLength(rows);
    // --- The phase of the blink with the cursor shown
    s.runUntil(() => s.rc2014.GetFrames() % 50 === 5);
    if (process.env.RC2014_SHOTS_PNG) {
      mkdirSync(process.env.RC2014_SHOTS_PNG, { recursive: true });
      writeFileSync(join(process.env.RC2014_SHOTS_PNG, `terminal-${rows}.png`), s.screenshotPng());
    }
    const words = s.machine.getPixelBuffer();
    const bytes = new Uint8Array(words.buffer, words.byteOffset, words.byteLength);
    expect(createHash("sha1").update(bytes).digest("hex")).toBe(hash);
  });
});
