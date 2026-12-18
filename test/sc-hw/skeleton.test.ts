import { describe, expect, it } from "vitest";

import { createScSession, type ScTestSession } from "../harness/southernCross";
import { SC_TACTS_IN_FRAME } from "@emu/machines/southernCross/scMachineInfo";

/*
 * The milestone (a) hardware-rule probes (`dev/plans/SOUTHERN_CROSS_PLAN.md` §8, §9): small machine-code
 * programs run on the real core, pinning the memory map, the open bus, the I/O decoder and its mirrors,
 * the latches' strobes, and what the two resets keep (D8). Each program ends in `JR $` and leaves its
 * results in RAM at RESULTS. The facts and their sources are `dev/research/southern-cross/README.md`.
 */

const CODE = 0x2800;
const RESULTS = 0x2900;

/** Hand-assembled Z80, enough for the probes */
const z = {
  ldA: (n: number) => [0x3e, n],
  ldBC: (n: number) => [0x01, n & 0xff, n >> 8],
  ldMemA: (a: number) => [0x32, a & 0xff, a >> 8],
  ldAMem: (a: number) => [0x3a, a & 0xff, a >> 8],
  inA: (port: number) => [0xdb, port],
  outA: (port: number) => [0xd3, port],
  outCA: () => [0xed, 0x79],
  inAC: () => [0xed, 0x78],
  loop: () => [0x18, 0xfe]
};

/** Puts the program at CODE, jumps there and runs to its closing `JR $` */
function run(s: ScTestSession, ...parts: number[][]): ScTestSession {
  const code = parts.flat();
  const end = CODE + code.length;
  s.poke(CODE, [...code, ...z.loop()]);
  s.machine.pc = CODE;
  return s.runTo(end, { maxFrames: 5 });
}

describe("Southern Cross skeleton: timing", () => {
  it("runs at 4 MHz with a 20 ms frame of 80,000 T", async () => {
    const s = await createScSession();
    expect(s.wasm.scGetBaseClockFrequency()).toBe(4_000_000);
    expect(s.wasm.scGetTactsInFrame()).toBe(SC_TACTS_IN_FRAME);
    expect(SC_TACTS_IN_FRAME).toBe(80_000);
    const before = s.wasm.scGetTacts();
    s.runFrames(10);
    const elapsed = (s.wasm.scGetTacts() - before) >>> 0;
    // --- A frame ends on the first instruction past its last T-state: at most one instruction over
    expect(elapsed).toBeGreaterThanOrEqual(10 * SC_TACTS_IN_FRAME);
    expect(elapsed).toBeLessThan(10 * SC_TACTS_IN_FRAME + 30);
  });
});

describe("Southern Cross skeleton: memory map", () => {
  it("ignores CPU writes to the ROM and keeps RAM at 2000h-3FFFh", async () => {
    const s = await createScSession();
    const romByte = s.peek(0x0100);
    run(
      s,
      z.ldA(romByte ^ 0xff), z.ldMemA(0x0100), z.ldAMem(0x0100), z.ldMemA(RESULTS),
      z.ldA(0xa5), z.ldMemA(0x2000), z.ldAMem(0x2000), z.ldMemA(RESULTS + 1),
      z.ldA(0x5a), z.ldMemA(0x3fff), z.ldAMem(0x3fff), z.ldMemA(RESULTS + 2)
    );
    expect(s.peek(RESULTS)).toBe(romByte);
    expect(s.peek(RESULTS + 1)).toBe(0xa5);
    expect(s.peek(RESULTS + 2)).toBe(0x5a);
  });

  it("reads the open bus (FFh) at 4000h-FFFFh, with no mirror of the RAM, and loses writes there", async () => {
    const s = await createScSession();
    run(
      s,
      z.ldA(0x12), z.ldMemA(0x2345), // --- a mirror would show this at 6345h, A345h, E345h
      z.ldA(0x5a), z.ldMemA(0x4000), z.ldAMem(0x4000), z.ldMemA(RESULTS),
      z.ldAMem(0x6345), z.ldMemA(RESULTS + 1),
      z.ldAMem(0xa345), z.ldMemA(RESULTS + 2),
      z.ldAMem(0xffff), z.ldMemA(RESULTS + 3)
    );
    expect([0, 1, 2, 3].map((i) => s.peek(RESULTS + i))).toEqual([0xff, 0xff, 0xff, 0xff]);
  });
});

