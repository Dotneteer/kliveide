import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { M6502Assembler, M6502AssemblerOptions } from "../../src/main/m6502-compiler/m6502-assembler";
import {
  CRT_EASYFLASH,
  CRT_MAGIC_DESK,
  CRT_NORMAL,
  CRT_OCEAN,
  writeCrt,
  type CrtChip,
  type CrtImage
} from "../../src/emu/machines/commodore/CrtFile";
import { createC64Session } from "../../test/harness/c64";
import { easyFlashWriter } from "../../test/harness/c64/easyflash-writer";

/*
 * The C64's cartridges checked on the oracle (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.17): a
 * self-checking cartridge of each type Klive runs (normal 8K, 16K, Ultimax, Ocean, Magic Desk, EasyFlash) is
 * assembled with Klive's 6502 assembler, written as a CRT and run both on Klive's core (the test harness) and on
 * x64sc 3.9. Each one checks its own banking and lines and writes its verdict to the debug cartridge's $D7FF: 42 when
 * every check passed, else the number of the check that failed. Local only: it needs an installed x64sc and is
 * never run in CI (VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/c64-cart-oracle.ts
 *   X64SC=<path to x64sc> (default `.local/vice-plain/bin/x64sc`); the CRTs and logs in `.local/c64-cart-oracle/`.
 */

const ROOT = join(__dirname, "../..");
const OUT = join(ROOT, ".local/c64-cart-oracle");
const X64SC = process.env.X64SC ?? join(ROOT, ".local/vice-plain/bin/x64sc");
const PASS = 42;

async function assemble(source: string): Promise<{ startAddress: number; emittedCode: number[] }[]> {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  if (output.errors.length) throw new Error(output.errors.map((e) => `${e.errorCode} ${e.message}`).join("\n"));
  return output.segments.map((s) => ({ startAddress: s.startAddress, emittedCode: Array.from(s.emittedCode) }));
}

async function image(source: string, base: number, size = 0x2000): Promise<Uint8Array> {
  const bytes = new Uint8Array(size).fill(0xff);
  for (const segment of await assemble(source)) bytes.set(segment.emittedCode, segment.startAddress - base);
  return bytes;
}

async function routine(source: string): Promise<{ bytes: string; length: number }> {
  const [segment] = await assemble(source);
  return { bytes: segment.emittedCode.join(", "), length: segment.emittedCode.length };
}

const chip = (bank: number, address: number, data: Uint8Array): CrtChip => ({ chipType: 0, bank, address, data });

const CBM80 = `
    .org $8000
    .defw Cold, Cold
    .defb $c3, $c2, $cd, $38, $30
`;

/** The verdict: `exit` writes A to $D7FF; `fail` jumps there with a check's number */
const VERDICT = `
Pass:
    lda #${PASS}
Exit:
    sta $d7ff
Hold:
    jmp Hold
`;
const check = (n: number) => `
    beq Ok${n}
    lda #${n}
    jmp Exit
Ok${n}:
`;

const copyAndRun = (address: string, length: number) => `
    ldx #${length - 1}
Copy:
    lda Routine,x
    sta ${address},x
    dex
    bpl Copy
    jmp ${address}
`;

/** A marker byte at $1FF0 of an otherwise empty 8K bank */
function marker(value: number): Uint8Array {
  const bytes = new Uint8Array(0x2000).fill(0xff);
  bytes[0x1ff0] = value;
  return bytes;
}

