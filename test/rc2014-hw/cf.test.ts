import { describe, expect, it } from "vitest";

import { decodeIoLog, ioDeviceOf, ioValueMeaning, setBitNames } from "@common/ioLog/ioLog";
import { createRc2014Session, memoryCard, type Rc2014CardImage, type Rc2014SessionOptions } from "../harness/rc2014";

/*
 * The Compact Flash card (`common/wasm/cf-ide.c`): its registers, commands and errors as a program meets them. The facts are
 * `dev/research/rc2014/README.md` §8.
 */

const [DATA, ERROR, COUNT, LBA0, LBA1, LBA2, DRIVE, STATUS] = [0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17];
const [READY, DRQ, BSY] = [0x50, 0x58, 0x80];
/** The card's busy time, a quarter of a millisecond at 7.3728 MHz */
const BUSY = 1844;

/** Every byte of sector n is n + 1, but for its first two: n and 5Ah */
const image = (sectors: number) => {
  const bytes = new Uint8Array(sectors * 512);
  for (let n = 0; n < sectors; n++) bytes.fill(n + 1, n * 512, n * 512 + 512).set([n, 0x5a], n * 512);
  return bytes;
};
const numbered = (sectors = 300) => memoryCard(sectors, image(sectors));

async function withCard(card: Rc2014CardImage | undefined, options: Rc2014SessionOptions = {}) {
  const s = await createRc2014Session({ model: "pro", card, ...options });
  const cf = {
    /** SET FEATURES: 8-bit transfers */
    eightBit: () => s.out(ERROR, 0x01).out(STATUS, 0xef),
    command: (command: number, lba = 0, count = 1) =>
      s
        .out(COUNT, count & 0xff)
        .out(LBA0, lba & 0xff)
        .out(LBA1, (lba >> 8) & 0xff)
        .out(LBA2, (lba >> 16) & 0xff)
        .out(DRIVE, 0xe0 | (lba >> 24))
        .out(STATUS, command),
    bytes: (n: number) => Array.from({ length: n }, () => s.in(DATA)),
    write: (n: number, value: number) => Array.from({ length: n }, () => s.out(DATA, value)),
    lba: () => s.in(LBA0) | (s.in(LBA1) << 8) | (s.in(LBA2) << 16)
  };
  return { s, cf };
}

describe("RC2014 Compact Flash registers", () => {
  it("keeps what is written to the count and address registers, and answers at 90h on the Pro too", async () => {
    const { s } = await withCard(numbered());
    s.out(COUNT, 5).out(LBA0, 0xaa).out(0x94, 0x55);
    expect([s.in(COUNT), s.in(0x93), s.in(LBA1), s.in(STATUS), s.in(0x97)]).toEqual([5, 0xaa, 0x55, READY, READY]);
  });

  it("answers at 10h only on the Mini II's kit, and not at all where no kit has it", async () => {
    const { s } = await withCard(numbered(), { model: "mini2cpm" });
    expect([s.in(STATUS), s.rc2014.DecodePort(0x57)]).toEqual([READY, 0xff]);
    for (const model of ["classic2", "mini2"]) {
      const { s: other } = await withCard(numbered(), { model });
      expect([other.in(STATUS), other.rc2014.CfGetSectors()]).toEqual([0xff, 300]);
    }
  });

  it("reads FFh from an empty slot, whatever was written", async () => {
    const { s, cf } = await withCard(undefined);
    s.out(COUNT, 5);
    cf.command(0x20);
    expect([s.in(COUNT), s.in(STATUS), s.in(ERROR), s.in(DATA)]).toEqual([0xff, 0xff, 0xff, 0xff]);
  });

  it("shows no second card: its status is 0 and it takes no command, but the registers are there", async () => {
    const { s, cf } = await withCard(numbered());
    cf.command(0x20, 7);
    s.idle(BUSY);
    cf.bytes(256);
    s.out(DRIVE, 0xf0).out(LBA0, 0x55).out(STATUS, 0xec).idle(BUSY);
    expect([s.in(STATUS), s.in(ERROR), s.in(LBA0)]).toEqual([0, 0, 0x55]);
    s.out(DRIVE, 0xe0);
    expect(s.in(STATUS)).toBe(READY);
  });

  it("is 16 bits wide after power-on and RESET: a program sees the low byte of each word", async () => {
    const { s, cf } = await withCard(numbered());
    cf.command(0x20, 2);
    expect(cf.bytes(1)).toEqual([0xff]);
    s.idle(BUSY);
    expect([cf.bytes(256), s.in(STATUS)]).toEqual([[2, ...Array(255).fill(3)], READY]);
    cf.eightBit();
    cf.command(0x20, 2);
    s.idle(BUSY);
    expect([cf.bytes(2), s.in(STATUS)]).toEqual([[2, 0x5a], DRQ]);
    s.pressReset();
    expect([s.in(STATUS), s.rc2014.CfGetRegister(9)]).toEqual([READY, 0]);
  });
});

