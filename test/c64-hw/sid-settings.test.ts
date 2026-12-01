import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MC_C64_SID_FILTER, MC_C64_SID_FILTER_BIAS } from "@common/machines/constants";
import { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { loadC64Wasm } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { readCbmRom } from "../harness/commodore/roms";
import { VIC2_CHIPS } from "../harness/c64";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The SID's host settings (`dev/plans/commodore/SID_STAGE_B.md` B4): Machine › SID Filter's model and bias reach
 * the core from the saved configuration at setup and live from the menu's custom commands, and a power-on keeps them.
 */

async function machineWith(config: Record<string, unknown> = {}) {
  const machine = new C64WasmV2Machine("c64", undefined, config);
  const runtime = await loadC64Wasm({ readArtifact: async () => readFileSync(buildC64Wasm().output) });
  machine.runtime = runtime;
  runtime.basic.set(readCbmRom("c64-basic-901226-01"));
  runtime.kernal.set(readCbmRom("c64-kernal-901227-03"));
  runtime.chargen.set(readCbmRom("c64-chargen-901225-01"));
  runtime.exports.c64Init(VIC2_CHIPS["6569"]);
  // --- (`setup` applies the configured filter after c64Init; the test does what it does)
  (machine as unknown as { applySidFilter(): void }).applySidFilter();
  return { machine, x: runtime.exports };
}

describe("The SID filter's host settings", () => {
  it("defaults to the accurate filter and no bias", async () => {
    const { x } = await machineWith();
    expect(x.c64GetSidFilterQuality()).toBe(1);
    expect(x.c64GetSidFilterBias()).toBe(0);
  });

  it("applies the saved configuration", async () => {
    const { x } = await machineWith({ [MC_C64_SID_FILTER]: "linear", [MC_C64_SID_FILTER_BIAS]: 500 });
    expect(x.c64GetSidFilterQuality()).toBe(0);
    expect(x.c64GetSidFilterBias()).toBe(500);
  });

  it("applies the menu's commands live, clamping the bias", async () => {
    const { machine, x } = await machineWith();
    await machine.executeCustomCommand("sidFilter:linear");
    expect(x.c64GetSidFilterQuality()).toBe(0);
    await machine.executeCustomCommand("sidFilterBias:-1000");
    expect(x.c64GetSidFilterBias()).toBe(-1000);
    await machine.executeCustomCommand("sidFilterBias:5000");
    expect(x.c64GetSidFilterBias()).toBe(1000);
    await machine.executeCustomCommand("sidFilter:accurate");
    expect(x.c64GetSidFilterQuality()).toBe(1);
  });

  it("keeps both through a power-on (they are host settings, not machine state)", async () => {
    const { machine, x } = await machineWith();
    await machine.executeCustomCommand("sidFilter:linear");
    await machine.executeCustomCommand("sidFilterBias:-500");
    x.c64Init(VIC2_CHIPS["6569"]);
    expect(x.c64GetSidFilterQuality()).toBe(0);
    expect(x.c64GetSidFilterBias()).toBe(-500);
  });
});
