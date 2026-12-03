import { describe, expect, it } from "vitest";

import {
  C64_PARTITION_BASIC,
  C64_PARTITION_COLOR,
  C64_PARTITION_KERNAL,
  C64_PARTITION_RAM
} from "@common/commodore/c64Partitions";
import { historyContextDecoder } from "@common/history/contexts";
import { HistoryKind } from "@common/history/historyRecord";
import { profileLayoutOf } from "@common/profile/layouts";
import { profileOffsetOf } from "@common/profile/layouts/profileLayout";
import { PF_CODE, PF_EXECUTED, PF_INTERRUPT, PF_READ, PF_WRITTEN } from "@common/profile/profileTypes";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { m6502HistoryExports } from "@emu/machines/history/WasmHistoryReader";
import { HistoryPositionPort } from "@emu/machines/reverse/timelinePosition";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";
import { historyInfoOf, historyOf } from "../harness/historySupport";
import { expectSameBytes } from "../expectBytes";

/*
 * The C64's execution history and access profile (`dev/plans/commodore/IDE_INTEGRATION.md` step 7f): the 6502
 * recorder (`m6502-history.c`) and the shared profile (`z80-profile.c`) in the C64 core, read through the
 * machine's own sources as the IDE reads them. The bare machine's tests (`test/m6502-hw/`) cover the recorder's
 * and the profile's 6502 logic; here: the C64's map in the context and in the profile's offsets, the frame
 * position, the stop target in the host frame, and that neither changes what the machine does.
 */

/**
 * At $C000: banks BASIC out and reads $A000 (RAM), banks it in and reads $A000 (BASIC), writes the colour RAM,
 * calls a subroutine, loops
 */
const PROGRAM = [
  0xa9, 0x36, 0x85, 0x01, // LDA #$36 / STA $01: BASIC out
  0xad, 0x00, 0xa0, // LDA $A000
  0xa9, 0x37, 0x85, 0x01, // LDA #$37 / STA $01: BASIC in
  0xad, 0x00, 0xa0, // LDA $A000
  0x8d, 0x00, 0xd8, // STA $D800
  0x20, 0x20, 0xc0, // JSR $C020
  0x4c, 0x00, 0xc0 // JMP $C000
];
const SUBROUTINE = [0xee, 0x00, 0xc1, 0x60]; // $C020: INC $C100 / RTS

async function running(): Promise<C64WasmV2Machine> {
  const m = bootMachineToBasic(await createC64Machine());
  PROGRAM.forEach((byte, i) => m.doWriteMemory(0xc000 + i, byte));
  SUBROUTINE.forEach((byte, i) => m.doWriteMemory(0xc020 + i, byte));
  m.pc = 0xc000;
  return m;
}

function step(m: C64WasmV2Machine, count: number): void {
  for (let i = 0; i < count; i++) m.runtime!.exports.c64ExecuteInstruction();
}

function frames(m: C64WasmV2Machine, count: number): void {
  for (let i = 0; i < count; i++) m.executeMachineFrame();
}

