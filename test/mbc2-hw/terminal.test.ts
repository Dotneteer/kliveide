import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createMbc2Session, type Mbc2SessionOptions, type Mbc2TestSession } from "../harness/mbc2";
import { OUTPUT, parseVtFont, SOURCE, vtFontHeader } from "../../dev/scripts/build-vt-font.cjs";

/**
 * The terminal, the machine's screen (`common/wasm/vt-terminal.c`): the VT100's sequences one by one. The text comes
 * from a program that echoes the serial line, so every byte takes the machine's own way to the screen.
 * `MBC2_SHOTS_PNG=<dir>` writes the pictures the hashes pin.
 */

/** Echoes everything it receives; it asks SYSFLAGS, so FFh is a character too */
const ECHO = `
  .org 0
Loop:
  ld a,83h
  out (1),a
  in a,(0)
  and 4
  jr z,Loop
  in a,(1)
  ld b,a
  ld a,1
  out (1),a
  ld a,b
  out (0),a
  jr Loop
`;

const ESC = "\x1b";
const CSI = "\x1b[";

async function terminal(options: Mbc2SessionOptions = {}): Promise<Mbc2TestSession> {
  return (await createMbc2Session(options)).bootSource(ECHO);
}

/** Sends `data` to the screen and waits until the line is quiet */
function show(s: Mbc2TestSession, data: string): Mbc2TestSession {
  s.send(data);
  s.runUntil(() => s.machine.serialPending() === 0 && s.mbc2.SerialGetRxCount() === 0, { maxFrames: 2000 });
  return s.runFrames(2);
}

/** The first rows of the screen after `data` */
async function rows(data: string, count = 3): Promise<string[]> {
  return show(await terminal(), data).screenText().slice(0, count);
}

const at = (s: Mbc2TestSession) => {
  const { row, column } = s.cursor();
  return [row, column];
};

describe("the terminal: text", () => {
  it("shows characters, CR, LF, BS and TAB", async () => {
    expect(await rows("ab\r\ncd\be\r\n\tx")).toEqual(["ab", "ce", "        x"]);
  });

  it("wraps with the next character, not at the last column", async () => {
    const s = show(await terminal(), "x".repeat(80));
    expect(s.cursor()).toEqual({ row: 1, column: 80, wrapPending: true });
    show(s, "\r\ny");
    expect(s.screenText().slice(0, 3)).toEqual(["x".repeat(80), "y", ""]);
    show(s, `${CSI}H${"z".repeat(81)}`);
    expect(s.screenText().slice(0, 2)).toEqual(["z".repeat(80), "z"]);
  });

  it("stays in the last column with autowrap off", async () => {
    expect(await rows(`${CSI}?7l${"x".repeat(80)}yz`, 2)).toEqual([`${"x".repeat(79)}z`, ""]);
  });

  it("scrolls at the bottom", async () => {
    const s = show(await terminal(), Array.from({ length: 25 }, (_, i) => `line ${i + 1}`).join("\r\n"));
    expect(s.screenText()[0]).toBe("line 2");
    expect(s.screenText()[23]).toBe("line 25");
  });

  it("starts lines at the left in new line mode", async () => {
    expect(await rows(`${CSI}20hab\ncd${CSI}20l\nef`)).toEqual(["ab", "cd", "  ef"]);
  });

  it("inserts in insert mode", async () => {
    expect(await rows(`world${CSI}H${CSI}4hhello ${CSI}4l*`, 1)).toEqual(["hello *orld"]);
  });

  it("drops NUL, DEL and the eighth bit", async () => {
    expect(await rows("a\0\x7f\xe2c", 1)).toEqual(["abc"]);
  });
});

describe("the terminal: the cursor", () => {
  it("moves and stops at the edges", async () => {
    const s = show(await terminal(), `${CSI}5;10H`);
    expect(at(s)).toEqual([5, 10]);
    expect(at(show(s, `${CSI}A${CSI}2B${CSI}3C${CSI}D`))).toEqual([6, 12]);
    expect(at(show(s, `${CSI}99A${CSI}99D`))).toEqual([1, 1]);
    expect(at(show(s, `${CSI}99B${CSI}99C`))).toEqual([24, 80]);
    expect(at(show(s, `${CSI}0;0H`))).toEqual([1, 1]);
    expect(at(show(s, `${CSI}200;200f`))).toEqual([24, 80]);
  });

  it("does what a control character says inside a sequence", async () => {
    expect(at(show(await terminal(), `${CSI}5\r;1\b0Hx${CSI}3\n;7H`))).toEqual([3, 7]);
  });

  it("saves and restores its place, attributes and character set", async () => {
    const s = show(await terminal(), `${CSI}3;4H${CSI}7m${ESC}7${CSI}H${CSI}0mA${ESC}8B`);
    expect(at(s)).toEqual([3, 5]);
    expect([s.attribute(1, 1), s.attribute(3, 4)]).toEqual([0, 8]);
  });

  it("uses the tab stops a program sets", async () => {
    const s = show(await terminal(), `${CSI}3g${CSI}1;5H${ESC}H\r\t`);
    expect(at(s)).toEqual([1, 5]);
    expect(at(show(s, "\t"))).toEqual([1, 80]);
  });
});

