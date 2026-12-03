import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createC64Session, createTestRomSession, VIC2_CHIPS, type C64Session } from "../harness/c64";
import { assemblePrg, EFFECTS_FOLDER, startPrg } from "../harness/c64/demoEffects";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm, output } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The core's fast paths (`vic2.c` VIC2_FAST, `cia6526.c` CIA_FAST; the C64 core README, "Speed") skip work that
 * provably changes nothing. This proves it: the core and a reference built with both off run the same programs on
 * the 6569 and the 8565 and must draw identical pixels and hold identical RAM in every frame. The programs: the
 * boot to READY, the demo effects (`effects/`), a VIC-II stress program that keeps every mode bit rising and
 * falling mid-line with sprites on (the stages unsettled), and a CIA stress program that starts, stops, one-shots
 * and force-loads both timers (timer B counting timer A too) with their interrupts enabled, storing what it reads.
 */

const REFERENCE = join(output, "..", "c64-fast-paths-reference.wasm");
let reference: WebAssembly.Module | undefined;
function referenceCore(): WebAssembly.Module {
  if (!reference) {
    buildC64Wasm({
      outputPath: REFERENCE,
      run: (cc: string, args: string[], options: object) => spawnSync(cc, [...args, "-DVIC2_FAST=0", "-DCIA_FAST=0"], options)
    });
    reference = new WebAssembly.Module(readFileSync(REFERENCE));
  }
  return reference;
}

const CHIPS = [["6569", VIC2_CHIPS["6569"]], ["8565", VIC2_CHIPS["8565"]]] as const;

/* The frame's pixels as both cores drew them */
const pixels = (c64: C64Session) => {
  const x = c64.x;
  return new Uint8Array(x.memory.buffer, x.c64PixelsPtr(), x.c64GetScreenWidth() * x.c64GetScreenHeight()).slice();
};

/* Runs both machines `frames` frames (or both to the debug cartridge's exit), comparing every frame */
function compareFrames(fast: C64Session, slow: C64Session, frames: number, label: string): number {
  let frame = 0;
  for (; frame < frames; frame++) {
    fast.x.c64ExecuteFrame();
    slow.x.c64ExecuteFrame();
    const a = pixels(fast), b = pixels(slow);
    if (!a.every((v, i) => v === b[i])) {
      const at = a.findIndex((v, i) => v !== b[i]);
      throw new Error(`${label}: frame ${frame} differs first at pixel ${at} (${a[at]} fast, ${b[at]} reference)`);
    }
    if (!fast.ram.every((v, i) => v === slow.ram[i])) {
      const at = fast.ram.findIndex((v, i) => v !== slow.ram[i]);
      throw new Error(`${label}: frame ${frame}: RAM differs first at $${at.toString(16)}`);
    }
    if (fast.x.c64GetDebugExit() && slow.x.c64GetDebugExit()) break;
  }
  return frame;
}

describe("The fast paths run exactly as the reference core does", () => {
  for (const [name, chip] of CHIPS) {
    it(`boots to READY on the ${name}`, () => {
      compareFrames(createC64Session(chip), createC64Session(chip, referenceCore()), 150, `boot ${name}`);
    });

    it(`runs the demo effects on the ${name}`, async () => {
      for (const effect of ["borders-tb", "borders-side", "fld", "linecrunch", "vsp", "fli", "sprite-stretch", "sprite-multiplex"]) {
        const { prg } = await assemblePrg(join(EFFECTS_FOLDER, `${effect}.k6502.asm`));
        const frames = compareFrames(startPrg(prg, chip), startPrg(prg, chip, 0, referenceCore()), 400, `${effect} ${name}`);
        expect(frames).toBeGreaterThan(5);
      }
    });

    it(`keeps every mode bit moving mid-line with sprites on the ${name}`, () => {
      // --- Sprites on at spread positions, then INC $D011 / $D016 / $D018 in a loop (ECM, BMM, MCM, DEN, RSEL,
      // --- CSEL and the scrolls all rise and fall at changing cycles)
      const sta = (addr: number, value: number) => [0xa9, value, 0x8d, addr & 0xff, addr >> 8];
      const setup: number[] = [];
      for (let n = 0; n < 8; n++) setup.push(...sta(0xd000 + 2 * n, 24 + 30 * n), ...sta(0xd001 + 2 * n, 50 + 22 * n));
      setup.push(...sta(0xd015, 0xff), ...sta(0xd01c, 0x55), ...sta(0xd01d, 0x0f), ...sta(0xd017, 0xf0), ...sta(0xd01b, 0x33));
      const loop = 0xe000 + setup.length;
      const program = [...setup, 0xee, 0x11, 0xd0, 0xee, 0x16, 0xd0, 0xee, 0x18, 0xd0, 0x4c, loop & 0xff, loop >> 8];
      compareFrames(createTestRomSession(program, { chip }), createTestRomSession(program, { chip, core: referenceCore() }), 40,
        `mode stress ${name}`);
    });

    it(`keeps the CIA's timers and interrupts exact on the ${name}`, () => {
      // --- CIA1: TA and TB interrupts enabled; for every Y, latches from Y, CRA/CRB from Y's bits (start, one-shot,
      // --- force load, TB counting TA), then the counters and the ICR stored at $2000/$2100/$2200 + Y
      const body = [
        0x98, 0x8d, 0x04, 0xdc, //                    TYA / STA $DC04
        0xa9, 0x00, 0x8d, 0x05, 0xdc, //              LDA #0 / STA $DC05
        0x98, 0x29, 0x19, 0x8d, 0x0e, 0xdc, //        TYA / AND #$19 / STA $DC0E
        0x98, 0x4a, 0x8d, 0x06, 0xdc, //              TYA / LSR / STA $DC06
        0xa9, 0x00, 0x8d, 0x07, 0xdc, //              LDA #0 / STA $DC07
        0x98, 0x4a, 0x29, 0x59, 0x8d, 0x0f, 0xdc, //  TYA / LSR / AND #$59 / STA $DC0F
        0xad, 0x04, 0xdc, 0x99, 0x00, 0x20, //        LDA $DC04 / STA $2000,Y
        0xad, 0x06, 0xdc, 0x99, 0x00, 0x21, //        LDA $DC06 / STA $2100,Y
        0xad, 0x0d, 0xdc, 0x99, 0x00, 0x22, //        LDA $DC0D / STA $2200,Y
        0xc8 //                                       INY
      ];
      const loop = 0xe000 + 7;
      const program = [
        0xa9, 0x83, 0x8d, 0x0d, 0xdc, //              LDA #$83 / STA $DC0D
        0xa0, 0x00, //                                LDY #0
        ...body,
        0xd0, (-(body.length + 2)) & 0xff, //         BNE loop
        0xee, 0x00, 0x23, 0x4c, loop & 0xff, loop >> 8 // INC $2300 / JMP loop
      ];
      compareFrames(createTestRomSession(program, { chip }), createTestRomSession(program, { chip, core: referenceCore() }), 30,
        `CIA stress ${name}`);
    });
  }
});
