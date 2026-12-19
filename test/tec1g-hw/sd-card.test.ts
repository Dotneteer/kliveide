import { describe, expect, it } from "vitest";

import { MC_TEC1G_CARD_SD } from "@common/machines/constants";
import { Fat32Volume } from "@main/fat32/Fat32Volume";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { createTec1gSession, memorySdImage, tec1gMon3Path, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The GPIO SD card (RP §13.2): the shared SPI-mode SD card behind the board's 74HCT273/74HCT245 on port FDh (Q0 MOSI,
 * Q1 SCK, Q2 CS; D7 MISO). The bit-level driver below is MON3's own (`pata_fat32.z80` L1526-1590): idle 05h, CS low
 * for each byte, MOSI set then SCK raised, MISO sampled while SCK is high, MSB first, idle again after every byte.
 */

const SDIO = 0xfd;
const MCB = 0x0888;

class SpiDriver {
  constructor(private readonly s: Tec1gTestSession) {}
  private out(v: number) {
    this.s.machine.doWritePort(SDIO, v);
  }
  write(byte: number) {
    for (let i = 7; i >= 0; i--) {
      const a = 0x01 & 0xfb & ((byte >> i) & 1 ? 0xff : 0xfe); // --- CS low, MOSI = the bit
      this.out(a);
      this.out(a | 0x02);
      this.out(a);
    }
    this.out(0x05);
  }
  read(): number {
    let v = 0;
    for (let i = 0; i < 8; i++) {
      this.out(0x01);
      this.out(0x03);
      v = (v << 1) | (this.s.machine.doReadPort(SDIO) >> 7);
      this.out(0x01);
    }
    this.out(0x05);
    this.s.serveSd();
    return v;
  }
  /** A command and its R1: the first byte that is not FFh within 32 reads */
  command(cmd: number, arg: number, crc = 0x01): number {
    [0x40 | cmd, arg >>> 24, (arg >>> 16) & 0xff, (arg >>> 8) & 0xff, arg & 0xff, crc].forEach((b) => this.write(b));
    this.s.serveSd();
    for (let i = 0; i < 32; i++) {
      const r = this.read();
      if (r !== 0xff) return r;
    }
    return 0xff;
  }
  init(): number {
    for (let i = 0; i < 80; i++) {
      this.out(0x05);
      this.out(0x07);
      this.out(0x05);
    }
    return this.command(0, 0, 0x95);
  }
}

/** A 64 MB FAT32 image (Klive's own formatter) with the files given */
function fat32Image(files: Record<string, string | Uint8Array>) {
  const image = memorySdImage((64 * 1024 * 1024) / 512);
  const file = {
    cimInfo: { maxSize: 64, sectorSize: 512 },
    readSector: (sector: number) => image.read(sector),
    writeSector: (sector: number, data: Uint8Array) => image.write(sector, data)
  };
  const volume = new Fat32Volume(file as never);
  volume.format("KLIVE");
  volume.init();
  for (const [name, content] of Object.entries(files)) {
    const f = volume.createFile(name)!;
    f.writeFileData(typeof content === "string" ? new TextEncoder().encode(content) : content);
    f.close();
  }
  return image;
}

/** An Intel HEX data record */
function hexRecord(address: number, data: number[]): string {
  const bytes = [data.length, address >> 8, address & 0xff, 0, ...data];
  const sum = (0x100 - (bytes.reduce((a, b) => a + b, 0) & 0xff)) & 0xff;
  return ":" + [...bytes, sum].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join("");
}

describe("TEC-1G cards: the GPIO SD card (SPI on FDh)", () => {
  it("reads FFh without the card", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false });
    expect(s.machine.doReadPort(SDIO)).toBe(0xff);
    expect(new SpiDriver(s).init()).toBe(0xff);
  });

  it("answers nothing with the card fitted but no image in it", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false, config: { [MC_TEC1G_CARD_SD]: true } });
    expect(new SpiDriver(s).init()).toBe(0xff);
  });

  it("goes through MON3's initialisation and reports an SDHC card (CMD0, 8, 55, ACMD41, 58)", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false, sdImage: memorySdImage(131072) });
    const spi = new SpiDriver(s);
    expect(spi.init()).toBe(0x01);
    expect(spi.command(8, 0x1aa, 0x87)).toBe(0x01);
    expect([spi.read(), spi.read(), spi.read(), spi.read()]).toEqual([0x00, 0x00, 0x01, 0xaa]);
    expect(spi.command(55, 0)).toBe(0x01);
    expect(spi.command(41, 0x40000000)).toBe(0x00);
    expect(spi.command(58, 0)).toBe(0x00);
    // --- OCR bit 31 (powered up) and bit 30 (CCS: block addressing), so MON3 sends sector numbers
    expect(spi.read() & 0xc0).toBe(0xc0);
  });

  it("writes a sector with CMD24 and reads it back with CMD17, through the host", async () => {
    const image = memorySdImage(131072);
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false, sdImage: image });
    const spi = new SpiDriver(s);
    spi.init();
    spi.command(55, 0);
    spi.command(41, 0x40000000);
    const data = Array.from({ length: 512 }, (_, i) => (i * 13 + 7) & 0xff);
    expect(spi.command(24, 1234)).toBe(0x00);
    spi.write(0xfe);
    data.forEach((b) => spi.write(b));
    spi.write(0xff);
    spi.write(0xff);
    s.serveSd();
    let token = 0xff;
    for (let i = 0; i < 32 && token === 0xff; i++) token = spi.read();
    expect(token & 0x1f).toBe(0x05);
    expect(Array.from(image.written.get(1234)!)).toEqual(data);

    expect(spi.command(17, 1234)).toBe(0x00);
    let start = 0xff;
    for (let i = 0; i < 32 && start !== 0xfe; i++) start = spi.read();
    expect(start).toBe(0xfe);
    expect(Array.from({ length: 512 }, () => spi.read())).toEqual(data);
  });
});

