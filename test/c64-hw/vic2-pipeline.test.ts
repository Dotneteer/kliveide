import { describe, expect, it } from "vitest";

import { createC64Session, createTestRomSession, program, storeRoutine, stores, VIC2_CHIPS, type C64Session } from "../harness/c64";

/*
 * The VIC-II's revisions and pixel pipeline (`dev/plans/commodore/C64.md` §4, Phase 4b): the timing of
 * every chip, when a register write reaches the pixels (VIC-II §3.7), the AEC prefetch's bus byte (the FLI
 * bug, VIC-II §2.1), the light pen (VIC-II §5.3). Run on Klive's test ROM unless a test boots the KERNAL.
 */

const BACKGROUND = 6;

/** Text mode on a blank screen (bank 0, the screen at $0400), then `STA address` from the store routine */
function storeSession(address: number, value: number, chip?: number, setup: [number, number][] = []): C64Session {
  const c64 = createTestRomSession(program(...stores([0xd011, 0x1b], [0xd018, 0x14], [0xd021, BACKGROUND], ...setup), 0xa9, value), {
    extra: [storeRoutine([0x8d, address & 0xff, address >> 8])],
    chip
  });
  c64.poke(0x0400, new Array(1000).fill(0x20));
  c64.colorRam.fill(1);
  c64.runFrames(1);
  return c64;
}

describe("The VIC-II revisions", () => {
  it.each([
    ["6569", 63, 312, 985_249],
    ["8565", 63, 312, 985_249],
    ["6569R1", 63, 312, 985_249],
    ["6567R8", 65, 263, 1_022_727],
    ["8562", 65, 263, 1_022_727],
    ["6567R56A", 64, 262, 1_022_727],
    ["6572", 65, 312, 1_023_445]
  ] as const)("%s has %i cycles × %i lines and boots to READY", (chip, cycles, lines, hz) => {
    const c64 = createC64Session(VIC2_CHIPS[chip]);
    expect(c64.x.c64GetFrameCycles()).toBe(cycles * lines);
    expect(c64.x.c64GetCpuHz()).toBe(hz);
    c64.bootToBasic();
    expect(c64.screenText().join("\n")).toContain("READY.");
  });
});

