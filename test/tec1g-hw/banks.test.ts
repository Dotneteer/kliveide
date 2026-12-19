import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { createTec1gSession } from "../harness/tec1g";

/*
 * The IDE's view of the TEC-1G's memory and ports (`dev/plans/TEC1G_PLAN.md` §6, milestone b): partitions per 16K,
 * breakpoints bound to a ROM quarter, and port breakpoints that catch the mirrors the board answers (G3).
 */

describe("TEC-1G partitions", () => {
  it("names each 8K slot's partition: RAM banks, the ROM quarter in the window, nothing in an empty U9", async () => {
    const s = await createTec1gSession();
    expect(s.machine.getCurrentPartitionLabels()).toEqual(["0", "0", "1", "1", "", "", "R0", "R0"]);
    const d = await createTec1gSession({ romA14: true });
    expect(d.machine.getCurrentPartitionLabels().slice(6)).toEqual(["R1", "R1"]);
    expect(d.machine.getSelectedRomPage()).toBe(1);
  });

  it("shows U9's half by EXPAND", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", u9: "ram" });
    expect(s.machine.getCurrentPartitionLabels().slice(4, 6)).toEqual(["U0", "U0"]);
    s.probe([0x3e, 0x04, 0xd3, 0xff, 0x18, 0xfe]);
    expect(s.machine.getCurrentPartitionLabels().slice(4, 6)).toEqual(["U1", "U1"]);
  });

  it("reads a partition from the store and parses its label", async () => {
    const s = await createTec1gSession();
    expect(s.machine.parsePartitionLabel("r1")).toBe(-2);
    expect(s.machine.getMemoryPartition(-2)[0]).toBe(0xaf);
    expect(s.machine.getPartition(0x0000)).toBe(-1);
    expect(s.machine.getPartition(0x4000)).toBe(1);
  });

  it("a breakpoint bound to R0 does not fire when the window shows R1", async () => {
    const r1 = await createTec1gSession({ romA14: true });
    const ds = r1.attachDebugSupport();
    // --- DIAGs (R1) runs through the shadow after RESET: XOR A / OUT (FFh),A / JP at 0003h. Bound to R0 (MON3), the
    // --- breakpoint at 0003h does not fire; bound to R1 it does
    ds.addBreakpoint({ address: 0x0003, exec: true, partition: -1 });
    r1.runFrames(3);
    r1.machine.reset();
    expect(() => r1.debug("continue", { maxFrames: 5 })).toThrow(/Timed out/);
    ds.addBreakpoint({ address: 0x0003, exec: true, partition: -2 });
    r1.machine.reset();
    expect(r1.debug("continue", { maxFrames: 5 })).toBe(0x0003);
  });
});

describe("TEC-1G port breakpoints", () => {
  it("a breakpoint on 01h stops on OUT (81h) but not on OUT (09h)", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    const ds = s.attachDebugSupport();
    ds.addBreakpoint({ address: 0x01, ioWrite: true });
    // --- OUT (09h),A / OUT (81h),A / JR $
    s.poke(0x1000, [0xd3, 0x09, 0xd3, 0x81, 0x18, 0xfe]);
    s.machine.pc = 0x1000;
    const pc = s.debug("continue");
    expect(pc).toBe(0x1004);
  });

  it("a breakpoint on 04h (the LCD's instruction port) does not stop on 84h (its data port)", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    const ds = s.attachDebugSupport();
    ds.addBreakpoint({ address: 0x04, ioWrite: true });
    s.poke(0x1000, [0xd3, 0x84, 0xd3, 0x04, 0x18, 0xfe]);
    s.machine.pc = 0x1000;
    expect(s.debug("continue")).toBe(0x1004);
  });

  it("logs the system latch as device 17, not as 'no device'", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    s.machine.setIoLogRecording(true);
    s.probe([0x3e, 0x00, 0xd3, 0xff, 0xd3, 0x40, 0x18, 0xfe]);
    const rows = decodeIoLog(s.ioLog()).filter((r) => r.pc >= 0x1000 && r.pc < 0x1010);
    expect(rows.map((r) => [r.port & 0xff, r.device])).toEqual([[0xff, 17], [0x40, 0xff]]);
  });
});
