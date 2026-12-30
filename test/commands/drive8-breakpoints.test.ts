import { beforeEach, describe, expect, it, vi } from "vitest";

import { MI_C64, MI_SPECTRUM_48, MI_VIC20 } from "@common/machines/constants";
import {
  getBreakpointAddressSpec,
  getBreakpointDisplayKey,
  getBreakpointStorageKey
} from "@common/utils/breakpoints";
import { cpuIndexOfPrefix } from "@common/utils/breakpoint-scope";
import { DebugSupport, EXEC_BP, MEM_READ_BP } from "@emu/machines/DebugSupport";
import { SetBreakpointCommand } from "@renderer/appIde/commands/BreakpointCommands";
import type { IdeCommandContext } from "@renderer/abstractions/IdeCommandContext";

import { createMockContext } from "./test-helpers/mock-context";

/*
 * Breakpoints on another CPU (`BreakpointInfo.cpuIndex`): the C64's drive 8 (`dev/plans/commodore/IDE_INTEGRATION.md`
 * step 7g). The key names the CPU first (`DRIVE8:$EBFF`), DebugSupport keeps them in the CPU's own store with
 * its own flag table, and `bp-set drive8:<address>` makes one on a machine that has the CPU.
 */

describe("drive8: breakpoint keys", () => {
  it("names the CPU before the rest of the key", () => {
    expect(getBreakpointStorageKey({ address: 0xebff, cpuIndex: 1, exec: true })).toBe("DRIVE8:$EBFF");
    expect(getBreakpointStorageKey({ address: 0x1800, cpuIndex: 1, memoryRead: true })).toBe("DRIVE8:$1800:R");
    expect(getBreakpointDisplayKey({ address: 0x0300, cpuIndex: 1, memoryWrite: true, length: 4 }, {})).toBe(
      "DRIVE8:$0300+4:W"
    );
    // --- The address spec is what `bp-set` parses back
    expect(getBreakpointAddressSpec({ address: 0x1800, cpuIndex: 1, memoryRead: true }, {})).toBe("DRIVE8:$1800");
    expect(cpuIndexOfPrefix("DRIVE8")).toBe(1);
  });

  it("the machine's own CPU keeps its key", () => {
    expect(getBreakpointStorageKey({ address: 0xebff, exec: true })).toBe("$EBFF");
    expect(getBreakpointStorageKey({ address: 0xebff, cpuIndex: 0, exec: true })).toBe("$EBFF");
    expect(cpuIndexOfPrefix("cu")).toBeUndefined();
  });
});