describe("RC2014 Compact Flash commands", () => {
  it("reads a sector: busy at once, then the data, then ready with the count at 0", async () => {
    const { s, cf } = await withCard(numbered());
    cf.eightBit();
    cf.command(0x20, 258);
    expect(s.in(STATUS)).toBe(BSY);
    s.idle(BUSY);
    expect(s.in(STATUS)).toBe(DRQ);
    const data = cf.bytes(512);
    expect([data[0], data[1], data[511], s.in(STATUS), s.in(COUNT), cf.lba()]).toEqual([2, 0x5a, 3, READY, 0, 258]);
  });

  it("is busy again before each further sector, and a count of 0 means 256", async () => {
    const { s, cf } = await withCard(numbered());
    cf.eightBit();
    cf.command(0x20, 10, 0);
    for (let n = 0; n < 256; n++) {
      if (n < 3 || n > 253) expect([n, s.in(STATUS)]).toEqual([n, BSY]);
      s.idle(BUSY);
      if (n < 3 || n > 253) expect(cf.bytes(512)[0]).toBe((n + 10) & 0xff);
      else {
        // --- LD HL,9000h / LD BC,0010h / INIR / INIR
        s.poke(0xff00, [0x21, 0, 0x90, 0x01, DATA, 0, 0xed, 0xb2, 0xed, 0xb2]).machine.pc = 0xff00;
        s.step(514);
      }
    }
    expect([s.in(STATUS), s.in(COUNT), cf.lba()]).toEqual([READY, 0, 265]);
  });

  it("writes: it asks for the bytes first, stores the sector, and is busy after it", async () => {
    const card = numbered();
    const { s, cf } = await withCard(card);
    cf.eightBit();
    cf.command(0x30, 4, 2);
    expect(s.in(STATUS)).toBe(DRQ);
    cf.write(512, 0x77);
    expect([s.in(STATUS), card.written.get(4)!.every((b) => b === 0x77)]).toEqual([BSY, true]);
    s.idle(BUSY);
    expect([s.in(STATUS), s.in(COUNT)]).toEqual([DRQ, 1]);
    cf.write(512, 0x78);
    s.idle(BUSY);
    expect([s.in(STATUS), cf.lba(), card.written.get(5)![0], [...card.written.keys()]]).toEqual([READY, 5, 0x78, [4, 5]]);
  });

  it("identifies itself: a card with LBA, and its size", async () => {
    const { s, cf } = await withCard(memoryCard(253_009));
    cf.eightBit();
    s.out(STATUS, 0xec).idle(BUSY);
    const b = cf.bytes(512);
    const word = (n: number) => b[2 * n] | (b[2 * n + 1] << 8);
    expect([word(0), word(49) & 0x200, word(60) + word(61) * 65536, word(7) * 65536 + word(8)]).toEqual([
      0x848a, 0x200, 253_009, 253_009
    ]);
    // --- A text has the first of two characters in the word's high byte
    expect(String.fromCharCode(b[55], b[54], b[57], b[56], b[59])).toBe("Klive");
  });

  it("refuses what it does not know with ABRT, and clears the error with the next command", async () => {
    const { s, cf } = await withCard(numbered());
    for (const command of [0xa1, 0x00, 0xc4]) {
      s.out(STATUS, command);
      expect([s.in(STATUS), s.in(ERROR)]).toEqual([0x51, 0x04]);
    }
    s.out(ERROR, 0x82).out(STATUS, 0xef);
    expect(s.in(STATUS)).toBe(0x51);
    // --- Without the LBA bit
    s.out(DRIVE, 0xa0).out(STATUS, 0x20);
    expect([s.in(STATUS), s.in(ERROR)]).toEqual([0x51, 0x04]);
    cf.eightBit();
    expect([s.in(STATUS), s.in(ERROR)]).toEqual([READY, 0]);
    s.out(STATUS, 0x90);
    expect([s.in(STATUS), s.in(ERROR)]).toEqual([READY, 1]);
  });

  it("finds no sector past its end, and says at which one it stopped", async () => {
    const { s, cf } = await withCard(numbered(20));
    cf.eightBit();
    cf.command(0x20, 19, 3);
    s.idle(BUSY);
    cf.bytes(512);
    expect([s.in(STATUS), s.in(ERROR), cf.lba(), s.in(COUNT)]).toEqual([0x51, 0x10, 20, 2]);
  });

  it("reports a sector the image does not give, and one it does not take", async () => {
    const { s, cf } = await withCard({ sectors: 20, read: () => undefined, write: () => false });
    cf.eightBit();
    cf.command(0x20, 1);
    expect([s.in(STATUS), s.in(ERROR)]).toEqual([0x51, 0x40]);
    cf.command(0x30, 1);
    cf.write(512, 1);
    expect([s.in(STATUS), s.in(ERROR)]).toEqual([0x71, 0x04]);
  });

  it("takes a write to a protected card and reports a write fault; nothing reaches the card", async () => {
    const card = numbered();
    const { s, cf } = await withCard(card);
    cf.eightBit();
    await s.machine.executeCustomCommand("protect:on");
    cf.command(0x30, 1);
    expect(s.in(STATUS)).toBe(DRQ);
    cf.write(512, 1);
    expect([s.in(STATUS), card.written.size]).toEqual([0x71, 0]);
    await s.machine.executeCustomCommand("protect:off");
    cf.command(0x30, 1);
    cf.write(512, 1);
    s.idle(BUSY);
    expect([s.in(STATUS), card.written.size]).toEqual([READY, 1]);
  });

  it("forgets a command at RESET, and the host's late answer to it", async () => {
    const { s, cf } = await withCard(numbered());
    cf.eightBit();
    // --- The command without the harness's own answer
    s.poke(0xff00, [0x3e, 0x20, 0xd3, STATUS]).out(DRIVE, 0xe0).out(LBA0, 1);
    s.machine.pc = 0xff00;
    s.rc2014.ExecuteInstruction();
    s.rc2014.ExecuteInstruction();
    expect(s.rc2014.CfGetHostRequest()).toBe(1);
    s.pressReset();
    s.machine.card.answerRead(new Uint8Array(512));
    expect([s.in(STATUS), s.rc2014.CfGetHostRequest()]).toEqual([READY, 0]);
  });
});

