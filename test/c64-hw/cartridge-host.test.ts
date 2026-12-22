import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { MEDIA_C64_CARTRIDGE } from "@common/structs/project-const";
import { machineRegistry } from "@common/machines/machine-registry";
import { MI_C64 } from "@common/machines/constants";
import { CRT_NORMAL, readCrt, writeCrt, type CrtImage } from "@emu/machines/commodore/CrtFile";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import { c64RunCartridgeFile } from "@renderer/appIde/utils/c64-code";

import { applyCartChanges, updateCrt, type CartBankChanges } from "@emu/machines/commodore/CrtFile";
import { C64_CART_CHANGES } from "@emu/machines/machine-props";

import { ERASED_BANK, FLASH_PASS, FLASH_RESULTS, WRITTEN, easyFlashWriter } from "../harness/c64/easyflash-writer";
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

describe("C64 Run as cartridge", () => {
  const SOURCE = `
    .model C64
    .org $8000
    .defw Start, Start
    .defb $c3, $c2, $cd, $38, $30
Start:
    lda #2
    sta $d020
Loop:
    jmp Loop
  `;

  // --- The C64GS has no BASIC to type SYS in: a cartridge is the one way to run code there
  it.each(["c64-pal", "c64gs"])("debugs a build in the port of the %s from its first instruction", async (model) => {
    const output = await new M6502Assembler().compile(SOURCE, new M6502AssemblerOptions());
    expect(output.errors.map((e) => e.message)).toEqual([]);
    const file = c64RunCartridgeFile(output.segments, "run");
    if ("error" in file) throw new Error(file.error);

    const m = await createC64Machine(undefined, model);
    expect(await m.getCodeInjectionFlow(MI_C64, { c64Cartridge: true })).toEqual([{ type: "KeepPc" }]);
    // --- As a start from Stopped does: the power-on, then the stored media
    await m.hardReset();
    m.setMachineProperty(MEDIA_C64_CARTRIDGE, readCrt(file.data));
    const ds = new DebugSupport(undefined, []);
    connectConditionSupport(ds, m as never);
    const ctx = m.executionContext;
    ctx.debugSupport = ds;
    ds.addBreakpoint({ address: 0x8009, exec: true });
    let count = 0;
    do {
      ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
      ctx.debugStepMode = DebugStepMode.StopAtBreakpoint;
      if (++count > 200) throw new Error("no stop");
    } while (m.executeMachineFrame() !== FrameTerminationMode.DebugEvent);
    expect(m.pc).toBe(0x8009);
    ds.removeBreakpoint({ address: 0x8009, exec: true });
    frames(m, 2);
    expect(m.doReadMemory(0xd020) & 0x0f).toBe(2);
  });
});

