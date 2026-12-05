import type { KliveCompilerOutput } from "@abstractions/CompilerInfo";
import { historyContextDecoder } from "@common/history/contexts";
import {
  HistoryKind,
  NO_Z80_REGISTERS,
  type HistoryRecord,
  type HistoryRegisters,
  type M6502HistoryRegisters
} from "@common/history/historyRecord";
import type { TraceResolvers } from "@common/history/historyExport";
import type { M6502CpuState, Z80CpuState } from "@common/messaging/EmuApi";
import { locateSource } from "@renderer/appIde/utils/source-location";
import type { HistoryDisassemblyCache } from "./historyDisassembly";

/*
 * What the trace exporter needs from the renderer (`dev/plans/TRACE_EXPORT_PLAN.md` D12): the
 * disassembly with the current compilation's labels, the source line, the partition label and the
 * memory map of a record - the same answers the Execution History document gives.
 */

export type TraceResolverSources = {
  /** The emulator's machine (`MI_ZXNEXT` decodes Z80N, source maps by machine) */
  machineId?: string;
  /** The machine whose context decoder reads the records (`historyMachineId`) */
  historyMachineId?: string;
  compilation?: KliveCompilerOutput;
  partitionLabels: Record<number, string>;
  disassembly: HistoryDisassemblyCache;
  include?: TraceResolvers["include"];
};

export function createTraceResolvers(sources: TraceResolverSources): TraceResolvers {
  const decoder = historyContextDecoder(sources.historyMachineId);
  const partitionOf = (r: HistoryRecord) => decoder?.partitionFor(r.context, r.regs.pc);
  return {
    instruction: (r) => sources.disassembly.disassemble(r),
    source: (r) => {
      if (r.kind !== HistoryKind.Instruction) return undefined;
      const location = locateSource(sources.compilation, r.regs.pc, undefined, {
        partition: partitionOf(r),
        machineId: sources.machineId
      });
      return location ? `${location.filename.split(/[\\/]/).pop()}:${location.line}` : undefined;
    },
    partitionLabel: (r) => {
      const p = partitionOf(r);
      return p === undefined ? undefined : sources.partitionLabels[p];
    },
    describeContext: (r) => decoder?.describe(r.context, sources.partitionLabels) ?? "",
    include: sources.include
  };
}

/** A record's state, or the live CPU's in a record's shape: what a row's "after" is (T4) */
export type HistoryCpuState = { regs: HistoryRegisters; m6502?: M6502HistoryRegisters };

/** The history's register set of a live CPU state (the "after" of the newest record, T4) */
export function historyRegistersOf(cpu: Z80CpuState | M6502CpuState): HistoryRegisters {
  if (isM6502State(cpu)) return { ...NO_Z80_REGISTERS, pc: cpu.pc, sp: 0x0100 | cpu.s };
  return {
    pc: cpu.pc,
    af: cpu.af,
    bc: cpu.bc,
    de: cpu.de,
    hl: cpu.hl,
    af_: cpu.af_,
    bc_: cpu.bc_,
    de_: cpu.de_,
    hl_: cpu.hl_,
    ix: cpu.ix,
    iy: cpu.iy,
    sp: cpu.sp,
    ir: cpu.ir,
    wz: cpu.wz,
    iff1: cpu.iff1,
    iff2: cpu.iff2,
    interruptMode: cpu.interruptMode
  };
}

/** A live 6502's registers in a 6502 record's shape; undefined for a Z80 (C64 Phase 7f) */
export function m6502HistoryRegistersOf(cpu: Z80CpuState | M6502CpuState): M6502HistoryRegisters | undefined {
  if (!isM6502State(cpu)) return undefined;
  return {
    a: cpu.a,
    x: cpu.x,
    y: cpu.y,
    s: cpu.s,
    p: cpu.p,
    cpuIndex: 0,
    cycles: cpu.tacts,
    irqLine: cpu.irqLine,
    nmiLine: cpu.nmiLine
  };
}

/** The live CPU's state as a row's "after" */
export function historyCpuStateOf(cpu: Z80CpuState | M6502CpuState): HistoryCpuState {
  return { regs: historyRegistersOf(cpu), m6502: m6502HistoryRegistersOf(cpu) };
}

function isM6502State(cpu: Z80CpuState | M6502CpuState): cpu is M6502CpuState {
  return (cpu as M6502CpuState).cpuKind === "m6502";
}
