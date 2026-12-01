import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createC64Session, createTestRomSession, VIC2_CHIPS, type C64Session } from "../harness/c64";
import { assemblePrg, EFFECTS_FOLDER, startPrg } from "../harness/c64/demoEffects";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm, output } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The VIC-II's fast paths (`vic2.c`, VIC2_FAST; the C64 core README, "Speed") skip work that provably changes
 * nothing. This proves it: the core and a reference built with VIC2_FAST=0 run the same programs on the 6569 and
 * the 8565 and must draw identical pixels in every frame and end with identical RAM. The programs: the boot to
 * READY, the demo effects (`effects/`), and a stress program that keeps every mode bit rising and falling mid-line
 * with sprites on (the stages unsettled, the case the fast paths must leave alone).
 */

const REFERENCE = join(output, "..", "c64-vic2-reference.wasm");
let reference: WebAssembly.Module | undefined;
function referenceCore(): WebAssembly.Module {
  if (!reference) {
    buildC64Wasm({
      outputPath: REFERENCE,
      run: (cc: string, args: string[], options: object) => spawnSync(cc, [...args, "-DVIC2_FAST=0"], options)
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
    if (fast.x.c64GetDebugExit() && slow.x.c64GetDebugExit()) break;
  }
  expect(fast.ram).toEqual(slow.ram);
  return frame;
}

describe("The VIC-II's fast paths draw exactly what the reference core draws", () => {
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
  }
});
