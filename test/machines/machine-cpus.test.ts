import { describe, expect, it } from "vitest";

import { MF_Z80, MI_C64, MI_SPECTRUM_48, MI_VIC20, MI_ZXNEXT } from "@common/machines/constants";
import { machineCpus, machineRegistry } from "@common/machines/machine-registry";

/*
 * Every machine's CPU descriptor (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.1): the registry
 * fills it in for the Z80 machines and derives `MF_Z80` from it, so the two never disagree.
 */

describe("Machine CPU descriptors", () => {
  it("every machine has at least one CPU, indexed from 0", () => {
    for (const machine of machineRegistry) {
      expect(machine.cpus?.length, machine.machineId).toBeGreaterThan(0);
      machine.cpus!.forEach((cpu, index) => expect(cpu.index, machine.machineId).toBe(index));
    }
  });

  it("MF_Z80 says whether the first CPU is a Z80", () => {
    for (const machine of machineRegistry) {
      expect(!!machine.features?.[MF_Z80], machine.machineId).toBe(machine.cpus![0].kind !== "m6502");
    }
  });

  it("the Next runs a Z80N, the 48K a Z80", () => {
    expect(machineCpus(MI_ZXNEXT)[0].kind).toBe("z80n");
    expect(machineCpus(MI_SPECTRUM_48)).toEqual([{ kind: "z80", label: "cpu", index: 0, addressSpace: "cpu" }]);
    expect(machineCpus("no-such-machine")).toEqual([]);
  });

  it("the C64 has drive 8's 6502 as its second CPU (step 7g)", () => {
    expect(machineCpus(MI_C64).map((cpu) => [cpu.kind, cpu.variant, cpu.label])).toEqual([
      ["m6502", "6510", "cpu"],
      ["m6502", "6502", "drive8"]
    ]);
  });

  it("the VIC-20 has a 6502, and drive 8's", () => {
    expect(machineCpus(MI_VIC20).map((cpu) => [cpu.kind, cpu.variant, cpu.label])).toEqual([
      ["m6502", "6502", "cpu"],
      ["m6502", "6502", "drive8"]
    ]);
  });
});