/*
 * MON3 with the card (mon3.z80 L396-401; pata_fat32.z80 L79-94, L376-460, L500-700): the cold start's CMD0 sets MCB
 * bit 7; Drive Access › Catalog (the main menu) initialises the card, mounts the FAT32 volume from the MBR's first partition, lists the
 * root directory's archive files as a menu and loads a `.HEX` as Intel HEX.
 */
describe.skipIf(!tec1gMon3Path())("TEC-1G cards: the GPIO SD card under MON3", () => {
  it("is found at the cold start only with an image in it", async () => {
    const without = await createTec1gSession({ config: { [MC_TEC1G_CARD_SD]: true } });
    without.runFrames(120);
    expect(without.peek(MCB) & 0x80).toBe(0);
    const s = await createTec1gSession({ sdImage: fat32Image({}) });
    s.runFrames(120);
    expect(s.peek(MCB) & 0x80).toBe(0x80);
  });

  it("loads an Intel HEX file from the card through Drive Access › Catalog", async () => {
    const program = [0x3e, 0x42, 0x32, 0x00, 0x50, 0x76];
    const hex = [hexRecord(0x4000, program), ":00000001FF", ""].join("\r\n");
    const s = await createTec1gSession({ sdImage: fat32Image({ "PROG.HEX": hex }) });
    s.bootToPrompt();
    // --- Main Menu › Drive Access › Catalog (mon3.z80 L3298-3306): + moves down, GO opens
    s.press(Tec1gKeyCode.Plus).runFrames(10);
    expect(s.lcdText()[2]).toContain("<7e>Drive Access");
    s.press(Tec1gKeyCode.Go).runFrames(10);
    s.press(Tec1gKeyCode.Go).runFrames(120);
    const listing = s.lcdText().join("|");
    expect(listing).toContain("KLIVE");
    expect(listing).toContain("PROG");
    s.press(Tec1gKeyCode.Go).runFrames(120);
    expect(Array.from({ length: program.length }, (_, i) => s.peek(0x4000 + i))).toEqual(program);
  });

  it("loads the same file while the debugger runs, the in-core loop stopping for every sector", async () => {
    const program = [0x3e, 0x42, 0x32, 0x00, 0x50, 0x76];
    const hex = [hexRecord(0x4000, program), ":00000001FF", ""].join("\r\n");
    const s = await createTec1gSession({ sdImage: fat32Image({ "PROG.HEX": hex }) });
    s.bootToPrompt();
    s.attachDebugSupport().addBreakpoint({ address: 0x4000, exec: true }); // --- never reached: Continue runs on
    const ctx = s.machine.executionContext;
    const debugFrames = (n: number) => {
      for (let i = 0; i < n; i++) {
        ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
        ctx.debugStepMode = DebugStepMode.StopAtBreakpoint;
        expect(s.machine.executeMachineFrame()).not.toBe(FrameTerminationMode.DebugEvent);
        s.serveSd();
      }
    };
    const key = (code: number) => {
      s.keyDown(code);
      debugFrames(3);
      s.keyUp(code);
      debugFrames(7);
    };
    key(Tec1gKeyCode.Plus);
    key(Tec1gKeyCode.Go);
    key(Tec1gKeyCode.Go);
    debugFrames(110);
    expect(s.lcdText().join("|")).toContain("PROG");
    key(Tec1gKeyCode.Go);
    debugFrames(110);
    expect(Array.from({ length: program.length }, (_, i) => s.peek(0x4000 + i))).toEqual(program);
  });
});