async function cartridges(): Promise<[string, CrtImage][]> {
  const eight = await image(
    `${CBM80}
Cold:
    sei
    lda $a000
    cmp #$94
${check(1)}
    jmp Pass
${VERDICT}`,
    0x8000
  );
  const sixteen = await image(
    `${CBM80}
Cold:
    sei
    jmp High
    .org $a000
High:
    jmp Pass
${VERDICT}`,
    0x8000,
    0x4000
  );
  const ultimax = await image(
    `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    jmp Pass
${VERDICT}
    .org $fffa
    .defw Start, Start, Start`,
    0xe000
  );
  const oceanBank = (n: number) =>
    image(
      `${CBM80}
Cold:
    sei
    ldx #0
Next:
    stx $de00
    txa
    clc
    adc #$10
    sta $02
    lda $9ff0
    cmp $02
${check(1)}
    lda $bff0
    cmp $02
${check(2)}
    inx
    cpx #4
    bne Next
    lda #5
    sta $de00
    lda $9ff0
    cmp #$11
${check(3)}
    jmp Pass
${VERDICT}
    .org $9ff0
    .defb $${(0x10 + n).toString(16)}`,
      0x8000
    );
  const off = await routine(`
    .org $c100
    lda #$80
    sta $de00
    lda $9ff0
    cmp #$55
    beq Good
    lda #4
    sta $d7ff
Stop:
    jmp Stop
Good:
    lda #${PASS}
    sta $d7ff
Done:
    jmp Done`);
  const magicBank = (n: number) =>
    image(
      `${CBM80}
Cold:
    sei
    ldx #0
Next:
    stx $de00
    txa
    clc
    adc #$20
    sta $02
    lda $9ff0
    cmp $02
${check(1)}
    inx
    cpx #3
    bne Next
    lda #$55
    sta $9ff0
${copyAndRun("$c100", off.length)}
${VERDICT}
Routine:
    .defb ${off.bytes}
    .org $9ff0
    .defb $${(0x20 + n).toString(16)}`,
      0x8000
    );
  const walk = await routine(`
    .org $0200
    lda #$07
    sta $de02
    ldx #0
Next:
    stx $de00
    txa
    clc
    adc #$20
    sta $02
    lda $9ff0
    cmp $02
    bne Fail1
    lda $bff0
    clc
    adc #$10
    cmp $02
    bne Fail2
    inx
    cpx #2
    bne Next
    lda $df10
    cmp #$5a
    bne Fail3
    lda #$04
    sta $de02
    lda $a000
    cmp #$94
    bne Fail4
    lda #${PASS}
    bne Exit
Fail1:
    lda #1
    bne Exit
Fail2:
    lda #2
    bne Exit
Fail3:
    lda #3
    bne Exit
Fail4:
    lda #4
Exit:
    sta $d7ff
Hold:
    jmp Hold`);
  const easyBoot = await image(
    `
    .org $e000
Start:
    sei
    ldx #$ff
    txs
    lda #$5a
    sta $df10
${copyAndRun("$0200", walk.length)}
Routine:
    .defb ${walk.bytes}
    .org $fff0
    .defb $10
    .org $fffa
    .defw Start, Start, Start`,
    0xe000
  );
  // --- ROMH's marker is ROML's minus $10: bank 0's is in the boot code
  const easyHigh1 = marker(0x11);
  return [
    ["normal-8k", { hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "ORACLE 8K", chips: [chip(0, 0x8000, eight)] }],
    ["normal-16k", { hardwareType: CRT_NORMAL, exrom: 0, game: 0, name: "ORACLE 16K", chips: [chip(0, 0x8000, sixteen)] }],
    ["ultimax", { hardwareType: CRT_NORMAL, exrom: 1, game: 0, name: "ORACLE ULTIMAX", chips: [chip(0, 0xe000, ultimax)] }],
    [
      "ocean",
      {
        hardwareType: CRT_OCEAN,
        exrom: 0,
        game: 0,
        name: "ORACLE OCEAN",
        chips: await Promise.all([0, 1, 2, 3].map(async (n) => chip(n, 0x8000, await oceanBank(n))))
      }
    ],
    [
      "magic-desk",
      {
        hardwareType: CRT_MAGIC_DESK,
        exrom: 0,
        game: 1,
        name: "ORACLE MAGIC DESK",
        chips: await Promise.all([0, 1, 2].map(async (n) => chip(n, 0x8000, await magicBank(n))))
      }
    ],
    [
      "easyflash",
      {
        hardwareType: CRT_EASYFLASH,
        exrom: 1,
        game: 0,
        name: "ORACLE EASYFLASH",
        chips: [chip(0, 0x8000, marker(0x20)), chip(0, 0xa000, easyBoot), chip(1, 0x8000, marker(0x21)), chip(1, 0xa000, easyHigh1)]
      }
    ],
    // --- It programs and erases its own flash
    ["easyflash-write", await easyFlashWriter()]
  ];
}

/* Klive's core: the cartridge in, the machine run to the debug cartridge's exit */
function runKlive(image: CrtImage): number {
  const c64 = createC64Session();
  c64.x.c64SetDebugCart(1);
  c64.insertCart(image);
  c64.x.c64SetDebugCart(1);
  c64.x.c64RunUntilExit(985248 * 5);
  const exit = c64.x.c64GetDebugExit();
  return exit ? exit & 0xff : -1;
}

/* x64sc under `script` (VICE 3.9's logger crashes when its output is not a terminal); its exit code */
function runX64sc(crtFile: string, stem: string): number | null {
  const args = ["-default", "-pal", "-debugcart", "-warp", "-limitcycles", "20000000", "-cartcrt", crtFile];
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  const run =
    process.platform === "darwin"
      ? spawnSync("script", ["-q", `${stem}.log`, X64SC, ...args], { env, timeout: 600_000, stdio: "ignore" })
      : spawnSync("script", ["-q", "-c", [X64SC, ...args].join(" "), `${stem}.log`], { env, timeout: 600_000, stdio: "ignore" });
  return run.status;
}

(async () => {
  if (!existsSync(X64SC)) {
    console.error(`No x64sc at ${X64SC}: set X64SC to an installed VICE 3.9 x64sc.`);
    process.exit(2);
  }
  mkdirSync(OUT, { recursive: true });
  let failed = 0;
  for (const [name, image] of await cartridges()) {
    const file = join(OUT, `${name}.crt`);
    writeFileSync(file, writeCrt(image));
    const klive = runKlive(image);
    const vice = runX64sc(file, join(OUT, name));
    const ok = klive === PASS && vice === PASS;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}.crt: Klive ${klive}, x64sc ${vice} (${PASS} = every check passed)`);
  }
  process.exit(failed ? 1 : 0);
})();
