import { HISTORY_RECORD_SIZE, type ExecutionHistoryInfo, type ExecutionHistoryPage } from "./historyTypes";

/*
 * Decodes the 64-byte execution-history record (`src/emu/z80/wasm/z80-history.c`,
 * `dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` §4.2). Pure: no React, no Node.
 */

/** The record kinds; the numbers are `Z80_HISTORY_KIND_*` in `z80.c` */
export const HistoryKind = {
  Instruction: 0,
  Int: 1,
  Nmi: 2,
  Halt: 3,
  ForcedNop: 4,
  DmaHold: 5,
  /** A 6502's reset sequence (`m6502-history.c`); on a Z80, the steps it was held in reset (the Z80-MBC2) */
  Reset: 6
} as const;
export type HistoryKind = (typeof HistoryKind)[keyof typeof HistoryKind];

/**
 * The CPU state before the record's event (D3), in `Z80CpuState`'s register names so the detail pane
 * and G4.3 can put a record where a live state goes
 */
export type HistoryRegisters = {
  pc: number;
  af: number;
  bc: number;
  de: number;
  hl: number;
  af_: number;
  bc_: number;
  de_: number;
  hl_: number;
  ix: number;
  iy: number;
  sp: number;
  /** I in the high byte, R in the low one */
  ir: number;
  wz: number;
  iff1: boolean;
  iff2: boolean;
  interruptMode: number;
};

export type HistoryRecord = {
  /** The record's sequence number: the full value when decoded from a page, else the low 32 bits */
  sequence: number;
  frame: number;
  /** The position in the frame, in the machine's unit (the Next: 28 MHz ticks) */
  frameTact: number;
  kind: HistoryKind;
  /** HALT: cycles; DMA hold: T-states held; otherwise 1 */
  repeat: number;
  /** INT was pending when the record was made */
  intPending: boolean;
  /** The core could not read every byte after the opcode (its peek crossed an unreadable region) */
  bytesTruncated: boolean;
  regs: HistoryRegisters;
  /** The 4 bytes at PC as the CPU decoded them (T3); INT: byte 0 is the IM 2 vector */
  bytes: number[];
  /** The machine context (16 bytes), for the machine's decoder (`contexts/`) */
  context: Uint8Array;
  /**
   * A 6502 record's registers (`m6502-history.c`); absent on a Z80 record. A 6502 record's `regs` holds
   * only `pc` and `sp` ($0100 + S), the fields every record shares.
   */
  m6502?: M6502HistoryRegisters;
};

/** A 6502 record's CPU state before its event */
export type M6502HistoryRegisters = {
  a: number;
  x: number;
  y: number;
  s: number;
  /** NV-BDIZC */
  p: number;
  /** Which CPU of the machine recorded it (0: the main one) */
  cpuIndex: number;
  /** The CPU's cycle count before the event */
  cycles: number;
  /** The interrupt inputs when the record was made */
  irqLine: boolean;
  nmiLine: boolean;
};

/** Which CPU's layout a ring's records have: the header's magic says (`WasmHistoryReader.ts`) */
export type HistoryRecordCpu = "z80" | "m6502";

/** The fields a 6502 record does not have, in a Z80 record's shape */
export const NO_Z80_REGISTERS: Omit<HistoryRegisters, "pc" | "sp"> = {
  af: 0,
  bc: 0,
  de: 0,
  hl: 0,
  af_: 0,
  bc_: 0,
  de_: 0,
  hl_: 0,
  ix: 0,
  iy: 0,
  ir: 0,
  wz: 0,
  iff1: false,
  iff2: false,
  interruptMode: 0
};

/**
 * Decodes one record
 * @param data The bytes
 * @param offset Where the record starts
 * @param sequence The full sequence number, when the caller knows it
 */
