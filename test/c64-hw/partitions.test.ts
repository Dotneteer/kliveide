import { describe, expect, it } from "vitest";

import {
  C64_PARTITION_BASIC,
  C64_PARTITION_CHAR,
  C64_PARTITION_COLOR,
  C64_PARTITION_KERNAL,
  C64_PARTITION_RAM
} from "@common/commodore/c64Partitions";

import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * The C64's memory partitions in the IDE (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h): the RAM, the three
 * ROMs and the colour RAM, each viewable whole from the core's own buffers; the ROM flags follow the PLA's map;
 * no slot names a partition (D-7.9).
 */
/** Runs SEI; LDA #value; STA $01; JMP * at $C000 until the loop: the PLA's map follows the port */
function setPort(m: C64WasmV2Machine, value: number): void {
  const program = [0x78, 0xa9, value, 0x85, 0x01, 0x4c, 0x05, 0xc0];
  program.forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
  m.pc = 0xc000;
  m.executeMachineFrame();
  expect(m.pc).toBe(0xc005);
}

describe("C64 partitions", () => {
  it("labels the five partitions and parses the labels back", async () => {
    const m = await createC64Machine();
    expect(m.getPartitionLabels()).toEqual({ 0: "RAM", 1: "BASIC", 2: "KERNAL", 3: "CHAR", 4: "COLOR" });
    expect(m.parsePartitionLabel("kernal")).toBe(C64_PARTITION_KERNAL);
    expect(m.parsePartitionLabel(" color ")).toBe(C64_PARTITION_COLOR);
    expect(m.parsePartitionLabel("R0")).toBeUndefined();
    expect(Object.keys(m.getPartitionDescriptions())).toHaveLength(5);
    const info = m.getPartitionInfo();
    expect(info.partitions.map((p) => [p.name, p.kind, p.size])).toEqual([
      ["RAM", "ram", 0x10000],
      ["BASIC", "rom", 0x2000],
      ["KERNAL", "rom", 0x2000],
      ["CHAR", "rom", 0x1000],
      ["COLOR", "ram", 0x400]
    ]);
    expect(info.layout).toEqual([{ key: "c64", shape: "chips", ids: [0, 1, 2, 3, 4] }]);
    expect(m.getCurrentPartitions()).toEqual([]);
  });

  it("shows each chip's own bytes, whatever the CPU sees", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    const flat = m.get64KFlatMemory();
    // --- At READY, BASIC and the KERNAL are paged in: the 64K view reads them
    expect(m.getMemoryPartition(C64_PARTITION_BASIC)).toHaveLength(0x2000);
    expect([...m.getMemoryPartition(C64_PARTITION_BASIC)]).toEqual([...flat.subarray(0xa000, 0xc000)]);
    expect([...m.getMemoryPartition(C64_PARTITION_KERNAL)]).toEqual([...flat.subarray(0xe000, 0x10000)]);
    // --- The character ROM's "@" is its first glyph; I/O covers it in the 64K view
    expect(m.getMemoryPartition(C64_PARTITION_CHAR)).toHaveLength(0x1000);
    expect([...m.getMemoryPartition(C64_PARTITION_CHAR).subarray(0, 8)]).toEqual([
      0x3c, 0x66, 0x6e, 0x6e, 0x60, 0x62, 0x3c, 0x00
    ]);
    // --- The colour RAM is the 4-bit memory the 64K view shows at $D800 (its high nybble floats)
    const color = m.getMemoryPartition(C64_PARTITION_COLOR);
    expect(color).toHaveLength(0x400);
    expect(color[0] & 0x0f).toBe(flat[0xd800] & 0x0f);
    // --- The RAM partition is the whole 64K of RAM, under the ROMs too
    expect(m.getMemoryPartition(C64_PARTITION_RAM)).toHaveLength(0x10000);
  });

  it("writes the RAM and the colour RAM, never a ROM", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    m.writeMemoryPartition(C64_PARTITION_RAM, 0xc000, 0x5a);
    expect(m.get64KFlatMemory()[0xc000]).toBe(0x5a);
    m.writeMemoryPartition(C64_PARTITION_COLOR, 0x10, 0xf7);
    expect(m.getMemoryPartition(C64_PARTITION_COLOR)[0x10]).toBe(0x07);
    const before = m.getMemoryPartition(C64_PARTITION_KERNAL)[0];
    m.writeMemoryPartition(C64_PARTITION_KERNAL, 0, before ^ 0xff);
    expect(m.getMemoryPartition(C64_PARTITION_KERNAL)[0]).toBe(before);
  });

  it("flags the 8K slots the PLA maps a ROM into", async () => {
    const m = bootMachineToBasic(await createC64Machine());
    // --- The default map: BASIC at $A000, I/O at $D000, the KERNAL at $E000
    expect(m.getRomFlags()).toEqual([false, false, false, false, false, true, false, true]);
    // --- All RAM: the processor port's LORAM, HIRAM and CHAREN low (SEI; LDA #$30; STA $01; JMP *)
    setPort(m, 0x30);
    expect(m.getRomFlags()).toEqual([false, false, false, false, false, false, false, false]);
    // --- HIRAM only: the KERNAL and the character ROM (CHAREN low), no BASIC
    setPort(m, 0x32);
    expect(m.getRomFlags()).toEqual([false, false, false, false, false, false, true, true]);
  });
});