describe("the terminal: erasing and editing", () => {
  const FILL = `${CSI}Haaaa\r\nbbbb\r\ncccc${CSI}2;3H`;
  it.each([
    [`${CSI}K`, ["aaaa", "bb", "cccc"]],
    [`${CSI}1K`, ["aaaa", "   b", "cccc"]],
    [`${CSI}2K`, ["aaaa", "", "cccc"]],
    [`${CSI}J`, ["aaaa", "bb", ""]],
    [`${CSI}1J`, ["", "   b", "cccc"]],
    [`${CSI}2J`, ["", "", ""]],
    [`${CSI}L`, ["aaaa", "", "bbbb"]],
    [`${CSI}M`, ["aaaa", "cccc", ""]],
    [`${CSI}@`, ["aaaa", "bb bb", "cccc"]],
    [`${CSI}P`, ["aaaa", "bbb", "cccc"]],
    [`${CSI}99P`, ["aaaa", "bb", "cccc"]],
    [`${CSI}99L`, ["aaaa", "", ""]]
  ])("does %j", async (sequence, wanted) => {
    expect(await rows(FILL + sequence)).toEqual(wanted);
  });

  it("fills the screen with E for the alignment test", async () => {
    const s = show(await terminal(), `${ESC}#8`);
    expect(new Set(s.screenText())).toEqual(new Set(["E".repeat(80)]));
  });
});

describe("the terminal: the scrolling region", () => {
  const FILL = "1\r\n2\r\n3\r\n4\r\n5";
  it("scrolls inside the region only", async () => {
    expect(await rows(`${FILL}${CSI}2;4r${CSI}4;1H\nx`, 5)).toEqual(["1", "3", "4", "x", "5"]);
    expect(await rows(`${FILL}${CSI}2;4r${CSI}2;1H${ESC}Mx`, 5)).toEqual(["1", "x", "2", "3", "5"]);
    expect(await rows(`${FILL}${CSI}2;4r${CSI}4;1H${ESC}D${ESC}Ex`, 5)).toEqual(["1", "4", "", "x", "5"]);
  });

  it("homes the cursor, and counts rows from the region's top in origin mode", async () => {
    const s = show(await terminal(), `${CSI}5;5H${CSI}3;6r`);
    expect(at(s)).toEqual([1, 1]);
    expect(at(show(s, `${CSI}?6h`))).toEqual([3, 1]);
    expect(at(show(s, `${CSI}99;4H`))).toEqual([6, 4]);
    expect(at(show(s, `${CSI}?6l`))).toEqual([1, 1]);
  });

  it("refuses a region of one line", async () => {
    const s = show(await terminal(), `${CSI}5;5H${CSI}4;4r`);
    expect(at(s)).toEqual([5, 5]);
  });
});

describe("the terminal: attributes, sets and unknown sequences", () => {
  it("sets and clears attributes, several at once", async () => {
    const s = show(await terminal(), `${CSI}1;4ma${CSI}5mb${CSI}7mc${CSI}md${CSI}1;31me${CSI}22mf`);
    expect([1, 2, 3, 4, 5, 6].map((c) => s.attribute(1, c))).toEqual([3, 7, 15, 0, 1, 0]);
  });

  it("draws lines with G0 or G1", async () => {
    const s = show(await terminal(), `${ESC}(0lqk${ESC}(Bl${ESC})0\x0ex\x0fx`);
    const cells = new Uint8Array(s.machine.wasmV2Runtime!.memoryBuffer, s.mbc2.TerminalGlyphPtr(), 6);
    expect(Array.from(cells)).toEqual([0x0d, 0x12, 0x0c, 0x6c, 0x19, 0x78]);
  });

  it("swallows and counts what it does not know", async () => {
    const s = show(await terminal(), `a${CSI}5zb${CSI}?2004hc${ESC}]0;title\x07d${ESC}P1$r${ESC}\\e${CSI}>1cf`);
    expect(s.screenText()[0]).toBe("abcdef");
    expect(s.mbc2.TerminalGetUnknown()).toBe(5);
  });

  it("counts the bell", async () => {
    expect(show(await terminal(), "\x07\x07").mbc2.TerminalGetBells()).toBe(2);
  });
});

/** Sends a sequence, then stores what comes back from 4000h on */
const ASK = (question: string) => `
  .org 0
  ld sp,8000h
  ld hl,Text
Send:
  ld a,(hl)
  or a
  jr z,Listen
  ld b,a
  ld a,1
  out (1),a
  ld a,b
  out (0),a
  inc hl
  jr Send
Listen:
  ld hl,4000h
Next:
  in a,(1)
  cp 0ffh
  jr z,Next
  ld (hl),a
  inc hl
  jr Next
Text:
  .defb ${Array.from(question, (c) => c.charCodeAt(0)).join(",")},0
`;

