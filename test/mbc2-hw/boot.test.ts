import { describe, expect, it } from "vitest";

import { MC_MBC2_AUTOEXEC, MC_MBC2_BAUD, MC_MBC2_BOOT, MC_MBC2_CLOCK, MC_MBC2_DISK_SET } from "@common/machines/constants";
import { writeIntelHex } from "@common/utils/intelHex";
import { createMbc2Session, Mbc2MemoryCard, type Mbc2SessionOptions } from "../harness/mbc2";

/** IOS's boot: the menu, the kept settings and what it starts (`dev/research/z80-mbc2/README.md` §8, §9; plan §3.5, §3.6). */

const CHOICE = "Your choice: ";
const NO_CARD = "There is no SD card. Press a key to try again.";

/** A board at IOS's menu */
async function menu(options: Mbc2SessionOptions = {}) {
  const s = await createMbc2Session(options);
  if (!s.text().includes(CHOICE)) s.machine.executeCustomCommand("bootmenu");
  return s.waitForText(CHOICE).clearText();
}

describe("Z80-MBC2: IOS's menu", () => {
  it("appears on a board that has nothing to start, on the terminal", async () => {
    const s = await createMbc2Session();
    s.waitForText(CHOICE).runFrames(2);
    expect(s.held).toBe(true);
    const screen = s.screenText().join("\n");
    expect(screen).toContain("Z80-MBC2 boot menu");
    expect(screen).not.toContain(" 0  ");
    expect(screen).toContain(" 3  Choose a Disk Set and start it (now 0, CP/M 2.2)");
    expect(screen).toContain(" 8  Choose the serial speed (now 115200)");
  });

  it("appears when USER is held at a RESET, and offers to start as before", async () => {
    const s = await createMbc2Session({ bootMode: "iload" });
    s.waitForText("Send an Intel HEX file:");
    s.clearText().userKey(true).pressReset().userKey(false);
    s.waitForText(CHOICE);
    expect(s.text()).toContain(" 0  Start as before: Intel HEX loader\r\n");
    s.clearText().type("0").waitForText("Send an Intel HEX file:");
    expect(s.machine.takeConfigChanges()).toBeUndefined();
  });

  it("blinks IOS's light while it waits, and leaves it on for the program", async () => {
    const s = await menu();
    const lit = () => s.indicators("latch")[2] > 0;
    const seen = new Set<boolean>();
    for (let i = 0; i < 40; i++) seen.add((s.runFrames(1), lit()));
    expect([...seen].sort()).toEqual([false, true]);
    s.type("5").waitForText("Send an Intel HEX file:").runFrames(20);
    expect(lit()).toBe(true);
  });

  it("ignores keys it has no line for, and what was typed before it", async () => {
    const s = await menu();
    s.type("09x").runFrames(10);
    expect(s.text()).toBe("");
    expect(s.held).toBe(true);
  });

  it("keeps the mode the user picks", async () => {
    const s = await menu();
    s.type("5").waitForText("Send an Intel HEX file:");
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_BOOT]: "iload" });
    expect(s.machine.takeConfigChanges()).toBeUndefined();
    s.clearText().pressReset().waitForText("Send an Intel HEX file:");
  });

  it.each([
    ["1", "basic", "BASIC47.BIN"],
    ["2", "forth", "FORTH13.BIN"],
    ["4", "autoboot", "AUTOBOOT.BIN"]
  ])("says for %s that there is no card, and tries again on a key", async (key, mode, name) => {
    const s = await menu();
    s.type(key).waitForText(`Loading ${name}\r\n${NO_CARD}`);
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_BOOT]: mode });
    s.clearText().type(" ").waitForText(`Loading ${name}\r\n${NO_CARD}`);
    expect(s.held).toBe(true);
  });

  it("goes through the Disk Sets", async () => {
    const s = await menu({ diskSet: 4 });
    s.type("3").waitForText("Disk Set 4, Collapse OS").type(" ").waitForText("Disk Set 5, Fuzix");
    s.type(" ").waitForText("Disk Set 0, CP/M 2.2").type("  \n").waitForText(`Loading CPMLDR.COM\r\n${NO_CARD}`);
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_BOOT]: "os", [MC_MBC2_DISK_SET]: 2 });
  });

  it("leaves a Disk Set as it was on Esc, and starts the kept mode", async () => {
    const s = await menu({ bootMode: "iload" });
    s.type("3").waitForText("Disk Set 0").type(" ").waitForText("Disk Set 1");
    s.machine.typeKey({ key: "Escape" });
    s.waitForText("Send an Intel HEX file:");
    expect(s.machine.takeConfigChanges()).toBeUndefined();
  });

  it("changes the clock for this start, and Autoexec", async () => {
    const s = await menu({ bootMode: "iload" });
    expect(s.machine.baseClockFrequency).toBe(4_000_000);
    s.type("6").waitForText("Send an Intel HEX file:").runFrames(2);
    expect(s.machine.baseClockFrequency).toBe(8_000_000);
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_CLOCK]: 8_000_000 });
    s.clearText().machine.executeCustomCommand("bootmenu");
    s.waitForText("Run the Z80 at 4 MHz").waitForText(CHOICE).type("7").waitForText("Send an Intel HEX file:");
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_AUTOEXEC]: true });
  });

  it("changes the line speed from the next RESET", async () => {
    const s = await menu({ bootMode: "iload" });
    s.type("8").waitForText("115200 baud").type(" ").waitForText("600 baud").type(" ").waitForText("1200 baud").type("\n");
    s.waitForText("starts at the next RESET").waitForText("Send an Intel HEX file:");
    expect(s.machine.getSerialBaud()).toBe(115_200);
    expect(s.machine.takeConfigChanges()).toMatchObject({ [MC_MBC2_BAUD]: 1200 });
    s.pressReset();
    expect(s.machine.getSerialBaud()).toBe(1200);
  });

  it("asks again when a setting changed on a board with no mode", async () => {
    const s = await menu();
    s.type("6").waitForText("Run the Z80 at 4 MHz").waitForText(CHOICE);
    expect(s.held).toBe(true);
  });

  it("works at the slowest line and the highest speed", async () => {
    const s = await createMbc2Session({ config: { [MC_MBC2_BAUD]: 600 } });
    s.machine.targetClockMultiplier = 8;
    s.waitForText(CHOICE, 1000).type("5").waitForText("Send an Intel HEX file:", 1000);
  });
});