describe("C64 execution history", () => {
  it("records the C64's instructions with its registers and its map in the context", async () => {
    const m = await running();
    m.p |= 0x04; // --- no IRQ between the steps
    m.setHistoryEnabled(true);
    step(m, 8);
    const info = historyInfoOf(m);
    expect(info.cpu).toBe("m6502");
    expect(info.count).toBe(8);
    const r = historyOf(m);
    expect(r.map((x) => x.regs.pc)).toEqual([0xc000, 0xc002, 0xc004, 0xc007, 0xc009, 0xc00b, 0xc00e, 0xc011]);
    expect(r.every((x) => x.kind === HistoryKind.Instruction)).toBe(true);
    expect(r[1].m6502).toMatchObject({ a: 0x36 });
    expect(r[2].bytes.slice(0, 3)).toEqual([0xad, 0x00, 0xa0]);
    // --- What $A000 read when each LDA ran: RAM with BASIC banked out, then BASIC
    const decoder = historyContextDecoder("c64")!;
    expect(decoder.frameTactUnit).toBe("cycles");
    expect(decoder.partitionFor(r[2].context, 0xa000)).toBe(C64_PARTITION_RAM);
    expect(decoder.partitionFor(r[5].context, 0xa000)).toBe(C64_PARTITION_BASIC);
    expect(decoder.partitionFor(r[5].context, 0xe000)).toBe(C64_PARTITION_KERNAL);
    expect(decoder.partitionFor(r[5].context, 0xd800)).toBe(C64_PARTITION_COLOR);
    expect(decoder.partitionFor(r[5].context, 0xd000)).toBeUndefined();
    expect(decoder.describe(r[5].context, { 1: "BASIC", 2: "KERNAL" })).toBe("C64 [$A000 BASIC, $D000 I/O, $E000 KERNAL]");
  });

  it("records the frame and the position in it, and the KERNAL's interrupt as an IRQ record", async () => {
    const m = await running();
    m.setHistoryEnabled(true);
    frames(m, 2);
    const r = historyOf(m);
    const x = m.runtime!.exports;
    // --- The newest record is from the frame that just ended, or from the one that just started (the host
    // --- frame finishes the instruction the frame ended in)
    expect(r[r.length - 1].frame).toBeGreaterThanOrEqual(x.c64GetFrames() - 1);
    expect(r[r.length - 1].frame).toBeLessThanOrEqual(x.c64GetFrames());
    expect(r.every((record) => record.frameTact < x.c64GetFrameCycles())).toBe(true);
    // --- CIA1's timer interrupt: an IRQ record, then the KERNAL's handler ($FF48)
    const irq = r.findIndex((record) => record.kind === HistoryKind.Int);
    expect(irq).toBeGreaterThan(0);
    expect(r[irq + 1].regs.pc).toBe(0xff48);
  });

  it("records nothing while it is off", async () => {
    const m = await running();
    frames(m, 2);
    expect(historyInfoOf(m).count).toBe(0);
  });

  it("stops the host frame at an armed position, on an instruction boundary", async () => {
    const m = await running();
    m.setHistoryEnabled(true);
    const saved = m.saveMachineState();
    const port = new HistoryPositionPort(m6502HistoryExports(m.runtime!.exports as never));
    const start = port.position;
    frames(m, 3);
    const records = historyOf(m);
    // --- A point inside the second frame, and the registers the CPU had there
    const target = records[Math.floor(records.length / 2)];
    const after = records[Math.floor(records.length / 2) + 1];
    m.loadMachineState(saved);
    port.moveTo({ position: start });
    port.setTarget({ sequence: target.sequence, sub: 1, phase: 0 });
    let calls = 0;
    while (!port.targetReached && calls < 10) {
      m.runtime!.exports.c64ExecuteHostFrame();
      calls++;
    }
    port.clearTarget();
    expect(calls).toBe(2);
    expect(port.position).toEqual({ sequence: target.sequence, sub: 1, phase: 0 });
    expect([m.pc, m.a, m.x, m.y, m.s, m.p]).toEqual([
      after.regs.pc,
      after.m6502!.a,
      after.m6502!.x,
      after.m6502!.y,
      after.m6502!.s,
      after.m6502!.p
    ]);
  });
});

describe("C64 access profile", () => {
  it("names the bytes by what the CPU reached: RAM, BASIC, KERNAL, colour RAM", async () => {
    const m = await running();
    m.setProfiling(true, true);
    frames(m, 2);
    const layout = profileLayoutOf("c64")!;
    const flags = m.readProfileFlags(0, layout.flagBytes)!;
    const at = (partition: number | undefined, address: number) => flags[profileOffsetOf(layout, partition, address)!];
    expect(at(undefined, 0xc000) & (PF_EXECUTED | PF_CODE)).toBe(PF_EXECUTED | PF_CODE);
    expect(at(C64_PARTITION_RAM, 0xa000) & PF_READ).toBe(PF_READ);
    expect(at(C64_PARTITION_BASIC, 0xa000) & PF_READ).toBe(PF_READ);
    expect(at(C64_PARTITION_COLOR, 0xd800) & PF_WRITTEN).toBe(PF_WRITTEN);
    expect(at(C64_PARTITION_RAM, 0xc100) & (PF_READ | PF_WRITTEN)).toBe(PF_READ | PF_WRITTEN);
    // --- The KERNAL's interrupt handler runs in an interrupt service
    expect(at(C64_PARTITION_KERNAL, 0xff48) & (PF_EXECUTED | PF_INTERRUPT)).toBe(PF_EXECUTED | PF_INTERRUPT);
    expect(m.getProfileInfo()!.instructions).toBeGreaterThan(5_000);
  });

  it("follows JSR/RTS in the call tracker", async () => {
    const m = await running();
    m.setProfiling(true, true);
    m.setProfileCalls(true);
    frames(m, 2);
    const edge = m.readProfileEdges()!.find((e) => e.callee === 0xc020);
    expect(edge).toBeDefined();
    expect(edge!.calls).toBeGreaterThan(100);
  });

  it("neither changes the machine: a run with the history and the profile on ends in the plain run's state", async () => {
    const a = await running();
    const b = await running();
    a.setHistoryEnabled(true);
    a.setProfiling(true, true);
    a.setProfileCalls(true);
    frames(a, 10);
    frames(b, 10);
    expect([a.pc, a.tacts]).toEqual([b.pc, b.tacts]);
    expectSameBytes(a.saveMachineState().image, b.saveMachineState().image, "the images");
  });
});
