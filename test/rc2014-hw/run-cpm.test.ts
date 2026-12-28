import { describe, expect, it } from "vitest";

import { MC_RC2014_CF_PROTECT, MC_RC2014_ROM_PAGE, MC_RC2014_RUN } from "@common/machines/constants";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { cpmProgramDrive } from "@common/diskfs/cpmCard";
import { CpmFileSystem } from "@common/diskfs/cpmfs";
import { RC2014_CPM_END, rc2014ComImage } from "@common/rc2014/codePlacement";
import { rc2014ExportFile } from "@renderer/appIde/utils/rc2014-code";
import {
  bootFactoryChip,
  cpmCard,
  createRc2014Session,
  hasRc2014Cards,
  memoryCard,
  type Rc2014SessionOptions,
  type Rc2014TestSession
} from "../harness/rc2014";

/**
 * Run under CP/M 2.2 (`dev/plans/RC2014_PLAN.md` §9 (g)): the program is a `.COM` file on a drive that Klive puts in the
 * place of the card's last one, in memory. CP/M comes from the user's ROM and card, so the runs need `.local/rc2014/`.
 */

/** Prints a text with BDOS 9 and returns to CP/M */
const HELLO = [
  0x11, 0x09, 0x01, 0x0e, 0x09, 0xcd, 0x05, 0x00, 0xc9, ...Array.from("Hello from Klive!\r\n$", (c) => c.charCodeAt(0))
];
const codeOf = (bytes: number[], origin = 0x100) => ({
  model: "rc2014",
  entryAddress: origin,
  segments: [{ startAddress: origin, bankOffset: 0, emittedCode: bytes }],
  options: {}
});
const UNDER_CPM = { [MC_RC2014_RUN]: "cpm" };

async function play(s: Rc2014TestSession, bytes: number[], origin?: number): Promise<Rc2014TestSession> {
  // --- The flow runs whole frames; the session answers the card after each
  const machine = s.machine as unknown as FrameMachine;
  const execute = machine.executeMachineFrame;
  machine.executeMachineFrame = () => {
    s.serveCard();
    const result = execute.call(machine);
    s.serveCard();
    return result;
  };
  const code = codeOf(bytes, origin);
  // --- The IDE's first start after a stop is a power-on, and it comes after the injection
  const inject = s.machine.injectCodeToRun.bind(s.machine);
  s.machine.injectCodeToRun = (injected) => {
    const entry = inject(injected);
    s.machine.hardReset();
    return entry;
  };
  try {
    playInjectionFlow(machine, await s.machine.getCodeInjectionFlow("rc2014", undefined, code), { code, maxFrames: 1500 });
  } finally {
    machine.executeMachineFrame = execute;
    s.machine.injectCodeToRun = inject;
  }
  return s;
}

describe("RC2014: a CP/M program from a build", () => {
  const at = (startAddress: number, ...emittedCode: number[]) => ({ startAddress, emittedCode });

  it("is the bytes from 0100h, up to CP/M's own", () => {
    expect(rc2014ComImage([at(0x102, 5), at(0x100, 1)], 0x100)).toEqual(Uint8Array.from([1, 0, 5]));
    expect(rc2014ComImage([at(0x100, 1), at(RC2014_CPM_END - 1, 1, 2)], 0x100)).toEqual({ code: "cpmRange", address: RC2014_CPM_END });
    expect(rc2014ComImage([at(0x8000, 1)], 0x8000)).toEqual({ code: "cpmEntry", entry: 0x8000 });
    expect(rc2014ExportFile("com", codeOf([0xc9]))).toEqual({ data: Uint8Array.from([0xc9]) });
    expect(rc2014ExportFile("com", codeOf([0xc9], 0))).toEqual({ error: expect.stringMatching(/\$0100/) });
  });

  it("stands alone on the card's last drive, whose size is the card's", () => {
    const program = { name: "KLIVE.COM", kind: "code" as const, data: Uint8Array.from(HELLO) };
    const large = cpmProgramDrive(253_009, program)!;
    expect([large.partition, large.firstLba, large.image.length]).toEqual([2015, 15 * 16384, 0x200000]);
    const files = new CpmFileSystem(large.image, "", { reserved: 0, format: "" });
    expect(files.list().map((f) => f.name)).toEqual(["KLIVE.COM"]);
    expect(cpmProgramDrive(125_184, program)).toMatchObject({ partition: 2007, firstLba: 7 * 16384 });
    expect(cpmProgramDrive(16_384, program), "a card with A: alone").toBeUndefined();
    expect(cpmProgramDrive(0, program)).toBeUndefined();
  });

  it("is refused without CP/M in the ROM, and the monitor's Run is a kit's without a card", async () => {
    await expect(play(await createRc2014Session({ model: "pro", rom: "scm", config: UNDER_CPM }), HELLO)).rejects.toThrow(/CP\/M loader/);
    const classic = await createRc2014Session({ model: "classic2", rom: "scm", config: UNDER_CPM });
    await play(classic, [0x18, 0xfe], 0x8000);
    expect(classic.machine.pc).toBe(0x8000);
  });
});