describe("Z80-MBC2: the boot files on the card", () => {
  /** Prints `what` through SERIAL TX and stops; it runs where it is loaded */
  const program = (what: string) =>
    Uint8Array.from([...[...what].flatMap((c) => [0x3e, 0x01, 0xd3, 0x01, 0x3e, c.charCodeAt(0), 0xd3, 0x00]), 0x18, 0xfe]);

  it.each([
    ["basic", 0, "BASIC47.BIN", 0x0000, 0x01],
    ["forth", 0, "FORTH13.BIN", 0x0100, 0],
    ["os", 0, "CPM22.BIN", 0xd1e0, 0],
    ["os", 1, "QPMLDR.BIN", 0x0080, 0],
    ["os", 2, "CPMLDR.COM", 0x0100, 0],
    ["os", 3, "UCSDLDR.BIN", 0x0000, 0],
    ["os", 4, "COS.BIN", 0x0000, 0],
    ["os", 5, "FUZIX.BIN", 0x0000, 0x03],
    ["autoboot", 0, "AUTOBOOT.BIN", 0x0000, 0]
  ] as const)("starts %s (Disk Set %d) from %s", async (bootMode, diskSet, name, address, irq) => {
    const bytes = program("*ok*");
    const s = await createMbc2Session({ bootMode, diskSet, card: new Mbc2MemoryCard({ [name]: bytes }) });
    s.runUntil(() => !s.held);
    expect(s.text()).toContain(`Loading ${name}\r\n`);
    s.waitForText("*ok*");
    expect([s.peek(address), s.peek(address + bytes.length - 1)]).toEqual([bytes[0], bytes[bytes.length - 1]]);
    if (address) expect([s.peek(0), s.peek(1) | (s.peek(2) << 8)]).toEqual([0xc3, address]);
    // --- Basic starts with the serial interrupt on, Fuzix with both
    expect(s.mbc2.GetIrqState() & 0x0f).toBe(irq);
  });

  it("says which file is missing or broken, and goes on when a key finds it", async () => {
    const card = new Mbc2MemoryCard();
    const s = await createMbc2Session({ bootMode: "autoboot", card });
    s.waitForText("AUTOBOOT.BIN is not on the SD card. Press a key to try again.").clearText();
    card.files["AUTOBOOT.BIN"] = program("*ok*");
    card.broken.add("AUTOBOOT.BIN");
    s.type(" ").waitForText("AUTOBOOT.BIN cannot be read. Press a key").clearText();
    card.broken.clear();
    s.type(" ").waitForText("*ok*");
  });

  it("takes a file up to the end of the address space", async () => {
    const bytes = new Uint8Array(0x10000).fill(0x76);
    const s = await createMbc2Session({ bootMode: "autoboot", card: new Mbc2MemoryCard({ "AUTOBOOT.BIN": bytes }) });
    s.runUntil(() => s.halted);
    expect(s.peek(0xffff)).toBe(0x76);
  });
});