describe("An EasyFlash the program writes", () => {
  /** A machine that booted the writer, run for `count` frames as the controller does: a flush after each */
  async function writer(count: number) {
    const m = await createC64Machine();
    const image = await easyFlashWriter();
    m.setMachineProperty(MEDIA_C64_CARTRIDGE, image);
    await m.hardReset();
    const published: CartBankChanges[] = [];
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        frames(m, 1);
        m.flushDiskChanges();
        const changes = m.getMachineProperty(C64_CART_CHANGES) as CartBankChanges | undefined;
        if (!changes) continue;
        published.push(changes);
        m.setMachineProperty(C64_CART_CHANGES);
      }
    };
    run(count);
    return { m, image, published, run };
  }

  it("publishes the written banks once the flash stands still; the image takes them and the next power-on has them", async () => {
    const { m, image, published, run } = await writer(100);
    expect(m.doReadMemory(FLASH_RESULTS.done)).toBe(FLASH_PASS);
    const all: CartBankChanges = new Map(published.flatMap((changes) => [...changes]));
    expect([...all.keys()].sort((a, b) => a - b)).toEqual([WRITTEN.bank, 72, 73, 74, 75, 76, 77, 78, 79]);
    expect(all.get(WRITTEN.bank)![WRITTEN.offset]).toBe(0);
    const count = published.length;
    run(60);
    expect(published).toHaveLength(count);

    applyCartChanges(image, all);
    const again = await createC64Machine();
    again.setMachineProperty(MEDIA_C64_CARTRIDGE, image);
    const core = again.runtime!.exports as unknown as { memory: WebAssembly.Memory; c64CartRomLPtr(): number };
    const at = core.c64CartRomLPtr() + WRITTEN.bank * 0x2000 + WRITTEN.offset;
    expect(new Uint8Array(core.memory.buffer)[at]).toBe(0);
  });

  it("hands unpublished writes over at once when the cartridge leaves", async () => {
    const { m, published } = await writer(3);
    expect(published).toHaveLength(0);
    expect(m.takeCartridgeChanges()?.get(WRITTEN.bank)?.[WRITTEN.offset]).toBe(0);
    expect(m.takeCartridgeChanges()).toBeUndefined();
  });

  it("travels in a state file, detached from its `.crt`: the writes made there reach no file", async () => {
    const { m } = await writer(3);
    const state = m.saveMachineState();
    const other = await createC64Machine();
    other.loadMachineState(state);
    expect(other.cartridgeType).toBe(4);
    frames(other, 100);
    expect(other.doReadMemory(FLASH_RESULTS.done)).toBe(FLASH_PASS);
    expect(other.takeCartridgeChanges()).toBeUndefined();
  });

  it("republishes what differs from the file after a fork", async () => {
    const { m } = await writer(100);
    expect(m.republishDisks()).toBe(true);
    const changes = m.getMachineProperty(C64_CART_CHANGES) as CartBankChanges;
    expect([...changes.keys()].sort((a, b) => a - b)).toEqual([WRITTEN.bank, 64 + ERASED_BANK]);
  });

  it("goes into the file: held banks in place, a new bank added as Flash, the rest untouched", async () => {
    const image = await easyFlashWriter();
    const file = writeCrt(image);
    // --- A header byte and a lower-case name Klive's own writer would not keep
    file[0x1a] = 0x01;
    file[0x20] = 0x66;
    const low = new Uint8Array(0x2000).fill(0xff);
    low[5] = 0x42;
    const high = new Uint8Array(0x2000).fill(0x99);
    const updated = updateCrt(file, new Map([[2, low], [3, new Uint8Array(0x2000).fill(0xff)], [64 + ERASED_BANK, high]]))!;
    expect(updated.slice(0, 0x50 + 0x2000)).toEqual(file.slice(0, 0x50 + 0x2000));
    const read = readCrt(updated) as CrtImage;
    // --- Bank 3 is still blank: it needs no packet
    expect(read.chips.map((c) => [c.chipType, c.bank, c.address])).toEqual([
      [2, 0, 0xa000],
      [2, ERASED_BANK, 0xa000],
      [2, 2, 0x8000]
    ]);
    expect(read.chips[1].data).toEqual(high);
    expect(read.chips[2].data).toEqual(low);
    expect(updateCrt(writeCrt(CART), new Map([[0, low]]))).toBeUndefined();
  });

  it("splits a 16K packet and replaces a 4K one", () => {
    const image: CrtImage = {
      hardwareType: 32,
      exrom: 1,
      game: 0,
      name: "",
      chips: [
        { chipType: 2, bank: 0, address: 0x8000, data: new Uint8Array(0x4000).fill(1) },
        { chipType: 2, bank: 1, address: 0x8000, data: new Uint8Array(0x1000).fill(2) }
      ]
    };
    const changes: CartBankChanges = new Map([[64, new Uint8Array(0x2000).fill(7)], [1, new Uint8Array(0x2000).fill(8)]]);
    const read = readCrt(updateCrt(writeCrt(image), changes)!) as CrtImage;
    applyCartChanges(image, changes);
    for (const chips of [read.chips, image.chips]) {
      expect(chips.map((c) => [c.bank, c.address, c.data.length])).toEqual([[0, 0x8000, 0x4000], [1, 0x8000, 0x2000]]);
      expect([chips[0].data[0], chips[0].data[0x2000], chips[1].data[0]]).toEqual([1, 7, 8]);
    }
  });
});
