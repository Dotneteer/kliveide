import { describe, expect, it } from "vitest";

import {
  CRT_EASYFLASH,
  CRT_MAGIC_DESK,
  CRT_NORMAL,
  CRT_OCEAN,
  rawCartridge,
  readCrt,
  writeCrt,
  type CrtImage
} from "@emu/machines/commodore/CrtFile";

import { c64ExportFile } from "@renderer/appIde/utils/c64-code";

import { assemble6502 } from "../m6502-assembler/test-helpers";
import { createC64Session, type C64Session } from "../harness/c64";
import { ERASED_BANK, FLASH_PASS, FLASH_RESULTS, WRITTEN, easyFlashWriter } from "../harness/c64/easyflash-writer";

/*
 * The C64's cartridge port (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.3 and D-7.17; `c64-cart.c`): each
 * type Klive runs boots from a cartridge built here with Klive's 6502 assembler, through the real KERNAL (CBM80 at
 * $8004) or, in Ultimax, from the cartridge's own reset vector, and its banking and lines do what the research
 * says (`dev/research/commodore/C64_SYSTEM.md` §5.3, §5.4). Code that switches banks under itself or switches the
 * cartridge off runs from RAM, as real cartridges do. A cartridge goes in through a CRT file written and read back.
 */

/** The CBM80 header: the cold and warm vectors and the signature the KERNAL's reset looks for at $8004 */
const CBM80 = `
    .org $8000
    .defw Cold, Cold
    .defb $c3, $c2, $cd, $38, $30
`;

/** Assembles `source` into a `size`-byte image starting at `base` (unused bytes $FF) */
async function image(source: string, base: number, size = 0x2000): Promise<Uint8Array> {
  const output = await assemble6502(source);
  expect(output.errors.map((e) => `${e.errorCode} ${e.message}`)).toEqual([]);
  const bytes = new Uint8Array(size).fill(0xff);
  for (const segment of output.segments) bytes.set(segment.emittedCode, segment.startAddress - base);
  return bytes;
}

/** A routine's bytes, assembled at its RAM address, for a cartridge to copy there */
async function routine(source: string): Promise<string> {
  const output = await assemble6502(source);
  expect(output.errors.map((e) => `${e.errorCode} ${e.message}`)).toEqual([]);
  return Array.from(output.segments[0].emittedCode).join(", ");
}

/** Copies `Routine` (its bytes) to `address` and jumps there */
const copyAndRun = (address: string, length: number) => `
    ldx #${length - 1}
Copy:
    lda Routine,x
    sta ${address},x
    dex
    bpl Copy
    jmp ${address}
`;

/** Through a CRT file, as the IDE inserts one */
function crt(image: CrtImage): CrtImage {
  const read = readCrt(writeCrt(image));
  if ("problem" in read) throw new Error(read.problem);
  return read;
}

function boot(cart: CrtImage, done: (c64: C64Session) => boolean, what: string): C64Session {
  const c64 = createC64Session().insertCart(crt(cart));
  c64.runUntil(() => done(c64), { maxFrames: 100 }, what);
  return c64;
}

const chip = (bank: number, address: number, data: Uint8Array) => ({ chipType: 0, bank, address, data });

