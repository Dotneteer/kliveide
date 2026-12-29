import { describe, expect, it } from "vitest";

import { MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { machineRegistry } from "@common/machines/machine-registry";
import { MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import type { Vic20CartImage } from "@emu/machines/commodore/vic20/Vic20CartFile";

import { bootMachineToBasic, createVic20Machine, machineScreenText, runMachineFrames } from "../harness/vic20/machine";
import { createVic20Session, VIC20_MAP, VIC20_RAM } from "../harness/vic20/session";

/*
 * Cartridges in the VIC-20's expansion port (`dev/plans/commodore/VIC20.md` step 9i, D-9.4): ROM in BLK1, 2, 3 and 5, on the
 * bare core and in the IDE's host. The testbench's own `.crt` files run in `vice-testprogs.test.ts`.
 */

/** An autostart ROM: the cold start writes $2A to $1000 and stays there */
const AUTOSTART = (() => {
  const rom = new Uint8Array(0x2000).fill(0xff);
  rom.set([0x09, 0xa0, 0x09, 0xa0, 0x41, 0x30, 0xc3, 0xc2, 0xcd]);
  // --- $A009: LDA #$2A; STA $1000; JMP $A00E
  rom.set([0xa9, 0x2a, 0x8d, 0x00, 0x10, 0x4c, 0x0e, 0xa0], 9);
  return rom;
})();
const GAME: Vic20CartImage = { name: "GAME", chips: [{ address: 0xa000, data: AUTOSTART }] };
const block = (address: number, value: number) => ({ address, data: new Uint8Array(0x2000).fill(value) });

describe("A cartridge on the VIC-20's core", () => {
  it.each(["pal", "ntsc", "vic1001"] as const)("%s: a ROM with the signature at $A000 starts at power-on and at RESET", (model) => {
    const s = createVic20Session(model).insertCartridge(GAME).powerOn().runFrames(200);
    expect([s.pc >= 0xa00e && s.pc < 0xa011, s.peek(0x1000)]).toEqual([true, 0x2a]);
    s.poke(0x1000, 0).reset().runFrames(200);
    expect(s.peek(0x1000)).toBe(0x2a);
  });

  it("holds ROM in each of its blocks, in place of RAM, and takes no writes", () => {
    const s = createVic20Session("pal", VIC20_RAM.blk1 | VIC20_RAM.blk2 | VIC20_RAM.blk3 | VIC20_RAM.blk5);
    s.insertCartridge({ name: "", chips: [block(0x2000, 1), block(0x6000, 3), block(0xa000, 5)] }).powerOn();
    const kinds = [0x2000, 0x3fff, 0x4000, 0x6000, 0xa000, 0xbfff].map((at) => s.x.vic20GetMap(at >> 10));
    expect(kinds).toEqual([7, 7, 1, 7, 7, 7].map((k) => (k === 7 ? VIC20_MAP.cartridge : VIC20_MAP.ram)));
    // --- BASIC finds no RAM above $2000 and starts as on a bare machine
    s.bootToBasic();
    expect(s.screenText().join("\n")).toContain("3583 BYTES FREE");
    expect([s.peek(0x2000), s.peek(0x7fff), s.peek(0xa000)]).toEqual([1, 3, 5]);
    s.command("POKE8192,99");
    expect(s.peek(0x2000)).toBe(1);
  });

  it("a ROM without the signature does not start itself; SYS does it", () => {
    const rom = AUTOSTART.slice();
    rom[4] = 0;
    const s = createVic20Session().insertCartridge({ name: "", chips: [{ address: 0xa000, data: rom }] }).powerOn().bootToBasic();
    s.typeText("SYS40969\n").runFrames(5);
    expect(s.peek(0x1000)).toBe(0x2a);
  });

  it("comes out: the block is open again", () => {
    const s = createVic20Session().insertCartridge(GAME);
    expect(s.x.vic20GetCartBlocks()).toBe(VIC20_RAM.blk5);
    s.insertCartridge({ name: "", chips: [] });
    expect(s.x.vic20GetCartBlocks()).toBe(0);
    expect(s.x.vic20GetMap(0xa000 >> 10)).toBe(VIC20_MAP.open);
  });
});

describe("A cartridge in the VIC-20's host", () => {
  it("the media store's cartridge starts at the power-cycle; without it BASIC does", async () => {
    const m = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_RAM]: VIC20_RAM.blk1 }));
    m.setMachineProperty(MEDIA_VIC20_CARTRIDGE, GAME);
    expect(m.cartridgeBlocks).toBe(VIC20_RAM.blk5);
    expect(m.getRomFlags()).toEqual([false, false, false, false, true, true, true, true]);
    m.hardReset();
    runMachineFrames(m, 200);
    expect([m.pc >= 0xa00e && m.pc < 0xa011, m.doReadMemory(0x1000)]).toEqual([true, 0x2a]);

    m.setMachineProperty(MEDIA_VIC20_CARTRIDGE, undefined);
    expect(m.cartridgeBlocks).toBe(0);
    m.hardReset();
    expect(machineScreenText(bootMachineToBasic(m))).toContain("11775 BYTES FREE");
  });

  it("is among the media the controller attaches at every start", () => {
    expect(machineRegistry.find((m) => m.machineId === MI_VIC20)!.mediaIds).toContain(MEDIA_VIC20_CARTRIDGE);
  });
});
