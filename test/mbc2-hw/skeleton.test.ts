import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { exportNamesOf } from "./support";
import { createMbc2Session, REPO_ROOT } from "../harness/mbc2";
import { mbc2WasmV2RequiredExports } from "@emu/machines/mbc2/wasm/Mbc2WasmV2Loader";
import { MBC2_PARTITION_COMMON } from "@emu/machines/mbc2/mbc2Partitions";

/** The Z80-MBC2 as a whole: the exports, the boot, the memory banks, the buttons and the debugger. */

/** Echoes every character it receives: IN SERIAL RX, then SERIAL TX */
const ECHO = `
  .org 0
Start:
  ld sp,8000h
Loop:
  in a,(1)
  cp 0ffh
  jr z,Loop
  ld b,a
  ld a,1
  out (1),a
  ld a,b
  out (0),a
  jr Loop
`;

describe("Z80-MBC2: the core", () => {
  it("has every export the machine needs", async () => {
    const s = await createMbc2Session();
    const names = exportNamesOf(s.machine.wasmV2Runtime!.module);
    expect(mbc2WasmV2RequiredExports.filter((name) => !names.has(name))).toEqual([]);
  });

  it("has a 20 ms frame at both clocks", async () => {
    const slow = await createMbc2Session();
    expect([slow.machine.baseClockFrequency, slow.machine.tactsInFrame]).toEqual([4_000_000, 80_000]);
    const fast = await createMbc2Session({ clock: 8_000_000 });
    expect([fast.machine.baseClockFrequency, fast.machine.tactsInFrame]).toEqual([8_000_000, 160_000]);
  });
});

describe("Z80-MBC2: the boot", () => {
  it("holds the Z80 in reset while there is nothing to boot, and time goes on", async () => {
    const s = await createMbc2Session();
    expect(s.held).toBe(true);
    s.runFrames(5);
    expect(s.machine.pc).toBe(0);
    expect(s.mbc2.GetFrames()).toBe(5);
  });

  it("echoes characters over the serial line", async () => {
    const s = await (await createMbc2Session()).bootSource(ECHO);
    expect(s.held).toBe(false);
    s.runFrames(2).send("Hello, Z80-MBC2!").waitForText("Hello, Z80-MBC2!");
    expect(s.text()).toBe("Hello, Z80-MBC2!");
  });

  it("runs the program of the default project", async () => {
    const source = readFileSync(join(REPO_ROOT, "src/public/project-templates/mbc2/default/code/code.kz80.asm"), "utf8");
    const s = await (await createMbc2Session()).bootSource(source);
    s.waitForText("Hello from the Z80-MBC2!\r\n").send("abc").waitForText("abc");
    expect(s.text()).toBe("Hello from the Z80-MBC2!\r\nabc");
  });

  it("puts JP entry at 0000h when the program starts elsewhere, and none when it starts at 0", async () => {
    const s = await createMbc2Session();
    s.boot([0x18, 0xfe], 0x9000);
    expect([s.peek(0), s.peek(1), s.peek(2)]).toEqual([0xc3, 0x00, 0x90]);
    s.runTo(0x9000);
    s.boot([0x00, 0x18, 0xfd]);
    expect([s.peek(0), s.peek(1), s.peek(2)]).toEqual([0x00, 0x18, 0xfd]);
  });

  it("loads the program again at every RESET, and keeps the rest of the RAM", async () => {
    const s = (await createMbc2Session()).boot([0x18, 0xfe]);
    s.poke(0, [0xaa, 0xbb]).poke(0x9000, 0x5a).runFrames(1);
    s.pressReset();
    expect([s.peek(0), s.peek(1), s.peek(0x9000)]).toEqual([0x18, 0xfe, 0x5a]);
    expect(s.machine.pc).toBe(0);
  });

  it("holds the Z80 again when the program is taken away", async () => {
    const s = (await createMbc2Session()).boot([0x18, 0xfe]);
    s.machine.setBootProgram([], 0);
    s.pressReset();
    expect(s.held).toBe(true);
  });
});

describe("Z80-MBC2: the memory", () => {
  it("shows the OS bank at 0000h-7FFFh and the common bank above it", async () => {
    // --- Runs at 9000h: writes the bank's number + 10h at 1000h in each OS bank, then selects bank 1; bank 3 is refused
    const s = await (await createMbc2Session()).bootSource(`
  .org 9000h
Start:
  ld c,0
Next:
  ld a,0dh
  out (1),a
  ld a,c
  out (0),a
  add a,10h
  ld (1000h),a
  inc c
  ld a,c
  cp 3
  jr nz,Next
  ld a,0dh
  out (1),a
  ld a,1
  out (0),a
  ld a,0dh
  out (1),a
  ld a,3
  out (0),a
Done:
  jr Done
`);
    s.runFrames(2);
    const m = s.machine;
    expect(m.getSelectedRamBank()).toBe(1);
    expect(s.peek(0x1000)).toBe(0x11);
    expect([0, 1, 2].map((p) => m.getMemoryPartition(p)[0x1000])).toEqual([0x10, 0x11, 0x12]);
    expect(m.getMemoryPartition(MBC2_PARTITION_COMMON)[0x1000]).toBe(0x0e);
    expect([m.getPartition(0x7fff), m.getPartition(0x8000)]).toEqual([1, MBC2_PARTITION_COMMON]);
    expect(m.getCurrentPartitionLabels()).toEqual(["1", "1", "1", "1", "C", "C", "C", "C"]);
    expect([m.parsePartitionLabel("c"), m.parsePartitionLabel("2"), m.parsePartitionLabel("3")]).toEqual([3, 2, undefined]);
  });

  it("goes back to OS bank 0 at a RESET", async () => {
    const s = await (await createMbc2Session()).bootSource("  .org 9000h\n  ld a,0dh\n  out (1),a\n  ld a,2\n  out (0),a\n  jr $\n");
    s.runFrames(1);
    expect(s.machine.getSelectedRamBank()).toBe(2);
    s.pressReset();
    expect(s.machine.getSelectedRamBank()).toBe(0);
  });
});

describe("Z80-MBC2: the debugger", () => {
  it("stops at a breakpoint and steps over", async () => {
    const s = await (await createMbc2Session()).bootSource(ECHO);
    s.breakpoint(0x0009); // ld b,a
    s.send("Q");
    expect(s.debug("continue")).toBe(0x0009);
    expect(s.machine.af >> 8).toBe(0x51);
    expect(s.debug("stepOver")).toBe(0x000a);
  });

  it("saves and restores its state", async () => {
    const s = await (await createMbc2Session()).bootSource(ECHO);
    s.runFrames(3);
    const state = s.machine.saveMachineState();
    s.send("x").waitForText("x");
    s.poke(0, 0x76).runFrames(2);
    s.machine.loadMachineState(state);
    expect(s.peek(0)).toBe(0x31);
    s.clearText().send("y").waitForText("y");
    expect(s.text()).toBe("y");
  });
});
