import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import { machineRegistry } from "@common/machines/machine-registry";
import { MI_C64 } from "@common/machines/constants";
import { CRT_NORMAL, readCrt, writeCrt, type CrtImage } from "@emu/machines/commodore/CrtFile";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The C64's cartridge in the IDE's host (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.17;
 * `C64WasmV2Machine.applyCartridge`): the media store's cartridge goes into the port, a power-cycle boots it, and an
 * empty port boots BASIC again. A rebuilt machine takes the cartridge from the media store (its `mediaIds`).
 */

// --- CBM80 at $8000: the cold start writes $2A to the screen's first cell and waits
const ROM = (() => {
  const bytes = new Uint8Array(0x2000).fill(0xff);
  bytes.set([0x09, 0x80, 0x09, 0x80, 0xc3, 0xc2, 0xcd, 0x38, 0x30]);
  // --- $8009: LDA #$2A; STA $0400; JMP $800E
  bytes.set([0xa9, 0x2a, 0x8d, 0x00, 0x04, 0x4c, 0x0e, 0x80], 9);
  return bytes;
})();

const CART = readCrt(
  writeCrt({ hardwareType: CRT_NORMAL, exrom: 0, game: 1, name: "HOST", chips: [{ chipType: 0, bank: 0, address: 0x8000, data: ROM }] })
) as CrtImage;

function frames(m: C64WasmV2Machine, count: number): void {
  const ctx = m.executionContext;
  for (let i = 0; i < count; i++) {
    ctx.frameTerminationMode = FrameTerminationMode.Normal;
    ctx.debugStepMode = DebugStepMode.NoDebug;
    m.executeMachineFrame();
  }
}

describe("C64 cartridge in the host", () => {
  it("the media store's cartridge boots at the power-cycle; removing it boots BASIC", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    expect(m.cartridgeType).toBe(0);
    m.setMachineProperty(MEDIA_C64_CARTRIDGE, CART);
    expect(m.cartridgeType).toBe(1);
    await m.hardReset();
    frames(m, 10);
    expect(m.pc).toBeGreaterThanOrEqual(0x800e);
    expect(m.pc).toBeLessThan(0x8011);
    expect(m.doReadMemory(0x0400)).toBe(0x2a);

    m.setMachineProperty(MEDIA_C64_CARTRIDGE, undefined);
    expect(m.cartridgeType).toBe(0);
    await m.hardReset();
    bootMachineToBasic(m);
  });

  it("a machine set up with the cartridge as its property starts with it in the port", async () => {
    const m = await createC64Machine();
    m.setMachineProperty(MEDIA_C64_CARTRIDGE, CART);
    await m.setup();
    expect(m.cartridgeType).toBe(1);
    // --- The media store hands the cartridge (and the tape) to a rebuilt C64
    expect(machineRegistry.find((info) => info.machineId === MI_C64)?.mediaIds).toEqual(
      expect.arrayContaining([MEDIA_C64_CARTRIDGE, "tape", "diskA"])
    );
  });
});