/** Each way the kits' ROMs start CP/M */
const LOADERS = [
  ["pro", "the CP/M monitor", "24886009.BIN", 4, "cpm-sio.img", {}],
  ["pro", "the Small Computer Monitor", "24886009.BIN", 2, "cpm-sio.img", {}],
  ["mini2cpm", "the CP/M monitor", "Mini II v1.2.HEX", 4, "cpm-acia.img", { [MC_RC2014_ROM_PAGE]: 16 }],
  ["mini2cpm", "the Small Computer Monitor", "Mini II v1.2.HEX", 6, "cpm-acia.img", { [MC_RC2014_ROM_PAGE]: 16 }]
] as const;

describe.skipIf(!hasRc2014Cards)("RC2014: Run under CP/M 2.2 from the user's card", () => {
  const pro = (card: Rc2014SessionOptions["card"], config = {}) =>
    bootFactoryChip("pro", "24886009.BIN", 4, { card, config: { ...UNDER_CPM, ...config } });

  it.each(LOADERS)("%s, by %s: stands at 0100h, prints and returns; the card is not written", async (model, _by, rom, bank, file, config) => {
    const card = cpmCard(file);
    const s = await play(await bootFactoryChip(model, rom, bank, { card, config: { ...UNDER_CPM, ...config } }), HELLO);
    expect([s.machine.pc, s.peek(0x100)]).toEqual([0x100, 0x11]);
    s.clearText().waitForText("Hello from Klive!").waitForText("A>");
    // --- The BIOS keeps a written sector back until the next one, so a directory of A: follows
    s.clearText().type("SAVE 4 P:MORE.DAT\nDIR P:\n").waitForText("MORE     DAT").type("DIR A:\n").waitForText("DOWNLOAD");
    expect(card.written.size).toBe(0);
    // --- The next power-on has the card's own drive back
    s.machine.hardReset();
    expect(s.machine.card.getProgramDrive()).toBeUndefined();
  });

  it("a program of 40K comes over whole, and its drive takes writes though the card is protected", async () => {
    const big = Array.from({ length: 40000 }, (_, i) => (i * 7 + (i >> 8)) & 0xff);
    big.splice(0, 2, 0x18, 0xfe);
    const s = await play(await pro(cpmCard("cpm-sio.img"), { [MC_RC2014_CF_PROTECT]: true }), big);
    expect(Array.from({ length: big.length }, (_, i) => s.peek(0x100 + i))).toEqual(big);
    await play(s, HELLO);
    s.clearText().waitForText("A>").type("ERA P:KLIVE.COM\nDIR P:\n").waitForText("No file");
  });

  it("a second Run replaces the first, and one through the monitor starts from power-on", async () => {
    const s = await play(await bootFactoryChip("pro", "24886009.BIN", 2, { card: cpmCard("cpm-sio.img"), config: UNDER_CPM }), HELLO);
    await play(s, [0x3e, 0x55, 0x18, 0xfe]);
    expect(s.peek(0x101)).toBe(0x55);
    await s.machine.executeCustomCommand("run:monitor");
    await play(s, [0x18, 0xfe], 0x8000);
    expect([s.machine.pc, s.machine.memoryView.page, s.machine.card.getProgramDrive()]).toEqual([0x8000, false, undefined]);
  });

  it("says so when there is no card, or no CP/M on it", async () => {
    await expect(play(await pro(undefined), HELLO)).rejects.toThrow(/did not show its prompt|needs a CP\/M card/);
    await expect(play(await pro(memoryCard(253_009)), HELLO)).rejects.toThrow(/did not show its prompt/);
  });
});