describe("RC2014 Compact Flash and the machine", () => {
  const READ_SECTOR = [
    0xdb, STATUS, 0x07, 0x38, 0xfb, // 8000 wait: IN A,(17h) / RLCA / JR C,wait
    0x3e, 0xe0, 0xd3, DRIVE, // 8005 LD A,E0h / OUT (16h),A
    0x3e, 0x20, 0xd3, STATUS, // 8009 LD A,20h / OUT (17h),A
    0xdb, STATUS, // 800D IN A,(17h)
    0x18, 0xfe // 800F JR $
  ];

  it("stops the frame at the command, and goes on in it with the answer", async () => {
    const { s } = await withCard(numbered());
    s.poke(0x8000, READ_SECTOR);
    s.machine.pc = 0x8000;
    s.machine.executeMachineFrame();
    expect([s.machine.pc, s.machine.getFrameCommand(), s.machine.frameCompleted]).toEqual([
      0x800d,
      { command: "rc2014-cf-read", sector: 1 },
      false
    ]);
    // --- Without the answer nothing runs
    s.machine.executeMachineFrame();
    expect(s.machine.pc).toBe(0x800d);
    s.serveCard();
    s.machine.executeMachineFrame();
    expect([s.machine.pc, s.machine.frameCompleted]).toEqual([0x800f, true]);
  });

  it("steps over a command: the debugger stops after it, with the card busy", async () => {
    const { s } = await withCard(numbered());
    s.poke(0x8000, READ_SECTOR);
    s.machine.pc = 0x8000;
    s.breakpoint(0x800b);
    expect(s.debug("continue")).toBe(0x800b);
    expect(s.debug("stepOver")).toBe(0x800d);
    s.serveCard();
    expect([s.debug("stepOver"), s.machine.af >> 8]).toEqual([0x800f, BSY]);
  });

  it("lights the CF lamp while the card works", async () => {
    const { s, cf } = await withCard(numbered());
    cf.eightBit();
    const lamp = () => s.indicators("latch")[1] > 0;
    expect(lamp()).toBe(false);
    cf.command(0x20, 1);
    s.idle(BUSY);
    expect(lamp()).toBe(true);
    cf.bytes(512);
    expect(lamp()).toBe(false);
  });

  it("logs its registers by name, a command and a status byte in words", async () => {
    const { s, cf } = await withCard(numbered());
    s.machine.setIoLogRecording(true);
    cf.command(0x20, 1);
    s.in(STATUS);
    s.idle(BUSY).in(STATUS);
    const map = s.machine.getIoPortMap();
    const rows = decodeIoLog(s.ioLog()!).map((r) => {
      const device = ioDeviceOf(map, r)!;
      return [device.name, ioValueMeaning(device, r.value) || setBitNames(device, r.value).join(" ")];
    });
    expect(rows[0][0]).toBe("CF COUNT");
    expect(rows.slice(-3)).toEqual([
      ["CF COMMAND", "READ SECTORS"],
      ["CF STATUS", "BSY"],
      ["CF STATUS", "DRQ DSC RDY"]
    ]);
  });

  it("is asked for again at power-on, before an instruction runs", async () => {
    const { s } = await withCard(numbered());
    s.machine.hardReset();
    s.machine.card.requestInfo();
    const pc = s.machine.pc;
    s.machine.executeMachineFrame();
    expect([s.machine.pc, s.machine.getFrameCommand()]).toEqual([pc, { command: "rc2014-cf-info" }]);
    s.machine.card.answerInfo(77);
    expect([s.rc2014.CfGetSectors(), s.machine.getFrameCommand()]).toEqual([77, undefined]);
  });
});
