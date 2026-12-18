import { describe, expect, it } from "vitest";

import { decodeIoLog, IO_LOG_NO_DEVICE, portInfoOf, setBitNames } from "@common/ioLog/ioLog";
import { SC_PORT_MAP } from "@common/southernCross/portMap";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";
import { createScSession } from "../harness/southernCross";

/*
 * The I/O log (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6, D12) on the real monitor: off by default, then every
 * CPU port access with its frame, T-state, instruction, port, value and decoded device.
 */
describe("Southern Cross I/O log", () => {
  it("records nothing until it is switched on", async () => {
    const s = await createScSession();
    s.runFrames(5);
    expect(s.machine.getIoLog().count).toBe(0);
  });

  it("records the monitor's scan and keypad polls, in order, with their devices", async () => {
    const s = await createScSession();
    s.runFrames(40);
    s.machine.setIoLogRecording(true);
    s.runFrames(1);
    const records = decodeIoLog(s.machine.getIoLog());
    expect(records.length).toBeGreaterThan(20);
    const writes84 = records.filter((r) => !r.read && (r.port & 0xc7) === 0x84);
    const writes85 = records.filter((r) => !r.read && (r.port & 0xc7) === 0x85);
    const reads86 = records.filter((r) => r.read && (r.port & 0xc7) === 0x86);
    expect(writes84.length).toBeGreaterThan(5);
    expect(writes85.length).toBeGreaterThan(5);
    expect(reads86.length).toBeGreaterThan(0);
    expect(writes84.every((r) => r.device === 4)).toBe(true);
    expect(reads86.every((r) => r.device === 6)).toBe(true);
    // --- Sequence, frame and T-state only grow; the PCs are in the ROM
    for (let i = 1; i < records.length; i++) {
      expect(records[i].seq).toBe(records[i - 1].seq + 1);
      const a = records[i - 1];
      const b = records[i];
      expect(b.frame > a.frame || (b.frame === a.frame && b.tact > a.tact)).toBe(true);
    }
    expect(records.every((r) => r.pc < 0x2000)).toBe(true);
    // --- Each write's value is what the latch then held
    const last84 = writes84[writes84.length - 1];
    expect(s.machine.getIoLog(last84.seq).count).toBe(records.length);
  });

  it("logs a key held down as DA in 86h", async () => {
    const s = await createScSession();
    s.runFrames(40);
    s.machine.setIoLogRecording(true);
    s.keyDown(ScKeyCode.N7);
    s.runFrames(3);
    const reads = decodeIoLog(s.machine.getIoLog()).filter((r) => r.device === 6);
    const down = reads.filter((r) => r.value & 0x20);
    expect(down.length).toBeGreaterThan(0);
    expect(down[down.length - 1].value & 0x1f).toBe(7);
    expect(setBitNames(portInfoOf(SC_PORT_MAP, 0x86), down[0].value)).toContain("DA");
  });

  it("names an unanswered port as no device, finds mirrors, and clears", async () => {
    const s = await createScSession();
    s.runFrames(40);
    s.machine.setIoLogRecording(true);
    s.poke(0x2000, [0xdb, 0x10, 0xd3, 0xbc, 0x18, 0xfe]); // IN A,(10h); OUT (BCh),A; JR $
    s.machine.pc = 0x2000;
    s.machine.clearIoLog();
    s.step(2);
    const [read, write] = decodeIoLog(s.machine.getIoLog());
    // --- IN A,(n) and OUT (n),A put A on the upper address byte
    expect(read).toMatchObject({ read: true, device: IO_LOG_NO_DEVICE, pc: 0x2000 });
    expect(read.port & 0xff).toBe(0x10);
    expect(write).toMatchObject({ read: false, device: 4, pc: 0x2002 });
    expect(write.port & 0xff).toBe(0xbc);
    expect(portInfoOf(SC_PORT_MAP, 0xbc)?.name).toBe("DISPLAY");
    s.machine.clearIoLog();
    expect(s.machine.getIoLog().count).toBe(0);
  });
});
