import { describe, expect, it } from "vitest";

import { classifyFlow } from "@common/history/flowKind";
import { evaluateHistoryCondition } from "@common/history/historyCondition";
import {
  HistoryKind,
  decodeHistoryPage,
  decodeHistoryRecord,
  encodeHistoryRecord,
  type HistoryRecord
} from "@common/history/historyRecord";
import { formatM6502RegisterDiff } from "@common/history/registerDiff";
import { compileCondition } from "@common/utils/breakpoint-condition/condition-checker";
import { WasmHistoryReader, m6502HistoryExports } from "@emu/machines/history/WasmHistoryReader";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * The 6502 execution history (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7 step 7b): the recorder in
 * C (`m6502-history.c`) on the bare machine, read back through the IDE's own reader and decoder, and the
 * readers that interpret 6502 records: flow kinds, the register diff and history conditions.
 */

const NOP = 0xea;

function recording(code: number[], p = FLAG.U | FLAG.I) {
  const m = new BareM6502("nmos");
  m.ram.fill(NOP, 0x0300, 0x0340);
  m.ram[0xfffe] = 0x00;
  m.ram[0xffff] = 0x03;
  m.load(0x0200, code);
  m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p });
  m.x.m6502HistorySetEnabled(1);
  const reader = new WasmHistoryReader(m6502HistoryExports(m.x), "m6502-bare");
  const records = (): HistoryRecord[] => {
    const info = reader.info();
    return decodeHistoryPage(reader.read(info.oldestSequence, info.count));
  };
  return { m, reader, records };
}

describe("The 6502 history recorder", () => {
  it("records each instruction with the registers before it ran", () => {
    // --- LDA #$12; TAX; INX; STX $10
    const { m, reader, records } = recording([0xa9, 0x12, 0xaa, 0xe8, 0x86, 0x10]);
    for (let i = 0; i < 4; i++) m.step();
    expect(reader.cpu).toBe("m6502");
    expect(reader.info().cpu).toBe("m6502");
    const r = records();
    expect(r.map((x) => x.regs.pc)).toEqual([0x0200, 0x0202, 0x0203, 0x0204]);
    expect(r.map((x) => x.kind)).toEqual([0, 0, 0, 0]);
    expect(r[0].bytes.slice(0, 2)).toEqual([0xa9, 0x12]);
    expect(r[3].bytes.slice(0, 2)).toEqual([0x86, 0x10]);
    expect(r[1].m6502).toMatchObject({ a: 0x12, x: 0 });
    expect(r[3].m6502).toMatchObject({ a: 0x12, x: 0x13, s: 0xff });
    expect(r[0].regs.sp).toBe(0x01ff);
    expect(r[3].m6502!.cycles).toBe(2 + 2 + 2);
  });

  it("records an IRQ as an interrupt record before the handler", () => {
    const { m, records } = recording([NOP, NOP, NOP], FLAG.U);
    m.irq = true;
    m.run(2 + 7);
    m.irq = false;
    m.step();
    const r = records();
    expect(r.map((x) => x.kind)).toEqual([HistoryKind.Instruction, HistoryKind.Int, HistoryKind.Instruction]);
    expect(r[1].regs.pc).toBe(0x0201);
    expect(r[1].m6502!.irqLine).toBe(true);
    expect(r[2].regs.pc).toBe(0x0300);
  });

  it("records a reset", () => {
    const { m, records } = recording([NOP]);
    m.ram[0xfffc] = 0x00;
    m.ram[0xfffd] = 0x02;
    m.reset();
    m.run(7);
    expect(records().map((x) => x.kind)).toEqual([HistoryKind.Reset]);
  });

  it("records nothing while disabled", () => {
    const { m, reader } = recording([NOP, NOP]);
    m.x.m6502HistorySetEnabled(0);
    m.step();
    expect(reader.info().count).toBe(0);
  });

  it("round-trips a 6502 record through encode and decode", () => {
    const { m, records } = recording([0xa9, 0x12]);
    m.step();
    const [record] = records();
    expect(decodeHistoryRecord(encodeHistoryRecord(record), 0, record.sequence, "m6502")).toEqual(record);
  });
});

describe("The readers on 6502 records", () => {
  // --- $0200: JSR $0210; LDX #2; DEX; BNE $0205 (back to DEX); BRK    $0210: RTS
  const PROGRAM = [0x20, 0x10, 0x02, 0xa2, 0x02, 0xca, 0xd0, 0xfd, 0x00];

  function run() {
    const { m, records } = recording(PROGRAM);
    m.load(0x0210, [0x60]);
    for (let i = 0; i < 8; i++) m.step();
    return records();
  }

  it("classifies calls, returns and branches", () => {
    const r = run();
    const flow = r.map((record, i) => classifyFlow(record, r[i + 1]?.regs.pc));
    expect(flow[0]).toMatchObject({ kind: "call" }); // --- JSR
    expect(flow[1]).toMatchObject({ kind: "ret" }); // --- RTS
    expect(flow[4]).toMatchObject({ kind: "jump", conditional: true, taken: true }); // --- BNE, X=1
    expect(flow[6]).toMatchObject({ kind: "jump", conditional: true, taken: false }); // --- BNE, X=0
    expect(flow[7]).toMatchObject({ kind: "rst" }); // --- BRK
  });

  it("formats the Changes column from consecutive records", () => {
    const r = run();
    // --- LDX #2 (record 2) changes X; DEX at X=1 -> 0 sets Z
    expect(formatM6502RegisterDiff(r[2].m6502!, r[3].m6502!)).toBe("X=02");
    expect(formatM6502RegisterDiff(r[5].m6502!, r[6].m6502!)).toBe("X=00 Z↑");
  });

  it("evaluates history conditions on 6502 registers and flags", () => {
    const r = run();
    const { compiled } = compileCondition("x == 1 && !zf", { accessKind: "exec", cpu: "m6502" });
    const hits = r.filter((record) => {
      const result = evaluateHistoryCondition(compiled!, record.regs, record.m6502);
      return result.evaluable && result.value;
    });
    expect(hits.map((record) => record.regs.pc)).toEqual([0x0206, 0x0205]);
  });
});
