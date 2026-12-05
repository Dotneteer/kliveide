import { findServiceSpans, type HistoryServiceSpan, type ServiceSpanInput } from "@common/history/serviceSpans";
import type { HistoryKind } from "@common/history/historyRecord";
import {
  HISTORY_RECORD_SIZE,
  type ExecutionHistoryInfo,
  type ExecutionHistoryPage
} from "@common/history/historyTypes";

/*
 * Reads the execution-history ring of any WASM core (`src/emu/z80/wasm/z80-history.c`,
 * `dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` D11): the same three exports on every core, and a
 * header that says everything else.
 *
 * Reads are by sequence number. The ring overwrites its oldest record, so a sequence the caller
 * learnt from an earlier `info()` may be gone by the time it asks for it: then the page says so
 * rather than handing back the newer record in that slot (trap T11).
 */

/** The exports every history-recording core has (`dev/scripts/z80-history-exports.cjs`) */
export const Z80_HISTORY_CORE_EXPORTS = [
  "z80HistoryGetHeaderOffset",
  "z80HistorySetEnabled",
  "z80HistoryClear",
  // --- Reverse debugging's replay runs (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D11)
  "z80HistoryCheckStop"
] as const;

/** The recorder's exports, as a core's export type includes them */
export type Z80HistoryCoreExports = {
  z80HistoryGetHeaderOffset(): number;
  z80HistorySetEnabled(enabled: number): void;
  z80HistoryClear(): void;
  /** Nonzero once the recorder's stop target is reached at an instruction boundary */
  z80HistoryCheckStop(): number;
};

/** What the reader needs of a core */
export type WasmHistoryExports = Z80HistoryCoreExports & { readonly memory: WebAssembly.Memory };

/** "KHST": the Z80 recorder's rings */
export const HISTORY_MAGIC = 0x5453484b;
/** "KH65": the 6502 recorder's rings (`m6502-history.c`), whose records have the 6502 layout */
export const M6502_HISTORY_MAGIC = 0x3536484b;

/** A 6502 recorder's exports (`dev/scripts/m6502-cpu-exports.cjs`, `M6502_HISTORY_EXPORTS`) */
export type M6502HistoryCoreExports = {
  readonly memory: WebAssembly.Memory;
  m6502HistoryGetHeaderOffset(): number;
  m6502HistorySetEnabled(enabled: number): void;
  m6502HistoryClear(): void;
  m6502HistoryCheckStop(): number;
  // --- Positions and the stop target (C64 Phase 7f)
  m6502HistorySetTarget(sequenceLo: number, sequenceHi: number, sub: number, phase: number): void;
  m6502HistoryClearTarget(): void;
  m6502HistoryGetSub(): number;
  m6502HistoryGetPhase(): number;
  m6502HistorySetPosition(sequenceLo: number, sequenceHi: number, hasRecord: number): void;
  m6502HistoryRewind(sequenceLo: number, sequenceHi: number): number;
  m6502HistorySetVerify(on: number): void;
};

/**
 * A 6502 core's recorder under the names the reader and the timeline's position port call: its exports are
 * the Z80 recorder's with the `m6502` prefix
 */
export function m6502HistoryExports(core: M6502HistoryCoreExports): WasmHistoryExports & {
  z80HistorySetTarget(sequenceLo: number, sequenceHi: number, sub: number, phase: number): void;
  z80HistoryClearTarget(): void;
  z80HistoryGetSub(): number;
  z80HistoryGetPhase(): number;
  z80HistorySetPosition(sequenceLo: number, sequenceHi: number, hasRecord: number): void;
  z80HistoryRewind(sequenceLo: number, sequenceHi: number): number;
  z80HistorySetVerify(on: number): void;
} {
  return {
    get memory() {
      return core.memory;
    },
    z80HistoryGetHeaderOffset: () => core.m6502HistoryGetHeaderOffset(),
    z80HistorySetEnabled: (enabled) => core.m6502HistorySetEnabled(enabled),
    z80HistoryClear: () => core.m6502HistoryClear(),
    z80HistoryCheckStop: () => core.m6502HistoryCheckStop(),
    z80HistorySetTarget: (lo, hi, sub, phase) => core.m6502HistorySetTarget(lo, hi, sub, phase),
    z80HistoryClearTarget: () => core.m6502HistoryClearTarget(),
    z80HistoryGetSub: () => core.m6502HistoryGetSub(),
    z80HistoryGetPhase: () => core.m6502HistoryGetPhase(),
    z80HistorySetPosition: (lo, hi, hasRecord) => core.m6502HistorySetPosition(lo, hi, hasRecord),
    z80HistoryRewind: (lo, hi) => core.m6502HistoryRewind(lo, hi),
    z80HistorySetVerify: (on) => core.m6502HistorySetVerify(on)
  };
}
export const HISTORY_VERSION = 1;

/** The header's field offsets (`Z80HistoryHeader`) */
const H_MAGIC = 0;
const H_VERSION = 4;
const H_RECORD_SIZE = 6;
const H_CAPACITY = 8;
const H_ENABLED = 12;
const H_COUNT = 16;
const H_WRITE_INDEX = 20;
const H_NEWEST_LO = 24;
const H_NEWEST_HI = 28;
const H_GENERATION = 32;
const H_RING_OFFSET = 36;

type RawHeader = ExecutionHistoryInfo & { writeIndex: number; ringOffset: number };

