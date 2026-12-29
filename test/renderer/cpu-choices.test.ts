import { describe, expect, it } from "vitest";

import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import { t } from "@common/i18n/i18n";
import { MI_C64, MI_SPECTRUM_48, MI_VIC20 } from "@common/machines/constants";
import { cpuChoices } from "@renderer/features/cpus/cpuChoices";
import { disassemblyRowMenuItems } from "@renderer/appIde/DocumentPanels/disassemblyRowMenu";
import { deriveDisassemblyRowViewModel } from "@renderer/appIde/DocumentPanels/DisassemblyRow";

/*
 * The CPU selector of the 6502 CPU, Memory and Disassembly panels (`dev/plans/commodore/IDE_INTEGRATION.md`
 * step 7g, part 3): which CPUs a machine offers, and how a row of the drive's listing names itself to the
 * gutter's commands.
 */

describe("cpuChoices", () => {
  it("offers nothing on a machine with one CPU", () => {
    expect(cpuChoices(t, MI_SPECTRUM_48)).toEqual([]);
    expect(cpuChoices(t, undefined)).toEqual([]);
  });

  it.each([MI_C64, MI_VIC20])("offers the %s and its drive 8, the drive with its breakpoint prefix", (machineId) => {
    const choices = cpuChoices(t, machineId);
    expect(choices.map((c) => [c.value, c.breakpointPrefix])).toEqual([
      [0, undefined],
      [1, "drive8"]
    ]);
    expect(choices.every((c) => c.text && c.title)).toBe(true);
  });
});

describe("a row of drive 8's listing", () => {
  const item = { address: 0xebff, instruction: "SEI", opCodes: [0x78] };
  const base = {
    bankLabel: false,
    currentSegment: 0,
    decimalView: false,
    isFullView: true,
    item,
    mem64kLabels: [],
    partitionLabels: {},
    pausedPc: 0,
    showBanks: false
  };

  it("names an empty row by the drive's address", () => {
    const vm = deriveDisassemblyRowViewModel({ ...base, cpuPrefix: "drive8", breakpoint: undefined });
    expect(vm.breakpointAddress).toBe("drive8:$EBFF");
  });

  it("names a row with a drive breakpoint by its spec", () => {
    const breakpoint: BreakpointInfo = { address: 0xebff, exec: true, cpuIndex: 1 };
    const vm = deriveDisassemblyRowViewModel({ ...base, cpuPrefix: "drive8", breakpoint });
    expect(String(vm.breakpointAddress).toLowerCase()).toBe("drive8:$ebff");
  });

  it("keeps the computer's rows as plain addresses", () => {
    const vm = deriveDisassemblyRowViewModel({ ...base, breakpoint: undefined });
    expect(vm.breakpointAddress).toBe(0xebff);
  });

  it("offers no Run to Here and no graphics finder in the row menu", () => {
    const items = disassemblyRowMenuItems({ address: 0xebff, spec: "drive8:$EBFF" }, {});
    expect(items.map((i) => i.id)).toEqual(["toggle", "addOnce", "edit"]);
    expect(items[0].command).toBe("bp-set drive8:$EBFF");
    expect(items[2].separatorBefore).toBe(true);
  });
});