describe("Register writes in the pixel pipeline (VIC-II §3.7)", () => {
  /*
   * A write in phi2 of cycle 30 reaches the group of 8 pixels that starts at pixel 4 of cycle 30 (the half
   * output during phi2) and ends at pixel 3 of cycle 31; the apply points count in that group (the VICE
   * testprogs' colour and sprite splits place it there). Line 100 is no badline (YSCROLL 3), so nothing holds
   * the CPU before the store.
   */
  const group = (c64: C64Session) => [...c64.cyclePixels(100, 30), ...c64.cyclePixels(100, 31)];
  const b = BACKGROUND;

  it("shows a $D021 write from group pixel 1 on NMOS chips", () => {
    const c64 = storeSession(0xd021, 2).storeIn(100, 30).runCycles(1);
    expect(group(c64)).toEqual([b, b, b, b, b, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  });

  it("shows the grey dot (colour $F) at group pixel 0 on HMOS chips", () => {
    const c64 = storeSession(0xd021, 2, VIC2_CHIPS["8565"]).storeIn(100, 30).runCycles(1);
    expect(group(c64)).toEqual([b, b, b, b, 15, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  });

  /*
   * ECM with MCM is an invalid mode: black (VIC-II §3.3). (BMM would also move the g-access, which on NMOS
   * chips takes the new $D011 at once, so the pixels would show other data.) Colour RAM holds 1, so MCM
   * alone still draws hires characters: a space is background.
   */
  it("takes a rising $D011 mode bit at group pixel 4 on NMOS chips", () => {
    const c64 = storeSession(0xd011, 0x5b, undefined, [[0xd016, 0xd8]]).storeIn(100, 30).runCycles(1);
    expect(group(c64)).toEqual([b, b, b, b, b, b, b, b, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("takes a falling $D011 mode bit at group pixel 6 on NMOS chips", () => {
    const c64 = storeSession(0xd011, 0x1b, undefined, [[0xd016, 0xd8], [0xd011, 0x5b]]).storeIn(100, 30).runCycles(1);
    expect(group(c64)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, b, b, b, b, b, b]);
  });

  /* (HMOS chips take the whole $D011 after the write's group, from the next group's pixel 0: VICE
     vicii-draw-cycle.c; the testprogs' videomode on the 8565) */
  it("takes the whole $D011 from the next group on HMOS chips", () => {
    const c64 = storeSession(0xd011, 0x5b, VIC2_CHIPS["8565"], [[0xd016, 0xd8]]).storeIn(100, 30).runCycles(2);
    // --- The write's group is cycle 30's pixels 4-7 and cycle 31's 0-3; the next starts at cycle 31's pixel 4
    expect([...c64.cyclePixels(100, 31), ...c64.cyclePixels(100, 32)]).toEqual([
      b, b, b, b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
    ]);
  });
});

describe("The AEC prefetch (VIC-II §2.1)", () => {
  /*
   * A badline forced in cycle 20 of line 100 ($D011's YSCROLL set to 100 & 7): BA falls in cycle 21, so the
   * c-accesses of cycles 21-23 happen with AEC still high. They read $FF, with the colour from the CPU's
   * data bus: the CPU, held by RDY, keeps reading the opcode after the store, JMP ($4C).
   */
  it("reads $FF and the CPU bus's low nibble in the first three c-accesses (the FLI bug)", () => {
    const c64 = storeSession(0xd011, 0x1c).storeIn(100, 20);
    c64.runCycles(10);
    expect([6, 7, 8].map(i => c64.matrix(i))).toEqual([0xcff, 0xcff, 0xcff]);
    expect(c64.matrix(9)).toBe(0x120); // --- AEC low: the screen's space in colour 1
  });
});

describe("DMA delay (VIC-II §3.14.6)", () => {
  /*
   * Line $31 is in idle state ($D011 = $1B: the first badline is $33). A badline forced there in cycle 20
   * ($D011's YSCROLL set to 1) ends idle state, but the g-access sees display state only from the next cycle,
   * so the first c-access stores at VMLI 0 and the characters line up from there: the three AEC-high
   * c-accesses at 0-2 ($FF and the CPU bus's nibble), the screen from 3 (the testprogs' dmadelay)
   */
  it("stores the first character of a badline forced in idle state at VMLI 0", () => {
    const c64 = storeSession(0xd011, 0x19).storeIn(0x31, 20);
    c64.runCycles(10);
    expect([0, 1, 2].map(i => c64.matrix(i) & 0xff)).toEqual([0xff, 0xff, 0xff]);
    expect(c64.matrix(3)).toBe(0x120);
  });
});

describe("The light pen (VIC-II §5.3)", () => {
  /* CIA1 drives PB4 (DDR bit 4 set); the store routine writes $DC01 */
  function lightPenSession(value: number, chip?: number): C64Session {
    return storeSession(0xdc01, value, chip, [
      [0xdc01, 0x10],
      [0xdc03, 0x10]
    ]);
  }

  /* The latch is in the cycle after the edge, with that cycle's X and line */
  it("latches X at the end of the trigger cycle, halved, and the line (Bauer: cycle 20 gives $1E)", () => {
    const c64 = lightPenSession(0x00).storeIn(100, 20);
    expect(c64.peek(0xd019) & 0x08).toBe(0);
    c64.runCycles(1);
    expect(c64.peek(0xd013)).toBe(0x1e);
    expect(c64.peek(0xd014)).toBe(100);
    expect(c64.peek(0xd019) & 0x08).toBe(0x08);
  });

  it("triggers once a frame, and again at the start of the next frame while held low", () => {
    const c64 = lightPenSession(0x00).storeIn(100, 20);
    c64.runCycles(1);
    // --- A second edge in the same frame is ignored
    c64.poke(0x0002, 0);
    c64.x.c64SetLightPen(1);
    c64.x.c64SetLightPen(0);
    c64.runCycles(1);
    expect(c64.peek(0xd014)).toBe(100);
    // --- Line 0, cycle 2: a fixed X, $D1 on the 63-cycle chips (split-tests/lightpen's dumps)
    while (c64.raster.line !== 1) c64.runCycles(1);
    expect(c64.peek(0xd014)).toBe(0);
    expect(c64.peek(0xd013)).toBe(0xd1);
  });

  it("raises no IRQ for a trigger on the old chips, only for the frame-start re-trigger", () => {
    const c64 = lightPenSession(0x00, VIC2_CHIPS["6569R1"]).storeIn(100, 20);
    c64.runCycles(1);
    expect(c64.peek(0xd014)).toBe(100);
    expect(c64.peek(0xd019) & 0x08).toBe(0);
    while (c64.raster.line !== 1) c64.runCycles(1);
    expect(c64.peek(0xd019) & 0x08).toBe(0x08);
  });

  it("is pulled by the light-pen input as well as by CIA1", () => {
    const c64 = storeSession(0xd020, 0);
    while (c64.raster.line !== 150) c64.runCycles(1);
    c64.x.c64SetLightPen(1);
    c64.runCycles(1);
    expect(c64.peek(0xd014)).toBe(150);
    expect(c64.peek(0xd019) & 0x08).toBe(0x08);
  });

  /* (split-tests/lightpen: an edge in cycle 63 of line 310 latches line 311, one after it none) */
  it("takes an edge in the frame's last line only in its first cycle", () => {
    expect(lightPenSession(0x00).storeIn(310, 20).runCycles(1).peek(0xd014)).toBe(310 & 0xff);
    const late = storeSession(0xd020, 0);
    while (!(late.raster.line === 311 && late.raster.cycle === 20)) late.runCycles(1);
    late.x.c64SetLightPen(1);
    late.runCycles(2);
    expect(late.peek(0xd019) & 0x08).toBe(0);
  });

  it("latches one less in $D013 on the HMOS chips", () => {
    const c64 = lightPenSession(0x00, VIC2_CHIPS["8565"]).storeIn(100, 20);
    c64.runCycles(1);
    expect(c64.peek(0xd013)).toBe(0x1d);
  });
});
