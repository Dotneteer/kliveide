import { describe, expect, it } from "vitest";

import {
  VIC20_PARTITION_BASIC,
  VIC20_PARTITION_CHAR,
  VIC20_PARTITION_COLOR,
  VIC20_PARTITION_KERNAL,
  VIC20_PARTITION_RAM
} from "@common/commodore/vic20Partitions";

import { bootMachineToBasic, createVic20Machine } from "../harness/vic20/machine";

/* The VIC-20's memory partitions in the IDE (`dev/plans/commodore/VIC20.md` step 9l): the chips, whole, from the core */

const hexOf = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("VIC-20 partitions", () => {
  it("labels the partitions and parses the labels back", async () => {
    const m = await createVic20Machine();
    const info = m.getPartitionInfo();
    expect(info.partitions.map((p) => [p.name, p.kind, p.size])).toMatchInlineSnapshot(`
      [
        [
          "RAM",
          "ram",
          65536,
        ],
        [
          "BASIC",
          "rom",
          8192,
        ],
        [
          "KERNAL",
          "rom",
          8192,
        ],
        [
          "CHAR",
          "rom",
          4096,
        ],
        [
          "COLOR",
          "ram",
          1024,
        ],
      ]
    `);
    expect(Object.keys(m.getPartitionDescriptions())).toHaveLength(info.partitions.length);
    for (const p of info.partitions) {
      expect(m.parsePartitionLabel(p.name.toLowerCase()), p.name).toBe(p.id);
      expect(m.getMemoryPartition(p.id), p.name).toHaveLength(p.size);
    }
    expect(m.parsePartitionLabel("R0")).toBeUndefined();
  });

  it("shows each chip's own bytes, as the CPU reads them", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    const flat = m.get64KFlatMemory();
    expect(hexOf(m.getMemoryPartition(VIC20_PARTITION_CHAR))).toBe(hexOf(flat.subarray(0x8000, 0x9000)));
    expect(hexOf(m.getMemoryPartition(VIC20_PARTITION_BASIC))).toBe(hexOf(flat.subarray(0xc000, 0xe000)));
    expect(hexOf(m.getMemoryPartition(VIC20_PARTITION_KERNAL))).toBe(hexOf(flat.subarray(0xe000, 0x10000)));
    // --- The screen, in the RAM's own place, and the colour RAM's nybbles
    const ram = m.getMemoryPartition(VIC20_PARTITION_RAM);
    expect(hexOf(ram.subarray(0x1e00, 0x2000))).toBe(hexOf(flat.subarray(0x1e00, 0x2000)));
    const color = m.getMemoryPartition(VIC20_PARTITION_COLOR);
    expect([...color].map((c) => c & 0x0f)).toEqual([...flat.subarray(0x9400, 0x9800)].map((c) => c & 0x0f));
  });

  it("writes the RAM and the colour RAM, never a ROM", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    m.writeMemoryPartition(VIC20_PARTITION_RAM, 0x1800, 0x5a);
    expect(m.get64KFlatMemory()[0x1800]).toBe(0x5a);
    m.writeMemoryPartition(VIC20_PARTITION_COLOR, 0x10, 0xf7);
    expect(m.getMemoryPartition(VIC20_PARTITION_COLOR)[0x10]).toBe(0x07);
    for (const rom of [VIC20_PARTITION_BASIC, VIC20_PARTITION_KERNAL, VIC20_PARTITION_CHAR]) {
      const before = m.getMemoryPartition(rom)[0];
      m.writeMemoryPartition(rom, 0, before ^ 0xff);
      expect(m.getMemoryPartition(rom)[0]).toBe(before);
    }
  });
});