async function answer(question: string, options?: Mbc2SessionOptions): Promise<string> {
  const s = await (await createMbc2Session(options)).bootSource(ASK(question));
  s.runFrames(10);
  let text = "";
  for (let a = 0x4000; s.peek(a); a++) text += String.fromCharCode(s.peek(a));
  return text;
}

describe("the terminal: answers", () => {
  it("tells its state, the cursor and what it is", async () => {
    expect(await answer(`${CSI}5n`)).toBe(`${CSI}0n`);
    expect(await answer(`${CSI}12;34H${CSI}6n`)).toBe(`${CSI}12;34R`);
    expect(await answer(`${CSI}c`)).toBe(`${CSI}?1;2c`);
    expect(await answer(`${ESC}Z`)).toBe(`${CSI}?1;2c`);
  });

  it("says nothing as a uTerm", async () => {
    expect(await answer(`${CSI}5n${CSI}6n${CSI}c`, { terminal: "uterm" })).toBe("");
  });
});

describe("the terminal: the machine", () => {
  it("has 30 rows as a uTerm", async () => {
    const s = show(await terminal({ terminal: "uterm" }), `${CSI}99;1Hlast`);
    expect(s.screenText()).toHaveLength(30);
    expect(s.screenText()[29]).toBe("last");
    expect(s.machine.screenHeightInPixels).toBe(480);
  });

  it("is cleared by RESET", async () => {
    const s = show(await terminal(), `text${CSI}5;5H${CSI}7m`);
    s.pressReset();
    expect(s.screenText().join("")).toBe("");
    expect(at(s)).toEqual([1, 1]);
  });

  it("comes back with a saved state", async () => {
    const s = show(await terminal(), "before");
    const state = s.machine.saveMachineState();
    const picture = s.machine.getPixelBuffer().slice();
    show(s, `${CSI}2J${CSI}Hafter`);
    s.machine.loadMachineState(state);
    expect(s.screenText()[0]).toBe("before");
    expect(s.machine.getPixelBuffer()).toEqual(picture);
  });

  it("types what the user types, with the cursor keys' two modes", async () => {
    const s = await terminal();
    s.type("Hello\n").waitForText("Hello\r");
    s.clearText();
    s.machine.typeKey({ key: "ArrowUp" });
    s.waitForText(`${CSI}A`);
    show(s, `${CSI}?1h`).clearText();
    s.machine.typeKey({ key: "ArrowUp" });
    s.waitForText(`${ESC}OA`);
  });

  it("changes the colour without touching the machine's state", async () => {
    const s = show(await terminal(), "x");
    const before = s.machine.saveMachineState();
    const green = s.machine.getPixelBuffer().slice();
    await s.machine.executeCustomCommand("color:amber");
    expect(s.machine.getPixelBuffer()).not.toEqual(green);
    expect(s.machine.saveMachineState()).toEqual(before);
  });
});

describe("the terminal: the picture", () => {
  it("has the font its drawing says", () => {
    expect(readFileSync(OUTPUT, "utf8")).toBe(vtFontHeader(parseVtFont(readFileSync(SOURCE, "utf8"))));
  });

  const ALL = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join("");
  const SAMPLE =
    `${CSI}2J${CSI}H${ALL}\r\n\r\n` +
    `Normal ${CSI}1mBold${CSI}m ${CSI}4mUnderline${CSI}m ${CSI}7mInverse${CSI}m ${CSI}1;7mBold inverse${CSI}m\r\n\r\n` +
    `The quick brown fox jumps over the lazy dog. 0123456789\r\n` +
    `A>DIR B:*.COM\r\n\r\n` +
    `${ESC}(0lqqqqwqqqqk\r\nx    x    x\r\ntqqqqnqqqqu\r\nx    x    x\r\nmqqqqvqqqqj\r\n\r\n\`abcdefghi yz{|}~ opqrs${ESC}(B\r\n`;

  it.each([
    ["vt100", undefined, "0b67413fe143387a5d75d4f83eff135c188216de"],
    ["uterm", "uterm" as const, "a7264e71b5e6f9b8d1229a7ea238c91e29c2e2fa"]
  ])("draws the sample screen (%s)", async (name, model, hash) => {
    const s = show(await terminal({ terminal: model }), SAMPLE);
    // --- The phase of the blink with the cursor shown
    s.runUntil(() => s.mbc2.GetFrames() % 50 === 5);
    const png = s.screenshotPng();
    if (process.env.MBC2_SHOTS_PNG) {
      mkdirSync(process.env.MBC2_SHOTS_PNG, { recursive: true });
      writeFileSync(join(process.env.MBC2_SHOTS_PNG, `${name}.png`), png);
    }
    const words = s.machine.getPixelBuffer();
    const bytes = new Uint8Array(words.buffer, words.byteOffset, words.byteLength);
    expect(createHash("sha1").update(bytes).digest("hex")).toBe(hash);
  });
});