describe("DebugSupport's CPU stores", () => {
  it("keeps another CPU's breakpoints in that CPU's store and flag table", () => {
    const ds = new DebugSupport(undefined, []);
    expect(ds.cpuStore(1)).toBeUndefined();
    ds.addBreakpoint({ address: 0xebff, cpuIndex: 1, exec: true });
    ds.addBreakpoint({ address: 0xebff, exec: true });
    ds.addBreakpoint({ address: 0x0072, cpuIndex: 1, memoryRead: true });
    const drive = ds.cpuStore(1)!;
    expect(drive.breakpointFlags[0xebff] & EXEC_BP).toBeTruthy();
    expect(drive.breakpointFlags[0x0072] & MEM_READ_BP).toBeTruthy();
    expect(ds.breakpointFlags[0x0072]).toBe(0);
    expect(ds.breakpointDefs.size).toBe(1);
    expect(ds.breakpoints.map(getBreakpointStorageKey).sort()).toEqual(["$EBFF", "DRIVE8:$0072:R", "DRIVE8:$EBFF"]);
    expect(ds.listBreakpointsWithState().filter((bp) => bp.cpuIndex === 1)).toHaveLength(2);
    expect(ds.hasAccessBreakpoints()).toBe(true);
    expect(ds.cpuStore(0)).toBe(ds);
  });

  it("removes, disables and erases through the machine's store", () => {
    const ds = new DebugSupport(undefined, []);
    ds.addBreakpoint({ address: 0xebff, cpuIndex: 1, exec: true });
    const drive = ds.cpuStore(1)!;
    expect(ds.enableBreakpoint({ address: 0xebff, cpuIndex: 1, exec: true }, false)).toBe(true);
    expect(drive.shouldStopAt(0xebff, () => undefined)).toBe(false);
    expect(ds.breakpoints[0].disabled).toBe(true);
    expect(ds.removeBreakpoint({ address: 0xebff, cpuIndex: 1, exec: true })).toBe(true);
    expect(ds.breakpoints).toEqual([]);
    ds.addBreakpoint({ address: 0x1234, cpuIndex: 1, exec: true });
    ds.eraseAllBreakpoints();
    expect(ds.breakpoints).toEqual([]);
    expect(drive.breakpointFlags[0x1234]).toBe(0);
  });

  it("resets each CPU's share of a scope", () => {
    const ds = new DebugSupport(undefined, []);
    ds.addBreakpoint({ address: 0x1000, cpuIndex: 1, exec: true });
    ds.addBreakpoint({ address: 0x2000, exec: true });
    ds.resetBreakpointsTo(
      [
        { address: 0x3000, cpuIndex: 1, exec: true },
        { address: 0x4000, exec: true }
      ],
      { kind: "project" }
    );
    expect(ds.breakpoints.map(getBreakpointStorageKey).sort()).toEqual(["$4000", "DRIVE8:$3000"]);
    expect(ds.cpuStore(1)!.breakpointFlags[0x1000]).toBe(0);
    ds.resetBreakpointsTo([], { kind: "project" });
    expect(ds.breakpoints).toEqual([]);
  });

  it("creates an empty store for a debug target that has no breakpoints", () => {
    const ds = new DebugSupport(undefined, []);
    const drive = ds.cpuStore(1, true)!;
    expect(drive).toBeDefined();
    expect(drive.breakpoints).toEqual([]);
    expect(ds.cpuStore(1)).toBe(drive);
  });
});

describe("bp-set drive8:<address>", () => {
  let command: SetBreakpointCommand;
  let context: IdeCommandContext & { emuApi: any };

  const onMachine = (machineId: string) => {
    (context.service.machineService as any).getMachineInfo.mockReturnValue({ machine: { machineId, features: {} } });
  };

  beforeEach(() => {
    command = new SetBreakpointCommand();
    context = createMockContext() as IdeCommandContext & { emuApi: any };
    vi.clearAllMocks();
  });

  it.each([MI_C64, MI_VIC20])("makes a drive 8 breakpoint on the %s", async (machineId) => {
    onMachine(machineId);
    const args: any = { addrSpec: "drive8:$EBFF" };
    expect(await command.validateCommandArgs(context, args)).toEqual([]);
    expect(args).toMatchObject({ cpuIndex: 1, address: 0xebff });
    context.emuApi.setBreakpoint.mockResolvedValue(true);
    await command.execute(context, args);
    expect(context.emuApi.setBreakpoint.mock.calls[0][0]).toMatchObject({ address: 0xebff, cpuIndex: 1, exec: true });
  });

  it("takes a memory read of drive 8, and the key's own spelling", async () => {
    onMachine(MI_C64);
    const args: any = { addrSpec: "DRIVE8:$1800", "-r": true };
    expect(await command.validateCommandArgs(context, args)).toEqual([]);
    expect(args).toMatchObject({ cpuIndex: 1, address: 0x1800 });
  });

  it("refuses it on a machine without the CPU, a bad address, conditions and I/O options", async () => {
    onMachine(MI_SPECTRUM_48);
    expect((await command.validateCommandArgs(context, { addrSpec: "drive8:$EBFF" } as any))[0].message).toContain(
      "drive8"
    );
    onMachine(MI_C64);
    expect((await command.validateCommandArgs(context, { addrSpec: "drive8:$10000" } as any))[0].message).toContain(
      "$FFFF"
    );
    expect(
      (await command.validateCommandArgs(context, { addrSpec: "drive8:$EBFF", "-if": "A == 1" } as any))[0].message
    ).toContain("-if");
    expect((await command.validateCommandArgs(context, { addrSpec: "drive8:$EBFF", "-m": 1 } as any)).length).toBe(1);
  });
});