describe("Southern Cross skeleton: I/O decoder and latches", () => {
  it("latches 84h and 85h on OUT", async () => {
    const s = await createScSession();
    run(s, z.ldA(0x6d), z.outA(0x84), z.ldA(0x21), z.outA(0x85));
    expect(s.segmentLatch).toBe(0x6d);
    expect(s.scanLatch).toBe(0x21);
  });

  it("mirrors the ports across 80h-BFh at any upper byte (A0-A2, A6 and A7 decoded)", async () => {
    const s = await createScSession();
    run(s, z.ldA(0x11), z.outA(0x8c)); // --- 8Ch: A3 set
    expect(s.segmentLatch).toBe(0x11);
    run(s, z.ldA(0x22), z.outA(0xbc)); // --- BCh: A3-A5 set
    expect(s.segmentLatch).toBe(0x22);
    run(s, z.ldBC(0xff84), z.ldA(0x33), z.outCA()); // --- upper byte FFh
    expect(s.segmentLatch).toBe(0x33);
    run(s, z.ldA(0x44), z.outA(0xfd)); // --- FDh: A6 set, not decoded as 85h
    expect(s.scanLatch).toBe(0);
    run(s, z.ldA(0x55), z.outA(0x05)); // --- 05h: A7 clear
    expect(s.scanLatch).toBe(0);
    run(s, z.ldA(0x66), z.outA(0xbd)); // --- BDh: 85h's mirror
    expect(s.scanLatch).toBe(0x66);
  });

  it("strobes a latch on IN as well, latching the open bus (the decoder has no /RD or /WR)", async () => {
    const s = await createScSession();
    run(s, z.ldA(0x12), z.outA(0x84), z.ldA(0x34), z.outA(0x85));
    run(s, z.inA(0x84), z.ldMemA(RESULTS), z.inA(0x85), z.ldMemA(RESULTS + 1));
    expect(s.segmentLatch).toBe(0xff);
    expect(s.scanLatch).toBe(0xff);
    expect(s.peek(RESULTS)).toBe(0xff);
    expect(s.peek(RESULTS + 1)).toBe(0xff);
  });

  it("reads the keypad buffer at 86h: no key, the pull-up on bit 6 and RX idle on bit 7", async () => {
    const s = await createScSession();
    run(s, z.inA(0x86), z.ldMemA(RESULTS), z.inA(0xbe), z.ldMemA(RESULTS + 1));
    expect(s.peek(RESULTS)).toBe(0xc0);
    expect(s.peek(RESULTS + 1)).toBe(0xc0);
  });

  it("stores nothing on a write to 86h and reads the open bus at the strobe-only ports", async () => {
    const s = await createScSession();
    run(
      s,
      z.ldA(0x00), z.outA(0x86), z.inA(0x86), z.ldMemA(RESULTS),
      z.inA(0x80), z.ldMemA(RESULTS + 1),
      z.inA(0x83), z.ldMemA(RESULTS + 2),
      z.inA(0x87), z.ldMemA(RESULTS + 3),
      z.inA(0x00), z.ldMemA(RESULTS + 4)
    );
    expect([0, 1, 2, 3, 4].map((i) => s.peek(RESULTS + i))).toEqual([0xc0, 0xff, 0xff, 0xff, 0xff]);
  });

  it("raises no interrupt: IM 1 with interrupts on runs a whole frame of HALT", async () => {
    const s = await createScSession();
    s.poke(CODE, [0xed, 0x56, 0xfb, 0x76]); // --- IM 1, EI, HALT
    s.machine.pc = CODE;
    s.runFrames(3);
    expect(s.machine.pc).toBe(CODE + 3);
    expect(s.wasm.scGetCpuHalted()).toBe(1);
  });
});

describe("Southern Cross skeleton: resets (D8)", () => {
  it("the RESET key keeps the RAM and the segment latch, clears the scan latch and restarts at 0000h", async () => {
    const s = await createScSession();
    run(s, z.ldA(0x6d), z.outA(0x84), z.ldA(0x21), z.outA(0x85), z.ldA(0x99), z.ldMemA(RESULTS));
    s.machine.reset();
    expect(s.machine.pc).toBe(0);
    expect(s.segmentLatch).toBe(0x6d);
    expect(s.scanLatch).toBe(0);
    expect(s.peek(RESULTS)).toBe(0x99);
  });

  it("power-on clears the RAM and both latches", async () => {
    const s = await createScSession();
    run(s, z.ldA(0x6d), z.outA(0x84), z.ldA(0x21), z.outA(0x85), z.ldA(0x99), z.ldMemA(RESULTS));
    s.machine.hardReset();
    expect(s.machine.pc).toBe(0);
    expect(s.segmentLatch).toBe(0);
    expect(s.scanLatch).toBe(0);
    expect(s.peek(RESULTS)).toBe(0);
    expect(s.peek(0x0000)).toBe(0xc3); // --- the ROM stays
  });
});
