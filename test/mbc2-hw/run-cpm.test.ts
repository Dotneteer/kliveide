import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MC_MBC2_RUN } from "@common/machines/constants";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { MBC2_CPM_END, mbc2ComImage, mbc2ProgramDisk } from "@common/mbc2/codePlacement";
import { MBC2_PROGRAM_DISK_FILE, mbc2CardFileName } from "@common/mbc2/cardFiles";
import { CpmFileSystem } from "@common/diskfs/cpmfs";
import { mbc2ExportFile } from "@renderer/appIde/utils/mbc2-code";
import { createMbc2Session, Mbc2MemoryCard, REPO_ROOT, type Mbc2SessionOptions } from "../harness/mbc2";

/**
 * Run under CP/M 2.2 (`dev/plans/Z80_MBC2_PLAN.md` §3.6): the program is a `.COM` file on a disk P: that Klive keeps in memory,
 * and CP/M comes from the user's card. The runs need that card (`.local/z80-mbc2/sd`), which is only read into memory.
 */

/** Prints a text with BDOS 9 and returns to CP/M */
const HELLO = [
  0x11, 0x09, 0x01, 0x0e, 0x09, 0xcd, 0x05, 0x00, 0xc9, ...Array.from("Hello from Klive!\r\n$", (c) => c.charCodeAt(0))
];
const codeOf = (bytes: number[], origin = 0x100) => ({
  model: "mbc2",
  entryAddress: origin,
  segments: [{ startAddress: origin, bankOffset: 0, emittedCode: bytes }],
  options: {}
});

describe("Z80-MBC2: a CP/M program from a build", () => {
  const at = (startAddress: number, ...emittedCode: number[]) => ({ startAddress, emittedCode });

  it("is the bytes from 0100h, with gaps as zeros", () => {
    expect(mbc2ComImage([at(0x104, 5), at(0x100, 1, 2)], 0x100)).toEqual(Uint8Array.from([1, 2, 0, 0, 5]));
    expect(mbc2ExportFile("com", codeOf([0xc9]))).toEqual({ data: Uint8Array.from([0xc9]) });
  });

  it("refuses what CP/M cannot load, saying where", () => {
    expect(mbc2ComImage([at(0x80, 1), at(0x100, 1)], 0x100)).toEqual({ code: "cpmRange", address: 0x80 });
    expect(mbc2ComImage([at(0, 1), at(0x100, 1)], 0x100)).toEqual({ code: "cpmRange", address: 0 });
    expect(mbc2ComImage([at(0x100, 1), at(MBC2_CPM_END - 1, 1, 2)], 0x100)).toEqual({ code: "cpmRange", address: MBC2_CPM_END });
    expect(mbc2ComImage([at(0x100, 1, 2)], 0x101)).toEqual({ code: "cpmEntry", entry: 0x101 });
    expect(mbc2ExportFile("com", codeOf([0xc9], 0x8000))).toEqual({ error: expect.stringMatching(/\$0100/) });
  });

  it("stands alone on a disk that is no file of the card", () => {
    const disk = new CpmFileSystem(mbc2ProgramDisk(Uint8Array.from(HELLO)), "DS0N15.DSK");
    expect(disk.list().map((f) => f.name)).toEqual(["KLIVE.COM"]);
    expect(mbc2CardFileName(MBC2_PROGRAM_DISK_FILE)).toBeUndefined();
  });
});

const CARD = join(REPO_ROOT, ".local/z80-mbc2/sd");
const names = existsSync(CARD) ? readdirSync(CARD).filter((n) => /^(CPM22\.BIN|DS0N\d\d\.DSK)$/i.test(n)) : [];
const cardOf = () => new Mbc2MemoryCard(Object.fromEntries(names.map((n) => [n.toUpperCase(), new Uint8Array(readFileSync(join(CARD, n)))])));

const play = async (bytes: number[], options: Mbc2SessionOptions) => {
  const s = await createMbc2Session({ clock: 8_000_000, config: { [MC_MBC2_RUN]: "cpm" }, ...options });
  // --- The flow runs whole frames; the session answers the card after each
  const machine = s.machine as unknown as FrameMachine;
  const execute = machine.executeMachineFrame.bind(machine);
  machine.executeMachineFrame = () => {
    s.serveCard();
    const result = execute();
    s.serveCard();
    return result;
  };
  playInjectionFlow(machine, await s.machine.getCodeInjectionFlow("mbc2"), { code: codeOf(bytes), maxFrames: 1500 });
  return s;
};

describe("Z80-MBC2: Run under CP/M without its files", () => {
  it("stops with a message, and types nothing", async () => {
    await expect(play(HELLO, {})).rejects.toThrow(/CP\/M 2\.2 did not start/);
    await expect(play(HELLO, { card: new Mbc2MemoryCard() })).rejects.toThrow(/CPM22\.BIN/);
  });
});

describe.skipIf(names.length < 2)("Z80-MBC2: Run under CP/M 2.2 from the user's card", () => {
  it("stands at 0100h, prints through BDOS and returns to CP/M; the card is not written", async () => {
    // --- Autoexec is on and another boot mode is kept: neither gets in the way, and both stay
    const card = cardOf();
    const s = await play(HELLO, { card, bootMode: "basic", autoExec: true, diskSet: 2 });
    expect([s.machine.pc, s.peek(0x100)]).toEqual([0x100, 0x11]);
    s.clearText().waitForText("Hello from Klive!").waitForText("A>");
    expect(s.machine.takeConfigChanges()).toBeUndefined();
    expect(card.log.filter((l) => l.startsWith("write") || l.includes("N15"))).toEqual([]);
    // --- The disk stays for this session, also over RESET
    s.clearText().pressReset().waitForText("A>", 1500).runFrames(20);
    s.clearText().type("P:KLIVE\n").waitForText("Hello from Klive!");
  });

  it("a program of 40K comes over whole", async () => {
    const big = Array.from({ length: 40000 }, (_, i) => (i * 7 + (i >> 8)) & 0xff);
    big.splice(0, 2, 0x18, 0xfe);
    const s = await play(big, { card: cardOf() });
    expect(Array.from({ length: big.length }, (_, i) => s.peek(0x100 + i))).toEqual(big);
  });

  it("a mode picked in the menu takes the program away", async () => {
    const s = await play(HELLO, { card: cardOf() });
    s.userKey(true).pressReset().userKey(false).waitForText("Your choice:");
    s.type("5").waitForText("file:");
    expect(s.mbc2.GetCpmProgram()).toBe(0);
  });
});