describe("Z80-MBC2: Klive's program and the menu", () => {
  const PROGRAM = [0x31, 0x00, 0x80, 0x3e, 0x01, 0xd3, 0x01, 0x3e, 0x21, 0xd3, 0x00, 0x18, 0xfe];

  it("is started by every RESET, and by 0", async () => {
    const s = (await createMbc2Session({ bootMode: "iload" })).boot(PROGRAM);
    s.waitForText("!").clearText().pressReset().waitForText("!");
    s.machine.executeCustomCommand("bootmenu");
    s.waitForText(CHOICE);
    expect(s.text()).toContain(" 0  Start the program from Klive again");
    s.clearText().type("0").waitForText("!");
  });

  it("makes room for a mode the user picks, on the terminal or in the Machine menu", async () => {
    const s = (await createMbc2Session()).boot(PROGRAM);
    s.machine.executeCustomCommand("bootmenu");
    s.waitForText(CHOICE).type("5").waitForText("Send an Intel HEX file:").clearText();
    s.pressReset().waitForText("Send an Intel HEX file:");
    s.clearText().boot(PROGRAM).waitForText("!");
    s.machine.executeCustomCommand("boot:iload");
    s.clearText().pressReset().waitForText("Send an Intel HEX file:");
  });

  it("does not see what was typed at the menu", async () => {
    const s = (await createMbc2Session()).boot([0xdb, 0x01, 0x32, 0x00, 0x80, 0x76]);
    s.machine.executeCustomCommand("bootmenu");
    s.waitForText(CHOICE).type("0zzz").runFrames(10);
    expect(s.held).toBe(false);
    expect(s.peek(0x8000)).toBe(0xff);
  });

  it("starts at the entry with HL after its last byte, as the board leaves it", async () => {
    const s = (await createMbc2Session()).boot(PROGRAM, 0x4000);
    s.runTo(0x4000);
    expect(s.machine.hl).toBe(0x4000 + PROGRAM.length);
  });

  it("is loaded by Klive's loader from its own HEX file", async () => {
    const s = await menu();
    s.type("5").waitForText("file:\r\n").send(writeIntelHex([{ address: 0x4000, data: PROGRAM }])).waitForText("starting\r\n!");
  });
});