export function decodeHistoryRecord(
  data: Uint8Array,
  offset = 0,
  sequence?: number,
  cpu: HistoryRecordCpu = "z80"
): HistoryRecord {
  const v = new DataView(data.buffer, data.byteOffset + offset, HISTORY_RECORD_SIZE);
  const w = (o: number) => v.getUint16(o, true);
  const flags = v.getUint8(13);
  if (cpu === "m6502") {
    return {
      sequence: sequence ?? v.getUint32(0, true),
      frame: v.getUint32(4, true),
      frameTact: v.getUint32(8, true),
      kind: v.getUint8(12) as HistoryKind,
      repeat: w(14),
      intPending: (flags & 0x10) !== 0,
      bytesTruncated: false,
      regs: { ...NO_Z80_REGISTERS, pc: w(16), sp: w(38) },
      m6502: {
        a: v.getUint8(18),
        x: v.getUint8(19),
        y: v.getUint8(20),
        s: v.getUint8(21),
        p: v.getUint8(22),
        cpuIndex: v.getUint8(23),
        cycles: v.getUint32(24, true) + v.getUint32(28, true) * 0x1_0000_0000,
        irqLine: (flags & 0x10) !== 0,
        nmiLine: (flags & 0x40) !== 0
      },
      bytes: [v.getUint8(44), v.getUint8(45), v.getUint8(46), v.getUint8(47)],
      context: data.slice(offset + 48, offset + 64)
    };
  }
  return {
    sequence: sequence ?? v.getUint32(0, true),
    frame: v.getUint32(4, true),
    frameTact: v.getUint32(8, true),
    kind: v.getUint8(12) as HistoryKind,
    repeat: w(14),
    intPending: (flags & 0x10) !== 0,
    bytesTruncated: (flags & 0x20) !== 0,
    regs: {
      pc: w(16),
      af: w(18),
      bc: w(20),
      de: w(22),
      hl: w(24),
      af_: w(26),
      bc_: w(28),
      de_: w(30),
      hl_: w(32),
      ix: w(34),
      iy: w(36),
      sp: w(38),
      ir: (v.getUint8(40) << 8) | v.getUint8(41),
      wz: w(42),
      iff1: (flags & 0x01) !== 0,
      iff2: (flags & 0x02) !== 0,
      interruptMode: (flags >> 2) & 0x03
    },
    bytes: [v.getUint8(44), v.getUint8(45), v.getUint8(46), v.getUint8(47)],
    context: data.slice(offset + 48, offset + 64)
  };
}

/** Decodes every record of a page, with full sequence numbers */
export function decodeHistoryPage(
  page: Pick<ExecutionHistoryPage, "records" | "firstSequence"> & { info?: Pick<ExecutionHistoryInfo, "cpu"> }
): HistoryRecord[] {
  const out: HistoryRecord[] = [];
  const n = Math.floor(page.records.length / HISTORY_RECORD_SIZE);
  const cpu = page.info?.cpu ?? "z80";
  for (let i = 0; i < n; i++) {
    out.push(decodeHistoryRecord(page.records, i * HISTORY_RECORD_SIZE, page.firstSequence + i, cpu));
  }
  return out;
}

/**
 * Encodes a record: the inverse of `decodeHistoryRecord`, for tests and for building fixtures
 * (the core writes the real ones)
 */
export function encodeHistoryRecord(r: HistoryRecord): Uint8Array {
  const data = new Uint8Array(HISTORY_RECORD_SIZE);
  const v = new DataView(data.buffer);
  const w = (o: number, value: number) => v.setUint16(o, value & 0xffff, true);
  if (r.m6502) {
    const m = r.m6502;
    v.setUint32(0, r.sequence >>> 0, true);
    v.setUint32(4, r.frame >>> 0, true);
    v.setUint32(8, r.frameTact >>> 0, true);
    v.setUint8(12, r.kind);
    v.setUint8(13, (m.irqLine ? 0x10 : 0) | (m.nmiLine ? 0x40 : 0));
    w(14, r.repeat);
    w(16, r.regs.pc);
    [m.a, m.x, m.y, m.s, m.p, m.cpuIndex].forEach((b, i) => v.setUint8(18 + i, b & 0xff));
    v.setUint32(24, m.cycles >>> 0, true);
    v.setUint32(28, Math.floor(m.cycles / 0x1_0000_0000) >>> 0, true);
    w(38, 0x0100 | (m.s & 0xff));
    r.bytes.slice(0, 4).forEach((b, i) => v.setUint8(44 + i, b & 0xff));
    data.set(r.context.subarray(0, 16), 48);
    return data;
  }
  v.setUint32(0, r.sequence >>> 0, true);
  v.setUint32(4, r.frame >>> 0, true);
  v.setUint32(8, r.frameTact >>> 0, true);
  v.setUint8(12, r.kind);
  v.setUint8(
    13,
    (r.regs.iff1 ? 0x01 : 0) |
      (r.regs.iff2 ? 0x02 : 0) |
      ((r.regs.interruptMode & 0x03) << 2) |
      (r.intPending ? 0x10 : 0) |
      (r.bytesTruncated ? 0x20 : 0)
  );
  w(14, r.repeat);
  w(16, r.regs.pc);
  w(18, r.regs.af);
  w(20, r.regs.bc);
  w(22, r.regs.de);
  w(24, r.regs.hl);
  w(26, r.regs.af_);
  w(28, r.regs.bc_);
  w(30, r.regs.de_);
  w(32, r.regs.hl_);
  w(34, r.regs.ix);
  w(36, r.regs.iy);
  w(38, r.regs.sp);
  v.setUint8(40, (r.regs.ir >> 8) & 0xff);
  v.setUint8(41, r.regs.ir & 0xff);
  w(42, r.regs.wz);
  r.bytes.slice(0, 4).forEach((b, i) => v.setUint8(44 + i, b & 0xff));
  data.set(r.context.subarray(0, 16), 48);
  return data;
}