export class WasmHistoryReader {
  private readonly headerOffset: number;
  /** The record layout: undefined for the Z80's, "m6502" for the 6502's */
  readonly cpu: "m6502" | undefined;

  /**
   * @param exports The core's exports
   * @param machineId The machine whose context decoder reads the records
   */
  constructor(
    private readonly exports: WasmHistoryExports,
    readonly machineId: string
  ) {
    this.headerOffset = exports.z80HistoryGetHeaderOffset();
    const view = this.view();
    const magic = view.getUint32(this.headerOffset + H_MAGIC, true);
    if (magic !== HISTORY_MAGIC && magic !== M6502_HISTORY_MAGIC) {
      throw new Error("The core's execution-history header is missing its magic number.");
    }
    this.cpu = magic === M6502_HISTORY_MAGIC ? "m6502" : undefined;
    if (view.getUint16(this.headerOffset + H_VERSION, true) !== HISTORY_VERSION) {
      throw new Error("The core's execution-history format has an unknown version.");
    }
    if (view.getUint16(this.headerOffset + H_RECORD_SIZE, true) !== HISTORY_RECORD_SIZE) {
      throw new Error("The core's execution-history records have an unexpected size.");
    }
  }

  /** What the ring holds now */
  info(): ExecutionHistoryInfo {
    const { writeIndex: _w, ringOffset: _r, ...info } = this.header();
    return info;
  }

  /**
   * Copies up to `count` consecutive records starting at `fromSequence`. A start older than the
   * oldest record held is "gone": the page then starts at the oldest record instead.
   */
  read(fromSequence: number, count: number): ExecutionHistoryPage {
    const header = this.header();
    const { writeIndex: _w, ringOffset: _r, ...info } = header;
    if (header.count === 0 || count <= 0 || fromSequence > header.newestSequence) {
      return { info, firstSequence: fromSequence, records: new Uint8Array(0), gone: false };
    }
    const gone = fromSequence < header.oldestSequence;
    const first = gone ? header.oldestSequence : fromSequence;
    const n = Math.min(count, header.newestSequence - first + 1);
    const records = new Uint8Array(n * HISTORY_RECORD_SIZE);
    const all = new Uint8Array(this.exports.memory.buffer);
    const mask = header.capacity - 1;
    const newestSlot = (header.writeIndex - 1) & mask;
    let slot = (newestSlot - (header.newestSequence - first)) & mask;
    let written = 0;
    while (written < n) {
      // --- Copy the longest stretch before the ring wraps in one go
      const run = Math.min(n - written, header.capacity - slot);
      const from = header.ringOffset + slot * HISTORY_RECORD_SIZE;
      records.set(all.subarray(from, from + run * HISTORY_RECORD_SIZE), written * HISTORY_RECORD_SIZE);
      written += run;
      slot = (slot + run) & mask;
    }
    return { info, firstSequence: first, records, gone };
  }

  /**
   * The outermost interrupt service spans of every held record (`serviceSpans.ts`,
   * `dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` D10). Scanned here, beside the ring, so the viewer
   * folds services without copying the whole ring across the Emu API.
   */
  serviceSpans(): HistoryServiceSpan[] {
    const header = this.header();
    if (header.count === 0) return [];
    const view = this.view();
    const mask = header.capacity - 1;
    const oldestSlot = (header.writeIndex - header.count) & mask;
    const records: ServiceSpanInput[] = new Array(header.count);
    for (let i = 0; i < header.count; i++) {
      const o = header.ringOffset + ((oldestSlot + i) & mask) * HISTORY_RECORD_SIZE;
      records[i] = {
        sequence: header.oldestSequence + i,
        kind: view.getUint8(o + 12) as HistoryKind,
        frame: view.getUint32(o + 4, true),
        frameTact: view.getUint32(o + 8, true),
        regs: { pc: view.getUint16(o + 16, true), sp: view.getUint16(o + 38, true) },
        bytes: [view.getUint8(o + 44), view.getUint8(o + 45), 0, 0]
      };
    }
    return findServiceSpans(records);
  }

  /** Empties the ring; the generation moves on */
  clear(): void {
    this.exports.z80HistoryClear();
  }

  /** Turns recording on or off */
  setEnabled(enabled: boolean): void {
    this.exports.z80HistorySetEnabled(enabled ? 1 : 0);
  }

  private view(): DataView {
    return new DataView(this.exports.memory.buffer);
  }

  private header(): RawHeader {
    const v = this.view();
    const o = this.headerOffset;
    const count = v.getUint32(o + H_COUNT, true);
    const newestSequence = v.getUint32(o + H_NEWEST_HI, true) * 0x1_0000_0000 + v.getUint32(o + H_NEWEST_LO, true);
    return {
      machineId: this.machineId,
      capacity: v.getUint32(o + H_CAPACITY, true),
      count,
      newestSequence,
      oldestSequence: count === 0 ? newestSequence : newestSequence - count + 1,
      generation: v.getUint32(o + H_GENERATION, true),
      enabled: v.getUint32(o + H_ENABLED, true) !== 0,
      writeIndex: v.getUint32(o + H_WRITE_INDEX, true),
      ringOffset: v.getUint32(o + H_RING_OFFSET, true),
      ...(this.cpu ? { cpu: this.cpu } : {})
    };
  }
}
