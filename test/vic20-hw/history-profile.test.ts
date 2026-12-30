import { describe, expect, it } from "vitest";

import {
  VIC20_PARTITION_BASIC,
  VIC20_PARTITION_CHAR,
  VIC20_PARTITION_COLOR,
  VIC20_PARTITION_KERNAL,
  VIC20_PARTITION_RAM
} from "@common/commodore/vic20Partitions";
import { MC_VIC20_RAM } from "@common/machines/constants";
import { historyContextDecoder } from "@common/history/contexts";
import { HistoryKind } from "@common/history/historyRecord";
import { profileLayoutOf } from "@common/profile/layouts";
import { isProfileRom, profileLocationOf, profileOffsetOf } from "@common/profile/layouts/profileLayout";
import { PF_CODE, PF_EXECUTED, PF_INTERRUPT, PF_READ, PF_WRITTEN } from "@common/profile/profileTypes";
import { MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { VIC20_RAM_3K, VIC20_RAM_BLK1 } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { m6502HistoryExports } from "@emu/machines/history/WasmHistoryReader";
import { HistoryPositionPort } from "@emu/machines/reverse/timelinePosition";

import { bootMachineToBasic, createVic20Machine, machineImage, runMachineFrames as frames } from "../harness/vic20/machine";
import { historyInfoOf, historyOf } from "../harness/historySupport";
import { expectSameBytes } from "../expectBytes";

/*
 * The VIC-20's execution history and access profile (`dev/plans/commodore/VIC20.md` step 9j), read through the machine's own
 * sources as the IDE reads them. The recorder's and the profile's 6502 logic is tested in `test/m6502-hw/`; here: this
 * machine's map in the context and in the profile's offsets, the stop target in the host frame, and that neither
 * changes what the machine does.
 */

/** At $1400, free on the unexpanded machine: reads BASIC and the character ROM, writes the colour RAM, calls, loops */
const PROGRAM = [
  0xad, 0x00, 0xc0, // LDA $C000
  0xad, 0x00, 0x80, // LDA $8000
  0x8d, 0x00, 0x94, // STA $9400
  0x20, 0x20, 0x14, // JSR $1420
  0x4c, 0x00, 0x14 // JMP $1400
];
const SUBROUTINE = [0xee, 0x00, 0x15, 0x60]; // $1420: INC $1500 / RTS

async function running(config = {}): Promise<Vic20WasmV2Machine> {
  const m = bootMachineToBasic(await createVic20Machine(config));
  PROGRAM.forEach((byte, i) => m.doWriteMemory(0x1400 + i, byte));
  SUBROUTINE.forEach((byte, i) => m.doWriteMemory(0x1420 + i, byte));
  m.pc = 0x1400;
  return m;
}

function step(m: Vic20WasmV2Machine, count: number): void {
  for (let i = 0; i < count; i++) m.runtime!.exports.vic20ExecuteInstruction();
}

describe("VIC-20 execution history", () => {
  const decoder = historyContextDecoder("vic20")!;

  it("records the instructions with their registers and the map", async () => {
    const m = await running();
    m.p |= 0x04; // --- no IRQ between the steps
    m.setHistoryEnabled(true);
    step(m, 6);
    expect(historyInfoOf(m)).toMatchObject({ cpu: "m6502", count: 6 });
    const r = historyOf(m);
    expect(r.map((x) => x.regs.pc)).toEqual([0x1400, 0x1403, 0x1406, 0x1409, 0x1420, 0x1423]);
    expect(r[1].m6502).toMatchObject({ a: m.doReadMemory(0xc000) });
    expect(r[2].bytes.slice(0, 3)).toEqual([0x8d, 0x00, 0x94]);
    expect(decoder.frameTactUnit).toBe("cycles");
    const of = (address: number) => decoder.partitionFor(r[0].context, address);
    expect([0x0000, 0x03ff, 0x1000, 0x1fff].map(of)).toEqual(Array(4).fill(VIC20_PARTITION_RAM));
    expect([0x8000, 0x9400, 0x97ff, 0xc000, 0xe000].map(of)).toEqual([
      VIC20_PARTITION_CHAR,
      VIC20_PARTITION_COLOR,
      VIC20_PARTITION_COLOR,
      VIC20_PARTITION_BASIC,
      VIC20_PARTITION_KERNAL
    ]);
    // --- The empty expansion port and the I/O
    expect([0x0400, 0x2000, 0x7fff, 0xa000, 0x9000, 0x9110, 0x9800].map(of)).toEqual(Array(7).fill(undefined));
    expect(decoder.describe(r[0].context, {})).toBe("VIC-20");
  });

  it("keeps the RAM expansion and the cartridge with each record", async () => {
    const m = await createVic20Machine({ [MC_VIC20_RAM]: VIC20_RAM_3K | VIC20_RAM_BLK1 });
    m.setMachineProperty(MEDIA_VIC20_CARTRIDGE, { name: "", chips: [{ address: 0xa000, data: new Uint8Array(0x2000) }] });
    m.hardReset();
    m.setHistoryEnabled(true);
    step(m, 1);
    const { context } = historyOf(m)[0];
    expect([0x0400, 0x2000, 0x4000, 0xa000].map((a) => decoder.partitionFor(context, a))).toEqual([
      VIC20_PARTITION_RAM,
      VIC20_PARTITION_RAM,
      undefined,
      undefined
    ]);
    expect(decoder.describe(context, {})).toBe("VIC-20 [+11K RAM, cartridge $A000]");
  });

  it("records the position in the frame, and the KERNAL's interrupt as an IRQ record", async () => {
    const m = await running();
    frames(m, 1);
    expect(historyInfoOf(m).count).toBe(0); // --- off
    m.setHistoryEnabled(true);
    frames(m, 2);
    const r = historyOf(m);
    const x = m.runtime!.exports;
    expect(r[r.length - 1].frame).toBeGreaterThanOrEqual(x.vic20GetFrames() - 1);
    expect(r[r.length - 1].frame).toBeLessThanOrEqual(x.vic20GetFrames());
    expect(r.every((record) => record.frameTact < x.vic20GetFrameCycles())).toBe(true);
    const irq = r.findIndex((record) => record.kind === HistoryKind.Int);
    expect(irq).toBeGreaterThan(0);
    // --- The IRQ vector's target in the KERNAL
    expect(r[irq + 1].regs.pc).toBe(m.doReadMemory(0xfffe) | (m.doReadMemory(0xffff) << 8));
  });

  it("stops the host frame at an armed position, on an instruction boundary", async () => {
    const m = await running();
    m.setHistoryEnabled(true);
    const saved = m.saveMachineState();
    const port = new HistoryPositionPort(m6502HistoryExports(m.runtime!.exports as never));
    const start = port.position;
    frames(m, 3);
    const records = historyOf(m);
    const middle = Math.floor(records.length / 2);
    const target = records[middle];
    const after = records[middle + 1];
    m.loadMachineState(saved);
    port.moveTo({ position: start });
    port.setTarget({ sequence: target.sequence, sub: 1, phase: 0 });
    let calls = 0;
    for (; !port.targetReached && calls < 10; calls++) m.runtime!.exports.vic20ExecuteHostFrame();
    port.clearTarget();
    expect(calls).toBe(2);
    expect(port.position).toEqual({ sequence: target.sequence, sub: 1, phase: 0 });
    expect([m.pc, m.a, m.x, m.y, m.s, m.p]).toEqual([
      after.regs.pc,
      ...(["a", "x", "y", "s", "p"] as const).map((name) => after.m6502![name])
    ]);
  });
});

describe("VIC-20 access profile", () => {
  const layout = profileLayoutOf("vic20")!;

  it("names the bytes by the memory they are in", async () => {
    const m = await running();
    m.setProfiling(true, true);
    frames(m, 2);
    const flags = m.readProfileFlags(0, layout.flagBytes)!;
    const at = (partition: number | undefined, address: number) => flags[profileOffsetOf(layout, partition, address)!];
    expect(at(undefined, 0x1400) & (PF_EXECUTED | PF_CODE)).toBe(PF_EXECUTED | PF_CODE);
    expect(at(VIC20_PARTITION_BASIC, 0xc000) & PF_READ).toBe(PF_READ);
    expect(at(VIC20_PARTITION_CHAR, 0x8000) & PF_READ).toBe(PF_READ);
    expect(at(VIC20_PARTITION_COLOR, 0x9400) & PF_WRITTEN).toBe(PF_WRITTEN);
    expect(at(VIC20_PARTITION_RAM, 0x1500) & (PF_READ | PF_WRITTEN)).toBe(PF_READ | PF_WRITTEN);
    // --- The KERNAL's interrupt handler, and no flag on a VIA's register it reads
    expect(at(VIC20_PARTITION_KERNAL, 0xeabf) & (PF_EXECUTED | PF_INTERRUPT)).toBe(PF_EXECUTED | PF_INTERRUPT);
    expect(at(undefined, 0x9124)).toBe(0);
    expect(m.getProfileInfo()!.instructions).toBeGreaterThan(5_000);
  });

  it("names an offset after the ROM or the RAM at that address", () => {
    expect(profileLocationOf(layout, 0xe123)).toEqual({ partition: VIC20_PARTITION_KERNAL, address: 0x123, rom: true });
    expect(profileLocationOf(layout, 0x1400)).toEqual({ partition: VIC20_PARTITION_RAM, address: 0x1400, rom: false });
    expect([0x8000, 0xc000, 0x9400, 0xa000].map((a) => isProfileRom(layout, a))).toEqual([true, true, false, false]);
  });

  it("follows JSR/RTS in the call tracker", async () => {
    const m = await running();
    m.setProfiling(true, true);
    m.setProfileCalls(true);
    frames(m, 2);
    expect(m.readProfileEdges()!.find((e) => e.callee === 0x1420)!.calls).toBeGreaterThan(100);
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
    expectSameBytes(machineImage(a), machineImage(b), "the images");
  });
});