describe("C64 cartridges", () => {
  it("an 8K cartridge (EXROM low) starts through CBM80; BASIC stays at $A000; a raw 8K binary is the same", async () => {
    const rom = await image(
      `${CBM80}
Cold:
    sei
    lda $a000
    sta $c001
    lda #$2a
    sta $c000
Loop:
    jmp Loop`,
      0x8000
    );
    for (const cart of [
      { hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "EIGHT", chips: [chip(0, 0x8000, rom)] },
      rawCartridge(rom) as CrtImage
    ]) {
      const c64 = boot(cart, (m) => m.ram[0xc000] === 0x2a, "the cartridge's code");
      expect(c64.cart).toMatchObject({ type: 1, game: 1, exrom: 0 });
      expect(c64.peek(0x8004)).toBe(0xc3);
      // --- The BASIC ROM's first byte (its cold-start vector's low byte), read through the CPU
      expect(c64.ram[0xc001]).toBe(c64.peek(0xa000));
      expect(c64.ram[0xc001]).not.toBe(0xff);
    }
  });

  it("a 16K cartridge (both lines low) shows ROMH at $A000", async () => {
    const rom = await image(
      `${CBM80}
Cold:
    sei
    jmp High
    .org $a000
High:
    lda #$2b
    sta $c000
Loop:
    jmp Loop`,
      0x8000,
      0x4000
    );
    const c64 = boot(
      { hardwareType: CRT_NORMAL, exrom: 0, game: 0, name: "SIXTEEN", chips: [chip(0, 0x8000, rom)] },
      (m) => m.ram[0xc000] === 0x2b,
      "the code at $A000"
    );
    expect(c64.cart).toMatchObject({ game: 0, exrom: 0 });
  });

  it("an Ultimax cartridge (GAME low) starts from its own reset vector in ROMH at $E000; RAM is only $0000-$0FFF", async () => {
    const rom = await image(
      `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    lda #$2c
    sta $0800
    sta $2000
Loop:
    jmp Loop
    .org $fffa
    .defw Start, Start, Start`,
      0xe000
    );
    const c64 = boot(
      { hardwareType: CRT_NORMAL, exrom: 1, game: 0, name: "ULTIMAX", chips: [chip(0, 0xe000, rom)] },
      (m) => m.ram[0x0800] === 0x2c,
      "the code from the reset vector"
    );
    expect(c64.cart).toMatchObject({ game: 0, exrom: 1 });
    // --- $1000-$7FFF is not mapped in Ultimax: the write did not reach the RAM
    expect(c64.ram[0x2000]).not.toBe(0x2c);
  });

  it("in Ultimax the VIC fetches $3000-$3FFF of its bank from ROMH: a character set at $3000 is the cartridge's $F000", async () => {
    const rom = await image(
      `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    lda #$1b
    sta $d011
    lda #$1c
    sta $d018
    lda #0
    sta $d020
    sta $d021
    ldx #0
Fill:
    lda #0
    sta $0400,x
    sta $0500,x
    sta $0600,x
    sta $0700,x
    lda #1
    sta $d800,x
    sta $d900,x
    sta $da00,x
    sta $db00,x
    inx
    bne Fill
    lda #$2c
    sta $0800
Loop:
    jmp Loop
    .org $f000
    .defb $ff, $ff, $ff, $ff, $ff, $ff, $ff, $ff
    .org $fffa
    .defw Start, Start, Start`,
      0xe000
    );
    const c64 = boot(
      { hardwareType: CRT_NORMAL, exrom: 1, game: 0, name: "ULTIMAX VIC", chips: [chip(0, 0xe000, rom)] },
      (m) => m.ram[0x0800] === 0x2c,
      "the screen set up"
    );
    c64.runFrames(2);
    // --- The RAM at $3000 holds $00 (the power-on pattern): a lit cell is ROMH's character, white on black
    expect(c64.ram[0x3000]).toBe(0x00);
    // --- ($D016 is 0 without the KERNAL's set-up: 38 columns, the text from X 31)
    expect(c64.pixelAt(0x18 + 16, 0x33 + 3)).toBe(1);
    expect(c64.pixelAt(0x18 + 100, 0x33 + 50)).toBe(1);
    expect(c64.pixelAt(0x10, 0x33 + 3)).toBe(0);
  });

  it("Ocean: a write to I/O1 picks the 8K bank, seen at ROML and, in 16K mode, at ROMH; the bank wraps", async () => {
    const bank = (n: number) =>
      image(
        `${CBM80}
Cold:
    sei
    ldx #0
Next:
    stx $de00
    lda $9ff0
    sta $c000,x
    lda $bff0
    sta $c010,x
    inx
    cpx #4
    bne Next
    lda #5
    sta $de00
    lda $9ff0
    sta $c020
    lda #$2a
    sta $c0ff
Loop:
    jmp Loop
    .org $9ff0
    .defb $${(0x10 + n).toString(16)}`,
        0x8000
      );
    const chips = await Promise.all([0, 1, 2, 3].map(async (n) => chip(n, 0x8000, await bank(n))));
    const c64 = boot(
      { hardwareType: CRT_OCEAN, exrom: 0, game: 0, name: "OCEAN", chips },
      (m) => m.ram[0xc0ff] === 0x2a,
      "the bank walk"
    );
    expect(Array.from(c64.ram.subarray(0xc000, 0xc004))).toEqual([0x10, 0x11, 0x12, 0x13]);
    expect(Array.from(c64.ram.subarray(0xc010, 0xc014))).toEqual([0x10, 0x11, 0x12, 0x13]);
    // --- Four banks: bank 5 is bank 1
    expect(c64.ram[0xc020]).toBe(0x11);
    expect(c64.cart).toMatchObject({ type: 2, bank: 1 });
  });

  it("Magic Desk: I/O1 picks the bank at ROML; bit 7 switches the cartridge off (EXROM high) until RESET", async () => {
    const off = await routine(`
    .org $c100
    lda #$80
    sta $de00
    lda $9ff0
    sta $c0fe
    lda #$2a
    sta $c0ff
Loop:
    jmp Loop`);
    const bank = (n: number) =>
      image(
        `${CBM80}
Cold:
    sei
    ldx #0
Next:
    stx $de00
    lda $9ff0
    sta $c000,x
    inx
    cpx #3
    bne Next
    lda #$55
    sta $9ff0
${copyAndRun("$c100", off.split(",").length)}
Routine:
    .defb ${off}
    .org $9ff0
    .defb $${(0x20 + n).toString(16)}`,
        0x8000
      );
    const chips = await Promise.all([0, 1, 2].map(async (n) => chip(n, 0x8000, await bank(n))));
    const c64 = boot(
      { hardwareType: CRT_MAGIC_DESK, exrom: 0, game: 1, name: "MAGIC DESK", chips },
      (m) => m.ram[0xc0ff] === 0x2a,
      "the bank walk and the switch-off"
    );
    expect(Array.from(c64.ram.subarray(0xc000, 0xc003))).toEqual([0x20, 0x21, 0x22]);
    // --- Off: $8000-$9FFF is the RAM the cartridge's code wrote under it
    expect(c64.ram[0xc0fe]).toBe(0x55);
    expect(c64.cart).toMatchObject({ type: 3, exrom: 1 });
    c64.reset();
    expect(c64.cart).toMatchObject({ bank: 0, exrom: 0 });
  });

  it("EasyFlash boots in Ultimax from ROMH bank 0; $DE02 sets the mode, $DE00 the bank of both chips; RAM at $DF00", async () => {
    const walk = await routine(`
    .org $0200
    lda #$07
    sta $de02
    ldx #0
Next:
    stx $de00
    lda $9ff0
    sta $c000,x
    lda $bff0
    sta $c010,x
    inx
    cpx #2
    bne Next
    lda $df10
    sta $c0fd
    lda #$04
    sta $de02
    lda $8000
    sta $c0fc
    lda #$2a
    sta $c0ff
Loop:
    jmp Loop`);
    const boot0 = await image(
      `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    lda #$5a
    sta $df10
${copyAndRun("$0200", walk.split(",").length)}
Routine:
    .defb ${walk}
    .org $fff0
    .defb $30
    .org $fffa
    .defw Start, Start, Start`,
      0xe000
    );
    const marker = (value: number) => {
      const bytes = new Uint8Array(0x2000).fill(0xff);
      bytes[0x1ff0] = value;
      return bytes;
    };
    const c64 = createC64Session();
    c64.ram[0x8000] = 0x77;
    c64.insertCart(
      crt({
        hardwareType: CRT_EASYFLASH,
        exrom: 1,
        game: 0,
        name: "EASYFLASH",
        chips: [chip(0, 0x8000, marker(0x20)), chip(0, 0xa000, boot0), chip(1, 0x8000, marker(0x21)), chip(1, 0xa000, marker(0x31))]
      })
    );
    // --- After the power-on: Ultimax, both registers 0
    expect(c64.cart).toMatchObject({ type: 4, control: 0, game: 0, exrom: 1 });
    c64.runUntil(() => c64.ram[0xc0ff] === 0x2a, { maxFrames: 100 }, "the bank walk");
    expect(Array.from(c64.ram.subarray(0xc000, 0xc002))).toEqual([0x20, 0x21]);
    expect(Array.from(c64.ram.subarray(0xc010, 0xc012))).toEqual([0x30, 0x31]);
    expect(c64.ram[0xc0fd]).toBe(0x5a);
    // --- M = 1, G = 0, X = 0: the cartridge is off, $8000 is RAM (the power-on pattern's byte there)
    expect(c64.cart).toMatchObject({ control: 0x04, game: 1, exrom: 1 });
    expect(c64.ram[0xc0fc]).toBe(c64.ram[0x8000]);
  });

  it("EasyFlash writes its flash: identification, program, a failed program, sector erase, and what the reads show", async () => {
    const c64 = createC64Session().insertCart(crt(await easyFlashWriter()));
    // --- A bank the file does not hold is erased flash, and there for the program
    expect(c64.flash(WRITTEN.bank, false)[WRITTEN.offset]).toBe(0xff);
    expect(c64.flash(ERASED_BANK, true)[0x1000]).toBe(0x11);
    c64.ram[FLASH_RESULTS.done] = 0;
    let eraseFrames = 0;
    for (; c64.ram[FLASH_RESULTS.done] === 0 && eraseFrames < 100; eraseFrames++) c64.runFrames(1);
    const seen = (name: keyof typeof FLASH_RESULTS) => c64.ram[FLASH_RESULTS[name]];
    expect(seen("done")).toBe(FLASH_PASS);
    expect([seen("manufacturer"), seen("device")]).toEqual([0x01, 0xa4]);
    // --- $5A has bit 7 clear: DQ7 reads 1 while it is programmed, for 7 cycles (DQ6's toggle ends the erase loop)
    expect(seen("programStatus") & 0xa0).toBe(0x80);
    expect(seen("programDone")).toBe(WRITTEN.value);
    expect(seen("programmed")).toBe(WRITTEN.value);
    // --- $A5 over $5A needs 0 bits turned into 1: DQ5, and the bits that could be cleared are
    expect(seen("failedStatus") & 0x20).toBe(0x20);
    expect(seen("afterFailure")).toBe(0x5a & 0xa5);
    // --- DQ7 is 0 while erasing, DQ3 0 in the time-out
    expect(seen("eraseStatus") & 0x88).toBe(0);
    expect(seen("erased")).toBe(0xff);
    // --- The erase took its typical second, and the whole sector went, and no other
    expect(eraseFrames).toBeGreaterThan(48);
    expect(c64.flash(8, true).every((b) => b === 0xff)).toBe(true);
    expect(c64.flash(15, true).every((b) => b === 0xff)).toBe(true);
    expect(c64.flash(0, true)[0]).toBe(0x78);
    const dirty = Array.from({ length: 128 }, (_, i) => i).filter((i) => c64.x.c64CartIsDirty(i));
    expect(dirty).toEqual([WRITTEN.bank, 72, 73, 74, 75, 76, 77, 78, 79]);
    // --- A power-on keeps the flash
    c64.x.c64Init(0);
    expect(c64.flash(WRITTEN.bank, false)[WRITTEN.offset]).toBe(0);
  });

  it("EasyFlash takes no write in 16K mode: it lands in the RAM below", async () => {
    const code = await routine(`
    .org $0200
    lda #$07
    sta $de02
    lda #$aa
    sta $8555
    lda #$55
    sta $82aa
    lda #$a0
    sta $8555
    lda #$00
    sta $8000
    lda #$2a
    sta $c0ff
Loop:
    jmp Loop`);
    const boot0 = await image(
      `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
${copyAndRun("$0200", code.split(",").length)}
Routine:
    .defb ${code}
    .org $fffa
    .defw Start, Start, Start`,
      0xe000
    );
    const c64 = boot(
      { hardwareType: CRT_EASYFLASH, exrom: 1, game: 0, name: "", chips: [chip(0, 0xa000, boot0)] },
      (m) => m.ram[0xc0ff] === 0x2a,
      "the writes"
    );
    expect([c64.ram[0x8555], c64.ram[0x82aa], c64.ram[0x8000]]).toEqual([0xa0, 0x55, 0x00]);
    expect(c64.flash(0, false).every((b) => b === 0xff)).toBe(true);
    expect(c64.x.c64CartGetWrites()).toBe(0);
  });

  it("without a cartridge I/O1 and I/O2 read the open bus; removing one boots BASIC again", async () => {
    const rom = await image(`${CBM80}\nCold:\n    jmp Cold`, 0x8000);
    const c64 = createC64Session().insertCart(crt({ hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "", chips: [chip(0, 0x8000, rom)] }));
    c64.runFrames(5);
    expect(c64.pc).toBeGreaterThanOrEqual(0x8009);
    expect(c64.pc).toBeLessThan(0x8010);
    c64.removeCart().bootToBasic();
    expect(c64.cart).toMatchObject({ type: 0, game: 1, exrom: 1 });
    expect(c64.screenText().some((row) => row.startsWith("READY."))).toBe(true);
  });

  it("the IDE's .crt export (`.org $8000` segments) boots: 8K, 16K and Ultimax, as the CRT file is read back", async () => {
    const exported = async (source: string): Promise<CrtImage> => {
      const output = await assemble6502(source);
      expect(output.errors.map((e) => `${e.errorCode} ${e.message}`)).toEqual([]);
      const file = c64ExportFile("crt", { segments: output.segments }, "game");
      if ("error" in file) throw new Error(file.error);
      const read = readCrt(file.data);
      if ("problem" in read) throw new Error(read.problem);
      return read;
    };
    const run = (cart: CrtImage, value: number, what: string) => {
      const c64 = createC64Session().insertCart(cart);
      c64.runUntil(() => c64.ram[0x0400] === value, { maxFrames: 100 }, what);
      return c64;
    };
    const eight = await exported(`${CBM80}\nCold:\n    lda #$31\n    sta $0400\nLoop:\n    jmp Loop`);
    expect(eight).toMatchObject({ exrom: 0, game: 1, name: "GAME" });
    expect(run(eight, 0x31, "the 8K export").cart).toMatchObject({ exrom: 0, game: 1 });
    const sixteen = await exported(`${CBM80}\nCold:\n    jmp High\n    .org $a000\nHigh:\n    lda #$32\n    sta $0400\nLoop:\n    jmp Loop`);
    expect(sixteen.chips.map((c) => c.address)).toEqual([0x8000, 0xa000]);
    expect(run(sixteen, 0x32, "the 16K export").cart).toMatchObject({ exrom: 0, game: 0 });
    const ultimax = await exported(
      `    .org $e000\nStart:\n    sei\n    ldx #$ff\n    txs\n    lda #$33\n    sta $0400\nLoop:\n    jmp Loop\n    .org $fffa\n    .defw Start, Start, Start`
    );
    expect(ultimax).toMatchObject({ exrom: 1, game: 0 });
    expect(run(ultimax, 0x33, "the Ultimax export").cart).toMatchObject({ exrom: 1, game: 0 });
  });
});
