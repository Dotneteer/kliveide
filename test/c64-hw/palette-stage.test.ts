import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MC_C64_PAL_BLEND } from "@common/machines/constants";
import { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { c64BlendedPalette, c64Palette } from "@emu/machines/commodore/c64/c64Palette";
import { C64_SCREEN_WIDTH, C64_TIMINGS } from "@emu/machines/commodore/c64/c64MachineInfo";

const C64_SCREEN_FIRST_LINE = C64_TIMINGS.pal.firstLine;
import { loadC64Wasm } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { readCbmRom } from "../harness/commodore/roms";
import { VIC2_CHIPS } from "../harness/c64";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The IDE machine's palette stage (`dev/plans/commodore/C64.md` §4, D15; Phase 4c): the core's colour indices
 * become RGBA through the chip's palette, or with `MC_C64_PAL_BLEND` through the PAL delay line's.
 */

type Internals = { preparePalette(): void; renderScreen(): void };

/** The machine around a real core, booted to READY (the ROMs uploaded as `setup` does) */
async function bootedMachine(config: Record<string, unknown> = {}, chip: number = VIC2_CHIPS["6569"]) {
  const machine = new C64WasmV2Machine("c64", undefined, config);
  const runtime = await loadC64Wasm({ readArtifact: async () => readFileSync(buildC64Wasm().output) });
  machine.runtime = runtime;
  runtime.basic.set(readCbmRom("c64-basic-901226-01"));
  runtime.kernal.set(readCbmRom("c64-kernal-901227-03"));
  runtime.chargen.set(readCbmRom("c64-chargen-901225-01"));
  runtime.exports.c64Init(chip);
  const internals = machine as unknown as Internals;
  internals.preparePalette();
  for (let i = 0; i < 150; i++) runtime.exports.c64ExecuteFrame();
  // --- The first text row: red reverse spaces (all foreground) under the light-blue top border
  runtime.ram.fill(0xa0, 0x0400, 0x0400 + 40);
  runtime.colorRam.fill(2, 0, 40);
  runtime.exports.c64ExecuteFrame();
  internals.renderScreen();
  return machine;
}

/** The RGBA word at frame-buffer row `line` of the TV window, column `x` */
const at = (machine: C64WasmV2Machine, line: number, x = 200) =>
  machine.getPixelBuffer()[(line - C64_SCREEN_FIRST_LINE) * C64_SCREEN_WIDTH + x];

describe("The C64's palette stage", () => {
  it("maps the colour indices through the later revisions' palette", async () => {
    const machine = await bootedMachine();
    const palette = c64Palette("later");
    expect(at(machine, 40)).toBe(palette[14]); // --- the top border: light blue
    expect(at(machine, 51)).toBe(palette[2]); // --- the window's first line: the red row
    expect(at(machine, 60)).toBe(palette[6]); // --- below it: the blue background
  });

  it("blends each line's chroma with the line above when the PAL delay line is on", async () => {
    const machine = await bootedMachine({ [MC_C64_PAL_BLEND]: true });
    const palette = c64Palette("later");
    const blended = c64BlendedPalette("later");
    expect(at(machine, 40)).toBe(palette[14]); // --- light blue under light blue: unchanged
    expect(at(machine, 51)).toBe(blended[(14 << 4) | 2]); // --- red under the border's light blue
    expect(at(machine, 51)).not.toBe(palette[2]);
    expect(at(machine, 52)).toBe(palette[2]); // --- red under red
  });

  it("uses the first luma set for the first revisions", async () => {
    const machine = await bootedMachine({}, VIC2_CHIPS["6569R1"]);
    expect(at(machine, 40)).toBe(c64Palette("first")[14]);
    expect(at(machine, 40)).not.toBe(c64Palette("later")[14]);
  });
});
