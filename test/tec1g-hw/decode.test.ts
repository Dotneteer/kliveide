import { describe, expect, it } from "vitest";

import { portInfoOf } from "@common/ioLog/ioLog";
import { TEC1G_PORT_MAP } from "@common/tec1g/portMap";
import { createTec1gSession } from "../harness/tec1g";

/*
 * The TEC-1G's port decoder (`dev/plans/TEC1G_PLAN.md` §3.3, RP §5.1): the core's `tec1gDecodePort` and the IDE's
 * port map must name the same device for every address, so the I/O log, port breakpoints and the disassembler's port
 * comments agree with what the board does (G3).
 */

const NONE = 0xff;

describe("TEC-1G port decode", () => {
  it("the core and the port map name the same device for all 256 ports, with any upper byte", async () => {
    const s = await createTec1gSession({ mon3: false });
    const mismatches: string[] = [];
    for (let port = 0; port < 0x100; port++) {
      const expected = portInfoOf(TEC1G_PORT_MAP, port)?.device ?? NONE;
      for (const high of [0x00, 0x5a, 0xff]) {
        const device = s.tec1g.DecodeDevice((high << 8) | port);
        if (device !== expected) mismatches.push(`${((high << 8) | port).toString(16)}h: core ${device}, map ${expected}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("U10 ignores A7 for 00h-03h, 05h, 06h, and not for 04h and 07h (RS)", async () => {
    const s = await createTec1gSession({ mon3: false });
    for (const port of [0x00, 0x01, 0x02, 0x03, 0x05, 0x06]) {
      expect(s.tec1g.DecodeDevice(port | 0x80)).toBe(s.tec1g.DecodeDevice(port));
    }
    expect(s.tec1g.DecodeDevice(0x84)).not.toBe(s.tec1g.DecodeDevice(0x04));
    expect(s.tec1g.DecodeDevice(0x87)).not.toBe(s.tec1g.DecodeDevice(0x07));
    // --- A3-A6 set: no device
    for (const port of [0x08, 0x10, 0x20, 0x40, 0x7f, 0xf7]) expect(s.tec1g.DecodeDevice(port)).toBe(NONE);
  });

  it("an unselected read gives FFh", async () => {
    const s = await createTec1gSession({ mon3: false });
    expect(s.readPort(0x08)).toBe(0xff);
    expect(s.readPort(0x40)).toBe(0xff);
  });

  it("OUT (81h) strobes the digit latch as OUT (01h) does", async () => {
    const s = await createTec1gSession({ mon3: false });
    // --- LD A,15h / OUT (81h),A / JR $
    s.probe([0x3e, 0x15, 0xd3, 0x81, 0x18, 0xfe]);
    expect(s.digitLatch).toBe(0x15);
  });

  it("port 00h carries Fn on bit 5, low while Fn is held (RP §5.2)", async () => {
    const s = await createTec1gSession({ mon3: false });
    expect(s.readPort(0x00) & 0x20).toBe(0x20);
    s.tec1g.SetFn(1);
    expect(s.readPort(0x00) & 0x20).toBe(0);
    s.tec1g.SetFn(0);
    expect(s.readPort(0x00) & 0x20).toBe(0x20);
  });
});
