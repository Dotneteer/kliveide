import { describe, expect, it } from "vitest";

import { createTec1Session } from "../harness/tec1";
import { runProbe } from "./probe";

/*
 * The TEC-1's bus (`dev/plans/TEC1_PLAN.md` §8, skeleton; research pack §4, §5), probed with hand-assembled code
 * on the real core: the memory map per model, the 16K mirror, ROM writes, open bus, the port decode and its
 * mirrors, and the latches strobed by IN.
 */

describe("TEC-1 memory map", () => {
  it("mirrors 0000-3FFF at 4000-FFFF on the TEC-1 (A14, A15 undecoded)", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- LD A,5Ah; LD (C800h),A; LD A,(0800h); LD (0A00h),A; JR $
    runProbe(s, [0x3e, 0x5a, 0x32, 0x00, 0xc8, 0x3a, 0x00, 0x08, 0x32, 0x00, 0x0a, 0x18, 0xfe]);
    expect(s.peek(0x0800)).toBe(0x5a);
    expect(s.peek(0x0a00)).toBe(0x5a);
    expect(s.peek(0x4131)).toBe(s.peek(0x0131));
  });

  it("has no mirror on the TEC-1D: 4000-FFFF reads the open bus and takes no writes", async () => {
    const s = await createTec1Session({ model: "tec1d" });
    // --- LD A,5Ah; LD (C800h),A; LD A,(4000h); LD (0A00h),A; JR $
    runProbe(s, [0x3e, 0x5a, 0x32, 0x00, 0xc8, 0x3a, 0x00, 0x40, 0x32, 0x00, 0x0a, 0x18, 0xfe]);
    expect(s.peek(0x0800)).toBe(0x00);
    expect(s.peek(0x0a00)).toBe(0xff);
  });

  it("ignores writes to the ROM", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    const before = s.peek(0x0100);
    // --- LD A,00h; LD (0100h),A; JR $
    runProbe(s, [0x3e, 0x00, 0x32, 0x00, 0x01, 0x18, 0xfe]);
    expect(s.peek(0x0100)).toBe(before);
  });

  it("reads the open bus at 1000h without the expansion RAM, and keeps writes with it (D6)", async () => {
    const probe = [0x3e, 0x77, 0x32, 0x00, 0x10, 0x3a, 0x00, 0x10, 0x32, 0x00, 0x0a, 0x18, 0xfe];
    const bare = runProbe(await createTec1Session({ model: "tec1", monitor: "mon1" }), probe);
    expect(bare.peek(0x0a00)).toBe(0xff);
    const expanded = runProbe(await createTec1Session({ model: "tec1", monitor: "mon1", expansionRam: true }), probe);
    expect(expanded.peek(0x0a00)).toBe(0x77);
  });

  it("puts the 2732's upper half (MON-1B) at 0000h with MON SELECT high, the lower (MON-2) with it low", async () => {
    const high = await createTec1Session({ model: "tec1d", monitor: "mon1b2" });
    expect([high.peek(0), high.peek(1), high.peek(2)]).toEqual([0xc3, 0xf0, 0x05]);
    const low = await createTec1Session({ model: "tec1d", monitor: "mon1b2", monSelect: false });
    expect([low.peek(0), low.peek(1), low.peek(2)]).toEqual([0xc3, 0x00, 0x02]);
  });

  it("maps 8K of ROM and 8K of RAM on the TEC-1F", async () => {
    const s = await createTec1Session({ model: "tec1f" });
    // --- LD A,33h; LD (3FFFh),A; LD (1000h),A; LD A,(4000h); LD (2000h),A; JR $
    runProbe(s, [0x3e, 0x33, 0x32, 0xff, 0x3f, 0x32, 0x00, 0x10, 0x3a, 0x00, 0x40, 0x32, 0x00, 0x20, 0x18, 0xfe], 0x2100);
    expect(s.peek(0x3fff)).toBe(0x33);
    expect(s.peek(0x1000)).not.toBe(0x33);
    expect(s.peek(0x2000)).toBe(0xff);
  });
});

describe("TEC-1 ports", () => {
  it("decodes A0-A2 on the TEC-1: OUT (9),A reaches the digit latch, at any upper byte", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- LD A,21h; OUT (09h),A; LD BC,FA0Ah; LD A,0C3h; OUT (C),A; JR $
    runProbe(s, [0x3e, 0x21, 0xd3, 0x09, 0x01, 0x0a, 0xfa, 0x3e, 0xc3, 0xed, 0x79, 0x18, 0xfe]);
    expect(s.digitLatch).toBe(0x21);
    expect(s.segmentLatch).toBe(0xc3);
  });

  it("decodes A0-A3 on the TEC-1D: port 9 is not port 1", async () => {
    const s = await createTec1Session({ model: "tec1d" });
    // --- LD A,00h; OUT (01h),A; LD A,21h; OUT (09h),A; JR $
    runProbe(s, [0x3e, 0x00, 0xd3, 0x01, 0x3e, 0x21, 0xd3, 0x09, 0x18, 0xfe]);
    expect(s.digitLatch).toBe(0x00);
    expect(s.machine.getIoPortMap().mask).toBe(0x0f);
  });

  it("strobes a latch with the open bus on IN from port 1 or 2 (no /RD on the decoder)", async () => {
    const s = await createTec1Session({ model: "tec1", monitor: "mon1" });
    // --- XOR A; OUT (1),A; OUT (2),A; IN A,(1); LD (0A00h),A; IN A,(2); JR $
    runProbe(s, [0xaf, 0xd3, 0x01, 0xd3, 0x02, 0xdb, 0x01, 0x32, 0x00, 0x0a, 0xdb, 0x02, 0x18, 0xfe]);
    expect(s.peek(0x0a00)).toBe(0xff);
    expect(s.digitLatch).toBe(0xff);
    expect(s.segmentLatch).toBe(0xff);
  });

  it("reads port 0 with no key as the last code (0 at power-on) under an open-bus E0h", async () => {
    for (const model of ["tec1", "tec1d"] as const) {
      const s = await createTec1Session({ model, monitor: model === "tec1" ? "mon1" : undefined });
      expect(s.keys).toBe(0xe0);
    }
  });

  it("reads the open bus from an undecoded port", async () => {
    const s = await createTec1Session({ model: "tec1d" });
    // --- IN A,(5); LD (0A00h),A; JR $
    runProbe(s, [0xdb, 0x05, 0x32, 0x00, 0x0a, 0x18, 0xfe]);
    expect(s.peek(0x0a00)).toBe(0xff);
  });

  it("shows /DA on D6 of every undriven read where the JMON resistor is fitted (JMON reads it at port 3)", async () => {
    // --- IN A,(3); LD (0A00h),A; JR $, with a key held through the probe
    const probe = [0xdb, 0x03, 0x32, 0x00, 0x0a, 0x18, 0xfe];
    const read = async (model: "tec1" | "tec1d", key: boolean) => {
      const s = await createTec1Session({ model });
      if (key) s.keyDown(0x05).runFrames(1);
      runProbe(s, probe);
      return s.peek(0x0a00);
    };
    expect(await read("tec1d", false)).toBe(0xff);
    expect(await read("tec1d", true)).toBe(0xbf);
    expect(await read("tec1", true)).toBe(0xff);
  });
});
