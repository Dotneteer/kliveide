import { CRT_EASYFLASH, type CrtImage } from "@emu/machines/commodore/CrtFile";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

/*
 * An EasyFlash that writes its own flash (`src/emu/machines/commodore/common/wasm/am29f040.c`,
 * `dev/research/commodore/C64_SYSTEM.md` §5.7), for the core's and the host's tests and for the oracle
 * (`dev/scripts/c64-cart-oracle.ts`, which runs it on x64sc too). The code runs at $0200 in Ultimax mode, reads the
 * chip's identification, programs $5A at $1234 of ROML bank 3, tries to turn it into $A5, and erases ROMH's second
 * sector (banks 8-15), which the file holds a bank of. What it saw goes to `FLASH_RESULTS`; at the end 42 (all as
 * expected) or the number of the failed check goes to $D7FF, the test benches' exit register, and to `done`.
 */

/** Where the program leaves what it read */
export const FLASH_RESULTS = {
  manufacturer: 0x0a00,
  device: 0x0a01,
  /** The status while the byte is being programmed (4 cycles after the write), and a read 8 cycles later */
  programStatus: 0x0a02,
  programDone: 0x0a03,
  programmed: 0x0a04,
  /** The status once the impossible byte failed (DQ5), and the byte afterwards */
  failedStatus: 0x0a05,
  afterFailure: 0x0a06,
  /** The status right after the sector-erase command, and the erased byte */
  eraseStatus: 0x0a07,
  erased: 0x0a08,
  /** `FLASH_PASS` when every check passed */
  done: 0x0a0f
} as const;

/** The verdict of a run whose checks all passed */
export const FLASH_PASS = 42;

/** The byte the program writes: ROML, bank 3, offset $1234; and the bank of ROMH it erases */
export const WRITTEN = { bank: 3, offset: 0x1234, value: 0x5a };
export const ERASED_BANK = 9;

const R = FLASH_RESULTS;

/** The unlock cycles and a command, for the chip seen at `base` */
const unlock = (base: number, command: number) => `
    lda #170
    sta ${base + 0x555}
    lda #85
    sta ${base + 0x2aa}
    lda #${command}
    sta ${base + 0x555}`;

const check = (n: number, address: number, value: number) => `
    ldx #${n}
    lda ${address}
    cmp #${value}
    beq Ok${n}
    jmp Exit
Ok${n}:`;

const WRITER = `
    .org $0200
    lda #$05
    sta $de02
    lda #${WRITTEN.bank}
    sta $de00
${unlock(0x8000, 0x90)}
    lda $8000
    sta ${R.manufacturer}
    lda $8001
    sta ${R.device}
    lda #$f0
    sta $8000
${unlock(0x8000, 0xa0)}
    lda #$5a
    sta $9234
    lda $9234
    sta ${R.programStatus}
    lda $9234
    sta ${R.programDone}
    ldx #20
Wait1:
    dex
    bne Wait1
    lda $9234
    sta ${R.programmed}
${unlock(0x8000, 0xa0)}
    lda #$a5
    sta $9234
    ldx #100
Wait2:
    dex
    bne Wait2
    lda $9234
    sta ${R.failedStatus}
    lda #$f0
    sta $8000
    lda $9234
    sta ${R.afterFailure}
    lda #${ERASED_BANK}
    sta $de00
${unlock(0xe000, 0x80)}
    lda #$aa
    sta $e555
    lda #$55
    sta $e2aa
    lda #$30
    sta $e000
    lda $f000
    sta ${R.eraseStatus}
Erasing:
    lda $f000
    cmp $f000
    bne Erasing
    lda $f000
    sta ${R.erased}
${check(1, R.manufacturer, 0x01)}
${check(2, R.device, 0xa4)}
${check(3, R.programmed, 0x5a)}
${check(4, R.afterFailure, 0x00)}
${check(5, R.erased, 0xff)}
    ldx #${FLASH_PASS}
Exit:
    stx $d7ff
    stx ${R.done}
Hold:
    jmp Hold`;

/** Copies three pages of the program from ROMH to $0200 and starts it */
const STARTER = `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    inx
Copy:
    lda $e100,x
    sta $0200,x
    lda $e200,x
    sta $0300,x
    lda $e300,x
    sta $0400,x
    inx
    bne Copy
    jmp $0200`;

async function assembled(source: string): Promise<number[]> {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  if (output.errors.length) throw new Error(output.errors.map((e) => `${e.errorCode} ${e.message}`).join("\n"));
  return Array.from(output.segments[0].emittedCode);
}

/** The cartridge: the program in ROMH bank 0, a marker in the ROMH bank it erases; its file holds no ROML bank */
export async function easyFlashWriter(): Promise<CrtImage> {
  const boot = new Uint8Array(0x2000).fill(0xff);
  boot.set(await assembled(STARTER));
  boot.set(await assembled(WRITER), 0x100);
  boot.set([0x00, 0xe0, 0x00, 0xe0, 0x00, 0xe0], 0x1ffa);
  return {
    hardwareType: CRT_EASYFLASH,
    exrom: 1,
    game: 0,
    name: "FLASH WRITER",
    chips: [
      { chipType: 2, bank: 0, address: 0xa000, data: boot },
      { chipType: 2, bank: ERASED_BANK, address: 0xa000, data: new Uint8Array(0x2000).fill(0x11) }
    ]
  };
}
